// FilmEmbed: the page's own arithmetic, checked against the answers Python
// worked out when it built the data (filmembed/training/06_export.py).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { axesFor, decode, project, search, solve, fold } from "../filmembed/js/maths.js";

const dir = process.env.FILMEMBED_DATA ? `file://${process.env.FILMEMBED_DATA}/` : new URL("../filmembed/data/", import.meta.url);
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
