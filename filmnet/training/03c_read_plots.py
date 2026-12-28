"""Has a small language model (bge-small-en-v1.5, MIT licence) read every plot. It takes
in whole sentences, so "a shark hunts a man" and "a man hunts a shark" differ and two
ways of telling the same story come out alike.

Each plot is cut into passages of 160 words and each passage becomes 384 numbers.
People's names are replaced by "someone", or every film with a Jack in it would look
alike. Writes data/reading.npz: passages, the film each is from, and `train`, the same
with the hidden tag, fact and plot word of the test films cut out before reading."""
import json
import os
import re
import sys
from collections import Counter
from functools import cache

os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
import numpy as np
import pandas as pd
from fastembed import TextEmbedding
from gensim.parsing.porter import PorterStemmer

from common import DATA, RAW, load_split

MODEL, WORDS = "BAAI/bge-small-en-v1.5", 160
films = load_split()["films"]
links = pd.read_csv(RAW / "links.csv", dtype={"imdbId": str}).set_index("movieId").imdbId
article = {j["imdb"]: j["article"] for j in map(json.loads, open(DATA / "wiki" / "facts.jsonl"))}
plots = {j["article"]: j["plot"] for j in map(json.loads, open(DATA / "wiki" / "plots.jsonl"))}
text = [plots.get(article["tt" + links[m]]) or "" for m in films]
WORD = re.compile(r"[A-Za-z]+(?:-[A-Za-z]+)?")
stem = cache(PorterStemmer().stem)

# As in 03_combine.py: a name nearly always has a capital, and isn't a place or a tag.
upper, lower = Counter(), Counter()
for t in text:
    for m in WORD.finditer(t):
        if m.start() > 1 and t[m.start() - 1] == " " and t[m.start() - 2] not in ".!?:\"“”":
            (upper if m[0][0].isupper() else lower)[m[0].lower()] += 1
facts = json.loads((DATA / "facts_vocab.json").read_text())
known = {w for n, k in zip(facts["names"], facts["kinds"]) if k in ("place", "period") for w in re.findall(r"[a-z]+", n)} | {w for t in (DATA / "vocab.txt").read_text().split("\n") for w in t.split()}
name = {w for w in upper if upper[w] > 2 * lower[w] and w not in known and len(w) > 1}
RUN = re.compile(r"(?:(?:Mr|Mrs|Ms|Dr)\.? )?SOMEONE(?:[ -]+SOMEONE)*")


def nameless(t):
    return RUN.sub("someone", WORD.sub(lambda m: "SOMEONE" if m[0][0].isupper() and m[0].lower() in name else m[0], t))


def passages(t):
    w = nameless(t).split()
    return [" ".join(w[i:i + WORDS]) for i in range(0, len(w), WORDS)]


def cut(p, gone):
    return re.sub(r"\s+", " ", WORD.sub(lambda m: "" if stem(m[0].lower()) in gone else m[0], p)).strip()


full = [passages(t) for t in text]
of = np.repeat(np.arange(len(films)), [len(p) for p in full])
flat = [x for p in full for x in p]
h = np.load(DATA / "hidden.npz")
tags, words = (DATA / "vocab.txt").read_text().split("\n"), (DATA / "words.txt").read_text().split("\n")
start = np.searchsorted(of, np.arange(len(films)))
changed = {}
for f, t, a, w in zip(h["films"], h["tag"], h["fact"], h["word"]):
    gone = {stem(x) for s in (tags[t], facts["names"][a] if a >= 0 else "") for x in WORD.findall(s) if len(x) > 3} | ({words[w]} if w >= 0 else set())
    for i in range(start[f], start[f] + len(full[f])):
        c = cut(flat[i], gone)
        if c != re.sub(r"\s+", " ", flat[i]):
            changed[i] = c
print(len(flat), "passages,", len(changed), "read again with hidden words cut out", flush=True)
print(flat[0][:400], flush=True)
if sys.argv[1:] == ["look"]:
    sys.exit()
todo = flat + list(changed.values())
order = np.argsort([len(t) for t in todo])               # like lengths together read faster
model, out = TextEmbedding(MODEL, cache_dir=str(DATA / "models"), threads=4), np.zeros((len(todo), 384), np.float32)
for n, (i, v) in enumerate(zip(order, model.embed([todo[i] for i in order], batch_size=32)), 1):
    out[i] = v
    if n % 5000 == 0:
        print(n, "of", len(todo), flush=True)
train = out[:len(flat)].copy()
train[list(changed)] = out[len(flat):]
np.savez(DATA / "reading.npz", of=of, full=out[:len(flat)].astype(np.float16), train=train.astype(np.float16))
print("done", flush=True)
