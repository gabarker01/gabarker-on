// FilmNet: the page's own arithmetic, checked against the answers Python
// worked out when it built the data (filmnet/training/08_export.py).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cluesFor, filmFor, placesFrom } from "../filmnet/js/daily.js";
import { journey, likeness } from "../filmnet/js/journey.js";
import { loadLiked, saveLiked, tasteOf } from "../filmnet/js/taste.js";
import { MOODS, moodTerms, moodVectors } from "../filmnet/js/moods.js";
import { read, write } from "../filmnet/js/links.js";
import { axesFor, decode, guess, project, search, solve, fold, wordSum } from "../filmnet/js/maths.js";

const dir = process.env.FILMNET_DATA ? `file://${process.env.FILMNET_DATA}/` : new URL("../filmnet/data/", import.meta.url);
const films = JSON.parse(readFileSync(new URL("films.json", dir)));
const raw = readFileSync(new URL("vectors.bin", dir));
const vecs = decode(new Int8Array(raw.buffer, raw.byteOffset, raw.length), films.count, films.dim);

test("every film has a title, a year, a position and a vector", () => {
  for (const k of ["titles", "years", "masks", "movieIds"]) assert.equal(films[k].length, films.count);
  assert.equal(films.xyz.length, films.count * 3);
  assert.equal(raw.length, films.count * films.dim);
});

for (const p of films.presets) {
  test(`"${p.name}" gives the same top 10 as Python`, () => {
    const { top } = solve(p.terms, vecs, films.dim, films.groups);
    assert.deepEqual(top.map((t) => t.film), p.expected.map(([i]) => i));
    top.forEach((t, i) => assert.ok(Math.abs(t.score - p.expected[i][1]) < 1e-3));
  });
  test(`"${p.name}" drawn tip to tail ends at the answer`, () => {
    const { steps, total } = solve(p.terms, vecs, films.dim, films.groups);
    const { axes } = axesFor([...steps, total], films.dim);
    const end = steps.map((s) => project(axes, s)).reduce((a, b) => a.map((x, i) => x + b[i]));
    project(axes, total).forEach((x, i) => assert.ok(Math.abs(x - end[i]) < 1e-9));
  });
}

test("a film minus itself has no answer", () => {
  assert.deepEqual(solve([{ sign: 1, film: 0 }, { sign: -1, film: 0 }], vecs, films.dim, films.groups).top, []);
});

test("search ignores accents and a leading The", () => {
  const keys = ["Amélie", "The Matrix", "Matrix Reloaded, The"].map(fold);
  assert.deepEqual(search("amelie", keys), [0]);
  assert.deepEqual(search("matrix", keys), [1, 2]);
  assert.deepEqual(search("zzz", keys), []);
});

const words = JSON.parse(readFileSync(new URL("words.json", dir)));
const weights = readFileSync(new URL("words.bin", dir));
words.weights = new Int8Array(weights.buffer, weights.byteOffset, weights.length);

test("the network has a full set of weights, and a mark for every film", () => {
  assert.equal(weights.length, words.words.length * films.dim);
  assert.equal(words.start.length, words.words.length);
  assert.equal(readFileSync(new URL("words-right.bin", dir)).length, films.count);
});
test("the network's guesses match Python, and each sum adds up to its score", () => {
  for (const { film, top } of words.checks) {
    const g = guess(vecs, films.dim, film, words);
    assert.deepEqual(g.order.slice(0, words.shown), top.map(([k]) => k));
    assert.ok(Math.abs(g.chances.reduce((a, b) => a + b) - 1) < 1e-9);
    for (const [k, score] of top) {
      const s = wordSum(vecs, films.dim, film, words, k);
      assert.ok(Math.abs(g.scores[k] - score) < 1e-3);
      assert.ok(Math.abs(s.parts.reduce((a, b) => a + b, s.start) - g.scores[k]) < 1e-9);
    }
  }
});

const facts = { ...films, vecs, genresOf: (i) => films.genres.filter((g, b) => films.masks[i] & (1 << b)) };
test("an address brings back what was on screen", () => {
  const terms = films.presets[0].terms;
  for (const s of [{ view: "galaxy", film: 5 }, { view: "network", film: 9999 }, { view: "equation", film: 5, terms }, { view: "play" }]) {
    const back = read(write({ terms: [], film: -1, ...s }, facts), facts);
    assert.equal(back.view, s.view);
    if (s.view === "equation") assert.deepEqual(back.terms, terms);
    else assert.equal(back.film, s.film);
  }
  assert.equal(write({ view: "galaxy", film: -1, terms: [] }, facts), "");
  assert.deepEqual(read(write({ view: "galaxy", film: -1, terms: [], year: 1985 }, facts), facts), { view: "galaxy", year: 1985 });
});
test("a broken address does nothing", () => {
  for (const h of ["", "#", "#film=", "#film=abc", "#film=999999999", "#mix=", "#mix=g:nope,-x", "#years=", "#years=12", "#years=19855", "#__proto__"]) assert.equal(read(h, facts), null);
});
test("the daily film doesn't repeat until all have had a turn", () => {
  assert.equal(new Set(Array.from({ length: 400 }, (_, i) => filmFor(20000 + i))).size, 400);
  assert.equal(filmFor(20815), filmFor(20815));
});
test("the nearest film to the answer is first in line", () => {
  const answer = filmFor(20815), places = placesFrom(answer, facts);
  assert.equal(places[solve([{ sign: 1, film: answer }], vecs, films.dim, films.groups).top[0].film], 1);
  assert.equal(new Set(places).size, films.count);
});
test("every daily film has at least four clues, and none say its title", () => {
  for (let film = 0; film < 400; film++) {
    const clues = cluesFor(film, facts);
    assert.ok(clues.length >= 4, films.titles[film]);
    assert.ok(!clues.some((c) => c.toLowerCase().includes(films.titles[film].toLowerCase()) && films.titles[film].length > 4), films.titles[film]);
  }
});
test("a journey joins its two ends without going round in circles", () => {
  const of = (t) => films.titles.indexOf(t);
  for (const [a, b] of [["Mean Girls", "The Godfather"], ["Toy Story", "Alien"], ["The Muppet Christmas Carol", "The Matrix"]]) {
    const path = journey(of(a), of(b), facts);
    assert.equal(path[0], of(a));
    assert.equal(path.at(-1), of(b));
    assert.equal(new Set(path).size, path.length);
    assert.ok(path.length > 2 && path.length <= 9);
    const weakest = Math.min(...path.slice(1).map((f, i) => likeness(path[i], f, facts)));
    assert.ok(weakest > likeness(path[0], path.at(-1), facts), `${a} to ${b}`);
  }
  assert.deepEqual(read(write({ view: "journey", trip: [3, 7, 5] }, facts), facts), { view: "journey", from: 3, to: 5 });
  for (const h of ["#journey=", "#journey=1", "#journey=1-1", "#journey=1-x", "#journey=1-2-3"]) assert.equal(read(h, facts), null);
});
test("your taste suggests films you haven't picked, spread across the ones you have", () => {
  const of = (t) => films.titles.indexOf(t);
  const mine = ["Alien", "Clueless", "Paddington"].map(of);
  const { top, spot } = tasteOf(mine, facts);
  assert.equal(top.length, 10);
  assert.equal(new Set([...top.map((t) => t.film), ...mine]).size, 13);
  assert.deepEqual(new Set(top.map((t) => t.like)), new Set(mine));
  assert.ok(!top.some((t) => facts.genresOf(t.film).includes("Documentary")));
  assert.ok(spot.every((x) => Number.isFinite(x) && Math.abs(x) <= 1000));
  assert.equal(tasteOf([], facts), null);
});
test("liked films survive being saved, and a broken save is ignored", () => {
  const box = { v: null, getItem() { return this.v; }, setItem(k, v) { this.v = v; } };
  saveLiked([4, 2, 9], facts, box);
  assert.deepEqual(loadLiked(facts, box), [4, 2, 9]);
  for (const v of ["{", "null", "7", "[1e9]"]) { box.v = v; assert.deepEqual(loadLiked(facts, box), []); }
  assert.deepEqual(read(write({ view: "taste", film: -1, terms: [], liked: [4, 2, 9] }, facts), facts), { view: "taste", liked: [4, 2, 9] });
  assert.equal(read("#taste=x-", facts), null);
});

test("every mood moves films towards others tagged with it", () => {
  const to = moodVectors(facts);
  for (const m of MOODS) {
    const want = new Set(m.tags.map((t) => films.tags.indexOf(t)).filter((t) => t >= 0));
    assert.ok(want.size >= 3, m.key);
    const share = (much) => {
      let hits = 0;
      for (let film = 0; film < 350; film += 7) hits += solve([{ sign: 1, film }, ...moodTerms({ [m.key]: much }, to)], vecs, films.dim, films.groups).top.filter((t) => films.said[t.film].some((x) => want.has(x))).length;
      return hits;
    };
    assert.ok(share(100) > 2 * share(0) && share(100) > 100, `${m.key}: ${share(0)} to ${share(100)} of 500`);
  }
});
test("moods travel in the address", () => {
  const s = { view: "equation", film: -1, terms: [{ sign: 1, film: 3 }], moods: { funny: 60, dark: -25 } };
  assert.deepEqual(read(write(s, facts), facts), { view: "equation", terms: s.terms, moods: s.moods });
  assert.deepEqual(read("#mix=m:sad:900,m:nope:5,m:funny:0", facts), { view: "equation", terms: [], moods: { sad: 100 } });
  assert.equal(read("#mix=m:nope:5", facts), null);
});
