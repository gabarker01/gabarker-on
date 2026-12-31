import { load, loadDetails, loadWords, KINDS } from "./data.js";
import { nearest } from "./maths.js";
import { mixer } from "./mix.js";
import { wikiLink } from "./wiki.js";
import { bestOf, reasons } from "./details.js";
import { createFinder } from "./finder.js";
import { createNetwork, PARTS } from "./network.js";
import { explain } from "./explain.js";
import { createPlay } from "./play.js";
import { journey } from "./journey.js";
import { MOODS } from "./moods.js";
import { dealer, surprises } from "./surprises.js";
import { MOST, loadLiked, saveLiked, tasteOf } from "./taste.js";
import { read, write } from "./links.js";

const $ = (id) => document.getElementById(id);
const still = window.matchMedia("(prefers-reduced-motion: reduce)");
const wide = window.matchMedia("(min-width: 800px)");
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

let data;
let scene = null;
let view = "galaxy";
let terms = [];
let moods = {}, mood = null, mix = null;    // {key: -100 to 100}, the one its slider shows, and what works out the answers
let sign = 1;
let finders = {};
let opened = -1;          // the film last looked at, which the network starts with
let net = null, words = null;
let details = null, small = null;      // the small things in each film, and how much they count in the mix (null: as usual)
let play = null;
let toTaste = false;       // whether the open film was reached from your taste
let liked = [], guest = null;      // films you like, and someone else's if you followed their link
let surprise = null, deal = null;      // the terms "Surprise me" last put in the mix
let trip = [];            // a journey: the films in order. One film means "to where?"
let heading = -1;         // where to, while the way there is being worked out

// ---- Pieces shared by both views
const termText = (t) => (t.film !== undefined ? data.titles[t.film] : t.mood ? MOODS.find((m) => m.key === t.mood).label : data.groups.find((g) => g.key === t.group).label);

/** What a film shares with some others, in a few words. */
function sharedBy(a, others) {
  if (details) return reasons(details, a, others);
  if (others.length > 1) return [];
  const b = others[0];
  const both = (list, names) => (list ? list[a].filter((t) => list[b].includes(t)).map((t) => names[t]) : []);
  return [...both(data.said, data.tags).slice(0, 3), ...both(data.people, data.facts).slice(0, 2), ...both(data.places, data.facts).slice(0, 1)];
}
/** `like`: films to compare with, to say what each match shares with them.
    A match can carry its own reason, as `why`. */
function matchList(root, matches, like = []) {
  root.replaceChildren(...matches.map(({ film, score, why }) => {
    const shared = why ? [why] : !like.length ? [] : sharedBy(film, like);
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
  $(id).replaceChildren(el("dt", {}, label), " ", el("dd", {}, text));
}
function matchesFor(film) {
  const d = data.dim, total = data.vecs.subarray(film * d, film * d + d), skip = new Set([film]);
  return details ? bestOf({ vecs: data.vecs, dim: d, details, total, parts: [{ sign: 1, films: [film] }], share: details.share, skip }) : nearest(data.vecs, d, total, skip, 10);
}
/** The details came after something was already on screen. */
let loading = null;
/** Fetch the small details, once. Everything still works without them. */
function detailsReady() {
  return loading ??= loadDetails().then((d) => { details = d; detailsHere(); }, (e) => console.info("FilmNet is matching without the small details:", e.message));
}
function detailsHere() {
  if (view === "equation") return renderEquation(true);
  if (view === "journey") return renderTrip();
  if (view !== "galaxy" || opened < 0) return;
  const near = matchesFor(opened);
  matchList($("film-near"), near, [opened]);
  scene?.select(opened, near);
}
/** The first three films most like this one, or all ten. */
function showAll(on) {
  $("film-near").classList.toggle("is-short", !on);
  $("film-all").setAttribute("aria-expanded", String(on));
  $("film-all").textContent = on ? "Show fewer" : "Show all 10";
}
function openFilm(film) {
  if (film < 0) return closeFilm();
  if (view !== "galaxy") toTaste = view === "taste";
  show("galaxy");
  pause();
  opened = film;
  const near = matchesFor(film);
  $("film-title").textContent = data.titles[film];
  $("film-meta").style.setProperty("--kind", KINDS[data.kinds[film]].color);      // its colour on the map
  $("film-meta").textContent = [data.years[film] || "", data.genresOf(film).join(", ")].filter(Boolean).map((x) => `${x}.`).join(" ");
  fact("film-said", "Tags", data.said[film].slice(0, 6).map((t) => data.tags[t]).join(", "));
  const names = (list) => (list?.[film] ?? []).slice(0, 3).map((t) => data.facts[t]).join(", ");
  fact("film-place", "Set in", names(data.places));
  fact("film-period", "When", names(data.periods));
  fact("film-people", "Characters", names(data.people));
  const wiki = wikiLink(data, film);
  $("film-wiki").href = wiki.href;
  $("film-wiki-say").textContent = wiki.found ? "Read about it on Wikipedia" : "Search for it on Wikipedia";
  matchList($("film-near"), near, [film]);
  showAll(false);
  $("film-plus").onclick = () => addTerm({ sign: 1, film });
  $("film-share").onclick = () => share(`${data.name(film)} on FilmNet`);
  $("film-inside").onclick = () => show("network");
  showLike(film);
  $("film-like").onclick = () => { like(film); showLike(film); };
  $("film-journey").onclick = () => { trip = [film]; show("journey"); };
  $("film-trip").hidden = !toTaste && !(trip.length > 1 && trip.includes(film));
  $("film-back").textContent = !toTaste ? "Back to the journey" : guest ? "Back to their taste" : "Back to your taste";
  $("film").hidden = false;
  idle();
  $("key").hidden = true;
  $("panel-body").scrollTop = 0;
  expand(true);
  measure();
  scene?.select(film, near);
  sync();
}
function closeFilm() {
  if ($("film").hidden) return;
  $("film").hidden = true;
  opened = -1;
  toTaste = false;
  idle();
  $("key").hidden = false;
  measure();
  scene?.select(-1);
  scene?.home();
  sync();
}
function buildKey() {
  const counts = KINDS.map((_, i) => data.kinds.filter((k) => k === i).length);
  const chips = KINDS.map((k, i) => {
    const b = el("button", { type: "button" }, k.label);
    b.hidden = !counts[i];
    b.style.setProperty("--kind", k.color);
    b.setAttribute("aria-pressed", "false");
    b.addEventListener("click", () => {
      kind = kind === i ? -1 : i;
      chips.forEach((c, j) => c.setAttribute("aria-pressed", String(j === kind)));
      scene?.spotlight(kind);
      if (year) setYear(year);
    });
    return b;
  });
  const time = el("button", { type: "button", id: "years-open" }, "Years");
  time.setAttribute("aria-expanded", "false");
  time.setAttribute("aria-controls", "years");
  time.addEventListener("click", () => setYear(year ? 0 : 1985));
  const you = el("button", { type: "button", id: "taste-open", onclick: () => { guest = null; if (view === "taste") renderTaste(); else show("taste"); } }, "Your taste");
  $("key-list").replaceChildren(you, time, ...chips);
}

// ---- Your taste
function showLike(film) {
  const on = liked.includes(film);
  $("film-like").setAttribute("aria-pressed", String(on));
  $("film-like").title = on ? "In your taste" : "I like this film";
}
/** Add a film to your taste, or take it out again. */
function like(film) {
  if (liked.includes(film)) liked = liked.filter((f) => f !== film);
  else if (liked.length >= MOST) { toast("That's full. Take one out first"); return; }
  else liked = [...liked, film];
  const kept = saveLiked(liked, data);
  if (view !== "taste") toast(!liked.includes(film) ? "Taken out of your taste" : kept ? "Added to your taste" : "Added, until you close the page");
}
function renderTaste() {
  const films = guest ?? liked, mine = !guest;
  const t = tasteOf(films, data);
  $("taste-title").textContent = mine ? "Your taste" : "A friend's taste";
  $("taste-say").textContent = !mine ? `These are the films they like${scene ? ", and where that puts them in the galaxy" : ""}.`
    : !films.length ? `Add a few films you like. You'll get ${scene ? "a place in the galaxy and " : ""}ideas for what to watch next.`
    : films.length < 3 ? "Good start. Three to five films work best." : `${scene ? "The dot is you, among the films most like yours. " : ""}Kept on this device only.`;
  $("liked").replaceChildren(...films.map((film) => {
    const li = el("li", { className: "plus" }, el("span", {}, data.titles[film]));
    if (mine) {
      const drop = el("button", { type: "button", className: "t-drop", onclick: () => { like(film); renderTaste(); } }, "×");
      drop.setAttribute("aria-label", `Remove ${data.titles[film]}`);
      li.append(drop);
    }
    return li;
  }));
  $("find-taste").hidden = !mine;
  $("taste-own").hidden = mine;
  $("taste-top").hidden = !t;
  $("taste-next").textContent = mine ? "You might like" : "They might like";
  $("taste-clear").hidden = $("taste-share").hidden = !mine;
  finders.taste.input.placeholder = films.length ? "Add another" : "Choose a film you like";
  matchList($("taste-list"), (t?.top ?? []).map((x) => {
    const shared = sharedBy(x.film, [x.like]).slice(0, 2);
    return { ...x, why: `Like ${data.titles[x.like]}${shared.length ? `: ${shared.join(", ")}` : ""}` };
  }));
  measure();
  scene?.taste(films, (t?.top ?? []).slice(0, 5).map((x) => x.film), t?.spot, mine ? "You" : "Them");
  sync();
}

// ---- Years: ten years of film at a time, by hand or on its own
const FROM = 1929, UNTIL = 2023;
let year = 0;              // the last year showing, or 0 for all time
let playing = 0;
let kind = -1;             // the one kind of film showing, if any
function setYear(next, settled = true) {
  const opening = !!next !== !!year;
  year = next && Math.min(UNTIL, Math.max(FROM, next));
  if (opening) {
    $("years").hidden = !year;
    $("years-open").setAttribute("aria-expanded", String(!!year));
    if (!year) pause();
    measure();
    scene?.reframe();
  }
  if (year) {
    const n = data.years.filter((y, i) => y <= year && y > year - 10 && (kind < 0 || data.kinds[i] === kind)).length;
    $("years-at").value = year;
    $("years-at").setAttribute("aria-valuetext", `${year - 9} to ${year}`);
    $("years-at").style.setProperty("--done", `${(100 * (year - FROM)) / (UNTIL - FROM)}%`);
    $("years-say").replaceChildren(`${year - 9} to ${year}`, el("small", {}, `${n.toLocaleString("en-GB")} ${n === 1 ? "film" : "films"}`));
  }
  scene?.time(year);
  if (settled) sync();
}
function pause() {
  if (!playing) return;
  clearInterval(playing);
  playing = 0;
  $("years").classList.remove("is-playing");
  $("years-play").setAttribute("aria-label", "Play through the years");
  sync();
}
function playYears() {
  if (playing) return pause();
  if (year >= UNTIL) setYear(FROM, false);
  $("years").classList.add("is-playing");
  $("years-play").setAttribute("aria-label", "Pause");
  // With motion turned down it steps by decade rather than sweeping.
  const step = still.matches ? 10 : 1;
  playing = setInterval(() => { setYear(year + step, false); if (year >= UNTIL) pause(); }, still.matches ? 1500 : 170);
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
  mood = null;
  show("equation");
  renderEquation();
}
function renderEquation(live = false) {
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
  const solved = mixed().length ? (mix ??= mixer(data))(terms, moods, details, small) : null;
  const parts = solved?.parts ?? [], empty = !parts.length;
  $("view-equation").classList.toggle("is-mixing", !empty);
  $("view-equation").classList.toggle("is-mood", !!mood);
  renderMoods();
  $("eq-intro").hidden = !empty;
  $("ideas").hidden = !empty;
  $("sign").hidden = !terms.length;
  $("clear").hidden = empty;
  $("mix-share").hidden = empty;
  $("another").hidden = empty || terms !== surprise;
  if (!terms.length) setSign(1);
  finders.term.input.placeholder = !terms.length ? "Choose a film" : sign > 0 ? "Add a film or group" : "Take away a film or group";

  const works = solved && solved.top.length > 0;
  $("answer-title").textContent = works ? (parts.length > 1 ? "Equals" : "Closest so far") : "";
  matchList($("answer-list"), works ? solved.top : [], terms.filter((t) => t.sign > 0 && t.film !== undefined).map((t) => t.film));
  measure();
  const kept = scene ? scene.setEquation(works ? solved : null, parts.map((t) => ({ sign: t.sign, text: termText(t) })), live) : 0;
  $("answer-note").textContent = empty ? "" : !works && solved.length ? "No film here is all of those at once. Take one off." : !works ? "Those cancel out exactly, so there's no answer to point at. Add something else."
    : kept ? `The 3D view keeps ${Math.round(kept * 100)}% of this mix's shape. The scores use all ${data.dim} dimensions${details ? " and the details" : ""}.` : "";
  if (!live) sync();
}
/** Everything in the mix: films and groups, then moods. */
function mixed() {
  if (!Object.keys(moods).length) return terms;
  return [...terms, ...MOODS.filter((m) => moods[m.key]).map((m) => ({ sign: Math.sign(moods[m.key]), mood: m.key }))];
}
const SMALL = "details";        // not a mood, but it works the same way
function buildMoods() {
  const open = (key) => { mood = mood === key ? null : key; renderEquation(true); $("panel-body").scrollTop = 0; if (mood) $("mood-at").focus({ preventScroll: true }); };
  $("mood-list").replaceChildren(el("button", { type: "button", id: "moods-reset" }, "Reset sliders"), el("button", { type: "button", id: "small", onclick: () => open(SMALL) }, "Small details"), ...MOODS.map((m) => el("button", { type: "button", onclick: () => open(m.key) }, m.label)));
  $("mood-done").onclick = () => { const i = MOODS.findIndex((m) => m.key === mood); mood = null; renderEquation(true); $("mood-list").children[i + 2].focus({ preventScroll: true }); };
  /** Every slider can go back to where it started: 0, or the usual amount for small details. */
  $("mood-reset").onclick = () => {
    if (mood === SMALL) small = null; else delete moods[mood];
    renderEquation(true);
    scene?.reframe();
    sync();
    $("mood-at").focus({ preventScroll: true });
  };
  $("moods-reset").onclick = () => { moods = {}; small = null; mood = null; renderEquation(true); scene?.reframe(); sync(); };
  $("mood-at").oninput = (e) => {
    const v = Number(e.target.value);
    if (mood === SMALL) small = v / 100 === details.share ? null : v / 100;
    else if (v) moods[mood] = v; else delete moods[mood];
    renderEquation(true);
  };
  $("mood-at").onchange = () => { scene?.reframe(); renderEquation(true); sync(); };
}
function renderMoods() {
  MOODS.forEach((m, i) => {
    const b = $("mood-list").children[i + 2], v = moods[m.key] ?? 0;
    b.textContent = v ? `${m.label} ${v > 0 ? "+" : "−"}${Math.abs(v)}%` : m.label;
    b.className = v > 0 ? "more" : v < 0 ? "less" : "";
    b.setAttribute("aria-pressed", String(m.key === mood));
  });
  const much = Math.round((small ?? details?.share ?? 0) * 100), chip = $("small");
  chip.hidden = !details || !terms.length;
  chip.textContent = small === null ? "Small details" : `Small details ${much}%`;
  chip.className = small === null ? "" : "more";
  chip.setAttribute("aria-pressed", String(mood === SMALL));
  if (mood === SMALL && chip.hidden) mood = null;
  $("mood").hidden = !mood;
  $("mood-reset").hidden = mood === SMALL ? small === null : !moods[mood];
  $("moods-reset").hidden = !!mood || !terms.length || !(Object.keys(moods).length || small !== null);
  $("mood-ends").hidden = mood !== SMALL;
  $("mood-at").min = mood === SMALL ? 0 : -100;
  if (!mood) return;
  if (mood === SMALL) {
    const say = much === 0 ? "Overall feel only" : much === 100 ? "Small details only" : `${much}% small details`;
    $("mood-say").textContent = say;
    $("mood-at").value = much;
    $("mood-at").setAttribute("aria-label", "How much small details count");
    $("mood-at").setAttribute("aria-valuetext", say);
    $("mood-at").style.setProperty("--rail", `linear-gradient(90deg, var(--plus) ${much}%, #48698a ${much}%)`);
    return;
  }
  const v = moods[mood] ?? 0, name = MOODS.find((m) => m.key === mood).label.toLowerCase(), at = 50 + v / 2;
  const say = v ? `${Math.abs(v)}% ${v > 0 ? "more" : "less"} ${name}` : `Slide for more or less ${name}`;
  $("mood-say").textContent = say;
  const input = $("mood-at");
  input.value = v;
  input.setAttribute("aria-label", name);
  input.setAttribute("aria-valuetext", v ? say : "No change");
  input.style.setProperty("--rail", `linear-gradient(90deg, #48698a ${Math.min(50, at)}%, ${v > 0 ? "var(--plus)" : "var(--minus)"} ${Math.min(50, at)}%, ${v > 0 ? "var(--plus)" : "var(--minus)"} ${Math.max(50, at)}%, #48698a ${Math.max(50, at)}%)`);
}
/** The mix in words: "Emma + Mean Girls". */
const mixText = () => mixed().map((t, i) => `${t.sign > 0 ? (i ? " + " : "") : i ? " − " : "−"}${termText(t)}`).join("");
function buildPresets() {
  $("presets").replaceChildren(...data.presets.map((p) => {
    const sum = el("span", { className: "p-sum" }, ...p.terms.flatMap((t, i) => [
      i || t.sign < 0 ? el("b", { className: t.sign > 0 ? "plus" : "minus" }, t.sign > 0 ? " + " : " − ") : "", termText(t)]));
    const b = el("button", { type: "button" }, sum);
    b.addEventListener("click", () => startMix(p.terms));
    return b;
  }));
}
/** Start the mix again with these. */
function startMix(from, lucky = false) {
  terms = from.map((t) => ({ ...t }));
  surprise = lucky ? terms : null;
  moods = {};
  small = null;
  mood = null;
  $("panel-body").scrollTo({ top: 0, behavior: still.matches ? "auto" : "smooth" });
  renderEquation();
}
function surpriseMe() {
  deal ??= dealer(surprises(data));
  const from = $("another").hidden;
  startMix(deal().terms, true);
  if (from) $("another").focus({ preventScroll: true });     // the button pressed has gone
}

// ---- Journey
/** Work out the way from one film to another and show it. */
function travel(from, to) {
  if (from === to) { toast("Pick a different film to go to"); return; }
  trip = [from];
  heading = to;
  opened = from;
  if (view === "journey") renderTrip(); else show("journey");
  // Wait for the details, so a shared journey is the same for everyone. Then let
  // "Finding a way" show first: a phone can take a second over it.
  detailsReady().then(() => setTimeout(() => {
    if (heading !== to || trip[0] !== from) return;          // gone elsewhere meanwhile
    heading = -1;
    trip = journey(from, to, data, details);
    renderTrip();
    $("panel-body").scrollTop = 0;
  }, 30));
}
function renderTrip() {
  const there = trip.length > 1, finding = heading >= 0, [a, b] = [trip[0], finding ? heading : trip.at(-1)];
  $("trip-from").textContent = data.titles[a];
  $("trip-title").textContent = there || finding ? `${data.titles[a]} to ${data.titles[b]}` : `From ${data.titles[a]} to…`;
  const between = trip.length - 2;
  $("trip-say").textContent = finding ? "Finding a way…" : !there ? "Pick any other film to see how one leads to the other."
    : !between ? "These two are close enough to go straight there."
    : `${between} ${between === 1 ? "stop" : "stops"} on the way. Each film has something in common with the next.`;
  finders.trip.input.placeholder = there ? "Go somewhere else" : "Where to?";
  const mix = (i) => `color-mix(in srgb, var(--minus) ${Math.round((100 * i) / Math.max(1, trip.length - 1))}%, var(--plus))`;
  $("stops").replaceChildren(...(there ? trip : []).map((film, i) => {
    const b = el("button", { type: "button", onclick: () => openFilm(film) }, data.titles[film], " ", el("small", {}, String(data.years[film] || "")));
    const li = el("li", {}, b);
    li.style.setProperty("--here", mix(i));
    li.style.setProperty("--then", mix(i + 1));
    if (i < trip.length - 1) li.append(el("p", {}, linkText(film, trip[i + 1])));
    return li;
  }));
  $("trip-share").hidden = !there;
  measure();
  scene?.journey(there ? trip : []);
  sync();
}
/** Why one stop leads to the next. */
function linkText(a, b) {
  const shared = details ? reasons(details, a, [b], 3) : sharedBy(a, [b]).slice(0, 3);
  if (shared.length) return `Both: ${shared.join(", ")}`;
  const genres = data.genresOf(a).filter((g) => data.genresOf(b).includes(g));
  return genres.length ? `Both: ${genres.join(", ").toLowerCase()}` : "Similar in ways the tags don't name";
}
function anywhere() {
  let to;
  do to = Math.floor(Math.random() * 600); while (trip.includes(to));
  travel(trip[0], to);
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
  $("net-from").textContent = data.titles[film];
  sync();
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
const TABS = ["galaxy", "equation", "play"];
const VIEWS = [...TABS, "taste", "journey", "network"];       // these open from a film, so they belong to Explore
/** With nothing open, a phone shows just the galaxy with the search under it. */
function idle() {
  document.body.classList.toggle("is-idle", view === "galaxy" && $("film").hidden);
}
function show(next) {
  if (view === next) return;
  pause();
  view = next;
  for (const v of VIEWS) {
    $(`view-${v}`).hidden = v !== next;
  }
  for (const v of TABS) {
    const on = v === (TABS.includes(next) ? next : "galaxy");
    $(`tab-${v}`).setAttribute("aria-selected", String(on));
    $(`tab-${v}`).tabIndex = on ? 0 : -1;
  }
  idle();
  $("panel-body").scrollTop = 0;
  expand(true);
  const inside = next === "network";
  document.body.classList.toggle("is-network", inside);
  $("net").hidden = !inside;
  $("home").hidden = !scene && !inside;
  net?.show(inside);
  measure();
  if (next === "equation") renderEquation();
  if (next === "play") play.show();
  if (inside) openNetwork();
  else scene?.show(next);
  if (next !== "journey") heading = -1;
  else renderTrip();
  if (next === "taste") renderTaste();
  sync();
}
/** On a phone the panel rests at one of three heights. */
let size = "half";
function resize(next) {
  size = next;
  $("panel").classList.toggle("is-shut", next === "low");
  $("panel").classList.toggle("is-tall", next === "tall");
  $("grip").setAttribute("aria-expanded", String(next !== "low"));
}
const expand = (open) => resize(open ? (size === "low" ? "half" : size) : "low");
/** Drag the top of the panel up or down, or tap the grip to step through. */
function dragging() {
  const panel = $("panel");
  let from = null;
  panel.addEventListener("pointerdown", (e) => {
    if (wide.matches || !e.isPrimary || document.body.classList.contains("is-idle") || !e.target.closest(".grip, .film-head") || e.target.closest(".close, .heart")) return;
    from = { y: e.clientY, t: e.timeStamp, h: panel.offsetHeight, moved: false };
  });
  window.addEventListener("pointermove", (e) => {
    if (!from || !e.isPrimary) return;
    const dy = e.clientY - from.y;
    if (Math.abs(dy) > 6) from.moved = true;
    if (!from.moved) return;
    panel.classList.add("is-dragged");
    panel.style.height = `${Math.min(window.innerHeight - 64, Math.max(120, from.h - dy))}px`;
  });
  const end = (e) => {
    if (!from || !e.isPrimary) return;
    const dy = e.clientY - from.y, moved = from.moved, fast = Math.abs(dy) / Math.max(1, e.timeStamp - from.t) > 0.5;
    from = null;
    panel.classList.remove("is-dragged");
    panel.style.height = "";
    if (!moved) return;
    justDragged = e.timeStamp;
    const steps = ["low", "half", "tall"], i = steps.indexOf(size);
    if (e.type === "pointerup" && (fast || Math.abs(dy) > 70)) {
      const next = steps[i + (dy < 0 ? 1 : -1)] ?? size;
      resize(next);
    }
    measure();
    scene?.reframe();
  };
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}
let justDragged = -1e9;

// ---- Sharing. The address always says what's on screen, so copying it works too.
let ready = false;
function sync() {
  if (!ready) return;
  const film = view === "network" ? net?.now().film ?? opened : $("film").hidden ? -1 : opened;
  const hash = write({ view, film, terms, trip: heading < 0 ? trip : [trip[0], heading], year, liked: guest ?? liked, moods, small }, data);
  if (hash !== location.hash) history.replaceState(null, "", hash || location.pathname);
  const name = view === "equation" && mixed().length ? mixText() : view === "play" ? "Today's film" : view === "taste" ? $("taste-title").textContent : view === "journey" && trip.length > 1 ? $("trip-title").textContent : film >= 0 ? data.titles[film] : view === "galaxy" && year ? `${year - 9} to ${year}` : "";
  document.title = name ? `${name} on FilmNet` : "FilmNet";
}
function follow() {
  const to = read(location.hash, data);
  if (!to) return;
  if (to.terms) { terms = to.terms; moods = to.moods; small = to.small ?? null; mood = null; if (view === "equation") renderEquation(); else show("equation"); }
  else if (to.view === "journey") travel(to.from, to.to);
  else if (to.view === "taste") {
    guest = to.liked.join() === liked.join() ? null : to.liked;
    if (view === "taste") renderTaste(); else show("taste");
  } else if (to.year) { show("galaxy"); closeFilm(); if (scene) setYear(to.year); }
  else if (to.view === "galaxy") openFilm(to.film);
  else if (to.view === "network") { opened = to.film; if (view === "network" && net) runFilm(to.film); else show("network"); }
  else show(to.view);
}
let toasting = 0;
function toast(text) {
  $("toast").textContent = text;
  $("toast").hidden = false;
  clearTimeout(toasting);
  toasting = setTimeout(() => { $("toast").hidden = true; }, 2200);
}
async function share(text) {
  const url = location.href;
  // Phones have a proper share sheet. Elsewhere, copying is quicker.
  if (navigator.share && matchMedia("(pointer: coarse)").matches) {
    try { await navigator.share({ text, url }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  try { await navigator.clipboard.writeText(`${text}\n${url}`); toast("Copied, ready to paste"); }
  catch { toast("Copy the address from the top of your browser"); }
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
  for (const v of TABS) {
    // The tab you are on takes you back to its start.
    $(`tab-${v}`).addEventListener("click", () => { if (view !== v) return show(v); if (v === "galaxy") { closeFilm(); setYear(0); scene?.reframe(); } expand(true); measure(); });
    $(`tab-${v}`).addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const other = TABS[(TABS.indexOf(v) + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length];
      show(other);
      $(`tab-${other}`).focus();
    });
  }
  $("film-close").addEventListener("click", closeFilm);
  // Back to the whole galaxy, or to the whole sum if one is showing.
  $("years-reset").addEventListener("click", () => { setYear(0); $("years-open").focus({ preventScroll: true }); });
  // The name at the top goes back to the whole galaxy, with nothing open or lit.
  $("title").addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    show("galaxy");
    closeFilm();
    setYear(0);
    $("key-list").querySelector('[aria-pressed="true"]')?.click();
    finders.film.input.value = "";
    expand(true);
    measure();
    scene?.home();
  });
  $("film-all").addEventListener("click", () => showAll($("film-near").classList.contains("is-short")));
  $("home").addEventListener("click", () => { if (view === "network") { net?.reset(); if (net) lookAt({ part: -1 }); return; } if (view === "galaxy") closeFilm(); scene?.reframe(); });
  $("grip").addEventListener("click", (e) => {
    if (e.timeStamp - justDragged < 400) return;
    resize({ low: "half", half: "tall", tall: "low" }[size]);
    measure();
    scene?.reframe();
  });
  dragging();
  Object.assign($("years-at"), { min: FROM, max: UNTIL, step: 1 });
  $("years-at").addEventListener("input", (e) => { pause(); setYear(Number(e.target.value), false); });
  $("years-at").addEventListener("change", sync);
  $("years-play").addEventListener("click", playYears);
  liked = loadLiked(data);
  const leaveTaste = () => { show("galaxy"); closeFilm(); scene?.reframe(); };
  $("taste-close").addEventListener("click", leaveTaste);
  $("taste-own").addEventListener("click", () => { guest = null; renderTaste(); });
  $("taste-share").addEventListener("click", () => share(`My taste in films: ${liked.map((f) => data.titles[f]).join(", ")}`));
  $("taste-clear").addEventListener("click", () => { liked = []; saveLiked(liked, data); renderTaste(); });
  $("trip-back").addEventListener("click", () => openFilm(trip[0]));
  $("film-trip").addEventListener("click", () => show(toTaste ? "taste" : "journey"));
  $("trip-any").addEventListener("click", anywhere);
  $("mix-any").addEventListener("click", surpriseMe);
  $("another").addEventListener("click", surpriseMe);
  $("trip-share").addEventListener("click", () => share(`${trip.map((f) => data.titles[f]).join(" → ")}`));
  $("net-back").addEventListener("click", () => openFilm(net?.now().film ?? opened));
  $("mix-share").addEventListener("click", () => share(`${mixText()} = ${document.querySelector("#answer-list .m-name")?.firstChild.textContent ?? "?"}`));
  play = createPlay({ root: $("view-play"), data, onChange: (films, answer) => { scene?.guesses(films, answer); measure(); }, onOpen: openFilm, onShare: share });
  window.addEventListener("hashchange", follow);
  signs.forEach((b, i) => {
    b.addEventListener("click", () => { setSign(Number(b.dataset.sign)); finders.term.focus(); });
    b.addEventListener("keydown", (e) => { if (e.key.startsWith("Arrow")) { e.preventDefault(); setSign(Number(signs[1 - i].dataset.sign)); signs[1 - i].focus(); } });
  });
  $("clear").addEventListener("click", () => { terms = []; moods = {}; small = null; mood = null; renderEquation(); $("panel-body").scrollTop = 0; });
  finders = {
    film: createFinder({ root: $("find-film"), label: "Find a film", placeholder: "Find a film", data, onPick: (x) => openFilm(x.film) }),
    term: createFinder({ root: $("find-term"), label: "Film or group to add or subtract", placeholder: "Film or group", data, groups: true, onPick: (x) => addTerm({ sign, ...x }) }),
    taste: createFinder({ root: $("find-taste"), label: "Film you like", placeholder: "Choose a film you like", data, onPick: (x) => { if (liked.includes(x.film)) toast("That one's already in"); else { like(x.film); renderTaste(); } } }),
    trip: createFinder({ root: $("find-trip"), label: "Film to go to", placeholder: "Where to?", data, onPick: (x) => travel(trip[0], x.film) }),
    net: createFinder({ root: $("find-net"), label: "Put in another film", placeholder: "Put in another film", data, onPick: (x) => { opened = x.film; if (net) runFilm(x.film); } }),
  };
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement?.type !== "search" && !$("how").open) {
      e.preventDefault();
      expand(true);
      (view === "play" ? play : finders[{ galaxy: "film", equation: "term", taste: "taste", journey: "trip", network: "net" }[view]]).focus();
    } else if (e.key === "Escape" && view === "galaxy" && !$("how").open && document.activeElement?.type !== "search") closeFilm();
  });
  let queued = 0;
  const onResize = () => { cancelAnimationFrame(queued); queued = requestAnimationFrame(measure); };
  window.addEventListener("resize", onResize);
  // On a phone the panel fills the space above the keyboard while you search, so
  // the box and its results are never behind it and iOS has no need to move the page.
  let leaving = 0;
  $("panel").addEventListener("focusin", (e) => {
    if (e.target.type !== "search") return;
    clearTimeout(leaving);
    document.body.classList.add("is-searching");
    $("panel-body").scrollTop = 0;
  });
  $("panel").addEventListener("focusout", (e) => {
    if (e.target.type !== "search") return;
    // Wait for a tap that caused this to land before anything moves.
    leaving = setTimeout(() => { document.body.classList.remove("is-searching"); window.scrollTo(0, 0); measure(); if (view === "taste" || view === "journey") scene?.reframe(); }, 120);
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
  idle();
  $("view-galaxy").hidden = false;
  buildKey();
  buildPresets();
  buildMoods();
  wire();
  try {
    const gl = await import("./scene.js");
    if (!gl.hasWebGL()) throw new Error("WebGL isn't available");
    scene = gl.createScene({ canvas: $("sky"), labelRoot: $("labels"), data, reduced: () => still.matches, onPick: (film) => {
      if (view === "play") return;
      if (view === "equation" && !mixed().length) { if (film >= 0) addTerm({ sign: 1, film }); }     // the galaxy is showing: start a sum with it
      else if (view === "galaxy" || film >= 0) openFilm(film);
    } });
    measure();
    scene.settle();
    $("home").hidden = false;
  } catch (e) {
    console.info("FilmNet is running without the 3D view:", e.message);
    scene = null;
    $("no-gl").hidden = false;
    $("sky").hidden = true;
    document.body.classList.add("is-flat");
  }
  follow();
  ready = true;
  sync();
  detailsReady();
}
start();
