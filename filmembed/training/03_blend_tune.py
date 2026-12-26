"""Choose how to blend tags, facts and plot, on the validation films only.

Each source becomes 100 numbers per film by itself, is scaled to unit length and
multiplied by its weight; the three are put side by side and squeezed back to
100 with an SVD. The bar was set before looking: a blend must be no worse than
tags alone at hidden tags, and then the best average gain over tags alone on
hidden facts and hidden plot words wins."""
import sys

import numpy as np
import scipy.sparse as sp

from common import DATA, RESULTS, blend, hidden_recall, load_hidden, save_json
from models import ppmi_svd, skipgram, write_corpus

d = load_hidden()
if sys.argv[1:] == ["parts"]:              # slow, once: 100 numbers per source
    corpus = write_corpus(d["tags_train"], "corpus_blend")
    v, _ = skipgram(corpus, ns_exponent=0.0, sample=1e-3, negative=10, epochs=20)   # settings from 03_tune.py
    np.save(DATA / "part_tags.npy", v)
    sys.exit()

tags = np.load(DATA / "part_tags.npy")
score = lambda v: {k: round(hidden_recall(v, d, k, "val"), 4) for k in ("tag", "fact", "word")}
base = score(tags)
print("tags alone", base, flush=True)
rows = []


def attempt(name, v, **cfg):
    s = score(v)
    gain = (s["fact"] / base["fact"] + s["word"] / base["word"]) / 2 - 1
    rows.append({"method": name, **cfg, **s, "gain": round(gain, 3), "tags_no_worse": s["tag"] >= base["tag"]})
    print(rows[-1], flush=True)


parts = {}
for a, s in ((0.75, 1), (1.0, 1), (1.0, 4)):
    parts["facts", a, s] = ppmi_svd(d["facts_train"], a, s, 0.5)
    parts["plot", a, s] = ppmi_svd(d["plot_train"], a, s, 0.5)
    attempt("facts alone", parts["facts", a, s], alpha=a, shift=s)
    attempt("plot alone", parts["plot", a, s], alpha=a, shift=s)
top = {k: max((r for r in rows if r["method"] == f"{k} alone"), key=lambda r: r["fact"] + r["word"]) for k in ("facts", "plot")}
f, p = (parts[k, top[k]["alpha"], top[k]["shift"]] for k in ("facts", "plot"))
for wf in (0, 0.3, 0.5, 0.7):
    for wp in (0, 0.3, 0.5, 0.7, 1.0):
        if wf or wp:
            attempt("blend", blend([(tags, 1), (f, wf), (p, wp)]), facts=wf, plot=wp)
ok = [r for r in rows if r["method"] == "blend" and r["tags_no_worse"]]
best = max(ok, key=lambda r: r["gain"]) if ok else None
save_json("tuning_blend.json", {"tags_alone": base, "rows": rows, "facts": top["facts"], "plot": top["plot"], "best": best})
print("best", best)
