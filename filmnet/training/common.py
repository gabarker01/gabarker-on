"""Shared paths, data loading, evaluation and the film groups."""
import json
import re
from pathlib import Path

import numpy as np
import pandas as pd
import scipy.sparse as sp

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"            # gitignored: raw and per-user files, models
RAW = DATA / "raw" / "ml-32m"
RESULTS = HERE / "results"      # committed: aggregate metrics only
SITE = HERE.parent / "data"     # committed: what the page loads

SEED = 20261226
MIN_COUNT = 10
DIM = 100
CAP = 200                       # tokens per film


def save_json(name, obj):
    RESULTS.mkdir(exist_ok=True)
    (RESULTS / name).write_text(json.dumps(obj, indent=2, ensure_ascii=False) + "\n")


def unit(m):
    m = np.asarray(m, dtype=np.float32)
    return m / np.maximum(np.linalg.norm(m, axis=-1, keepdims=True), 1e-12)


def load_split():
    """The film x token count matrices and the hidden tags, from 01_prepare.py."""
    d = dict(np.load(DATA / "split.npz", allow_pickle=False))
    d["full"], d["train"] = sp.load_npz(DATA / "full.npz"), sp.load_npz(DATA / "train.npz")
    d["n_tags"] = int(d["n_tags"])
    return d


def load_movies():
    m = pd.read_csv(RAW / "movies.csv").set_index("movieId")
    m["genres"] = m.genres.map(lambda g: [] if g.startswith("(no") else g.split("|"))
    year = m.title.str.extract(r"\((\d{4})\)\s*$")[0]
    m["year"] = pd.to_numeric(year).fillna(0).astype(int)
    m["raw_title"] = m.title
    m["title"] = m.title.map(display_title)
    return m


ARTICLES = r"The|A|An|Les?|La|L'|Las|Los|El|Il|Die|Der|Das|Un|Une|De|Det|Den|I|Lo|Gli|O|Os|Ein|Eine"


# Brackets at the end that are part of the name, and one that leaves a stray "Or".
NAMED = {"Human Centipede, The (First Sequence)": "The Human Centipede (First Sequence)",
         "Who Is Harry Nilsson (And Why Is Everybody Talkin' About Him?)": "Who Is Harry Nilsson (And Why Is Everybody Talkin' About Him?)",
         "Birdman: Or (The Unexpected Virtue of Ignorance)": "Birdman"}


def display_title(t):
    """'Muppet Movie, The (1979)' -> 'The Muppet Movie'. Brackets at the end hold other
    names, so they're dropped. Any with more title after them stay: '(500) Days of Summer'."""
    t = re.sub(r"\s*\(\d{4}\)\s*$", "", t).strip()
    if t in NAMED:
        return NAMED[t]
    head = re.sub(r"(\s*\([^()]*\))+$", "", t).strip() or t
    m = re.match(rf"^(.*), ({ARTICLES})$", head, re.I)
    if m:
        article = m[2][0].upper() + m[2][1:]
        head = article + ("" if article.endswith("'") else " ") + m[1]
    return head


def muppet_ids(movies):
    """(ids for the Muppet mean, Muppet Christmas films left out of it)."""
    hit = movies[movies.raw_title.str.contains(r"\bMuppet", regex=True)]
    xmas = hit.raw_title.str.contains(r"Christmas|Xmas|Holiday|Santa", case=False)
    return list(hit.index[~xmas]), list(hit.index[xmas])


NEIGHBOURS = 20


def recall(vecs, split, which, k=10, batch=500):
    """Hidden-tag recall@k. One tag was hidden from each test film. Its 20
    nearest films (by cosine) vote for their own tags, weighted by similarity;
    tags the film is already known to have are skipped. A hit is the hidden tag
    being in the top k. Returns (recall, hits array)."""
    v = unit(vecs)
    has = split["train"].astype(bool).astype(np.float32).tocsr()[:, :split["n_tags"]]
    films, hidden = split[which + "_films"], split[which + "_tags"]
    hits = np.zeros(len(films), bool)
    for s in range(0, len(films), batch):
        f = films[s:s + batch]
        sim = v[f] @ v.T
        sim[np.arange(len(f)), f] = -np.inf
        near = np.argpartition(-sim, NEIGHBOURS, 1)[:, :NEIGHBOURS]
        for r in range(len(f)):
            votes = np.maximum(sim[r, near[r]], 0) @ has[near[r]]
            votes = np.asarray(votes).ravel()
            votes[has[f[r]].indices] = -np.inf
            h = hidden[s + r]
            hits[s + r] = votes[h] > 0 and (votes > votes[h]).sum() < k
    return float(hits.mean()), hits


def popularity_recall(split, which, k=10):
    """Baseline: always guess the most-used tags the film doesn't have yet."""
    has = split["train"].astype(bool).tocsr()[:, :split["n_tags"]]
    count = np.asarray(has.sum(0)).ravel().astype(float)
    hits = []
    for f, h in zip(split[which + "_films"], split[which + "_tags"]):
        c = count.copy()
        c[has[f].indices] = -np.inf
        hits.append((c > c[h]).sum() < k)
    return float(np.mean(hits)), np.array(hits)


def stderr(p, n):
    return float(np.sqrt(p * (1 - p) / n))


def load_hidden():
    """The three sources with one tag, one fact and one plot word hidden per
    test film, from 03_combine.py."""
    d = dict(np.load(DATA / "hidden.npz"))
    for k in ("tags", "facts", "plot"):
        d[k], d[k + "_train"] = (sp.load_npz(DATA / f"all_{k}{x}.npz").tocsr() for x in ("", "_train"))
    d["n_tags"] = len((DATA / "vocab.txt").read_text().split("\n"))
    return d


def hidden_recall(vecs, d, what, which, k=10, hits_only=False):
    """recall(), for a hidden tag, fact or plot word."""
    m = {"tag": d["tags_train"][:, :d["n_tags"]], "fact": d["facts_train"], "word": d["plot_train"]}[what]
    half = slice(None, int(d["half"])) if which == "val" else slice(int(d["half"]), None)
    f, h = d["films"][half], d[what][half]
    on = h >= 0
    s = {"train": m, "n_tags": m.shape[1], "x_films": f[on], "x_tags": h[on]}
    r, hits = popularity_recall(s, "x", k) if vecs is None else recall(vecs, s, "x", k)
    return hits if hits_only else r



def joint(d, x, facts, words):
    """One bag per film: its tags and genres, its facts repeated `facts` times,
    and the `words` plot words that say most about it (tf-idf)."""
    p = d["plot" + x].tocsr()
    idf = np.log(p.shape[0] / np.maximum(np.asarray((d["plot"] > 0).sum(0)).ravel(), 1))
    keep = p.copy()
    score = p.data * idf[p.indices]
    for a, b in zip(p.indptr, p.indptr[1:]):
        if b - a > words:
            keep.data[a:b][np.argsort(-score[a:b], kind="stable")[words:]] = 0
    keep.data = (keep.data > 0).astype(np.float32)
    m = sp.hstack([d["tags" + x], d["facts" + x] * facts, keep]).tocsr()
    m.eliminate_zeros()
    return m
