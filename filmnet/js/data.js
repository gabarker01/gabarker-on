import { readDetails } from "./details.js";
import { decode, fold } from "./maths.js";

// Bump when data/ is rebuilt, so phones don't mix old and new files.
const VERSION = 13;

// Most films have several genres. Each point takes the first of these it has,
// most telling first, so "Drama" only colours films that are nothing else.
export const KINDS = [
  { label: "Animation & children's", color: "#ffd84d", genres: ["Animation", "Children"] },
  { label: "Documentary", color: "#f4f4f4", genres: ["Documentary"] },
  { label: "Horror", color: "#ff3b3b", genres: ["Horror"] },
  { label: "Musical", color: "#ff7ad9", genres: ["Musical"] },
  { label: "War & western", color: "#c98a4b", genres: ["War", "Western"] },
  { label: "Sci-fi & fantasy", color: "#38d6ff", genres: ["Sci-Fi", "Fantasy"] },
  { label: "Action & adventure", color: "#ff8c1a", genres: ["Action", "Adventure"] },
  { label: "Crime & thriller", color: "#8f7bff", genres: ["Crime", "Film-Noir", "Mystery", "Thriller"] },
  { label: "Romance", color: "#ff9fa6", genres: ["Romance"] },
  { label: "Comedy", color: "#5fe08a", genres: ["Comedy"] },
  { label: "Drama", color: "#5b8cff", genres: ["Drama"] },
  { label: "No genre listed", color: "#8a8a99", genres: [] },
];

async function get(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r;
}

const base = new URL("../data/", import.meta.url);

export async function load() {
  const [films, bytes] = await Promise.all([
    get(new URL(`films.json?v=${VERSION}`, base)).then((r) => r.json()),
    get(new URL(`vectors.bin?v=${VERSION}`, base)).then((r) => r.arrayBuffer()),
  ]);
  const { count, dim, genres } = films;
  const masks = KINDS.map((k) => k.genres.reduce((m, g) => m | (1 << genres.indexOf(g)), 0));
  return {
    ...films,
    vecs: decode(new Int8Array(bytes), count, dim),
    keys: films.titles.map(fold),
    kinds: films.masks.map((m) => {
      const k = masks.findIndex((x) => x & m);
      return k < 0 ? KINDS.length - 1 : k;
    }),
    genresOf: (i) => genres.filter((g, b) => g !== "IMAX" && films.masks[i] & (1 << b)),
    name: (i) => (films.years[i] ? `${films.titles[i]} (${films.years[i]})` : films.titles[i]),
  };
}

/** The small things in each film. Fetched once the galaxy is up; the page works without. */
export async function loadDetails() {
  const [info, bytes] = await Promise.all([
    get(new URL(`details.json?v=${VERSION}`, base)).then((r) => r.json()),
    get(new URL(`details.bin?v=${VERSION}`, base)).then((r) => r.arrayBuffer()),
  ]);
  return readDetails(info, new Uint8Array(bytes));
}

/** The word half of the network. Only fetched when its tab is opened. */
export async function loadWords() {
  const [info, weights, right] = await Promise.all([
    get(new URL(`words.json?v=${VERSION}`, base)).then((r) => r.json()),
    get(new URL(`words.bin?v=${VERSION}`, base)).then((r) => r.arrayBuffer()),
    get(new URL(`words-right.bin?v=${VERSION}`, base)).then((r) => r.arrayBuffer()),
  ]);
  return { ...info, accuracy: info.right, weights: new Int8Array(weights), right: new Uint8Array(right) };
}
