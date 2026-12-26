// The Play tab. What you've done today is kept on this device only.
import { cluesFor, filmFor, placesFrom, today, warmth } from "./daily.js";
import { createFinder } from "./finder.js";

const KEY = "filmnet-daily";
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const nth = (n) => n.toLocaleString("en-GB") + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th");

export function createPlay({ root, data, onChange, onOpen, onShare }) {
  let day, answer, places, clues, game;
  const say = el("p", { className: "play-say" });
  say.setAttribute("role", "status");
  const search = el("div", { className: "finder", id: "find-guess" });
  const clueList = el("ul", { className: "clues", id: "clues" });
  clueList.setAttribute("aria-live", "polite");
  const does = el("div", { className: "does" });
  const list = el("ul", { className: "values", id: "guesses" });
  root.append(el("h2", {}, "Today's film"), say, search, clueList, does, list);
  const finder = createFinder({ root: search, label: "Guess a film", placeholder: "Guess a film", data, onPick: ({ film }) => guess(film) });

  function load() {
    day = today();
    answer = filmFor(day);
    places = placesFrom(answer, data);
    clues = cluesFor(answer, data);
    game = { day, guesses: [], clues: 0, done: "" };
    try {
      const old = JSON.parse(localStorage.getItem(KEY));
      if (old?.day === day) game = { ...game, clues: old.clues, done: old.done, guesses: old.guesses.map((id) => data.movieIds.indexOf(id)).filter((i) => i >= 0) };
    } catch { /* nothing saved, or saving is off */ }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ ...game, guesses: game.guesses.map((i) => data.movieIds[i]) })); } catch { /* still playable */ }
  }
  function guess(film) {
    if (day !== today()) { load(); }       // left open past midnight
    if (game.done) return draw();
    if (game.guesses.includes(film)) { draw(); say.textContent = `You've already tried ${data.titles[film]}.`; return; }
    game.guesses.push(film);
    if (film === answer) game.done = "won";
    save();
    draw(film);
  }
  function summary() {
    const used = game.clues ? ` with ${plural(game.clues, "clue", "clues")}` : "";
    return game.done === "won" ? `Found in ${plural(game.guesses.length, "guess", "guesses")}${used}` : `Not found after ${plural(game.guesses.length, "guess", "guesses")}${used}`;
  }
  function draw(latest = -1) {
    const { guesses, done } = game;
    const button = (text, go, main) => el("button", { type: "button", className: main ? "main" : "", onclick: go }, text);
    search.hidden = !!done;
    if (done) {
      say.replaceChildren(el("strong", { className: "play-answer" }, data.titles[answer]), ` ${summary()}. There's a new film at midnight.`);
      does.replaceChildren(button("Share result", () => {
        const marks = guesses.map((f) => (f === answer ? "✅" : warmth(places[f]).mark)).join("");
        onShare(`FilmNet, ${new Date(day * 864e5).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}\n${marks}\n${summary()}`);
      }, true), button("See it in the galaxy", () => onOpen(answer)));
    } else {
      say.textContent = latest >= 0 ? `${data.titles[latest]} is ${warmth(places[latest]).name.toLowerCase()}. It's the ${nth(places[latest])} closest film.`
        : guesses.length ? "Closest guesses first. Keep going." : "Guess the hidden film. Each guess lights up on the map and tells you how close it is in story, setting and mood.";
      const more = game.clues < clues.length;
      does.replaceChildren(...(more ? [button(game.clues ? "Another clue" : "Give me a clue", () => { game.clues++; save(); draw(); })] : []),
        ...(guesses.length || game.clues ? [button("Give up", () => { game.done = "gave up"; save(); draw(); })] : []));
    }
    clueList.replaceChildren(...clues.slice(0, game.clues).map((c) => el("li", {}, c)));
    list.replaceChildren(...guesses.filter((f) => f !== answer).sort((a, b) => places[a] - places[b]).map((f) => {
      const w = warmth(places[f]);
      const shared = data.said[f].filter((t) => data.said[answer].includes(t)).slice(0, 2).map((t) => data.tags[t]);
      const row = el("div", {}, el("span", { className: "v-name" }, data.titles[f], shared.length ? el("span", { className: "v-note" }, `Both: ${shared.join(", ")}`) : ""),
        el("span", { className: "v-value" }, `${w.name}, ${nth(places[f])}`));
      row.style.setProperty("--score", w.heat);
      row.style.setProperty("--kind", w.heat > 0.5 ? "var(--plus)" : "var(--minus)");
      return el("li", { className: f === latest ? "latest" : "" }, row);
    }));
    onChange(guesses.filter((f) => f !== answer), done ? answer : -1);
  }
  return {
    show() { if (day !== today()) load(); draw(); },
    focus: finder.focus,
  };
}
