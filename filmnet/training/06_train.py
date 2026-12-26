"""Score the chosen joint model against the first version on the test films, then
train it once more with nothing hidden. That is the one the page uses."""
import json

import numpy as np

from common import DATA, RESULTS, SEED, hidden_recall, joint, load_hidden, load_split, save_json, stderr
from models import skipgram, squeeze, write_corpus

tuned = {k: json.loads((RESULTS / f"tuning_{k}.json").read_text())["best"] for k in ("joint", "steady")}
best, d = {**tuned["joint"], **tuned["steady"]}, load_hidden()
assert not best["centred"]


def fit(x):
    corpus = write_corpus(joint(d, x, best["facts"], best["words"]), "corpus_final" + x, cap=400)
    return squeeze([skipgram(corpus, seed=SEED + n, dbow_words=0, negative=10, **{k: best[k] for k in ("ns_exponent", "sample", "epochs")})[0]
                    for n in range(best["runs"])])


WHAT = ("tag", "fact", "word")
hits = {name: {k: hidden_recall(v, d, k, "test", hits_only=True) for k in WHAT}
        for name, v in (("common_guesses", None), ("first_version", np.load(DATA / "before.npy")), ("joint", fit("_train")))}
rows = {n: {k: {"recall@10": round(float(h.mean()), 4), "stderr": round(stderr(h.mean(), len(h)), 4), "films": len(h)} for k, h in x.items()} for n, x in hits.items()}
# Both were scored on the same films, so the error on the difference is smaller.
diff = {k: hits["joint"][k].astype(float) - hits["first_version"][k] for k in WHAT}
kinds = json.loads((DATA / "facts_vocab.json").read_text())["kinds"]
h = d["fact"][int(d["half"]):]
kind = np.array([kinds[i] for i in h[h >= 0]])
save_json("metrics_joint.json", {
    "test_recall@10": rows,
    "joint_minus_first_version": {k: {"mean": round(float(x.mean()), 4), "stderr": round(float(x.std() / len(x) ** 0.5), 4)} for k, x in diff.items()},
    "facts_by_kind": {n: {"films": int((kind == n).sum()), **{m: round(float(hits[m]["fact"][kind == n].mean()), 4) for m in hits}}
                      for n in ("place", "period", "character", "subject")},
    "settings": {k: best[k] for k in ("facts", "words", "ns_exponent", "sample", "epochs", "runs")}, "chosen_on": "validation films"})
np.savez(DATA / "winner.npz", vecs=fit(""), vocab=load_split()["films"])
print((RESULTS / "metrics_joint.json").read_text())
