// A journey between two films: a chain where each film has a lot in common with
// the next. No page or WebGL in it, so the tests can run it too.

const POOL = 2500;      // step through the better-known films, so the stops are recognisable
const LONGEST = 9;      // films in the chain, ends included

/** The chain from `a` to `b` whose weakest links are as strong as they can be.
    Each step costs (1 - likeness) to a power: the higher the power, the more it
    prefers several small steps to one big jump. If that takes too many films,
    the power is eased until it doesn't. */
export function journey(a, b, { vecs, dim, count }, pool = POOL) {
  if (a === b) return [a];
  const films = [...new Set([a, b, ...Array(Math.min(pool, count)).keys()])];
  const n = films.length;
  for (let power = 4; ; power -= 0.5) {
    // Dijkstra's shortest path, working back from b, with every pair of films joined.
    const cost = new Float64Array(n).fill(Infinity), next = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    cost[1] = 0;
    for (;;) {
      let at = -1;
      for (let i = 0; i < n; i++) if (!done[i] && (at < 0 || cost[i] < cost[at])) at = i;
      done[at] = 1;
      if (at === 0) break;
      const from = films[at] * dim;
      for (let i = 0; i < n; i++) {
        if (done[i]) continue;
        const to = films[i] * dim;
        let like = 0;
        for (let d = 0; d < dim; d++) like += vecs[from + d] * vecs[to + d];
        const c = cost[at] + Math.max(0, 1 - like) ** power;
        if (c < cost[i]) { cost[i] = c; next[i] = at; }
      }
    }
    const path = [];
    for (let i = 0; i >= 0; i = next[i]) path.push(films[i]);
    if (path.length <= LONGEST || power <= 1) return path;
  }
}

export function likeness(a, b, { vecs, dim }) {
  let s = 0;
  for (let d = 0; d < dim; d++) s += vecs[a * dim + d] * vecs[b * dim + d];
  return s;
}
