// The small things in each film (a frog, a loan shark, a Victorian Christmas) and
// how much two films share. The same sums as training/details.py. No page or WebGL
// in it, so the tests can run it.

const ACTS = 3;                              // the fourth list of each film

/** details.json and details.bin -> every film's details and their weights. */
export function readDetails(info, bytes) {
  const { names, up, films, level, broader, steps } = info;
  const total = info.count;
  const rarity = films.map((n) => Math.log(total / n));
  let at = 0, count = 0;
  const number = () => { let x = 0, s = 0, b; do { b = bytes[at++]; x |= (b & 127) << s; s += 7; } while (b > 127); return x; };
  const best = new Float32Array(names.length);
  const starts = [0], ids = [], weights = [];
  const acts = new Uint8Array(names.length);  // 1 for who does what: "stealing a car"
  while (at < bytes.length) {
    const mine = [];
    const add = (id, w) => { if (!best[id]) mine.push(id); if (w > best[id]) best[id] = w; };
    for (const [kind, l] of level.entries()) {
      for (let n = number(), id = 0; n > 0; n--) {
        id += number();
        if (kind === ACTS) for (let k = id; k >= 0 && !acts[k]; k = up[k]) acts[k] = 1;
        for (let k = id, w = l, s = 0; k >= 0 && s <= steps; k = up[k], w *= broader, s++) add(k, w);
      }
    }
    count++;
    let len = 0;
    const row = mine.map((id) => { const w = best[id] * rarity[id]; best[id] = 0; len += w * w; return w; });
    len = Math.sqrt(len) || 1;
    mine.forEach((id, j) => { ids.push(id); weights.push(row[j] / len); });
    starts.push(ids.length);
  }
  return { names, tell: info.tell, up, films, share: info.share, away: info.away, lopsided: info.lopsided, count, acts, starts: Uint32Array.from(starts), ids: Uint16Array.from(ids), weights: Float32Array.from(weights) };
}

/** Films' details added together, as one long row with a length of 1. */
function row(details, films) {
  const { names, starts, ids, weights } = details;
  const q = new Float32Array(names.length);
  for (const f of films) for (let j = starts[f]; j < starts[f + 1]; j++) q[ids[j]] += weights[j];
  let len = 0;
  for (const x of q) len += x * x;
  len = Math.sqrt(len) || 1;
  return q.map((x) => x / len);
}

/** How much every film shares with these, 0 to 1. The square root puts it on the
    same scale as the 100 numbers, and means a little of two films beats a lot of one. */
function sharedWith(details, films) {
  const { count, starts, ids, weights } = details;
  const q = row(details, films);
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    let s = 0;
    for (let j = starts[i]; j < starts[i + 1]; j++) s += weights[j] * q[ids[j]];
    out[i] = Math.sqrt(s);
  }
  return out;
}

/** The same between any two of `films`, fast enough to ask about them all: by listing
    which films have each detail first. Gives i => {shared, rare}, by place in `films`;
    rare is 1 where they share something that fewer than 1 film in 100 has. */
export function sharedAmong({ names, films: having, count, starts, ids, weights }, films) {
  const who = Array.from(names, () => []), much = Array.from(names, () => []);
  films.forEach((f, i) => { for (let j = starts[f]; j < starts[f + 1]; j++) { who[ids[j]].push(i); much[ids[j]].push(weights[j]); } });
  return (i) => {
    const shared = new Float32Array(films.length), rare = new Uint8Array(films.length);
    for (let j = starts[films[i]]; j < starts[films[i] + 1]; j++) {
      const id = ids[j], few = having[id] < count / 100;
      who[id].forEach((f, k) => { shared[f] += weights[j] * much[id][k]; if (few) rare[f] = 1; });
    }
    return { shared: shared.map(Math.sqrt), rare };
  };
}

/** The k best answers, by the numbers and the details together. `total` is what the
    numbers add up to, moods included; `parts` is [{sign, films}]; share is how much
    details count; less(film) is anything more to take off. training/answers.py has the same sums, and says why: an answer should
    be like everything added, so one that's like only some of it loses by how uneven it is. */
export function bestOf({ vecs, dim, details, total, parts, share, skip, less = null, k = 10 }) {
  const len = Math.hypot(...total);
  if (len < 1e-6) return [];
  const plus = parts.filter((p) => p.sign > 0).length, over = plus || parts.length;
  const each = parts.map(({ sign, films }) => {
    const middle = new Float64Array(dim);
    for (const f of films) for (let d = 0; d < dim; d++) middle[d] += vecs[f * dim + d] / films.length;
    return { size: sign > 0 ? 1 : plus ? -details.away : -1, sign, middle, long: Math.hypot(...middle), shared: share > 0 ? sharedWith(details, films) : null };
  });
  // Without moods the numbers' score is an average over what's added. Moods stretch the
  // total, so it's scaled back by as much.
  const bare = new Float64Array(dim);
  for (const e of each) for (let d = 0; d < dim; d++) bare[d] += e.size * e.middle[d];
  const alone = Math.hypot(...bare), sum = each.reduce((s, e) => s + (e.sign > 0 ? e.long : 0), 0);
  const scale = sum && alone > 1e-6 ? (sum * len) / alone : len;
  const much = each.length ? share : 0;       // moods alone have no details
  const uneven = plus > 1 ? each.filter((e) => e.sign > 0) : [], like = new Float64Array(uneven.length);
  const best = [];
  for (let i = 0; i < details.count; i++) {
    if (skip.has(i)) continue;
    let near = 0, small = 0, off = 0;
    for (let d = 0; d < dim; d++) near += vecs[i * dim + d] * total[d];
    if (much) for (const e of each) small += (e.size * e.shared[i]) / over;
    if (uneven.length) {
      let mean = 0;
      uneven.forEach((e, n) => {
        let s = 0;
        for (let d = 0; d < dim; d++) s += vecs[i * dim + d] * e.middle[d];
        like[n] = ((1 - much) * s) / e.long + (much ? much * e.shared[i] : 0);
        mean += like[n] / uneven.length;
      });
      for (const x of like) off += Math.abs(x - mean) / uneven.length;
    }
    const score = ((1 - much) * near) / scale + much * small - details.lopsided * off - (less ? less(i) : 0);
    if (best.length === k && score <= best[k - 1].score) continue;
    let j = best.length;
    while (j > 0 && best[j - 1].score < score) j--;
    best.splice(j, 0, { film: i, score });
    if (best.length > k) best.pop();
  }
  return best;
}

/** Best first, with at most `most` films from any one series: a mix should show what else
    is out there. series: a number for each film, 0 for none (training/series.py). `own`: series
    with no limit. */
export function fewSequels(top, series, k = 10, own = new Set(), most = 2) {
  const seen = new Map();
  return top.filter(({ film }) => {
    const s = series?.[film];
    if (!s || own.has(s)) return true;
    seen.set(s, (seen.get(s) ?? 0) + 1);
    return seen.get(s) <= most;
  }).slice(0, k);
}

// How far each grade in training/tell.py lifts a detail when saying why films match:
// never said, only if there's little else, as it is, and the most telling.
const TELLS = [0, 0.3, 1, 2];
const COMMON = new Set("a an the of in on at to for from with by into and or film movie someone something who is as up out off city new man woman".split(" "));
const words = (t) => t.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && !COMMON.has(w)).map((w) => w.replace(/(ing|er|s)$/, "").replace(/e$/, ""));

/** What a film shares with each of `others`, taking turns between them, rarest and
    most telling first. "Frog" makes "amphibian" not worth saying, and nothing repeats a
    word already used. If something telling happens in both ("ghost visits someone"), in
    fewer than 1 film in 100, that comes first; a plainer event comes last. */
export function reasons(details, film, others, most = 4) {
  const { names, tell, up, films, count, acts, starts, ids, weights } = details;
  let act = "", much = 0, first = false;
  const lists = others.map((o) => {
    const q = row(details, [o]);
    const both = [];
    for (let j = starts[film]; j < starts[film + 1]; j++) if (q[ids[j]] > 0) both.push([ids[j], q[ids[j]] * weights[j] * TELLS[tell[ids[j]]]]);
    const wider = new Set(both.flatMap(([id]) => { const out = []; for (let a = up[id]; a >= 0; a = up[a]) out.push(a); return out; }));
    for (const [id, w] of both) {
      if (acts[id] && tell[id] > 1 && !wider.has(id) && w > much && films[id] < count / 100) [act, much, first] = [names[id], w, tell[id] === "3"];
    }
    return both.filter(([id, w]) => w > 0 && !wider.has(id)).sort((a, b) => b[1] - a[1]).map(([id]) => names[id]);
  });
  const said = [], used = new Set();
  const say = (t) => { said.push(t); words(t).forEach((w) => used.add(w)); };
  if (first) say(act);
  for (let turn = 0; said.length < most && lists.some((l) => l.length > turn); turn++)
    for (const l of lists) {
      const t = l[turn];
      if (t && said.length < most && !said.includes(t) && !words(t).some((w) => used.has(w))) say(t);
    }
  if (act && !first && (said.length < 2 || !words(act).some((w) => used.has(w)))) said.splice(most - 1, 1, act);
  return said;
}
