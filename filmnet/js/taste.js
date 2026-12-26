// Your taste: the films you've said you like, and what follows from them.
// Kept in this browser only. No page or WebGL in it, so the tests can run it.
import { fold } from "./maths.js";

const KEY = "filmnet-liked";
export const MOST = 12;
const POOL = 4000;      // suggest from the better-known films

/** Liked films are kept by MovieLens number, which survives a data rebuild. */
export function loadLiked(data, store = globalThis.localStorage) {
  try {
    const ids = JSON.parse(store.getItem(KEY) ?? "[]");
    return [...new Set(ids.map((id) => data.movieIds.indexOf(id)))].filter((i) => i >= 0).slice(0, MOST);
  } catch { return []; }
}
export function saveLiked(films, data, store = globalThis.localStorage) {
  try { store.setItem(KEY, JSON.stringify(films.map((i) => data.movieIds[i]))); return true; } catch { return false; }
}

/** What to watch next, and where you sit in the galaxy.
    A film scores mostly for how near it is to its closest one of yours, and a
    little for how near it is to them all together. So liking both Alien and
    Clueless suggests films like each, not whatever happens to fall in between. */
export function tasteOf(liked, { vecs, dim, count, xyz, titles, masks, genres }, k = 10) {
  if (!liked.length) return null;
  const mean = new Float64Array(dim);
  for (const f of liked) for (let d = 0; d < dim; d++) mean[d] += vecs[f * dim + d];
  const len = Math.hypot(...mean) || 1;
  const dot = (i, f) => { let s = 0; for (let d = 0; d < dim; d++) s += vecs[i * dim + d] * vecs[f * dim + d]; return s; };
  const all = [];
  for (let i = 0; i < count; i++) {
    let s = 0;
    for (let d = 0; d < dim; d++) s += vecs[i * dim + d] * mean[d];
    all.push({ film: i, whole: s / len });
  }
  all.sort((a, b) => b.whole - a.whole);
  // The dot goes among the films most like the whole of your taste, nearest counting most.
  const spot = [0, 0, 0];
  let weight = 0;
  for (const { film, whole } of all.slice(0, 15)) {
    const w = Math.max(0.01, whole) ** 4;
    weight += w;
    for (let d = 0; d < 3; d++) spot[d] += xyz[film * 3 + d] * w;
  }
  const mine = new Set(liked);
  // Documentaries only for people who like one: "Alien" shouldn't lead to "Food, Inc."
  const real = 1 << genres.indexOf("Documentary"), docs = liked.some((f) => masks[f] & real);
  const top = all.filter((x) => !mine.has(x.film) && x.film < POOL && (docs || !(masks[x.film] & real))).map(({ film, whole }) => {
    let like = -1, best = -Infinity;
    for (const f of liked) { const s = dot(film, f); if (s > best) { best = s; like = f; } }
    return { film, score: 0.25 * whole + 0.75 * best, like };
  }).sort((a, b) => b.score - a.score);
  return { top: varied(top, k, liked, titles), spot: spot.map((x) => x / weight) };
}
/** Best first, but no one film you like may fill the list, and only one sequel
    each: you know about the others. */
function varied(top, k, liked, titles) {
  const each = Math.ceil((k / liked.length) * 1.3), used = new Map(), series = new Set(), out = [];
  const bare = (i) => fold(titles[i]).replace(/^(the|a|an) /, "");
  const names = liked.map(bare);
  for (const x of top) {
    if (out.length === k) break;
    const u = used.get(x.like) ?? 0;
    if (u >= each && liked.length > 1) continue;
    const from = names.find((n) => n.length > 3 && bare(x.film).startsWith(n));
    if (from && series.has(from)) continue;
    if (from) series.add(from);
    used.set(x.like, u + 1);
    out.push(x);
  }
  return out;
}
