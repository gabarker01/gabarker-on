import { load, loadWords, KINDS } from "./data.js";
import { nearest, solve } from "./maths.js";
import { createFinder } from "./finder.js";
import { createNetwork, PARTS } from "./network.js";
import { explain } from "./explain.js";

const $ = (id) => document.getElementById(id);
const still = window.matchMedia("(prefers-reduced-motion: reduce)");
const wide = window.matchMedia("(min-width: 800px)");
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

let data;
let scene = null;
let view = "galaxy";
let terms = [];
let sign = 1;
let finders = {};
let opened = -1;          // the film last looked at, which the network starts with
let net = null, words = null;

// ---- Pieces shared by both views
const termText = (t) => (t.film !== undefined ? data.titles[t.film] : data.groups.find((g) => g.key === t.group).label);

/** `like`: a film to compare with, to say what each match shares with it. */
function matchList(root, matches, like = -1) {
  root.replaceChildren(...matches.map(({ film, score }) => {
    const both = (list, names) => (like < 0 || !list ? [] : list[film].filter((t) => list[like].includes(t)).map((t) => names[t]));
    const shared = [...both(data.said, data.tags).slice(0, 3), ...both(data.people, data.facts).slice(0, 2), ...both(data.places, data.facts).slice(0, 1)];
    const b = el("button", { type: "button" },
      el("span", { className: "m-name" }, data.titles[film], " ", el("small", {}, String(data.years[film] || "")),
        shared.length ? el("span", { className: "m-shared" }, shared.join(", ")) : ""),
      el("span", { className: "m-score" }, score.toFixed(2)));
    b.style.setProperty("--score", Math.max(0, score).toFixed(3));
    b.style.setProperty("--kind", KINDS[data.kinds[film]].color);
    b.addEventListener("click", () => openFilm(film));
    return el("li", {}, b);
  }));
}

// ---- Galaxy
function fact(id, label, text) {
  $(id).hidden = !text;
  $(id).replaceChildren(el("b", {}, label), " ", text);
}
function openFilm(film) {
  if (film < 0) return closeFilm();
  show("galaxy");
  opened = film;
  const d = data.dim;
  const near = nearest(data.vecs, d, data.vecs.subarray(film * d, film * d + d), new Set([film]), 10);
  $("film-title").textContent = data.titles[film];
  $("film-meta").textContent = [data.years[film] || "", data.genresOf(film).join(", ")].filter(Boolean).join(". ");
  fact("film-said", "Tags", data.said[film].map((t) => data.tags[t]).join(", "));
  const names = (list) => (list?.[film] ?? []).slice(0, 3).map((t) => data.facts[t]).join(", ");
  fact("film-place", "Set in", names(data.places));
  fact("film-period", "When", names(data.periods));
  fact("film-people", "Characters", names(data.people));
  matchList($("film-near"), near, film);
  $("film-plus").onclick = () => addTerm({ sign: 1, film });
  $("film-minus").onclick = () => addTerm({ sign: -1, film });
  $("film").hidden = false;
  $("key").hidden = true;
  $("panel-body").scrollTop = 0;
  expand(true);
  measure();
  scene?.select(film, near);
}
function closeFilm() {
  if ($("film").hidden) return;
  $("film").hidden = true;
  $("key").hidden = false;
  measure();
  scene?.select(-1);
  scene?.home();
}
function buildKey() {
  const counts = KINDS.map((_, i) => data.kinds.filter((k) => k === i).length);
  let on = -1;
  $("key-list").replaceChildren(...KINDS.map((k, i) => {
    const b = el("button", { type: "button" }, k.label);
    b.hidden = !counts[i];
    b.style.setProperty("--kind", k.color);
    b.setAttribute("aria-pressed", "false");
    b.addEventListener("click", () => {
      on = on === i ? -1 : i;
      [...$("key-list").children].forEach((c, j) => c.setAttribute("aria-pressed", String(j === on)));
      scene?.spotlight(on);
    });
    return b;
  }));
}

// ---- Equation
const signs = [...document.querySelectorAll("[data-sign]")];
function setSign(next) {
  sign = next;
  signs.forEach((s) => { const on = Number(s.dataset.sign) === sign; s.setAttribute("aria-checked", String(on)); s.tabIndex = on ? 0 : -1; });
  if (finders.term && terms.length) finders.term.input.placeholder = sign > 0 ? "Add a film or group" : "Take away a film or group";
}
function addTerm(term) {
  // The same film or group twice cancels or replaces, rather than stacking up.
  terms = terms.filter((t) => !(t.film === term.film && t.group === term.group));
  terms.push(term);
  show("equation");
  renderEquation();
}
function renderEquation() {
  $("terms").replaceChildren(...terms.map((t, i) => {
    const text = termText(t);
    const flip = el("button", { type: "button", className: "t-sign" }, t.sign > 0 ? "+" : "−");
    flip.setAttribute("aria-label", `${t.sign > 0 ? "Adding" : "Subtracting"} ${text}. Switch to ${t.sign > 0 ? "subtracting" : "adding"} it`);
    flip.addEventListener("click", () => { terms[i] = { ...t, sign: -t.sign }; renderEquation(); $("terms").children[i]?.querySelector(".t-sign").focus(); });
    const drop = el("button", { type: "button", className: "t-drop" }, "×");
    drop.setAttribute("aria-label", `Remove ${text}`);
    drop.addEventListener("click", () => { terms.splice(i, 1); renderEquation(); if (!matchMedia("(pointer: coarse)").matches) finders.term.input.focus({ preventScroll: true }); });
    return el("li", { className: t.sign > 0 ? "plus" : "minus" }, flip, el("span", {}, text), drop);
  }));
  const empty = !terms.length;
  $("eq-intro").hidden = !empty;
  $("ideas").hidden = !empty;
  $("sign").hidden = empty;
  $("clear").hidden = empty;
  if (empty) setSign(1);
  finders.term.input.placeholder = empty ? "Choose a film" : sign > 0 ? "Add a film or group" : "Take away a film or group";

  const solved = terms.length ? solve(terms, data.vecs, data.dim, data.groups) : null;
  const works = solved && solved.top.length > 0;
  $("answer-title").textContent = works ? (terms.length > 1 ? "Equals" : "Closest so far") : "";
  matchList($("answer-list"), works ? solved.top : []);
  measure();
  const kept = scene ? scene.setEquation(works ? solved : null, terms.map((t) => ({ sign: t.sign, text: termText(t) }))) : 0;
  $("answer-note").textContent = empty ? "" : !works ? "Those cancel out exactly, so there's no answer to point at. Add something else."
    : kept ? `The 3D view keeps ${Math.round(kept * 100)}% of this sum's shape. The scores use all ${data.dim} dimensions.` : "";
}
function buildPresets() {
  $("presets").replaceChildren(...data.presets.map((p) => {
    const sum = el("span", { className: "p-sum" }, ...p.terms.flatMap((t, i) => [
      i || t.sign < 0 ? el("b", { className: t.sign > 0 ? "plus" : "minus" }, t.sign > 0 ? " + " : " − ") : "", termText(t)]));
    const b = el("button", { type: "button" }, sum);
    b.addEventListener("click", () => {
      terms = p.terms.map((t) => ({ ...t }));
      $("panel-body").scrollTo({ top: 0, behavior: still.matches ? "auto" : "smooth" });
      renderEquation();
    });
    return b;
  }));
}

// ---- Network
const FIRST = "Jurassic Park";
async function openNetwork() {
  if (!net) {
    $("net-about").replaceChildren(el("p", { className: "status" }, "Loading the network…"));
    try {
      words ??= await loadWords();
    } catch (e) {
      console.warn(e);
      $("net-about").replaceChildren(el("p", { className: "status" }, "The network didn't load. Check your connection. ", el("button", { type: "button", className: "quiet", onclick: openNetwork }, "Try again")));
      return;
    }
    if (net) return;       // the tab was opened twice while it loaded
    net = createNetwork({ canvas: $("net"), data, words, reduced: () => still.matches, onPick: (x) => { expand(true); lookAt(x); } });
    $("net-parts").replaceChildren(...PARTS.map((name, part) => el("button", { type: "button", onclick: () => lookAt({ part }) }, name)));
    document.fonts?.ready.then(() => net.redraw());
  }
  runFilm(opened >= 0 ? opened : Math.max(0, data.titles.indexOf(FIRST)));
}
function runFilm(film) {
  if (net.now().film !== film) { opened = film; net.setFilm(film); }
  net.show(view === "network");
  lookAt({ part: -1 });
}
function lookAt(chosen) {
  net.choose(chosen);
  [...$("net-parts").children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === chosen.part)));
  const about = explain(chosen, { data, words, now: net.now() });
  $("net-about").replaceChildren(
    el("h2", {}, about.title), el("p", {}, about.text[0]),
    ...about.lists.flatMap((l) => [el("h3", {}, l.title), el("ul", { className: "values" }, ...l.rows.map((r) => {
      const tap = r.go ? () => lookAt(r.go) : r.film !== undefined ? () => runFilm(r.film) : null;
      const row = el(tap ? "button" : "div", tap ? { type: "button", onclick: tap } : {},
        el("span", { className: "v-name" }, r.name, r.note ? el("span", { className: "v-note" }, r.note) : ""), el("span", { className: "v-value" }, r.value));
      if (r.total) row.className = "total";
      row.style.setProperty("--score", (r.size ?? 0).toFixed(3));
      row.style.setProperty("--kind", r.color ?? "none");
      return el("li", {}, row);
    }))]),
    ...about.text.slice(1).map((t) => el("p", { className: "more" }, t)),
    about.note ? el("p", { className: "note" }, about.note) : "");
  $("panel-body").scrollTop = 0;
  measure();
}

// ---- Panel, tabs and layout
const VIEWS = ["galaxy", "equation", "network"];
function show(next) {
  if (view === next) return;
  view = next;
  for (const v of VIEWS) {
    $(`tab-${v}`).setAttribute("aria-selected", String(v === next));
    $(`tab-${v}`).tabIndex = v === next ? 0 : -1;
    $(`view-${v}`).hidden = v !== next;
  }
  $("panel-body").scrollTop = 0;
  expand(true);
  const inside = next === "network";
  document.body.classList.toggle("is-network", inside);
  $("net").hidden = !inside;
  $("home").hidden = !scene && !inside;
  net?.show(inside);
  measure();
  if (next === "equation") renderEquation();
  if (inside) openNetwork();
  else scene?.show(next);
}
function expand(open) {
  $("panel").classList.toggle("is-shut", !open);
  $("grip").setAttribute("aria-expanded", String(open));
}
/** Tell the scene which part of the screen the panel leaves clear. */
function measure() {
  const box = $("panel").getBoundingClientRect();
  const top = document.querySelector(".bar").offsetHeight;
  document.documentElement.style.setProperty("--sheet", `${Math.round(Math.max(0, window.innerHeight - box.top))}px`);
  const clear = wide.matches ? { left: box.right, top, bottom: 0 } : { left: 0, top, bottom: Math.max(0, window.innerHeight - box.top) };
  if (view === "network") net?.resize(clear);
  else scene?.resize(clear);
}

function wire() {
  for (const v of VIEWS) {
    $(`tab-${v}`).addEventListener("click", () => show(v));
    $(`tab-${v}`).addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const other = VIEWS[(VIEWS.indexOf(v) + (e.key === "ArrowRight" ? 1 : VIEWS.length - 1)) % VIEWS.length];
      show(other);
      $(`tab-${other}`).focus();
    });
  }
  $("film-close").addEventListener("click", closeFilm);
  // Back to the whole galaxy, or to the whole sum if one is showing.
  $("home").addEventListener("click", () => { if (view === "network") { net?.reset(); if (net) lookAt({ part: -1 }); return; } if (view === "galaxy") closeFilm(); scene?.reframe(); });
  $("grip").addEventListener("click", () => { expand($("panel").classList.contains("is-shut")); measure(); scene?.reframe(); });
  signs.forEach((b, i) => {
    b.addEventListener("click", () => { setSign(Number(b.dataset.sign)); finders.term.focus(); });
    b.addEventListener("keydown", (e) => { if (e.key.startsWith("Arrow")) { e.preventDefault(); setSign(Number(signs[1 - i].dataset.sign)); signs[1 - i].focus(); } });
  });
  $("clear").addEventListener("click", () => { terms = []; renderEquation(); $("panel-body").scrollTop = 0; });
  finders = {
    film: createFinder({ root: $("find-film"), label: "Find a film", placeholder: "Find a film", data, onPick: (x) => openFilm(x.film) }),
    term: createFinder({ root: $("find-term"), label: "Film or group to add or subtract", placeholder: "Film or group", data, groups: true, onPick: (x) => addTerm({ sign, ...x }) }),
    net: createFinder({ root: $("find-net"), label: "Put in another film", placeholder: "Put in another film", data, onPick: (x) => { opened = x.film; if (net) runFilm(x.film); } }),
  };
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName) && !$("how").open) {
      e.preventDefault();
      expand(true);
      finders[{ galaxy: "film", equation: "term", network: "net" }[view]].focus();
    } else if (e.key === "Escape" && view === "galaxy" && !$("how").open && document.activeElement?.tagName !== "INPUT") closeFilm();
  });
  let queued = 0;
  const onResize = () => { cancelAnimationFrame(queued); queued = requestAnimationFrame(measure); };
  window.addEventListener("resize", onResize);
  // On a phone the panel fills the space above the keyboard while you search, so
  // the box and its results are never behind it and iOS has no need to move the page.
  let leaving = 0;
  $("panel").addEventListener("focusin", (e) => {
    if (e.target.tagName !== "INPUT") return;
    clearTimeout(leaving);
    document.body.classList.add("is-searching");
    $("panel-body").scrollTop = 0;
  });
  $("panel").addEventListener("focusout", (e) => {
    if (e.target.tagName !== "INPUT") return;
    // Wait for a tap that caused this to land before anything moves.
    leaving = setTimeout(() => { document.body.classList.remove("is-searching"); window.scrollTo(0, 0); measure(); }, 120);
  });
  const keyboard = () => {
    const vv = window.visualViewport;
    const covered = vv.scale > 1.01 ? 0 : Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
    document.documentElement.style.setProperty("--keyboard", `${Math.round(covered)}px`);
    onResize();
  };
  window.visualViewport?.addEventListener("resize", keyboard);
  window.visualViewport?.addEventListener("scroll", keyboard);
  // Safari ignores the usual ways of stopping a pinch from zooming the whole page.
  document.addEventListener("gesturestart", (e) => e.preventDefault());
  still.addEventListener("change", () => { scene?.setReduced(); net?.redraw(); });
}
$("how-open").addEventListener("click", () => $("how").showModal());
$("how").addEventListener("click", (e) => { if (e.target === $("how")) $("how").close(); });

async function start() {
  try {
    data = await load();
  } catch (e) {
    console.warn(e);
    $("status").replaceChildren("The film data didn't load. Check your connection. ", el("button", { type: "button", className: "quiet", onclick: () => location.reload() }, "Try again"));
    return;
  }
  $("status").hidden = true;
  $("view-galaxy").hidden = false;
  buildKey();
  buildPresets();
  wire();
  try {
    const gl = await import("./scene.js");
    if (!gl.hasWebGL()) throw new Error("WebGL isn't available");
    scene = gl.createScene({ canvas: $("sky"), labelRoot: $("labels"), data, reduced: () => still.matches, onPick: (film) => {
      if (view === "equation" && !terms.length) { if (film >= 0) addTerm({ sign: 1, film }); }     // the galaxy is showing: start a sum with it
      else if (view === "galaxy" || film >= 0) openFilm(film);
    } });
    measure();
    scene.settle();
    $("home").hidden = false;
  } catch (e) {
    console.info("FilmEmbed is running without the 3D view:", e.message);
    scene = null;
    $("no-gl").hidden = false;
    $("sky").hidden = true;
    document.body.classList.add("is-flat");
  }
}
start();
