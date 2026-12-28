// The answers to a mix: films, groups, genres and moods together. No page or WebGL in it,
// so the tests can run it.
import { bestOf, fewSequels } from "./details.js";
import { membersOf, nearest, solve } from "./maths.js";
import { moodTerms, moodVectors, room, standUp } from "./moods.js";

const PULL = 0.3;       // how far adding a genre moves the sum. A film is 1 long.
const NEED = 0.4;       // with a mood at 100%, an answer should be at least this much more like it
const SLOPE = 0.5;      // and loses this much of whatever it falls short by

/** A genre that's been added. Unlike "Muppet films", its films are what's being asked for. */
export const isGenre = (t) => t.sign > 0 && !!t.group?.startsWith("genre-");

/** What the answers need to know about all the films, worked out once. */
export function mixer({ vecs, dim, count, groups, tags, said, series }) {
  const moodWays = moodVectors({ vecs, dim, count, tags, said }), genreWays = new Map(), mean = new Float64Array(dim);
  for (let i = 0; i < count; i++) for (let d = 0; d < dim; d++) mean[d] += vecs[i * dim + d] / count;
  /** From the average film towards the average one of this genre, PULL long. */
  const towards = (key) => {
    if (!genreWays.has(key)) {
      const films = membersOf({ group: key }, groups), v = new Float64Array(dim);
      for (const f of films) for (let d = 0; d < dim; d++) v[d] += vecs[f * dim + d] / films.length;
      for (let d = 0; d < dim; d++) v[d] -= mean[d];
      const long = Math.hypot(...v) || 1;
      genreWays.set(key, v.map((x) => (x / long) * PULL));
    }
    return genreWays.get(key);
  };
  const along = (film, way) => { let s = 0; for (let d = 0; d < dim; d++) s += vecs[film * dim + d] * way[d]; return s; };

  /** {steps, total, length, top, parts} for a mix. steps and parts go together: the terms, then the moods. */
  return function mix(terms, moods = {}, details = null, small = null, k = 10) {
    const mood = moodTerms(moods, moodWays), genres = terms.filter(isGenre), rest = terms.filter((t) => !isGenre(t));
    const parts = [...terms, ...mood];
    // Every answer has to be of every genre added. Films in the other groups can't be answers.
    const skip = new Set([...(mood.length ? standUp({ tags, said }, terms) : []), ...rest.flatMap((t) => membersOf(t, groups))]);
    for (const g of genres) {
      const inside = new Set(membersOf(g, groups));
      for (let i = 0; i < count; i++) if (!inside.has(i)) skip.add(i);
    }
    const solved = solve(parts.map((t) => (isGenre(t) ? { sign: 1, vec: towards(t.group) } : t)), vecs, dim, groups, 1);
    // Something funnier than Star Wars should be funnier, not just more Star Wars.
    const plus = rest.filter((t) => t.sign > 0).map((t) => membersOf(t, groups));
    const asks = !plus.length ? [] : Object.entries(moods).filter(([key, v]) => v && moodWays[key]).map(([key, v]) => {
      const way = moodWays[key].map((x) => x * Math.sign(v));
      const from = plus.reduce((s, films) => s + films.reduce((a, f) => a + along(f, way), 0) / films.length, 0) / plus.length;
      return { way, least: from + (NEED * Math.abs(v)) / 100 };
    });
    const short = (film) => asks.reduce((s, { way, least }) => s + SLOPE * Math.max(0, least - along(film, way)), 0);
    const share = (small ?? details?.share ?? 0) * room(moods) * Math.max(0, 1 - (genres.length * PULL) / 2);
    const best = details
      ? bestOf({ vecs, dim, details, total: solved.total, parts: rest.map((t) => ({ sign: t.sign, films: membersOf(t, groups) })), share, skip, less: asks.length ? short : null, k: 100 })
      : nearest(vecs, dim, solved.total, skip, 100);
    // A mix should show what else is out there, so no series fills it. Start from one film and
    // only take something away, though, and its own sequels can be a fair answer.
    const adding = terms.filter((t) => t.sign > 0).length + mood.length > 1;
    const own = new Set(adding ? [] : terms.filter((t) => t.sign > 0 && t.film !== undefined).map((t) => series[t.film]));
    return { ...solved, parts, top: parts.length > 1 ? fewSequels(best, series, k, own) : best.slice(0, k) };
  };
}
