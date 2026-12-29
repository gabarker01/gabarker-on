// The network, left to right: the film, its 100 numbers, the weights, a score for
// every word, and the best guesses. Everything drawn is worked out from the real
// numbers; only a sample of the films, words and wires fits on screen.
// Plain 2D canvas, so it also works where the 3D view doesn't.
import { KINDS } from "./data.js";
import { guess, wordSum } from "./maths.js";

const PLUS = "255,90,77", MINUS = "63,216,196", WHITE = "255,255,255", SOFT = "169,191,212";
const ROWS = 20, DEEP = 5, TALL = 3;
// How far along each layer sits: the weights get the most room.
const PLACE = [0, 0.85, 2.3, 3];
const YAW = 0.5, PITCH = -0.2;
export const PARTS = ["Film", "Numbers", "Weights", "Scores", "Guesses"];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const tone = (x) => (x < 0 ? MINUS : PLUS);
const slot = (i) => ({ y: (0.5 - (Math.floor(i / DEEP) + 0.5) / ROWS) * TALL, z: ((i % DEEP) - (DEEP - 1) / 2) * 0.24 });

export function createNetwork({ canvas, data, words, reduced, onPick }) {
  const ctx = canvas.getContext("2d");
  const { dim, vecs } = data;
  const shown = words.shown;
  let open = false, began = 0, queued = 0;
  let w = 1, h = 1, insets = { left: 0, top: 0, bottom: 0 };
  let yaw = YAW, pitch = PITCH;
  let nodes = [[], [], [], []], wires = [], chosen = { part: -1 };
  let now = { film: -1 };
  let fitted = {};
  let at = () => ({ x: 0, y: 0, s: 1 });

  /** Run a film through and lay out what to draw. */
  function setFilm(film) {
    const g = guess(vecs, dim, film, words);
    const top = g.order.slice(0, shown);
    const sums = top.map((k) => wordSum(vecs, dim, film, words, k));
    now = { film, ...g, top, sums };
    const seat = film < 100 ? film : 52;
    nodes = [
      Array.from({ length: 100 }, (_, i) => ({ ...slot(i), film: i === seat ? film : i, on: i === seat })),
      Array.from({ length: dim }, (_, d) => ({ ...slot(d), d, v: vecs[film * dim + d] })),
      [], [],
    ];
    const most = Math.max(...nodes[1].map((n) => Math.abs(n.v)));
    nodes[1].forEach((n) => { n.size = Math.abs(n.v) / most; });
    // The best guesses sit in the middle of the layer, with a spread of the rest around them.
    const seats = new Map(top.map((k, i) => [(1 + Math.round((i * (ROWS - 3)) / (shown - 1))) * DEEP + 2, i]));
    const others = 100 - shown;
    for (let i = 0, r = 0; i < 100; i++) {
      const rank = seats.has(i) ? seats.get(i) : shown + Math.floor((r++ / others) * (g.order.length - shown));
      const k = g.order[rank];
      nodes[2].push({ ...slot(i), k, rank, size: clamp((g.scores[k] - g.scores[top[0]]) / 9 + 1, 0.05, 1) });
    }
    nodes[3] = top.map((k, i) => ({ y: TALL * (0.46 - (0.74 * i) / (shown - 1)), z: 0, k, rank: i, size: 1 }));
    wire();
    began = performance.now();
    draw();
  }

  /** Which wires to show: the strongest into each guess, or all of the chosen node's. */
  function wire() {
    wires = [];
    const seat = nodes[0].find((n) => n.on);
    for (const n of nodes[1]) wires.push({ l: 0, a: seat, b: n, v: n.v, size: n.size, hot: chosen.d === undefined || chosen.d === n.d });
    const big = Math.max(...now.sums.flatMap((s) => [...s.parts].map(Math.abs)));
    now.top.forEach((k, i) => {
      const { parts } = now.sums[i];
      const target = nodes[2].find((n) => n.k === k);
      const order = [...parts.keys()].sort((a, b) => Math.abs(parts[b]) - Math.abs(parts[a]));
      const mine = chosen.k === k;
      const list = chosen.d !== undefined ? [chosen.d] : order.slice(0, mine ? 40 : 12);
      for (const d of list) wires.push({ l: 1, a: nodes[1][d], b: target, v: parts[d], size: Math.abs(parts[d]) / big, hot: chosen.k === undefined || mine });
      wires.push({ l: 2, a: target, b: nodes[3][i], v: 0, size: now.chances[k] / now.chances[now.top[0]], hot: chosen.k === undefined || mine });
    });
    // A word from further down the list has wires too, once it's chosen.
    if (chosen.k !== undefined && !now.top.includes(chosen.k)) {
      const target = nodes[2].find((n) => n.k === chosen.k);
      const { parts } = wordSum(vecs, dim, now.film, words, chosen.k);
      if (target) [...parts.keys()].sort((a, b) => Math.abs(parts[b]) - Math.abs(parts[a])).slice(0, 40)
        .forEach((d) => wires.push({ l: 1, a: nodes[1][d], b: target, v: parts[d], size: Math.min(1, Math.abs(parts[d]) / big), hot: true }));
    }
    wires.forEach((x, i) => { x.phase = (i * 0.618) % 1; });
  }

  // ---- Where things are on screen
  function lens(time) {
    const narrow = w - insets.left < 600;
    const left = insets.left + (narrow ? 16 : 50), right = w - (narrow ? 116 : 220);
    const top = insets.top + (narrow ? 6 : 40), bottom = h - insets.bottom - (narrow ? 34 : 80);
    const sway = reduced() ? 0 : Math.sin(time / 2600) * 0.05;
    const unit = Math.max(20, (bottom - top) / (TALL * 1.13));
    const my = (top + bottom) / 2;
    const make = (gap, turn, tilt, mx) => {
      const cy = Math.cos(turn), sy = Math.sin(turn), cp = Math.cos(tilt), sp = Math.sin(tilt);
      return (layer, n) => {
        const x = (PLACE[layer] - PLACE[3] / 2) * gap;
        const x1 = x * cy + n.z * sy, z1 = n.z * cy - x * sy;
        const y1 = n.y * cp - z1 * sp, z2 = z1 * cp + n.y * sp;
        const s = 14 / (14 - z2);
        return { x: mx + x1 * unit * s, y: my - y1 * unit * s, unit };
      };
    };
    // Space the layers so that, seen straight on, they just fill the clear part.
    const key = [left, right, unit].join();
    if (fitted.key !== key) {
      const ends = (gap) => {
        const p = make(gap, YAW, PITCH, 0);
        return [Math.min(...[-TALL / 2, TALL / 2].map((y) => p(0, { y, z: -0.48 }).x)), p(3, { y: 0, z: 0 }).x];
      };
      let lo = 0.1, hi = 6;
      for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2, [a, b] = ends(m); if (b - a > right - left) hi = m; else lo = m; }
      fitted = { key, gap: lo, mx: left - ends(lo)[0] };
    }
    return make(fitted.gap, yaw + sway, pitch, fitted.mx);
  }

  // ---- Drawing
  function dot(p, r, rgb, alpha, glow) {
    if (glow) {
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.4);
      g.addColorStop(0, `rgba(${rgb},${0.55 * alpha})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(p.x - r * 3.4, p.y - r * 3.4, r * 6.8, r * 6.8);
    }
    ctx.fillStyle = `rgba(${rgb},${alpha})`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, 7);
    ctx.fill();
  }
  const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",");
  const kindRgb = KINDS.map((k) => rgbOf(k.color));

  function draw(time = performance.now()) {
    if (!open || now.film < 0) return;
    const calm = reduced();
    // One sweep from left to right each time a film goes in.
    const t = calm ? 9 : (time - began) / 420;
    const lit = (step) => clamp(t - step, 0, 1);
    at = lens(calm ? 0 : time);
    ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const { part } = chosen;
    const focus = (p) => (part < 0 || part === p || (part === 2 && (p === 1 || p === 3)) || (chosen.k !== undefined && p > 0) || (chosen.d !== undefined && p < 4) ? 1 : 0.3);
    const base = clamp(at(0, { y: 0, z: 0 }).unit / 24, 2.4, 6);

    ctx.globalCompositeOperation = "lighter";
    for (const x of wires) {
      const grown = lit([0.3, 1.5, 2.7][x.l]);
      if (!grown) continue;
      const a = at(x.l, x.a), b = at(x.l + 1, x.b);
      const e = { x: a.x + (b.x - a.x) * grown, y: a.y + (b.y - a.y) * grown };
      const f = (x.l === 1 ? focus(2) : x.l ? focus(4) : focus(1)) * (x.hot ? 1 : 0.12);
      const rgb = x.l === 2 ? WHITE : tone(x.v);
      ctx.strokeStyle = `rgba(${rgb},${(x.l === 0 ? 0.06 + 0.22 * x.size : 0.1 + 0.6 * x.size) * f})`;
      ctx.lineWidth = x.l === 0 ? 0.8 : 0.7 + 2.2 * x.size;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(e.x, e.y);
      ctx.stroke();
      if (!calm && grown === 1 && f > 0.3 && (x.l || x.size > 0.45)) {
        const k = (time / 1900 + x.phase) % 1;
        dot({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }, 1 + 1.5 * x.size, rgb, 0.85 * Math.sin(k * Math.PI) * f);
      }
    }
    ctx.globalCompositeOperation = "source-over";

    for (const n of nodes[0]) dot(at(0, n), base * (n.on ? 1.7 : 0.62), n.on ? WHITE : kindRgb[data.kinds[n.film]], (n.on ? 1 : 0.38) * focus(0), n.on);
    for (const n of nodes[1]) {
      const on = lit(1.1), mine = chosen.d === n.d;
      dot(at(1, n), base * (0.45 + 0.85 * n.size * on) * (mine ? 1.5 : 1), on ? tone(n.v) : SOFT, (0.22 + 0.78 * n.size * on) * (chosen.d === undefined || mine ? focus(1) : 0.35), n.size * on > 0.45 || mine);
      if (mine) ring(at(1, n), base * 2.4);
    }
    for (const n of nodes[2]) {
      const on = lit(2.3), mine = chosen.k === n.k;
      dot(at(2, n), base * (0.45 + 0.85 * n.size * on) * (mine ? 1.3 : 1), WHITE, (0.16 + 0.84 * n.size ** 2 * on) * (chosen.k === undefined || mine ? focus(3) : 0.4), n.rank < shown && on > 0);
      if (mine) ring(at(2, n), base * 2.4);
    }
    text(lit(3.4), focus, base);
  }
  function ring(p, r) {
    ctx.strokeStyle = `rgb(${WHITE})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, 7);
    ctx.stroke();
  }
  function text(on, focus, base) {
    const narrow = w - insets.left < 600;
    const size = narrow ? 18 : 25;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    for (const n of nodes[3]) {
      const p = at(3, n), mine = chosen.k === n.k;
      const alpha = on * (chosen.k === undefined || mine ? focus(4) : 0.4);
      dot(p, base * (0.5 + 0.8 * Math.sqrt(now.chances[n.k] / now.chances[now.top[0]])), WHITE, alpha, true);
      const x = p.x + base + 8, room = w - x - 8;
      ctx.fillStyle = `rgba(${WHITE},${alpha})`;
      ctx.font = `${mine ? 750 : 600} ${size}px "Sofia Credits"`;
      ctx.fillText(words.words[n.k], x, p.y, room);
    }
    // Names of the parts, along the foot.
    const names = [0, 1, 1.5, 2, 3];
    ctx.textAlign = "center";
    const y = Math.min(h - insets.bottom - (narrow ? 14 : 40), Math.max(...nodes.slice(0, 3).flatMap((l, i) => [l[95], l[99]].map((n) => at(i, n).y))) + (narrow ? 20 : 34));
    const spots = names.map((l) => {
      const p = at(Math.floor(l), { y: -TALL / 2, z: 0 }).x;
      return l === 1.5 ? (p + at(2, { y: -TALL / 2, z: 0 }).x) / 2 : p;
    });
    // Turned far enough, there's no room to name the weights between their neighbours.
    const tight = spots[3] - spots[1] < (narrow ? 100 : 150);
    PARTS.forEach((name, i) => {
      if (i === 2 && tight) return;
      ctx.font = `${chosen.part === i ? 750 : 500} ${narrow ? 16 : 22}px "Sofia Credits"`;
      ctx.fillStyle = `rgb(${chosen.part === i ? WHITE : SOFT})`;
      ctx.fillText(name, Math.max(spots[i], insets.left + 24), y);
    });
  }

  function frame(time) {
    queued = 0;
    if (!open) return;
    draw(time);
    if (!reduced()) queued = requestAnimationFrame(frame);
  }
  const run = () => { if (open && !queued) queued = requestAnimationFrame(frame); };

  // ---- Turning and tapping
  let down = null;
  canvas.addEventListener("pointerdown", (e) => { if (!e.isPrimary) return; down = { x: e.clientX, y: e.clientY, yaw, pitch, far: false }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointermove", (e) => {
    if (!down || !e.isPrimary) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (Math.hypot(dx, dy) > 8) down.far = true;
    if (!down.far) return;
    yaw = clamp(down.yaw + dx * 0.006, 0.2, 0.8);
    pitch = clamp(down.pitch - dy * 0.005, -0.5, 0.3);
    run();
  });
  canvas.addEventListener("pointercancel", () => { down = null; });
  canvas.addEventListener("pointerup", (e) => {
    if (!down || !e.isPrimary) return;
    const tap = !down.far;
    down = null;
    if (tap) onPick(pick(e.clientX, e.clientY, e.pointerType === "mouse" ? 12 : 20));
  });
  // A tap acts at once and can bring the panel up under the finger, so stop the click that would follow it.
  canvas.addEventListener("touchend", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  /** What's under a tap: a node, the wires between two layers, or nothing. */
  function pick(x, y, reach) {
    let best = null, d = reach;
    nodes.forEach((layer, l) => layer.forEach((n) => {
      const p = at(l, n);
      // A guess can be tapped anywhere along its word.
      const far = l === 3 && x > p.x ? Math.abs(p.y - y) * 0.9 : Math.hypot(p.x - x, p.y - y);
      if (far < d) { d = far; best = { l, n }; }
    }));
    if (best) return [{ part: 0 }, { part: 1, d: best.n.d }, { part: 3, k: best.n.k }, { part: 4, k: best.n.k }][best.l];
    const xs = [0, 1, 2, 3].map((l) => at(l, { y: 0, z: 0 }).x);
    const lo = at(1, { y: TALL / 2, z: 0 }).y - 20, hi = at(1, { y: -TALL / 2, z: 0 }).y + 50;
    if (y < lo || y > hi) return { part: -1 };
    if (x > xs[1] && x < xs[2]) return { part: 2 };
    if (x > xs[2]) return { part: x < xs[3] ? 3 : 4 };
    return { part: x > xs[0] - 40 ? (x < (xs[0] + xs[1]) / 2 ? 0 : 1) : -1 };
  }

  return {
    setFilm,
    now: () => now,
    where: (l, i) => at(l, nodes[l][i]),
    choose(next) { chosen = next; wire(); run(); },
    resize(next = insets) {
      insets = next;
      w = canvas.clientWidth || 1;
      h = canvas.clientHeight || 1;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      run();
    },
    show(on) { open = on; if (on) { began = performance.now(); run(); } },
    reset() { yaw = YAW; pitch = PITCH; run(); },
    redraw: run,
  };
}
