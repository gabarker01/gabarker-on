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


def display_title(t):
    """'Muppet Movie, The (1979)' -> 'The Muppet Movie'; alternative names in
    brackets are dropped."""
    t = re.sub(r"\s*\(\d{4}\)\s*$", "", t).strip()
    head = re.sub(r"\s*\([^()]*\)", "", t).strip() or t
    m = re.match(rf"^(.*), ({ARTICLES})$", head)
    if m:
        gap = "" if m[2].endswith("'") else " "
        head = m[2] + gap + m[1]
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
