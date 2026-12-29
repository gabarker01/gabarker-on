// FilmNet: the page's own arithmetic, checked against the answers Python
// worked out when it built the data (filmnet/training/08_export.py).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { cluesFor, filmFor, placesFrom } from "../filmnet/js/daily.js";
import { journey, likeness } from "../filmnet/js/journey.js";
import { loadLiked, saveLiked, tasteOf } from "../filmnet/js/taste.js";
import { isGenre, mixer } from "../filmnet/js/mix.js";
import { MOODS, moodTerms, moodVectors, room } from "../filmnet/js/moods.js";
import { SURPRISES, dealer, surprises } from "../filmnet/js/surprises.js";
import { bestOf, fewSequels, readDetails, reasons } from "../filmnet/js/details.js";
import { wikiLink } from "../filmnet/js/wiki.js";
import { read, write } from "../filmnet/js/links.js";
import { axesFor, decode, guess, project, search, solve, fold, membersOf, wordSum } from "../filmnet/js/maths.js";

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

const info = JSON.parse(readFileSync(new URL("details.json", dir)));
const details = readDetails(info, new Uint8Array(readFileSync(new URL("details.bin", dir))));
const match = (some, share = info.share, sign = () => 1) => {
  const terms = some.map((film, i) => ({ sign: sign(i), film }));
  const { total } = solve(terms, vecs, films.dim, films.groups);
  return bestOf({ vecs, dim: films.dim, details, total, share, skip: new Set(some), parts: terms.map((t) => ({ sign: t.sign, films: [t.film] })) });
};
const named = (t) => films.titles.indexOf(t);

test("every film has details, and the matches agree with Python", () => {
  assert.equal(details.count, films.count);
  for (const { films: some, top } of info.checks) match(some).forEach((m, i) => {
    assert.equal(m.film, top[i][0]);
    assert.ok(Math.abs(m.score - top[i][1]) < 1e-3);
  });
});
test("moods turn the details down", () => {
  assert.equal(room({}), 1);
  assert.ok(Math.abs(room({ funny: -50 }) - 0.6) < 1e-9);
  assert.equal(room({ funny: 100, sad: 100 }), 0);
});
test("with no share for details, matches are the numbers alone", () => {
  const terms = [{ sign: 1, film: 3 }, { sign: -1, film: 40 }];
  assert.deepEqual(match([3, 40], 0, (i) => (i ? -1 : 1)).map((m) => m.film), solve(terms, vecs, films.dim, films.groups).top.map((m) => m.film));
});
test("reasons are shared by both, and say frog rather than amphibian", () => {
  const said = reasons(details, named("The Muppet Christmas Carol"), [named("Mr. Toad's Wild Ride")], 30);
  assert.ok(said.includes("frog") && !said.includes("amphibian"), said.join());
  assert.ok(reasons(details, 0, [1, 2]).length <= 4);
});
test("films that share a rare event say so", () => {
  const [muppets, scrooge] = [named("The Muppet Christmas Carol"), named("Scrooge")];
  assert.ok(reasons(details, muppets, [scrooge]).includes("ghost visits someone"));
  assert.ok(info.names.filter((_, i) => details.acts[i]).length > 5000);
});
test("each step of a journey has something rare in common, and the same journey comes out each time", () => {
  for (const [a, b] of [["Jaws", "Toy Story"], ["Mean Girls", "The Godfather"], ["The Muppet Christmas Carol", "Heat"]]) {
    const path = journey(named(a), named(b), facts, details);
    assert.ok(path.length > 2 && path.length <= 9 && new Set(path).size === path.length);
    assert.deepEqual([path[0], path.at(-1)], [named(a), named(b)]);
    const { ids, starts } = details;
    path.slice(1).forEach((f, i) => {
      const mine = new Set(ids.slice(starts[f], starts[f + 1]));
      assert.ok(ids.slice(starts[path[i]], starts[path[i] + 1]).some((id) => mine.has(id) && details.films[id] < details.count / 100), `${films.titles[path[i]]} to ${films.titles[f]}`);
    });
    assert.deepEqual(journey(named(a), named(b), facts, details), path);
  }
});
test("every script is loaded with the same version", () => {
  const page = readFileSync(new URL("../filmnet/index.html", import.meta.url), "utf8");
  const map = JSON.parse(page.match(/<script type="importmap">(.*?)<\/script>/s)[1]).imports;
  const files = readdirSync(new URL("../filmnet/js/", import.meta.url)).filter((f) => f !== "app.js").sort();
  assert.deepEqual(Object.keys(map), files.map((f) => `/filmnet/js/${f}`));
  assert.equal(new Set([...page.matchAll(/\?v=(\d+)/g)].map((m) => m[1])).size, 1);
});
test("reasons lead with something telling, and don't repeat themselves", () => {
  assert.equal(info.tell.length, info.names.length);
  assert.match(info.tell, /^[0-3]+$/);
  const why = (a, b) => reasons(details, named(a), [named(b)]);
  assert.equal(why("The Muppet Christmas Carol", "Scrooge")[0], "ghost visits someone");
  assert.ok(why("Jaws", "Deep Blue Sea").includes("shark attack"));
  assert.equal(why("Ratatouille", "Fantastic Mr. Fox").filter((x) => /animal/.test(x)).length, 1);
  const said = new Set(info.names.filter((_, i) => info.tell[i] !== "0"));
  for (let i = 0; i < 300; i++) for (const x of reasons(details, i, [i + 300])) assert.ok(said.has(x), x);
});

test("how much details count survives being shared", () => {
  const state = { view: "equation", terms: [{ sign: 1, film: 5 }], moods: {}, small: 0.7 };
  const hash = write(state, films);
  assert.ok(hash.startsWith("#mix=d:70,"));
  assert.equal(read(hash, films).small, 0.7);
  assert.equal(read("#mix=d:900,1", films)?.small, 1);
  assert.equal(write({ ...state, small: null }, films).includes("d:"), false);
});

const mixed = (add, away = [], moods = {}, k = 10) => {
  const parts = [...add.map((t) => ({ sign: 1, film: named(t) })), ...away.map((t) => ({ sign: -1, film: named(t) }))];
  const { total } = solve([...parts, ...moodTerms(moods, moodVectors(facts))], vecs, films.dim, films.groups);
  return bestOf({ vecs, dim: films.dim, details, total, k, share: info.share * room(moods), skip: new Set(parts.map((p) => p.film)), parts: parts.map((p) => ({ sign: p.sign, films: [p.film] })) });
};
const titles = (top) => top.map((m) => films.titles[m.film]);
test("a mix isn't filled by one film's sequels", () => {
  const top = titles(mixed(["Harry Potter and the Sorcerer's Stone", "Mean Girls"]));
  assert.ok(!top[0].startsWith("Harry Potter"));
  assert.ok(top.filter((t) => t.startsWith("Harry Potter")).length <= 5, top.join());
});
test("taking a film away leaves films like the first", () => {
  const top = titles(mixed(["Shaun of the Dead"], ["Hot Fuzz"]));
  assert.ok(top.slice(0, 5).filter((t) => /Dead|Zombie/.test(t)).length >= 4, top.join());
});
test("films of the same story find each other", () => {
  assert.equal(titles(mixed(["Clueless"]))[0], "Emma");
  assert.equal(reasons(details, named("Emma"), [named("Clueless")])[0], "based on Emma");
});
test("a small nudge of a mood makes only a small change to the scores", () => {
  const a = mixed(["Shaun of the Dead", "Alien"], ["Hot Fuzz"]), b = new Map(mixed(["Shaun of the Dead", "Alien"], ["Hot Fuzz"], { funny: 1 }).map((m) => [m.film, m.score]));
  a.slice(0, 5).forEach((m) => assert.ok(Math.abs(b.get(m.film) - m.score) < 0.02, films.titles[m.film]));
});
test("journeys don't hop between sequels", () => {
  for (const [a, b] of [["Shrek", "Saving Private Ryan"], ["Mean Girls", "The Godfather"], ["Toy Story", "The Matrix"]]) {
    const path = journey(named(a), named(b), facts, details);
    path.slice(1).forEach((f, i) => assert.ok(!films.series[f] || films.series[f] !== films.series[path[i]], `${films.titles[path[i]]} to ${films.titles[f]}`));
  }
});
test("no series gets more than two places in a mix", () => {
  const top = fewSequels(mixed(["Rocky", "Billy Elliot"], [], {}, 100), films.series);
  assert.equal(top.length, 10);
  assert.ok(titles(top).filter((t) => /Rocky|Creed/.test(t)).length <= 2, titles(top).join());
  assert.deepEqual(fewSequels([{ film: 0 }, { film: 1 }, { film: 2 }, { film: 3 }], [5, 5, 5, 0]).map((m) => m.film), [0, 1, 3]);
});
test("every surprise has its answer in the first five", () => {
  const all = surprises(films);
  assert.equal(all.length, SURPRISES.length);
  const mix = mixer({ ...films, vecs });
  for (const { terms, answer } of all) {
    const top = titles(mix(terms, {}, details).top);
    assert.ok(top.slice(0, 5).includes(answer), `${answer}: ${top.slice(0, 5).join(", ")}`);
  }
});
test("surprises don't repeat until all have been seen", () => {
  const next = dealer([1, 2, 3, 4]), first = Array.from({ length: 4 }, next);
  assert.equal(new Set(first).size, 4);
  assert.notEqual(next(), first[3]);
});

const mix = mixer({ ...films, vecs });
const film = (t) => ({ sign: 1, film: named(t) }), group = (key, sign = 1) => ({ sign, group: key });
const got = (terms, moods, k) => titles(mix(terms, moods, details, null, k).top);
test("adding a genre finds films of that genre", () => {
  for (const [t, key, want] of [["Star Wars: Episode IV - A New Hope", "genre-comedy", "Spaceballs"], ["The Godfather", "genre-comedy", "Analyze This"], ["Alien", "genre-western", "Cowboys & Aliens"]]) {
    assert.ok(got([film(t), group(key)], {}, 5).includes(want), `${t}: ${got([film(t), group(key)])}`);
  }
  for (const g of films.groups.filter((g) => isGenre(group(g.key)))) for (const t of ["Jaws", "Toy Story"]) {
    const { top } = mix([film(t), group(g.key)], {}, details);
    assert.ok(top.length === 10 && top.every((m) => g.films.includes(m.film)), `${t} + ${g.key}`);
  }
  const both = mix([group("genre-comedy"), group("genre-horror")], {}, details).top.map((m) => facts.genresOf(m.film));
  assert.ok(both.length === 10 && both.every((g) => g.includes("Comedy") && g.includes("Horror")));
  const none = mix([film("Titanic"), group("genre-romance", -1)], {}, details).top;
  assert.ok(none.every((m) => !facts.genresOf(m.film).includes("Romance")));
});
test("adding a mood finds more of that mood, not more sequels", () => {
  assert.ok(got([film("Star Wars: Episode IV - A New Hope")], { funny: 80 }, 3).includes("Spaceballs"));
  const ways = moodVectors(facts), much = (i, way) => { let s = 0; for (let d = 0; d < films.dim; d++) s += vecs[i * films.dim + d] * way[d]; return s; };
  for (const { key } of MOODS) for (const v of [100, -100]) for (const t of ["Star Wars: Episode IV - A New Hope", "Jaws", "Clueless"]) {
    const { top } = mix([film(t)], { [key]: v }, details), count = new Map();
    const average = top.reduce((s, m) => s + much(m.film, ways[key]), 0) / top.length;
    assert.ok(Math.sign(v) * (average - much(named(t), ways[key])) > 0.05, `${t} ${key} ${v}`);
    for (const m of top) if (films.series[m.film]) count.set(films.series[m.film], (count.get(films.series[m.film]) ?? 0) + 1);
    assert.ok(Math.max(0, ...count.values()) <= 2);
  }
});
test("a mix still works before the details arrive, and a film less itself is still nothing", () => {
  assert.equal(mix([film("Alien"), group("genre-comedy")], { funny: 40 }).top.length, 10);
  assert.deepEqual(mix([{ sign: 1, film: 3 }, { sign: -1, film: 3 }], {}, details).top, []);
});
test("taking away limits every series but the film's own", () => {
  const lotr = titles(mix([film("The Lord of the Rings: The Fellowship of the Ring"), group("genre-fantasy", -1)], {}, details).top);
  assert.ok(lotr.filter((t) => t.startsWith("Star Wars")).length <= 2, lotr.join());
  assert.deepEqual(fewSequels([0, 1, 2, 3, 4, 5].map((film) => ({ film })), [5, 5, 5, 6, 6, 6], 10, new Set([5])).map((m) => m.film), [0, 1, 2, 3, 4]);
});
test("each film links to its Wikipedia page, or to a search", () => {
  const link = (t) => wikiLink(films, film(t).film);
  assert.deepEqual(link("Star Wars: Episode VI - Return of the Jedi"), { found: true, href: "https://en.wikipedia.org/wiki/Return_of_the_Jedi" });
  assert.equal(link("Gladiator").found, true);
  assert.equal(link("Wallace & Gromit: The Best of Aardman Animation").href,
    "https://en.wikipedia.org/w/index.php?search=Wallace+%26+Gromit%3A+The+Best+of+Aardman+Animation+1996+film");
  assert.equal(films.wiki.length, films.count);
  const all = films.titles.map((_, i) => wikiLink(films, i));
  assert.ok(all.every((l) => new URL(l.href).host === "en.wikipedia.org"));
  assert.ok(all.filter((l) => l.found).length > films.count * .98);
});
test("sequels count as a series even where Wikidata has none", () => {
  const same = (a, b) => films.series[film(a).film] > 0 && films.series[film(a).film] === films.series[film(b).film];
  assert.ok(same("Speed", "Speed 2: Cruise Control"));
  assert.ok(same("Wallace & Gromit: A Close Shave", "Wallace & Gromit: The Best of Aardman Animation"));
  assert.ok(!same("The Mission", "Mission: Impossible"));
});
test("adding a group finds films like that group, not just like the film", () => {
  const top = (t, key) => titles(mix([film(t), group(key)], {}, details).top);
  assert.ok(!top("The Godfather", "pixar").some((t) => t.startsWith("The Godfather")));
  assert.equal(top("Rocky", "pixar")[0], "Kung Fu Panda");
  assert.equal(top("Alice in Wonderland", "ghibli")[0], "The Cat Returns");
});
test("the examples on the page agree with Python, details, groups and all", () => {
  films.presets.forEach((p, i) => {
    const plus = p.terms.filter((t) => t.sign > 0), own = new Set(plus.length > 1 ? [] : plus.map((t) => films.series[t.film]));
    const want = fewSequels(info.presets[i].map(([film, score]) => ({ film, score })), films.series, 10, own);
    const top = mix(p.terms, {}, details).top.slice(0, want.length);
    assert.ok(want.length >= 5, p.name);
    assert.deepEqual(top.map((m) => m.film), want.map((m) => m.film), p.name);
    top.forEach((m, j) => assert.ok(Math.abs(m.score - want[j].score) < 1e-3));
  });
});
test("a mood at 100% still has something of the film in it", () => {
  const top = titles(mix([film("Jaws")], { romantic: 100 }, details).top);
  assert.ok(top.slice(0, 5).includes("Open Water"), top.join());
  assert.equal(titles(mix([film("Star Wars: Episode IV - A New Hope")], { funny: 100 }, details).top)[0], "Spaceballs");
});
test("titles keep the brackets that belong to them", () => {
  for (const t of ["(500) Days of Summer", "Birdman", "Evangelion: 1.0 You Are (Not) Alone", "The Human Centipede (First Sequence)", "The Mad Adventures of Rabbi Jacob"]) assert.ok(films.titles.includes(t), t);
  const found = (q) => search(q, films.titles.map(fold)).map((i) => films.titles[i]);
  for (const q of ["days of summer", "500 days"]) assert.ok(found(q).includes("(500) Days of Summer"), q);
});
