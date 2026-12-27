"""How much should the details count beside the 100 numbers?

  tag, fact, word   the hidden-word scores of common.py, among the page's films. The
                    hidden words are missing from the numbers and the details alike
  small             of a film's ten best matches, the share with something in common
                    that fewer than 1 film in 100 has. Here nothing is hidden: it shows
                    whether small things count, not whether they can be guessed
  act               the same for sharing an action: who does what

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
acts_at = [0, 0.3, 0.6, 1.0]          # how much an action counts, tried in turn; 0 is none
part = slice(None, int(h["half"])) if which == "val" else slice(int(h["half"]), None)
films = [(here[a], t, c, w) for a, t, c, w in zip(h["films"][part], h["tag"][part], h["fact"][part], h["word"][part]) if a in here]
q = np.array([x[0] for x in films])
train = unit(layers.blend(np.load(DATA / "try_all__tags_count_most.npy"), np.load(DATA / "one_layer.npz")["train"], layers.SHARE))[at]
full = unit(np.frombuffer((SITE / "vectors.bin").read_bytes(), np.int8).reshape(d.n, -1))
known = {k: h[f"{s}_train"][at].astype(bool).astype(np.float32).tocsr() for k, s in (("tag", "tags"), ("fact", "facts"), ("word", "plot"))}
known["tag"] = known["tag"][:, :h["n_tags"]]
act = np.zeros(len(d.idf), bool)
act[d.has.indices[d.has.data == 4]] = True
for _ in range(9):
    act[d.up[act][d.up[act] >= 0]] = True
w = Details(1.0).weights(d.has)
rare = {"small": w[:, (np.exp(-d.idf) < 0.01) & ~act], "act": w[:, act]}
root = lambda w: np.sqrt(np.maximum((w[q] @ w.T).toarray(), 0)).astype(np.float32)
hidden = sp.load_npz(DATA / "details_train.npz").tocsr()


def details_with(a):
    x = Details(a)
    return root(x.weights(hidden)), root(x.weights(d.has))


dense, dense_full = train[q] @ train.T, full[q] @ full.T
shares_rare = {k: (r[q] @ r.T).toarray() > 0 for k, r in rare.items()}
rows = np.arange(len(q))


def scores(share, detail=0, detail_full=0):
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
    ten = np.argpartition(-s, 10, 1)[:, :10]
    for k, r in shares_rare.items():
        out[k] = np.take_along_axis(r, ten, 1).mean(1)
    return out


mean = lambda s: {k: round(float(x.mean()), 4) for k, x in s.items()}
if which == "val":
    none = mean(scores(0))
    r = {"0": {"0": none}}
    for a in acts_at:
        got = details_with(a)
        r[str(a)] = {str(x): mean(scores(x, *got)) for x in (0.15, 0.3, 0.4, 0.5, 0.7, 1)} | (r["0"] if a == 0 else {})
    gain = {(a, x): float(np.mean([m[k] / none[k] for k in known])) - 1 for a, t in r.items() for x, m in t.items()}
    # Guessing hidden words can't tell who-does-what apart from noise, so it gets the most
    # say that costs nothing: no share may lose over 0.015 against having no actions.
    share = max(r["0"], key=lambda x: gain["0", x])
    count = max((a for a in r if all(gain[a, x] > gain["0", x] - 0.015 for x in r[a])), key=float)
    save_json("details_tuning.json", {"films": len(q), "acts": {a: {x: {**m, "average_gain": round(gain[a, x], 4)} for x, m in t.items()} for a, t in r.items()}, "chosen": float(share), "acts_count": float(count)})
    for a, t in r.items():
        for x, m in t.items():
            print("acts", a, "share", x, m, f"{gain[a, x]:+.3f}")
    print("share", share, "actions count", count)
else:
    t = json.loads((RESULTS / "details_tuning.json").read_text())
    a, b, c = scores(0), scores(t["chosen"], *details_with(0)), scores(t["chosen"], *details_with(d.level[3]))
    save_json("metrics_details.json", {"share": t["chosen"], "acts_count": d.level[3], **{k: {"numbers_alone": round(float(a[k].mean()), 4), "with_details": round(float(b[k].mean()), 4), "and_actions": round(float(c[k].mean()), 4),
              "stderr_of_last_step": round(float((c[k] - b[k]).std() / len(a[k]) ** 0.5), 4), "films": len(a[k])} for k in a}})
    print((RESULTS / "metrics_details.json").read_text())
