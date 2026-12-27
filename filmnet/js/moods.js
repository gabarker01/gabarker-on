// Moods, as directions among the films. Each is the average of the films tagged
// with it, less the average of all films. So adding "Funny" to a film moves it
// towards funny films. No page or WebGL in it, so the tests can run it.

export const FULL = 0.8;       // how far a slider goes at 100%. A film is 1 long.
export const MOODS = [
  { key: "funny", label: "Funny", tags: ["funny", "witty", "silly", "slapstick", "goofy", "hilarious", "crude humor", "deadpan"] },
  { key: "feelgood", label: "Feel-good", tags: ["feel-good", "heartwarming", "cute", "sweet", "happy ending", "inspirational", "inspiring"] },
  { key: "romantic", label: "Romantic", tags: ["romantic", "romance", "love story", "falling in love", "love"] },
  { key: "sad", label: "Sad", tags: ["sad", "bittersweet", "melancholy", "depressing", "emotional", "touching", "poignant"] },
  { key: "dark", label: "Dark", tags: ["dark", "bleak", "gritty", "brutal", "disturbing", "cynical"] },
  { key: "scary", label: "Scary", tags: ["creepy", "scary", "eerie", "frightening"] },
  { key: "weird", label: "Weird", tags: ["weird", "surreal", "dreamlike", "mindfuck", "hallucinatory", "absurd"] },
  { key: "clever", label: "Clever", tags: ["thought-provoking", "intelligent", "cerebral", "philosophical", "clever"] },
];
const NOT = "stand-up comedy";       // a stand-up show is funny, but not what a funny film is like

/** Stand-up shows, to keep out of a mood's answers unless one is in the mix. */
export function standUp({ tags, said }, terms) {
  const not = tags.indexOf(NOT);
  const shows = said.flatMap((s, i) => (s.includes(not) ? [i] : []));
  return terms.some((t) => shows.includes(t.film)) ? [] : shows;
}

/** {key: direction}, each one unit long. */
export function moodVectors({ vecs, dim, count, tags, said }) {
  const mean = new Float64Array(dim);
  for (let i = 0; i < count; i++) for (let d = 0; d < dim; d++) mean[d] += vecs[i * dim + d] / count;
  const not = tags.indexOf(NOT);
  return Object.fromEntries(MOODS.map(({ key, tags: names }) => {
    const want = new Set(names.map((t) => tags.indexOf(t)).filter((t) => t >= 0));
    const films = said.flatMap((s, i) => (s.some((t) => want.has(t)) && !s.includes(not) ? [i] : []));
    const v = new Float64Array(dim);
    for (const f of films) for (let d = 0; d < dim; d++) v[d] += vecs[f * dim + d] / films.length;
    for (let d = 0; d < dim; d++) v[d] -= mean[d];
    const len = Math.hypot(...v) || 1;
    return [key, v.map((x) => x / len)];
  }));
}

/** How much of the details' say is left, 1 to 0. Moods live in the 100 numbers, and
    details would hold a film to its sequels, so the more mood, the less they count. */
export const room = (moods) => Math.max(0, 1 - Object.values(moods).reduce((s, v) => s + Math.abs(v), 0) * FULL / 100);

/** moods: {key: -100 to 100}. Terms for maths.solve(), in the order above. */
export const moodTerms = (moods, vectors) =>
  MOODS.filter((m) => moods[m.key]).map((m) => ({
    sign: Math.sign(moods[m.key]), mood: m.key, vec: vectors[m.key].map((x) => (x * Math.abs(moods[m.key]) * FULL) / 100),
  }));
