// The arithmetic, with no page or WebGL in it, so tests/filmnet.test.mjs can
// run the same code under Node and compare it with the Python answers.

/** int8 rows -> unit-length float rows. */
export function decode(bytes, count, dim) {
  if (bytes.length !== count * dim) throw new Error(`Expected ${count * dim} numbers, got ${bytes.length}`);
  const out = new Float32Array(count * dim);
  for (let i = 0; i < count; i++) {
    const at = i * dim;
    let sum = 0;
    for (let d = 0; d < dim; d++) sum += bytes[at + d] * bytes[at + d];
    const k = sum ? 1 / Math.sqrt(sum) : 0;
    for (let d = 0; d < dim; d++) out[at + d] = bytes[at + d] * k;
  }
  return out;
}

/** The k films whose direction is closest to `query` (any length). */
export function nearest(vecs, dim, query, exclude = new Set(), k = 10) {
  let len = 0;
  for (let d = 0; d < dim; d++) len += query[d] * query[d];
  len = Math.sqrt(len);
  if (len < 1e-6) return [];
  const best = [];
  const count = vecs.length / dim;
  for (let i = 0; i < count; i++) {
    if (exclude.has(i)) continue;
    let s = 0;
    const at = i * dim;
    for (let d = 0; d < dim; d++) s += vecs[at + d] * query[d];
    s /= len;
    if (best.length === k && s <= best[k - 1].score) continue;
    let j = best.length;
    while (j > 0 && best[j - 1].score < s) j--;
    best.splice(j, 0, { film: i, score: s });
    if (best.length > k) best.pop();
  }
  return best;
}

/** The film indices a term stands for. */
export const membersOf = (term, groups) =>
  term.film !== undefined ? [term.film] : groups.find((g) => g.key === term.group).films;

/** What's taken away is taken at this strength: AWAY in training/details.py, which says why. */
export const AWAY = 0.4;

/** terms: [{sign, film} | {sign, group} | {sign, vec}]. A group is the mean of its films'
    unit vectors. Films used in the sum, or in `skip`, are left out of the answers. */
export function solve(terms, vecs, dim, groups, k = 10, skip = []) {
  const total = new Float64Array(dim), full = new Float64Array(dim);
  const used = new Set(skip);
  const steps = terms.map((term) => {
    if (term.vec) {
      const v = term.vec.map((x) => x * term.sign);
      for (let d = 0; d < dim; d++) { total[d] += v[d]; full[d] += v[d]; }
      return v;
    }
    const films = membersOf(term, groups);
    const v = new Float64Array(dim);
    for (const f of films) {
      used.add(f);
      for (let d = 0; d < dim; d++) v[d] += vecs[f * dim + d];
    }
    for (let d = 0; d < dim; d++) {
      v[d] *= term.sign / films.length;
      full[d] += v[d];
      if (term.sign < 0) v[d] *= AWAY;
      total[d] += v[d];
    }
    return v;
  });
  if (Math.hypot(...full) < 1e-6) total.fill(0);        // a film less itself is nothing, not a bit of itself
  return { steps, total, length: Math.hypot(...total), top: nearest(vecs, dim, total, used, k) };
}

/** Three axes for drawing a set of vectors: PCA without centring, so the map is
    purely linear and project(a) + project(b) = project(a + b). Works on the
    small matrix of dot products (Jacobi rotations), as there are few vectors.
    Also returns the share of the vectors' squared length the axes keep. */
export function axesFor(vectors, dim) {
  const n = vectors.length;
  const a = vectors.map((x) => vectors.map((y) => { let s = 0; for (let d = 0; d < dim; d++) s += x[d] * y[d]; return s; }));
  const e = a.map((_, i) => a.map((_, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      off += a[p][q] * a[p][q];
      if (Math.abs(a[p][q]) < 1e-14) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t = (theta >= 0 ? 1 : -1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1);
      const s = t * c;
      for (let r = 0; r < n; r++) { const x = a[r][p], y = a[r][q]; a[r][p] = c * x - s * y; a[r][q] = s * x + c * y; }
      for (let r = 0; r < n; r++) { const x = a[p][r], y = a[q][r]; a[p][r] = c * x - s * y; a[q][r] = s * x + c * y; }
      for (let r = 0; r < n; r++) { const x = e[r][p], y = e[r][q]; e[r][p] = c * x - s * y; e[r][q] = s * x + c * y; }
    }
    if (off < 1e-20) break;
  }
  const order = a.map((_, i) => i).sort((x, y) => a[y][y] - a[x][x]);
  const all = order.reduce((s, i) => s + Math.max(0, a[i][i]), 0);
  let kept = 0;
  const axes = [0, 1, 2].map((k) => {
    const axis = new Float64Array(dim);
    const i = order[k];
    if (i === undefined || a[i][i] < 1e-9) return axis;
    kept += a[i][i];
    const scale = 1 / Math.sqrt(a[i][i]);
    for (let r = 0; r < n; r++) for (let d = 0; d < dim; d++) axis[d] += e[r][i] * scale * vectors[r][d];
    return axis;
  });
  return { axes, kept: all ? kept / all : 0 };
}

export const project = (axes, v) =>
  axes.map((axis) => { let s = 0; for (let d = 0; d < axis.length; d++) s += axis[d] * v[d]; return s; });

export const fold = (s) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, " ").trim();

/** Titles matching what's typed. Films are stored most-liked first, so within
    each kind of match the better-known film comes first. */
export function search(query, keys, limit = 8) {
  const q = fold(query);
  if (!q) return [];
  const words = q.split(" ");
  const tiers = [[], [], [], []];
  keys.forEach((key, i) => {
    const bare = key.replace(/^(the|a|an) /, "");
    if (key === q || bare === q) tiers[0].push(i);
    else if (key.startsWith(q) || bare.startsWith(q)) tiers[1].push(i);
    else if ((" " + key).includes(" " + q)) tiers[2].push(i);
    else if (words.every((w) => (" " + key).includes(" " + w))) tiers[3].push(i);
  });
  return tiers.flat().slice(0, limit);
}

/** The network's sum for one word: each of the film's numbers times that word's
    weight for it, plus a head start for common words. */
export function wordSum(vecs, dim, film, words, k) {
  const parts = new Float64Array(dim);
  let score = words.start[k];
  for (let d = 0; d < dim; d++) {
    parts[d] = vecs[film * dim + d] * words.weights[k * dim + d] * words.scale[k];
    score += parts[d];
  }
  return { parts, start: words.start[k], score };
}

/** Every word's score and its share of 100%, with word indices best first. */
export function guess(vecs, dim, film, words) {
  const n = words.words.length;
  const scores = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    let s = 0;
    for (let d = 0; d < dim; d++) s += vecs[film * dim + d] * words.weights[k * dim + d];
    scores[k] = s * words.scale[k] + words.start[k];
  }
  const order = [...scores.keys()].sort((a, b) => scores[b] - scores[a]);
  const e = scores.map((s) => Math.exp(s - scores[order[0]]));
  const all = e.reduce((a, b) => a + b);
  return { scores, chances: e.map((x) => x / all), order };
}
