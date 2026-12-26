"""The word half of the network, for the page's Network view: data/words.bin and
data/words.json.

Training learns two sets of numbers, 100 per film and 100 per word, so that
film x word is high for words the film has. The shipped film numbers are an
average of two runs, so the word side is learned once more here against those
finished numbers (softmax over the words, film numbers held still)."""
import gzip
import json

import numpy as np
import pandas as pd

from common import DATA, RAW, SITE, SEED, load_hidden, load_split, save_json, unit
from wiki_pages import load_wiki

MIN_FILMS, MOST, SHOWN = 20, 2000, 8
# Learned from like any other word, but not ones to put on screen unasked.
EXPLICIT = set("""sex|rape|sex scene|sex scenes|masturbation|incest|racial slur|gay slur|sexual assault|premarital sex|penis|fellatio|oral sex|
kissing while having sex|sexual abuse|attempted rape|pornography|orgasm|bdsm|casual sex|orgy|child abuse|nudity|nudity (topless)|female nudity|male nudity|
nudity (topless - brief)|nudity (topless - notable)|nudity (full frontal)|nudity (full frontal - notable)|nudity (full frontal - brief)|nudity (rear)|nudity (rear - brief)""".replace("\n", "").split("|"))
films = json.loads((SITE / "films.json").read_text())
ids, n = films["movieIds"], films["count"]
v = unit(np.frombuffer((SITE / "vectors.bin").read_bytes(), np.int8).reshape(n, -1))
row = {int(m): i for i, m in enumerate(load_split()["films"])}
at = [row[m] for m in ids]
d = load_hidden()
fv = json.loads((DATA / "facts_vocab.json").read_text())
kind = dict(zip(fv["names"], fv["kinds"]))
tags = (DATA / "vocab.txt").read_text().split("\n")

# One column per word, whether it came as a tag, a fact or both.
names = list(dict.fromkeys([*tags, *fv["names"]]))
col = {w: i for i, w in enumerate(names)}
y = np.zeros((n, len(names)), np.float32)
for m, vocab in ((d["tags"][at][:, :len(tags)], tags), (d["facts"][at], fv["names"])):
    m = m.tocoo()
    y[m.row, np.array([col[w] for w in vocab])[m.col]] = 1
count = y.sum(0)
keep = np.argsort(-count, kind="stable")[:MOST]
keep = np.array([k for k in keep if count[k] >= MIN_FILMS and names[k] not in EXPLICIT])
y, count = y[:, keep], count[keep]
has = y > 0
y /= np.maximum(y.sum(1, keepdims=True), 1)

w = np.zeros((len(keep), v.shape[1]), np.float32)
b = np.log(count / count.sum()).astype(np.float32)
b -= b.mean()
moment, speed = [np.zeros_like(w), np.zeros_like(b)], [np.zeros_like(w), np.zeros_like(b)]
for step in range(1, 251):
    z = v @ w.T + b
    p = np.exp(z - z.max(1, keepdims=True))
    p /= p.sum(1, keepdims=True)
    g = (p - y) / n
    for i, (x, dx) in enumerate(((w, g.T @ v + 2e-7 * w), (b, g.sum(0)))):
        moment[i] = 0.9 * moment[i] + 0.1 * dx
        speed[i] = 0.999 * speed[i] + 0.001 * dx * dx
        x -= 0.15 * (moment[i] / (1 - 0.9 ** step)) / (np.sqrt(speed[i] / (1 - 0.999 ** step)) + 1e-9)

# Round first, then score, so the page and this file work from the same numbers.
scale = np.array([float(f"{x:.4g}") for x in np.abs(w).max(1) / 127])
start = np.round(b.astype(np.float64), 3)
q = np.clip(np.round(w / scale[:, None]), -127, 127).astype(np.int8)
z = v.astype(np.float64) @ (q * scale[:, None]).T + start
top = np.argsort(-z, 1, kind="stable")[:, :SHOWN]
hit = np.take_along_axis(has, top, 1)
common = float(has[:, np.argsort(-count)[:SHOWN]].mean())

nice = lambda t: " ".join(x if x in ("of", "the", "and", "de") and i else x[:1].upper() + x[1:] for i, x in enumerate(t.split())) if kind.get(t) in ("place", "character") else t
checks = [{"film": i, "top": [[int(j), round(float(z[i, j]), 4)] for j in top[i]]} for i in (0, 1000, 9999)]
out = {"words": [nice(names[k]) for k in keep], "scale": scale.tolist(), "start": start.tolist(), "shown": SHOWN, "right": round(float(hit.mean()), 3), "checks": checks}
(SITE / "words.bin").write_bytes(q.tobytes())
(SITE / "words.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
# One byte per film: which of its top guesses are words it really has.
(SITE / "words-right.bin").write_bytes(np.packbits(hit, axis=1, bitorder="little").tobytes())
files = ("words.bin", "words.json", "words-right.bin")
save_json("words.json", {"words": len(keep), f"share_of_top{SHOWN}_guesses_the_film_really_has": round(float(hit.mean()), 3), "same_for_the_commonest_words": round(common, 3),
                         "gzipped_bytes": {f: len(gzip.compress((SITE / f).read_bytes(), 9)) for f in files}})
print(open("results/words.json").read())
for t in ("Mean Girls", "Jurassic Park", "Titanic", "The Muppet Christmas Carol", "Die Hard", "Toy Story"):
    i = films["titles"].index(t)
    e = np.exp(z[i] - z[i].max()); e /= e.sum()
    print(t, [(out["words"][j], round(float(e[j]) * 100, 1), bool(has[i, j])) for j in top[i]])
