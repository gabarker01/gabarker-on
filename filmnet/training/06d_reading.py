"""Does the net get smarter from a language model's reading of the plots?

  beside  the reading is put next to the finished numbers and squeezed with them to 100
  inside  the reading joins the net's first layer; see net.py
  both    one, then the other

  try    train the "inside" version with the hidden words missing everywhere
  pick   compare on the validation films
  test   the best against the page's net, once, on the test films

Rules set before any result, as in 06c_links.py: the best average gain in tag, fact, word
and mix wins, by the numbers alone. It's used only if that gain holds on the test films by
more than twice its error and the page's matches lose no more than theirs.

It didn't (results/metrics_reading.json), so the page doesn't use this and run_all.sh
leaves it out."""
import json
import sys
from importlib import import_module

import numpy as np
import scipy.sparse as sp

from common import DATA, DIM, RESULTS, save_json, unit
from meanings import known_vectors
from net import train
from scores import Scores

layers, links = import_module("06b_layers"), import_module("06c_links")
SHARES = (0.3, 0.5, 0.7, 1.0)
WIDE = 128                      # directions of the reading to keep


def reading(x):
    """films x WIDE: the average of each film's passages, less what all plots have in
    common. The strongest directions (roughly: genre) are toned down by a square root.
    A film without a plot is left at zero."""
    d = np.load(DATA / "reading.npz")
    n = len(np.load(DATA / "split.npz")["films"])
    v, of = d["train" if x else "full"].astype(np.float32), d["of"]
    m = sp.csr_matrix((np.ones(len(of), np.float32), (of, np.arange(len(of)))), shape=(n, len(of))) @ v
    has = np.bincount(of, minlength=n) > 0
    m = unit(m[has])
    m -= m.mean(0)
    var, axes = np.linalg.eigh((m.T @ m / len(m)).astype(np.float64))
    var, axes = var[::-1][:WIDE], axes[:, ::-1][:, :WIDE]
    out = np.zeros((n, WIDE), np.float32)
    out[has] = unit(m @ (axes / var ** 0.25))
    return out


def inside(x):
    base = layers.TRIES[layers.CHOSEN]
    parts = [sp.load_npz(DATA / f"all_{k}{x}.npz") for k in ("tags", "facts", "plot", "kinds")]
    return train(parts, base["weights"], known=known_vectors(), epochs=16, read=reading(x))[0]


def beside(v, r, share):
    """Films without a reading keep their numbers; the squeeze is learned from the rest."""
    x = np.hstack([unit(v), share * r])
    has = np.abs(r).sum(1) > 0
    _, axes = np.linalg.eigh((x[has].T @ x[has]).astype(np.float64))
    return (x @ axes[:, ::-1][:, :DIM]).astype(np.float32)


def versions(one, x="_train"):
    r = reading(x)
    old = layers.blend(np.load(DATA / "try_all__tags_count_most.npy"), one, layers.SHARE)
    new = layers.blend(np.load(DATA / "read_inside.npy"), one, layers.SHARE)
    return {"live": old, **{f"beside {s}": beside(old, r, s) for s in SHARES}, "inside": new, **{f"both {s}": beside(new, r, s) for s in SHARES}}


if __name__ == "__main__":
    step, one = sys.argv[1], np.load(DATA / "one_layer.npz")["train"]
    mean = lambda a: {k: round(float(x.mean()), 4) for k, x in a.items()}
    if step == "try":
        np.save(DATA / "read_inside.npy", inside("_train"))
        print("done", flush=True)
    elif step == "pick":
        s, got = Scores(), {}
        p = links.Page(s, "val")
        for n, v in versions(one).items():
            g = got[n] = {"numbers": mean(s.all(v, "val")), "page": mean(p.all(v))}
            g["average_gain"] = round(float(np.mean([g["numbers"][k] / got["live"]["numbers"][k] for k in links.KEYS])) - 1, 4)
            g["average_gain_page"] = round(float(np.mean([g["page"][k] / got["live"]["page"][k] for k in g["page"]])) - 1, 4)
            print(n, g, flush=True)
        best = max((n for n in got if n != "live"), key=lambda n: got[n]["average_gain"])
        save_json("tuning_reading.json", {"tries": got, "best": best, "chosen_on": "validation films"})
        print("best", best)
    elif step == "test":
        best = json.loads((RESULTS / "tuning_reading.json").read_text())["best"]
        s, v, out = Scores(), versions(one), {}
        p = links.Page(s, "test")
        for name, f in (("numbers", lambda x: s.all(x, "test")), ("page", p.all)):
            a, b = f(v["live"]), f(v[best])
            on = [k for k in links.KEYS if k in a]
            gain = {k: (b[k] - a[k]) / a[k].mean() for k in a}         # as a share of what it was, so all count alike
            err = {k: float(g.std() / len(g) ** 0.5) for k, g in gain.items()}
            out[name] = {**{k: {"live": round(float(a[k].mean()), 4), "with_reading": round(float(b[k].mean()), 4), "stderr_of_difference": round(err[k] * float(a[k].mean()), 4), "scored_on": len(a[k])} for k in a},
                         "average_gain": round(float(np.mean([gain[k].mean() for k in on])), 4), "stderr_of_average_gain": round(float(np.sqrt(sum(err[k] ** 2 for k in on)) / len(on)), 4)}
        n, g = out["numbers"], out["page"]
        out["use_it"] = bool(n["average_gain"] > 2 * n["stderr_of_average_gain"] and g["average_gain"] > -2 * g["stderr_of_average_gain"])
        save_json("metrics_reading.json", {"version": best, **out})
        print(json.dumps(out, indent=1))
