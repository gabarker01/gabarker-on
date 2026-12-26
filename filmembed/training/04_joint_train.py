"""Score the chosen blend against tags alone on the test films, then rebuild it
with nothing hidden. This is the version the page uses."""
import json

import numpy as np

from common import DATA, RESULTS, blend, hidden_recall, load_hidden, load_split, save_json, stderr
from models import ppmi_svd

cfg = json.loads((RESULTS / "tuning_blend.json").read_text())
best, d = cfg["best"], load_hidden()
part = lambda k, x: ppmi_svd(d[k + x], cfg[k]["alpha"], cfg[k]["shift"], 0.5)
build = lambda tags, x: blend([(tags, 1), (part("facts", x), best["facts"]), (part("plot", x), best["plot"])])

tags = np.load(DATA / "part_tags.npy")
new = build(tags, "_train")
rows, hits = {}, {}
for name, v in (("popularity", None), ("tags_alone", tags), ("blend", new)):
    hits[name] = {k: hidden_recall(v, d, k, "test", hits_only=True) for k in ("tag", "fact", "word")}
    rows[name] = {k: {"recall@10": round(float(h.mean()), 4), "stderr": round(stderr(h.mean(), len(h)), 4), "films": len(h)} for k, h in hits[name].items()}
# The same films are scored both ways, so the error on the difference is smaller.
diff = {k: (hits["blend"][k].astype(float) - hits["tags_alone"][k]) for k in ("tag", "fact", "word")}
kinds = json.loads((DATA / "facts_vocab.json").read_text())["kinds"]
h = d["fact"][int(d["half"]):]
k = np.array([kinds[i] for i in h[h >= 0]])
save_json("metrics_blend.json", {
    "test_recall@10": rows,
    "blend_minus_tags_alone": {n: {"mean": round(float(x.mean()), 4), "stderr": round(float(x.std() / len(x) ** 0.5), 4)} for n, x in diff.items()},
    "facts_by_kind": {n: {"films": int((k == n).sum()), **{m: round(float(hits[m]["fact"][k == n].mean()), 4) for m in hits}} for n in ("place", "period", "character", "subject")},
    "settings": best, "chosen_on": "validation films"})
full = np.load(DATA / "tags_full.npz")["vecs"]
np.savez(DATA / "winner.npz", vecs=build(full, ""), vocab=load_split()["films"])
print((RESULTS / "metrics_blend.json").read_text())
