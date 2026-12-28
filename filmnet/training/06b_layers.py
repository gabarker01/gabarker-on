"""The layered network (net.py), blended with the one-layer model from 06_train.py.

  try    train several versions on the validation films, one ingredient at a time
  pick   try blends of the best with the one-layer model
  score  score the chosen blend on the test films
  final  score the chosen blend once on the test films, then train it with
         nothing hidden, and add the reading of the plots. That is the one the page uses.

The choice was made on the validation scores before the Muppet test was run."""
import json
import sys

import numpy as np
import scipy.sparse as sp

from common import DATA, DIM, load_split, save_json, unit
from meanings import known_vectors
from net import train
from reading import READ, beside, reading
from scores import Scores

WEIGHTS = [1, 1, 1, 0.5]          # tags, facts, plot words, kinds of character
TRIES = {
    "layers": {}, "layers + kinds": {"kinds": True}, "layers + English": {"english": True}, "layers + kinds + English": {"kinds": True, "english": True},
    "all, 200 numbers per film": {"kinds": True, "english": True, "dim": 200}, "all, heat 20": {"kinds": True, "english": True, "heat": 20.0},
    "all, 30% blanked out": {"kinds": True, "english": True, "drop": 0.3}, "all, tags count most": {"kinds": True, "english": True, "weights": [2, 1, 0.5, 0.5]}}
CHOSEN, SHARE = "all, tags count most", 0.5       # SHARE: the one-layer model's weight in the blend


def fit(x, kinds=False, english=False, weights=WEIGHTS, **kw):
    """x: "_train" to leave out the hidden words, "" for everything."""
    parts = [sp.load_npz(DATA / f"all_{k}{x}.npz") for k in ("tags", "facts", "plot", "kinds")]
    known = known_vectors() if english else None
    if not kinds:
        known = known[:-parts[3].shape[1]] if english else None
        parts = parts[:3]
    return train(parts, weights[:len(parts)], known=known, epochs=16, **kw)[0]


def blend(layered, one, share):
    x = np.hstack([unit(layered), share * unit(one)])
    _, axes = np.linalg.eigh((x.T @ x).astype(np.float64))
    return (x @ axes[:, ::-1][:, :DIM]).astype(np.float32)


if __name__ == "__main__":
    step, one = sys.argv[1], np.load(DATA / "one_layer.npz")
    file = lambda n: DATA / ("try_" + "".join(c if c.isalnum() else "_" for c in n) + ".npy")
    if step == "try":
        s, rows = Scores(), {}
        for n, kw in TRIES.items():
            np.save(file(n), fit("_train", **kw))
            rows[n] = s.means(np.load(file(n)))
            print(n, rows[n], flush=True)
            save_json("tuning_layers.json", {"one_layer": s.means(one["train"]), "tries": rows})
    elif step == "pick":
        s = Scores()
        tried = {n: s.means(np.load(file(n))) for n in TRIES}
        blends = {str(w): s.means(blend(np.load(file(CHOSEN)), one["train"], w)) for w in (0.5, 0.7, 1.0)}
        base = s.means(one["train"])
        save_json("tuning_layers.json", {"one_layer": base, "tries": tried, "blends_of_the_last_with_one_layer_by_share": blends, "chosen": {"layers": CHOSEN, "share": SHARE}, "chosen_on": "validation films"})
        print(json.dumps({"one": base, **tried, **blends}, indent=0))
    elif step in ("final", "score"):
        s = Scores()
        both = blend(np.load(file(CHOSEN)), one["train"], SHARE)
        a, b, c = (s.all(v, "test") for v in (one["train"], both, beside(both, reading("_train"), READ)))
        err = lambda x: round(float(x.std() / len(x) ** 0.5), 4)
        save_json("metrics_layers.json", {k: {"one_layer": round(float(a[k].mean()), 4), "layered_blend": round(float(b[k].mean()), 4), "difference": round(float((b[k] - a[k]).mean()), 4),
                                              "and_plots_read": round(float(c[k].mean()), 4), "stderr_of_reading": err(c[k] - b[k]),
                                              "stderr_of_difference": err(b[k] - a[k]), "scored_on": len(a[k])} for k in a})
        print(json.dumps(json.loads((DATA.parent / "results/metrics_layers.json").read_text()), indent=1), flush=True)
        if step == "score":
            sys.exit()
        np.savez(DATA / "winner.npz", vecs=beside(blend(fit("", **TRIES[CHOSEN]), one["full"], SHARE), reading(""), READ), vocab=load_split()["films"])
        print("done")
