"""What the words themselves mean: 300 numbers each for 359,000 English words
(GloVe, learned from Wikipedia and news text), looked up for our vocabulary."""
import json

import numpy as np
from gensim.parsing.porter import PorterStemmer

from common import DATA, unit


def unpack():
    """The download is text; keep only plain words, as numbers."""
    import gzip
    import re
    words, vecs = [], []
    with gzip.open(DATA / "glove" / "glove300.gz", "rt", encoding="utf8") as f:
        next(f)
        for line in f:
            w, x = line.rstrip().split(" ", 1)
            if re.fullmatch(r"[a-z0-9][a-z0-9'-]*", w):
                words.append(w)
                vecs.append(np.array(x.split(), np.float16))
    np.savez(DATA / "glove" / "glove300.npz", words=np.array(words), vecs=np.stack(vecs))


def known_vectors(more=()):
    """One row per word of [tags | genres | facts | plot words | kinds], in that order.
    Then one for each of `more`. Phrases are the average of their words. Words GloVe lacks are left at zero."""
    if not (DATA / "glove" / "glove300.npz").exists():
        unpack()
    g = np.load(DATA / "glove" / "glove300.npz")
    words, vec = g["words"].tolist(), g["vecs"].astype(np.float32)
    vec = unit(vec - vec[:50_000].mean(0))         # commonest words first; their average says nothing
    at = {w: i for i, w in enumerate(words)}
    stem, of_stem = PorterStemmer().stem, {}
    for w in words[:150_000]:                      # plot words are stems: use the commonest word with that stem
        of_stem.setdefault(stem(w), w)
    skip = set("the a an of in on and to for by at with from or is".split())

    def phrase(t):
        ws = [w.strip("'") for w in t.lower().replace("-", " ").replace("/", " ").split()]
        got = [vec[at[w]] for w in ws if w in at and w not in skip]
        return np.mean(got, 0) if got else np.zeros(300, np.float32)

    tags = (DATA / "vocab.txt").read_text().split("\n")
    from scipy import sparse as sp
    width = sp.load_npz(DATA / "all_tags.npz").shape[1]
    genres = ["action", "adventure", "animation", "children", "comedy", "crime", "documentary", "drama", "fantasy", "film-noir", "horror", "musical", "mystery", "romance", "sci-fi", "thriller", "war", "western"]
    facts = json.loads((DATA / "facts_vocab.json").read_text())["names"]
    plot = (DATA / "words.txt").read_text().split("\n")
    kinds = (DATA / "kinds.txt").read_text().split("\n")
    assert len(tags) + len(genres) == width
    rows = [phrase(t) for t in [*tags, *genres, *facts]] + [vec[at[of_stem[w]]] if w in of_stem else np.zeros(300, np.float32) for w in plot] + [phrase(t) for t in [*kinds, *more]]
    return unit(np.array(rows)).astype(np.float32)
