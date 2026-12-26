"""Tune one model that learns tags, facts and plot together, on the validation
films only. Each film's 100 numbers are trained to predict every word in its
bag (gensim's PV-DBOW), so a film with no plot simply has less to predict.

The bar was set before looking: a setting must be no worse than the first
version of FilmEmbed (`before`) at hidden tags; of those, the best average gain
over it on hidden facts and hidden plot words wins."""
import json
import sys
import time

import numpy as np

from common import DATA, hidden_recall, joint, load_hidden, save_json
from models import skipgram, write_corpus

d = load_hidden()
if sys.argv[1:] == ["before"]:             # the first version: tags alone, settings from v1_tune.py
    v, _ = skipgram(write_corpus(d["tags_train"], "corpus_before"), ns_exponent=0.0, sample=1e-3, negative=10, epochs=20)
    np.save(DATA / "before.npy", v)
    sys.exit()

score = lambda v: {k: round(hidden_recall(v, d, k, "val"), 4) for k in ("tag", "fact", "word")}
base = score(np.load(DATA / "before.npy"))
common = {k: round(hidden_recall(None, d, k, "val"), 4) for k in ("tag", "fact", "word")}
print("common guesses", common, "\nbefore", base, flush=True)
rows = []


def attempt(**cfg):
    if any(all(r[k] == cfg[k] for k in cfg) for r in rows):
        return
    t = time.time()
    fit = {k: cfg[k] for k in ("ns_exponent", "sample", "epochs")}
    v, _ = skipgram(write_corpus(joint(d, "_train", cfg["facts"], cfg["words"]), "corpus_joint", cap=400), dbow_words=0, negative=10, **fit)
    s = score(v)
    rows.append({**cfg, **s, "gain": round((s["fact"] / base["fact"] + s["word"] / base["word"]) / 2 - 1, 3),
                 "tags_no_worse": s["tag"] >= base["tag"], "seconds": round(time.time() - t)})
    print(rows[-1], flush=True)
    save_json("tuning_joint.json", {"common_guesses": common, "before": base, "rows": rows, "best": pick()})


def pick():
    ok = [r for r in rows if r["tags_no_worse"]]
    return max(ok, key=lambda r: r["gain"]) if ok else None


start = dict(facts=2, words=40, ns_exponent=0.0, sample=1e-2, epochs=60)
attempt(**{**start, "facts": 0, "words": 0})                   # tags alone, new model
attempt(**{**start, "words": 0})                               # tags and facts
for w in (20, 40, 80):
    attempt(**{**start, "words": w})
for key, options in (("facts", (1, 4)), ("ns_exponent", (0.5,)), ("sample", (1e-3,)), ("epochs", (120,))):
    best = pick() or start
    for o in options:
        attempt(**{**{k: best[k] for k in start}, key: o})
print("best", pick())
