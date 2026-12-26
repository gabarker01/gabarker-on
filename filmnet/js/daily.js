// The daily film: which one it is, how near a guess comes, and what the clues
// are. No page in here, so the tests can run it.
import { fold } from "./maths.js";

const POOL = 400;                    // the best-known films only
export const WARMTH = [
  { within: 10, name: "Burning", mark: "🟥", heat: 1 },
  { within: 100, name: "Hot", mark: "🟧", heat: 0.8 },
  { within: 1000, name: "Warm", mark: "🟨", heat: 0.55 },
  { within: 3000, name: "Cool", mark: "🟦", heat: 0.3 },
  { within: Infinity, name: "Cold", mark: "⬜", heat: 0.1 },
];

/** Days since 1970 by the player's own calendar, so it changes at their midnight. */
export const today = (now = new Date()) => Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5);

/** Every film in the pool comes up once before any repeats. */
export function filmFor(day, pool = POOL) {
  const list = Array.from({ length: pool }, (_, i) => i);
  let s = 20261226;
  const next = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = pool - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  return list[day % pool];
}

/** For each film, its place in line from the answer: 1 is the nearest. */
export function placesFrom(answer, { vecs, dim, count }) {
  const place = new Uint16Array(count);
  const near = new Float32Array(count);
  for (let i = 0; i < count; i++) for (let d = 0; d < dim; d++) near[i] += vecs[i * dim + d] * vecs[answer * dim + d];
  [...near.keys()].filter((i) => i !== answer).sort((a, b) => near[b] - near[a]).forEach((film, i) => { place[film] = i + 1; });
  return place;
}
export const warmth = (place) => WARMTH.find((w) => place <= w.within);

/** Clues, vaguest first. Tags that would give the title away are left out. */
export function cluesFor(film, data) {
  const title = fold(data.titles[film]).split(" ").filter((w) => w.length > 3);
  const safe = (text) => !title.some((w) => fold(text).includes(w));
  const facts = (list) => (list?.[film] ?? []).map((i) => data.facts[i]).filter(safe);
  const tags = data.said[film].map((t) => data.tags[t]).filter(safe).reverse();
  const place = facts(data.places)[0], who = facts(data.people)[0];
  return [
    data.genresOf(film).length && `Its genres are ${data.genresOf(film).join(", ")}.`,
    data.years[film] && `It came out in the ${Math.floor(data.years[film] / 10) * 10}s.`,
    tags[0] && `People tag it “${tags[0]}”.`,
    place && `It's set in ${place}.`,
    tags[1] && `People also tag it “${tags[1]}”.`,
    who && `One of its characters is ${who}.`,
    `Its title starts with ${data.titles[film].replace(/^(The|A|An) /, "")[0]}.`,
  ].filter(Boolean);
}
