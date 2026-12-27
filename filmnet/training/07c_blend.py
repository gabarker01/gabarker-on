"""How much should the details count beside the 100 numbers?

  tag, fact, word   the hidden-word scores of common.py, among the page's films. The
                    hidden words are missing from the numbers and the details alike
  small             of a film's ten best matches, the share with something in common
                    that fewer than 1 film in 100 has. Here nothing is hidden: it shows
                    whether small things count, not whether they can be guessed

  val   try every share on the validation films. The best average of tag, fact and
        word, against the numbers alone, is what the page starts on
  test  that one share against none, on the test films"""
import json
import sys
from importlib import import_module

import numpy as np
import scipy.sparse as sp

from common import DATA, RESULTS, SITE, load_hidden, load_split, save_json, unit
from details import Details

layers = import_module("06b_layers")
which = sys.argv[1]
f = json.loads((SITE / "films.json").read_text())
row = {int(m): i for i, m in enumerate(load_split()["films"])}
at = np.array([row[m] for m in f["movieIds"]])
here = {a: i for i, a in enumerate(at)}
h, d = load_hidden(), Details()
part = slice(None, int(h["half"])) if which == "val" else slice(int(h["half"]), None)
films = [(here[a], t, c, w) for a, t, c, w in zip(h["films"][part], h["tag"][part], h["fact"][part], h["word"][part]) if a in here]
q = np.array([x[0] for x in films])
train = unit(layers.blend(np.load(DATA / "try_all__tags_count_most.npy"), np.load(DATA / "one_layer.npz")["train"], layers.SHARE))[at]
full = unit(np.frombuffer((SITE / "vectors.bin").read_bytes(), np.int8).reshape(d.n, -1))
known = {k: h[f"{s}_train"][at].astype(bool).astype(np.float32).tocsr() for k, s in (("tag", "tags"), ("fact", "facts"), ("word", "plot"))}
known["tag"] = known["tag"][:, :h["n_tags"]]
rare = d.weights(d.has)[:, np.exp(-d.idf) < 0.01]
root = lambda w: np.sqrt(np.maximum((w[q] @ w.T).toarray(), 0)).astype(np.float32)
detail, detail_full = root(d.weights(sp.load_npz(DATA / "details_train.npz"))), root(d.weights(d.has))
dense, dense_full = train[q] @ train.T, full[q] @ full.T
shares_rare = (rare[q] @ rare.T).toarray() > 0
rows = np.arange(len(q))


def scores(share):
    s = (1 - share) * dense + share * detail
    s[rows, q] = -9
    near = np.argpartition(-s, 20, 1)[:, :20]
    out = {}
    for col, (k, m) in enumerate(known.items(), 1):
        hits = []
        for i in rows:
            t = films[i][col]
            if t < 0:
                continue
            c = np.asarray(np.maximum(s[i, near[i]], 0) @ m[near[i]]).ravel()
            c[m[q[i]].indices] = -1
            hits.append(c[t] > 0 and (c > c[t]).sum() < 10)
        out[k] = np.array(hits, float)
    s = (1 - share) * dense_full + share * detail_full
    s[rows, q] = -9
    out["small"] = np.take_along_axis(shares_rare, np.argpartition(-s, 10, 1)[:, :10], 1).mean(1)
    return out


mean = lambda s: {k: round(float(x.mean()), 4) for k, x in s.items()}
if which == "val":
    r = {str(x): mean(scores(x)) for x in (0, 0.15, 0.3, 0.4, 0.5, 0.6, 0.7, 0.85, 1)}
    gain = {x: float(np.mean([r[x][k] / r["0"][k] for k in known])) - 1 for x in r}
    save_json("details_tuning.json", {"films": len(q), "share": r, "average_gain": {k: round(g, 3) for k, g in gain.items()}, "chosen": float(max(gain, key=gain.get))})
    print((RESULTS / "details_tuning.json").read_text())
else:
    share = json.loads((RESULTS / "details_tuning.json").read_text())["chosen"]
    a, b = scores(0), scores(share)
    save_json("metrics_details.json", {"share": share, **{k: {"numbers_alone": round(float(a[k].mean()), 4), "with_details": round(float(b[k].mean()), 4),
              "stderr_of_difference": round(float((b[k] - a[k]).std() / len(a[k]) ** 0.5), 4), "films": len(a[k])} for k in a}})
    print((RESULTS / "metrics_details.json").read_text())
