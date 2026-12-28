"""Does the net get smarter if it also learns from the small details (07b_details.py)?

  words  details are a fifth kind of word to fill in
  links  films that share rare details are pulled together; see net.py

  try    train each on the validation films' setting: the hidden words are missing from
         the details too. Scored after the same blend as 06b_layers.py, as the 100
         numbers alone (map, journeys) and as the page's matches (70% numbers, 30% details)
  test   the best one against the net without them, on the test films

Rules set before any result: the best average gain in tag, fact, word and mix wins, by
the numbers alone. It's used only if that average gain holds on the test films by more
than twice its error, and the page's matches lose no more than theirs."""
import json
import sys
import time
from importlib import import_module

import numpy as np
import scipy.sparse as sp

from common import DATA, RESULTS, SITE, load_split, save_json, unit
from details import Details
from meanings import known_vectors
from net import Links, train
from scores import Scores

layers = import_module("06b_layers")
LEAST = 10                      # films a detail must be in to be a word
TRIES = {"links, a little": {"links": 0.3}, "links": {"links": 1.0}, "links, a lot": {"links": 3.0}, "words": {"words": 0.5}, "words and links": {"words": 0.5, "links": 1.0}}
KEYS = ("tag", "fact", "word", "mix")
films = load_split()["films"]
row = {int(m): i for i, m in enumerate(films)}
at = np.array([row[m] for m in json.loads((SITE / "films.json").read_text())["movieIds"]])
place = lambda m: sp.csr_matrix((np.ones(len(at), np.float32), (at, np.arange(len(at)))), shape=(len(films), len(at))) @ m
file = lambda n: DATA / ("link_" + "".join(c if c.isalnum() else "_" for c in n) + ".npy")


def fit(x, words=0, links=0, **kw):
    """x: "_train" to leave out the hidden words, "" for everything."""
    d, base = Details(), layers.TRIES[layers.CHOSEN]
    has = sp.load_npz(DATA / f"details{x}.npz").tocsr()
    parts, weights, more = [sp.load_npz(DATA / f"all_{k}{x}.npz") for k in ("tags", "facts", "plot", "kinds")], [*base["weights"]], []
    if words:
        keep = np.flatnonzero(np.exp(-d.idf) * d.n >= LEAST - 0.5)
        parts.append(place((has[:, keep] > 0).astype(np.float32)))
        weights.append(words)
        more = [d.names[k] for k in keep]
    return train(parts, weights, known=known_vectors(more), epochs=16, links=Links(place(d.weights(has)), links, 0) if links else None, **kw)[0]


class Page:
    """hidden_recall() for the page's films and its blend of numbers and details."""
    def __init__(self, s, which, share=0.3):
        h, here = s.d, {a: i for i, a in enumerate(at)}
        half = slice(None, int(h["half"])) if which == "val" else slice(int(h["half"]), None)
        on = [i for i, a in enumerate(h["films"][half]) if a in here]
        self.q, self.share = np.array([here[a] for a in h["films"][half][on]]), share
        self.hid = {k: h[k][half][on] for k in ("tag", "fact", "word")}
        self.has = {k: h[f"{n}_train"][at].astype(bool).astype(np.float32).tocsr() for k, n in (("tag", "tags"), ("fact", "facts"), ("word", "plot"))}
        self.has["tag"] = self.has["tag"][:, :h["n_tags"]]
        w = Details().weights(sp.load_npz(DATA / "details_train.npz"))
        self.detail = np.sqrt(np.maximum((w[self.q] @ w.T).toarray(), 0)).astype(np.float32)

    def all(self, v):
        u, r, out = unit(v)[at], np.arange(len(self.q)), {}
        s = (1 - self.share) * (u[self.q] @ u.T) + self.share * self.detail
        s[r, self.q] = -9
        near = np.argpartition(-s, 20, 1)[:, :20]
        for k, m in self.has.items():
            hits = []
            for i in np.flatnonzero(self.hid[k] >= 0):
                c = np.asarray(np.maximum(s[i, near[i]], 0) @ m[near[i]]).ravel()
                c[m[self.q[i]].indices] = -1
                t = self.hid[k][i]
                hits.append(c[t] > 0 and (c > c[t]).sum() < 10)
            out[k] = np.array(hits, float)
        return out


if __name__ == "__main__":
    step, one = sys.argv[1], np.load(DATA / "one_layer.npz")
    live = np.load(DATA / "try_all__tags_count_most.npy")
    blend = lambda v: layers.blend(v, one["train"], layers.SHARE)
    mean = lambda a: {k: round(float(x.mean()), 4) for k, x in a.items()}
    if step == "try":
        for n in sys.argv[2:] or TRIES:
            t = time.time()
            np.save(file(n), fit("_train", **TRIES[n]))
            print(n, round(time.time() - t), "s", flush=True)
    elif step == "pick":
        s, p = Scores(), Page(Scores(), "val")
        got = {n: {"numbers": mean(s.all(v, "val")), "page": mean(p.all(v))} for n, v in [("live", blend(live)), *((n, blend(np.load(file(n)))) for n in TRIES)]}
        for g in got.values():
            g["average_gain"] = round(float(np.mean([g["numbers"][k] / got["live"]["numbers"][k] for k in KEYS])) - 1, 4)
            g["average_gain_page"] = round(float(np.mean([g["page"][k] / got["live"]["page"][k] for k in g["page"]])) - 1, 4)
        best = max(TRIES, key=lambda n: got[n]["average_gain"])
        save_json("tuning_links.json", {"tries": got, "chosen": best, "chosen_on": "validation films"})
        for n, g in got.items():
            print(n, g)
        print("chosen", best)
    else:
        best = json.loads((RESULTS / "tuning_links.json").read_text())["chosen"]
        s, p, v = Scores(), Page(Scores(), "test"), blend(np.load(file(best)))
        out = {}
        for name, a, b in (("numbers", s.all(blend(live), "test"), s.all(v, "test")), ("page", p.all(blend(live)), p.all(v))):
            # Each score as a share of what it was, so the four count alike.
            gain = {k: (b[k] - a[k]) / a[k].mean() for k in a}
            err = {k: float(g.std() / len(g) ** 0.5) for k, g in gain.items()}
            on = [k for k in KEYS if k in a]
            out[name] = {**{k: {"live": round(float(a[k].mean()), 4), "with_links": round(float(b[k].mean()), 4), "stderr_of_difference": round(err[k] * float(a[k].mean()), 4), "scored_on": len(a[k])} for k in a},
                         "average_gain": round(float(np.mean([gain[k].mean() for k in on])), 4), "stderr_of_average_gain": round(float(np.sqrt(sum(err[k] ** 2 for k in on)) / len(on)), 4)}
        n, g = out["numbers"], out["page"]
        out["use_it"] = n["average_gain"] > 2 * n["stderr_of_average_gain"] and g["average_gain"] > -2 * g["stderr_of_average_gain"]
        save_json("metrics_links.json", {"version": best, **out})
        print(json.dumps(out, indent=1))
