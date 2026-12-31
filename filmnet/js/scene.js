// The WebGL half: the galaxy of films, and the arrows of an equation.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Group, Line,
  LineBasicMaterial, LineDashedMaterial, Mesh, MeshBasicMaterial, OrbitControls, PerspectiveCamera, Points,
  Scene, ShaderMaterial, SphereGeometry, Vector3, WebGLRenderer,
} from "../vendor/three-0.188.0.min.js";
import { axesFor, project } from "./maths.js";
import { KINDS } from "./data.js";
import { createLabels } from "./labels.js";

const RADIUS = 100;       // the galaxy's size in scene units
const ARROW = 60;         // scene units per 1.0 of vector length
const SPIN = 0.5;         // turns of the galaxy in a minute, left alone
const REST = 4000;        // ms after the last touch before it starts turning again
const SWAP = 0.09;        // how far it turns (radians) for one name to give way to another
const FADE = 450;         // as long as the fade in the CSS
const FAMOUS = 0.05;      // names come from the best-known 1 in 20 of the films lit, unless too few of those are in view
const CHOICE = 40;        // a new name is one of the 40 best-known films that could go there
const AWAY = 15000;       // ms before a film that has had its turn can be named again
const PLUS = "#ff5a4d";
const MINUS = "#3fd8c4";
const UP = new Vector3(0, 1, 0);
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp01 = (t) => Math.min(1, Math.max(0, t));

const VERT = `
attribute vec3 tint; attribute float size; attribute float lit;
uniform float uScale; uniform float uDim; uniform float uMin; uniform float uFade; uniform float uGrow;
varying vec3 vTint; varying float vLit;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vLit = mix(uDim, 1.0, lit) * uFade;
  vTint = tint;
  float wide = clamp(size * (1.0 + lit * step(uDim, 0.99) * uGrow) * uScale / -mv.z, uMin, uMin * 28.0);
  // A dot only a pixel or two wide flickers as it slides between pixels: draw it wider and dimmer.
  gl_PointSize = max(wide, 4.2);
  vLit *= pow(wide / gl_PointSize, 1.3);
}`;
const FRAG = `
varying vec3 vTint; varying float vLit;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (r > 1.0) discard;
  float core = smoothstep(0.42, 0.18, r);
  float halo = pow(1.0 - r, 2.4);
  vec3 c = mix(vTint, vec3(1.0), core * 0.35);
  gl_FragColor = vec4(c * (core * 0.8 + halo * 0.5) * vLit, 1.0);
}`;

export function hasWebGL() {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch { return false; }
}

export function createScene({ canvas, labelRoot, data, reduced, onPick }) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x02060c, 1);
  const scene = new Scene();
  const camera = new PerspectiveCamera(50, 1, 0.5, 2000);
  camera.position.set(60, 70, 250);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: !reduced(), dampingFactor: 0.08, rotateSpeed: 0.7, minDistance: 6, zoomToCursor: false });
  const drawLabels = createLabels(labelRoot);

  // ---- Galaxy
  const { count, xyz, kinds } = data;
  const pos = new Float32Array(count * 3).map((_, i) => (xyz[i] / 1000) * RADIUS);
  const tint = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const lit = new Float32Array(count).fill(1);
  // The middle and size of the cloud, ignoring its furthest 3% of films.
  const heart = new Vector3();
  for (let i = 0; i < count; i++) heart.add(new Vector3().fromArray(pos, i * 3));
  heart.divideScalar(count);
  const reachOf = Float32Array.from({ length: count }, (_, i) => new Vector3().fromArray(pos, i * 3).distanceTo(heart)).sort();
  const spread = reachOf[Math.floor(count * 0.97)];
  const colors = KINDS.map((k) => new Color(k.color));
  for (let i = 0; i < count; i++) {
    colors[kinds[i]].toArray(tint, i * 3);
    size[i] = 1.5 + 2.6 * Math.exp(-i / 500);
  }
  const geo = new BufferGeometry();
  geo.setAttribute("position", new BufferAttribute(pos, 3));
  geo.setAttribute("tint", new BufferAttribute(tint, 3));
  geo.setAttribute("size", new BufferAttribute(size, 1));
  geo.setAttribute("lit", new BufferAttribute(lit, 1));
  const uniforms = { uScale: { value: 1 }, uDim: { value: 1 }, uMin: { value: 1.5 }, uFade: { value: 1 }, uGrow: { value: 0.5 } };
  const starMaterial = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, blending: AdditiveBlending, depthTest: false, depthWrite: false, transparent: true });
  const stars = new Points(geo, starMaterial);
  stars.frustumCulled = false;
  const links = new Group();
  const road = new Group();
  const taste = new Group();
  const galaxy = new Group();
  galaxy.add(stars, links, road, taste);
  const maths = new Group();
  maths.visible = false;
  scene.add(galaxy, maths);

  const at = (i, out = new Vector3()) => out.fromArray(pos, i * 3);
  let view = "galaxy";
  let selected = -1;
  let near = [];
  let marks = [], found = -1;      // the daily film: guesses so far, and the answer once it's out
  let likes = [], next10 = [], you = null, youName = "You";      // your taste: films, suggestions and where that puts you
  let trip = [], tripStart = 0;    // a journey: its films in order
  let kind = -1;
  let year = 0;                    // time travel: the last year showing, or 0 for all time
  /** How brightly a film shows: all or nothing by kind, fading over ten years by age. */
  const shows = (i) => {
    if (kind >= 0 && kinds[i] !== kind) return 0;
    const age = year - data.years[i];
    return !year ? 1 : age >= 0 && age < 10 ? 1 - age * 0.03 : 0;
  };
  let hover = -1;
  let equation = null;
  let dirty = true;
  let w = 1, h = 1, insets = { left: 0, top: 0, bottom: 0 };
  const touch = () => { dirty = true; };
  // With no equation yet, its tab shows the galaxy, to pick a first film from.
  const drawing = () => (view === "equation" && equation ? "equation" : "galaxy");
  /** Show the right half, and keep zooming and dragging from losing it. */
  function stage() {
    const sums = drawing() === "equation";
    galaxy.visible = !sums;
    maths.visible = sums;
    controls.cursor.copy(sums ? equation.mid : heart);
    controls.maxTargetRadius = sums ? equation.r : spread;
    controls.maxDistance = standBack(sums ? equation.r * 1.12 : spread) * 1.5;
  }

  function clear(group) {
    for (const c of [...group.children]) {
      group.remove(c);
      c.traverse?.((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    }
  }

  function relight() {
    const playing = view === "play", going = view === "journey", mine = view === "taste";
    const chosen = view === "galaxy" ? selected : -1;
    const only = playing ? marks.length || found >= 0 : going ? trip.length : mine ? likes.length : chosen >= 0;
    const on = new Set(playing ? [found, ...marks] : going ? trip : mine ? [...likes, ...next10] : [chosen, ...near.map((n) => n.film)]);
    const some = !playing && !going && !mine && (kind >= 0 || year > 0);
    road.visible = going;
    taste.visible = mine;
    for (let i = 0; i < count; i++) lit[i] = only ? +on.has(i) : some ? shows(i) : 1;
    geo.attributes.lit.needsUpdate = true;
    uniforms.uDim.value = only ? 0.3 : some ? 0.08 : 1;
    uniforms.uGrow.value = some && year ? 1.6 : 0.5;      // some decades have few films, so draw them larger
    clear(links);
    if (chosen >= 0) for (const n of near) {
      const g = new BufferGeometry().setFromPoints([at(chosen), at(n.film)]);
      links.add(new Line(g, new LineBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.35, depthTest: false })));
    }
    touch();
  }

  // ---- Camera flights
  let flight = null;
  function fly(target, distance, dir, ms = 1100) {
    const from = { t: controls.target.clone(), p: camera.position.clone() };
    const d = dir || from.p.clone().sub(from.t).normalize();
    const to = { t: target.clone(), p: target.clone().addScaledVector(d, distance) };
    if (reduced()) {
      controls.target.copy(to.t); camera.position.copy(to.p); flight = null; touch();
      return;
    }
    flight = { from, to, start: performance.now(), ms };
    touch();
  }
  // How far back to stand for a ball of radius r to fill the clear part of the screen.
  function standBack(r) {
    const clearW = Math.max(120, w - insets.left);
    const clearH = Math.max(120, h - insets.top - insets.bottom);
    const half = Math.tan((camera.fov * Math.PI) / 360) * (Math.min(clearW, clearH) / h);
    return r / half;
  }
  function home() {
    fly(heart, standBack(spread), new Vector3(0.23, 0.27, 0.93).normalize());
    if (flight) flight.home = true;
  }

  // ---- A journey: a line from film to film, red at the start and teal at the end
  const LEG = 420;
  function setTrip(films) {
    trip = films;
    clear(road);
    const a = new Color(PLUS), b = new Color(MINUS);
    for (let i = 1; i < films.length; i++) {
      const from = at(films[i - 1]), dir = at(films[i]).sub(from), len = Math.max(0.01, dir.length());
      const g = new CylinderGeometry(0.4, 0.4, 1, 8).translate(0, 0.5, 0);
      const leg = new Mesh(g, new MeshBasicMaterial({ color: a.clone().lerp(b, (i - 0.5) / (films.length - 1)), depthTest: false }));
      leg.position.copy(from);
      leg.quaternion.setFromUnitVectors(UP, dir.divideScalar(len));
      leg.userData.len = len;
      road.add(leg);
    }
    tripStart = performance.now();
    relight();
    travel(tripStart);
    if (view === "journey") frameTrip();
  }
  function travel(now) {
    road.children.forEach((leg, i) => {
      const t = reduced() ? 1 : ease(clamp01((now - tripStart - 500 - i * LEG) / LEG));
      leg.visible = t > 0;
      leg.scale.y = Math.max(0.001, leg.userData.len * t);
    });
    touch();
  }
  const travelling = (now) => view === "journey" && trip.length > 1 && now - tripStart < 700 + trip.length * LEG;
  function frameTrip() {
    if (!trip.length) return home();
    fit(trip.map((f) => at(f)));
  }
  /** Fly to where all these points show, looking across from the first to the last. */
  function fit(stops, facing) {
    const mid = stops.reduce((s, p) => s.add(p), new Vector3()).divideScalar(stops.length);
    // Look across the journey, so its ends sit apart on screen.
    const along = stops.at(-1).clone().sub(stops[0]).normalize();
    const dir = facing ?? camera.position.clone().sub(controls.target).normalize();
    dir.addScaledVector(along, -dir.dot(along));
    if (dir.length() < 0.2) dir.crossVectors(along, UP);
    dir.normalize();
    // Stand just far enough back for every stop to fit, with room for its name.
    const right = new Vector3().crossVectors(UP, dir).normalize(), up = new Vector3().crossVectors(dir, right);
    const middle = (axis) => { const x = stops.map((p) => p.dot(axis)); return (Math.min(...x) + Math.max(...x)) / 2 - mid.dot(axis); };
    mid.addScaledVector(right, middle(right)).addScaledVector(up, middle(up));
    const half = Math.tan((camera.fov * Math.PI) / 360) / h;
    const wide = half * Math.max(120, w - insets.left) * 0.62, tall = half * Math.max(120, h - insets.top - insets.bottom) * 0.8;
    const back = stops.map((p) => { p.sub(mid); return p.dot(dir) + Math.max(Math.abs(p.dot(right)) / wide, Math.abs(p.dot(up)) / tall); });
    fly(mid, Math.max(30, ...back), dir);
  }

  // ---- Your taste: a dot for you, tied to each film you like
  function setTaste(liked, suggested, spot, name) {
    youName = name;
    likes = liked;
    next10 = suggested;
    you = spot && new Vector3().fromArray(spot).multiplyScalar(RADIUS / 1000);
    clear(taste);
    if (you) {
      const dot = new Mesh(new SphereGeometry(1.7, 20, 14), new MeshBasicMaterial({ color: "#ffffff", depthTest: false }));
      const ring = new Mesh(new SphereGeometry(3.4, 24, 16), new MeshBasicMaterial({ color: PLUS, transparent: true, opacity: 0.5, depthTest: false }));
      dot.position.copy(you);
      ring.position.copy(you);
      for (const f of liked) taste.add(new Line(new BufferGeometry().setFromPoints([you, at(f)]), new LineBasicMaterial({ color: PLUS, transparent: true, opacity: 0.8, depthTest: false })));
      taste.add(ring, dot);
    }
    relight();
    if (view === "taste") frameTaste();
  }
  function frameTaste() {
    if (!you) return home();
    const films = likes.map((f) => at(f));
    // Face the films side on, so they spread out rather than line up.
    let flat = null;
    if (films.length > 1) {
      flat = films[0].clone().sub(you).cross(films.at(-1).clone().sub(you)).normalize();
      if (flat.z < 0) flat.negate();
      if (flat.length() < 0.5 || Math.abs(flat.y) > 0.9) flat = null;
    }
    fit([you.clone(), ...films], flat);
  }

  // ---- Equation arrows
  function arrow(from, to, color) {
    const g = new Group();
    const dir = to.clone().sub(from);
    const len = dir.length();
    g.position.copy(from);
    if (len > 1e-4) g.quaternion.setFromUnitVectors(UP, dir.normalize());
    const head = Math.min(5, len * 0.4);
    const mat = new MeshBasicMaterial({ color });
    const shaft = new Mesh(new CylinderGeometry(0.42, 0.42, 1, 12), mat);
    const cone = new Mesh(new ConeGeometry(1.5, head, 20), mat);
    g.add(shaft, cone);
    g.userData.grow = (t) => {
      const l = Math.max(0.001, len * t);
      const hl = Math.min(head, l);
      shaft.scale.y = Math.max(0.001, l - hl);
      shaft.position.y = shaft.scale.y / 2;
      cone.scale.setScalar(hl / head);
      cone.position.y = l - hl / 2;
      g.visible = t > 0;
    };
    g.userData.grow(0);
    return g;
  }

  /** solved: from maths.solve(); names: a label for each term. Returns the
      share of the arrangement the three drawn directions keep. `live` is for a
      slider on the move: draw the result at once and leave the camera alone. */
  function setEquation(solved, names, live = false) {
    clear(maths);
    equation = null;
    touch();
    if (!solved || !solved.steps.length) { stage(); if (view === "equation") home(); return 0; }
    const { dim, vecs } = data;
    // A film's direction is what counts, so nearby films are drawn as long as
    // the answer: close in direction then looks close on screen.
    const around = solved.top.map((n) => Float64Array.from(vecs.subarray(n.film * dim, (n.film + 1) * dim), (x) => x * solved.length));
    const { axes, kept } = axesFor([...solved.steps, solved.total, ...around], dim);
    const end = project(axes, solved.total);
    if (end[0] < 0) axes[0] = axes[0].map((x) => -x);
    if (project(axes, solved.steps[0])[1] < 0) axes[1] = axes[1].map((x) => -x);
    const place = (v) => new Vector3(...project(axes, v)).multiplyScalar(ARROW);

    const tips = [new Vector3()];
    solved.steps.forEach((v) => tips.push(tips[tips.length - 1].clone().add(place(v))));
    const arrows = solved.steps.map((_, i) => arrow(tips[i], tips[i + 1], names[i].sign > 0 ? PLUS : MINUS));
    const finish = tips[tips.length - 1];
    const dash = new Line(new BufferGeometry().setFromPoints([tips[0], finish]),
      new LineDashedMaterial({ color: "#ffffff", dashSize: 1.6, gapSize: 1.4, transparent: true, opacity: 0 }));
    dash.computeLineDistances();
    const ball = (p, r, color) => {
      const m = new Mesh(new SphereGeometry(r, 20, 14), new MeshBasicMaterial({ color }));
      m.position.copy(p);
      return m;
    };
    const start = ball(tips[0], 0.9, "#ffffff");
    const answer = ball(finish, 1.9, "#ffffff");
    const films = around.map((v, i) => ball(place(v), i ? 1 : 1.4, KINDS[kinds[solved.top[i].film]].color));
    maths.add(start, dash, answer, ...arrows, ...films);

    const all = [...tips, ...films.map((f) => f.position)];
    const mid = all.reduce((s, p) => s.add(p), new Vector3()).divideScalar(all.length);
    const r = Math.max(12, ...all.map((p) => p.distanceTo(mid)));
    equation = { names, tips, arrows, finish, dash, answer, films, top: solved.top, mid, r, start: performance.now(), done: false };
    stage();
    if (!live) frameEquation();
    pose(live || reduced() ? 1e9 : 0);
    return kept;
  }
  const frameEquation = () => view === "equation" && equation && fly(equation.mid, standBack(equation.r * 1.12), new Vector3(0.12, 0.1, 1).normalize(), 700);

  const STEP = 650;
  function pose(ms) {
    const e = equation;
    e.arrows.forEach((a, i) => a.userData.grow(ease(clamp01((ms - 250 - i * STEP) / (STEP - 60)))));
    const after = ms - 250 - e.arrows.length * STEP;
    e.dash.material.opacity = 0.7 * clamp01(after / 300);
    e.answer.scale.setScalar(Math.max(0.001, ease(clamp01(after / 300))));
    e.films.forEach((f, i) => f.scale.setScalar(Math.max(0.001, ease(clamp01((after - 250 - i * 60) / 260)))));
    e.shownArrows = Math.floor((ms - 250) / STEP + 0.6);
    e.shownFilms = after > 300 ? Math.floor((after - 300) / 60) : -1;
    e.done = after > 250 + 60 * e.films.length + 300;
  }

  // ---- Drawing
  const v3 = new Vector3();
  function screen(p) {
    v3.copy(p).project(camera);
    return { x: ((v3.x + 1) / 2) * w, y: ((1 - v3.y) / 2) * h, z: v3.z, seen: v3.z < 1 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1 };
  }
  function labels() {
    const items = [];
    const push = (p, text, cls, gap, sides, film = -1, out = false) => { const s = screen(p); if (s.seen) items.push({ text, cls, x: s.x, y: s.y, gap, sides, film, out }); };
    const pushFilm = (f, cls, gap, out) => push(at(f), data.titles[f], cls, gap, undefined, f, out);
    if (drawing() === "galaxy") {
      if (selected >= 0 && view === "galaxy") {
        pushFilm(selected, "chosen", 14);
        for (const n of near) pushFilm(n.film, "", 9);
      } else if (view === "journey" && trip.length) {
        // The two ends first: when there isn't room, a stop goes without its name.
        const end = (i) => !i || i === trip.length - 1;
        [...trip.keys()].sort((a, b) => end(b) - end(a)).forEach((i) => pushFilm(trip[i], end(i) ? "chosen" : "", 11));
      } else if (view === "taste" && you) {
        push(you, youName, "plus you", 18);
        for (const f of likes) pushFilm(f, "hot", 11);
        for (const f of next10) pushFilm(f, "", 9);
      } else if (view === "play") {
        if (found >= 0) pushFilm(found, "chosen", 14);
        for (const f of marks) pushFilm(f, "", 9);
      } else {
        for (const n of named) pushFilm(n.film, "faint", 8);
        for (const g of going) pushFilm(g.film, "faint", 8, true);
      }
    } else if (equation) {
      const e = equation;
      e.names.forEach((n, i) => {
        if (i < e.shownArrows) {
          const a = screen(e.tips[i]), b = screen(e.tips[i + 1]);
          // Across a rising line, above-left is clear; across a falling one, above-right.
          const slope = (b.y - a.y) * Math.sign(b.x - a.x || 1);
          const flat = Math.abs(b.y - a.y) < 0.25 * Math.abs(b.x - a.x);
          // A term taken away often doubles back along the last one, so its name
          // goes on the other side, nearer its start.
          const left = (slope < 0) === (n.sign > 0);
          push(e.tips[i].clone().lerp(e.tips[i + 1], n.sign > 0 ? 0.5 : 0.25), `${n.sign > 0 ? "+" : "−"} ${n.text}`, n.sign > 0 ? "plus" : "minus", flat ? 7 : 14, flat ? (n.sign > 0 ? [2, 3, 0, 1] : [3, 2, 0, 1]) : left ? [1, 3, 0, 2] : [0, 2, 1, 3]);
        }
      });
      if (e.shownFilms > 0) push(e.films[0]?.position ?? e.finish, data.titles[e.top[0]?.film] ?? "", "chosen", 13, undefined, e.top[0]?.film);
      if (e.shownFilms >= 0) push(e.finish, "Answer", "answer", 12, [3, 0, 1, 2]);
      for (let i = 1; i < Math.min(e.top.length, e.shownFilms); i++) push(e.films[i].position, data.titles[e.top[i].film], "", 9, undefined, e.top[i].film);
    }
    // The film under the mouse: light its name up where it is, or if it hasn't one showing, add it.
    if (hover >= 0 && drawing() === "galaxy") {
      const own = items.find((it) => it.film === hover && !it.out);
      if (own && plain.has(hover)) own.lit = true;
      else {
        push(at(hover), data.name(hover), "hot", 12, undefined, hover);
        if (items.at(-1)?.cls === "hot" && items.at(-1).film === hover && items.at(-1) !== own) {
          const hot = items.pop();
          if (own) items.splice(items.indexOf(own), 1);
          items.unshift(hot);
        }
      }
    }
    const { boxes, fading, waiting } = drawLabels(items, { left: insets.left + 6, top: insets.top + 4, right: w - 6, bottom: h - insets.bottom - 6 }, moving && !reduced());
    names = items.flatMap((it, i) => (boxes[i] && it.film >= 0 ? [{ film: it.film, box: boxes[i] }] : []));
    const showing = new Set(names.map((n) => n.film));
    names.push(...fading.filter((n) => n.film >= 0));       // while a name can be seen, it can be tapped
    plain = new Set(items.filter((it, i) => boxes[i] && !(it.film === hover && it.cls === "hot")).map((it) => it.film));
    for (const n of named) n.placed = showing.has(n.film);
    if (waiting) touch();
  }

  // ---- Which films are named in the whole galaxy: well-known ones on the side facing
  // you. As it turns, by itself or by hand, others take over from those that go behind.
  let named = [], going = [], turned = 0, looked = 0, still = 0, moving = false;
  let names = [];          // every film name on screen, and where
  let plain = new Set();   // the films named there anyway, without the mouse
  const had = new Map();   // when a film last gave up its name
  const seenFrom = new Vector3(), seenAt = new Vector3(), way = new Vector3(), spot = new Vector3();
  const naming = () => drawing() === "galaxy" && !(view === "galaxy" && selected >= 0);
  const allowed = (film) => view !== "galaxy" || shows(film);
  let known = 0;           // how many films count as well known, of those showing
  function lookAgain() {
    looked = 0;
    still = performance.now();
    known = 0;
    for (let i = 0; i < count; i++) known += allowed(i);
    known = Math.max(80, known * FAMOUS);
    touch();
  }
  function nameAfresh() { named = []; going = []; had.clear(); lookAgain(); }
  /** How far a film is in front of the middle of the view, or behind it if below nought. */
  const front = (film) => at(film, spot).sub(controls.target).dot(way);
  const inView = (s) => s.seen && s.x > insets.left + 20 && s.x < w - 60 && s.y > insets.top + 20 && s.y < h - insets.bottom - 20;
  function drop(n, now) {
    named.splice(named.indexOf(n), 1);
    if (moving) had.set(n.film, now);
    if (n.film === hover) hover = -1;
    if (n.placed) going.push({ film: n.film, until: now + FADE });
    touch();
  }
  function chooseNames(now) {
    const was = moving;
    moving = camera.position.distanceToSquared(seenFrom) + controls.target.distanceToSquared(seenAt) > 1e-8 * camera.position.distanceToSquared(controls.target);
    seenFrom.copy(camera.position);
    seenAt.copy(controls.target);
    if (going.length && now >= going[0].until) { going = going.filter((g) => now < g.until); touch(); }
    if (moving) still = now;
    else if (was) touch();      // sharpen the names once it stops
    // Once it stops, settle for a moment and then leave the names alone.
    if (naming() && flight) for (const n of [...named]) if (!allowed(n.film)) drop(n, now);
    if (!naming() || flight || now - looked < 150 || now - still > 700) return;
    looked = now;
    if (reduced() && !moving) still = 0;       // all at once, rather than filling in
    spot.copy(way);
    way.copy(camera.position).sub(controls.target).normalize();
    turned += spot.angleTo(way);
    for (const n of [...named]) {
      if (!allowed(n.film) || front(n.film) < -4 || !inView(screen(at(n.film, spot))) || (!n.placed && now - n.since > 600)) drop(n, now);
    }
    // The longer it turns, the more names change, whether it's slowly by itself or quickly by hand.
    if (turned > SWAP) {
      const old = named.filter((n) => now - n.since > 1500 && n.film !== hover).sort((a, b) => a.since - b.since);
      for (const n of old.slice(0, Math.min(3, Math.floor(turned / SWAP)))) drop(n, now);
      turned %= SWAP;
    }
    const first = !named.length, want = w < 600 ? 14 : 30;
    if (named.length >= want) return;
    const others = named.map((n) => screen(at(n.film, spot))), have = new Set(named.map((n) => n.film));
    const clear = (s) => others.every((o) => Math.abs(o.y - s.y) > 24 || Math.abs(o.x - s.x) > 170);
    // The best known first, so zooming in brings out lesser-known films.
    const free = [];
    for (let i = 0, rank = 0; i < count && free.length < (first ? want * 4 : CHOICE); i++) {
      if (!allowed(i)) continue;
      if (rank++ > known && (free.length > 2 || named.length > want / 2)) break;
      if (have.has(i) || front(i) < 4 || now - (had.get(i) ?? -AWAY) < AWAY) continue;
      const s = screen(at(i, spot));
      if (inView(s) && clear(s)) free.push({ film: i, s });
    }
    while (named.length < want && free.length) {
      const [next] = free.splice(first ? 0 : Math.floor(Math.random() * free.length), 1);
      if (!clear(next.s)) continue;
      others.push(next.s);
      named.push({ film: next.film, since: now, placed: true });
      touch();
    }
  }

  // ---- Turning gently in Explore, while nobody's touching it and no film is open
  let touched = -REST, holding = false, spin = 0, last = 0, pointed = 0;
  let mouseX = -1, mouseY = -1;
  function turn(now, passed) {
    if (holding || flight) touched = flight?.home && !holding ? now - REST : now;    // back home, it turns straight away
    const free = view === "galaxy" && selected < 0 && !flight && !reduced() && now - touched >= REST;
    spin = free ? Math.min(1, spin + passed / 2) : 0;       // two seconds to get going
    // Moving the mouse doesn't stop it; a mouse left resting stops naming the dot it was on.
    if (free && hover >= 0 && now - pointed > 1500) { hover = -1; canvas.style.cursor = ""; }
    controls.autoRotate = spin > 0;
    controls.autoRotateSpeed = SPIN * spin;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (document.body.classList.contains("is-network")) return;   // hidden behind it
    if (flight) {
      const t = clamp01((now - flight.start) / flight.ms);
      const k = ease(t);
      controls.target.lerpVectors(flight.from.t, flight.to.t, k);
      camera.position.lerpVectors(flight.from.p, flight.to.p, k);
      if (t >= 1) flight = null;
      dirty = true;
    }
    if (view === "equation" && equation && !equation.done) {
      pose(reduced() ? 1e9 : now - equation.start);
      dirty = true;
    }
    if (travelling(now)) travel(now);
    const passed = Math.min(0.1, (now - last) / 1000);      // seconds, so fast screens don't turn faster
    last = now;
    turn(now, passed);
    if (controls.update(passed)) dirty = true;
    chooseNames(now);
    if (!dirty) return;
    dirty = false;
    renderer.render(scene, camera);
    labels();
  }
  controls.addEventListener("change", touch);
  controls.addEventListener("start", () => { holding = true; flight = null; });
  controls.addEventListener("end", () => { holding = false; });

  function resize(next = insets) {
    insets = next;
    w = canvas.clientWidth || 1;
    h = canvas.clientHeight || 1;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Shift the picture so its middle is the middle of the uncovered part.
    camera.setViewOffset(w, h, -insets.left / 2, (insets.bottom - insets.top) / 2, w, h);
    camera.updateProjectionMatrix();
    uniforms.uScale.value = (h * dpr) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    uniforms.uMin.value = 2.4 * dpr;
    stage();
    lookAgain();
  }

  // ---- Tapping
  /** The film whose name is at or close to this spot: names come before dots, however near. */
  function pickName(x, y, reach) {
    let best = -1, near = reach;
    for (const { film, box: [l, t, r, b] } of names) {
      const d = Math.hypot(Math.max(l - x, 0, x - r), Math.max(t - y, 0, y - b));
      if (d < near) { near = d; best = film; }
    }
    return best;
  }
  function pick(x, y, reach) {
    let best = -1, score = Infinity;
    for (let i = 0; i < count; i++) {
      if (view === "galaxy" && selected < 0 && !shows(i)) continue;
      const s = screen(at(i, v3));
      if (!s.seen) continue;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d > reach) continue;
      // Close to the finger first, then nearer the viewer; lit films win ties.
      const rank = d + s.z * 40 - (selected >= 0 && lit[i] ? 12 : 0);
      if (rank < score) { score = rank; best = i; }
    }
    return best;
  }
  function pickMaths(x, y, reach) {
    let best = -1, near = reach;
    equation?.films.forEach((f, i) => {
      const s = screen(f.position);
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < near) { near = d; best = equation.top[i].film; }
    });
    return best;
  }
  let down = null;
  let fingers = 0;
  canvas.addEventListener("pointerdown", (e) => { fingers++; down = fingers === 1 ? { x: e.offsetX, y: e.offsetY, t: e.timeStamp } : null; });
  canvas.addEventListener("pointercancel", () => { fingers = Math.max(0, fingers - 1); down = null; });
  canvas.addEventListener("pointerup", (e) => {
    fingers = Math.max(0, fingers - 1);
    if (!down || Math.hypot(e.offsetX - down.x, e.offsetY - down.y) > 8 || e.timeStamp - down.t > 500) return;
    down = null;
    const reach = e.pointerType === "mouse" ? 14 : 26;
    const named = pickName(e.offsetX, e.offsetY, e.pointerType === "mouse" ? 12 : 20);
    const film = named >= 0 ? named : drawing() === "galaxy" ? pick(e.offsetX, e.offsetY, reach) : pickMaths(e.offsetX, e.offsetY, reach);
    onPick(film);
  });
  // A tap acts at once and can bring the panel up under the finger, so stop the click that would follow it.
  canvas.addEventListener("touchend", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  canvas.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || e.buttons || drawing() !== "galaxy") return;
    if (e.offsetX === mouseX && e.offsetY === mouseY) return;       // sent by the browser when names change, not by a hand
    mouseX = e.offsetX;
    mouseY = e.offsetY;
    pointed = performance.now();
    const by = pickName(mouseX, mouseY, 12);
    const next = by >= 0 ? by : pick(mouseX, mouseY, 10);
    canvas.style.cursor = next >= 0 ? "pointer" : "";
    if (next !== hover) { hover = next; touch(); }
  });
  canvas.addEventListener("pointerleave", () => { if (hover >= 0) { hover = -1; touch(); } });
  canvas.addEventListener("keydown", (e) => {
    const turn = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const zoom = { "+": 0.85, "=": 0.85, "-": 1.18 }[e.key];
    if (!turn && !zoom) return;
    e.preventDefault();
    flight = null;
    touched = performance.now();
    const off = camera.position.clone().sub(controls.target);
    if (zoom) off.multiplyScalar(zoom).clampLength(controls.minDistance, controls.maxDistance);
    else {
      const r = off.length();
      const theta = Math.atan2(off.x, off.z) + turn[0] * 0.12;
      const phi = Math.min(Math.PI - 0.1, Math.max(0.1, Math.acos(off.y / r) + turn[1] * 0.1));
      off.set(r * Math.sin(phi) * Math.sin(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.cos(theta));
    }
    camera.position.copy(controls.target).add(off);
    touch();
  });

  resize();
  requestAnimationFrame(frame);

  return {
    resize,
    home,
    /** Before the first frame: stand far enough back to see everything. */
    settle() {
      controls.target.copy(heart);
      camera.position.set(0.23, 0.27, 0.93).normalize().multiplyScalar(standBack(spread)).add(heart);
      touch();
    },
    select(film, neighbours = []) {
      selected = film;
      near = neighbours;
      relight();
      if (film >= 0 && view === "galaxy") fly(at(film), 34);
    },
    /** The daily film: light up the guesses, and the answer when it's known. */
    guesses(films, answer) {
      const out = answer >= 0 && found !== answer;
      marks = films;
      found = answer;
      relight();
      if (view === "play" && out) fly(at(answer), 90);
    },
    journey: setTrip,
    taste: setTaste,
    time(y) { year = y; lookAgain(); relight(); },
    spotlight(k) { kind = k; lookAgain(); relight(); },
    setEquation,
    show(next) {
      if (view === next) return;
      view = next;
      hover = -1;
      nameAfresh();
      relight();
      stage();
      if (drawing() === "equation") { equation.start = performance.now(); equation.done = false; frameEquation(); }
      else if (next === "equation") home();
      else if (next === "journey") frameTrip();
      else if (next === "taste") frameTaste();
      else if (next === "galaxy" && selected >= 0) fly(at(selected), 34);
      else home();
      touch();
    },
    reframe() { if (drawing() === "equation") frameEquation(); else if (view === "journey") frameTrip(); else if (view === "taste") frameTaste(); else if (view !== "galaxy" || selected < 0) home(); },
    setReduced() { controls.enableDamping = !reduced(); touch(); },
  };
}
