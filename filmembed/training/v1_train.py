"""Score every method on the full set, pick the best on the validation films,
quote recall@10 on the test films, then refit the winner with no tags hidden."""
import json

import numpy as np

from common import DATA, RESULTS, load_split, popularity_recall, recall, save_json, stderr
from models import ppmi_svd, skipgram, write_corpus

split = load_split()
n_test = len(split["test_films"])
best = lambda f: json.loads((RESULTS / f).read_text())["best"]
rows = []


def score(name, val, test, cfg):
    rows.append({"method": name, "val_recall@10": round(val, 4), "test_recall@10": round(test, 4),
                 "test_stderr": round(stderr(test, n_test), 4), "settings": cfg})
    print(rows[-1], flush=True)
    save_json("metrics.json", {"rows": rows})


score("popularity", popularity_recall(split, "val")[0], popularity_recall(split, "test")[0], {})
p = {k: best("tuning_ppmi.json")[k] for k in ("alpha", "shift", "power")}
v = ppmi_svd(split["train"], **p)
score("ppmi_svd", recall(v, split, "val")[0], recall(v, split, "test")[0], p)

corpus = write_corpus(split["train"], "corpus")
default = dict(ns_exponent=0.75, sample=1e-4, negative=10)
tuned = {k: best("tuning_skipgram.json")[k] for k in default}
for name, cfg in (("skipgram_default", default), ("skipgram_tuned", tuned)):
    if name == "skipgram_tuned" and cfg == default:
        continue
    v, secs = skipgram(corpus, epochs=20, **cfg)
    score(name, recall(v, split, "val")[0], recall(v, split, "test")[0], {**cfg, "epochs": 20, "seconds": round(sum(secs))})

win = max((r for r in rows if r["method"] != "popularity"), key=lambda r: r["val_recall@10"])["method"]
if win == "ppmi_svd":
    final = ppmi_svd(split["full"], **p)
else:
    final, _ = skipgram(write_corpus(split["full"], "corpus_full"), epochs=20, **(tuned if win == "skipgram_tuned" else default))
np.savez(DATA / "tags_full.npz", vecs=final, vocab=split["films"])
save_json("metrics.json", {"rows": rows, "shipped": win, "chosen_on": "validation films",
                           "test_films": n_test, "refitted_on_all_tags": True})
print("shipping", win)
