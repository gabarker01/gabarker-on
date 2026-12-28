"""Writes the details for the page: details.json (names, the next kind up, how many
films have each) and details.bin. For each film that holds three lists, one per
level: how many, then each detail's distance from the one before, 7 bits to a
byte. checks are for tests/filmnet.test.mjs."""
import gzip
import json

import numpy as np

from common import DATA, RESULTS, SITE, save_json, unit
from details import BROADER, LEVEL, STEPS, Details
from tell import tell

d = Details()
raw = json.loads((DATA / "details.json").read_text())
out = bytearray()


def number(x):
    while x > 127:
        out.append(x & 127 | 128)
        x >>= 7
    out.append(x)


for i in range(d.n):
    a = d.has[i]
    for l in range(1, len(LEVEL) + 1):
        ids = np.sort(a.indices[a.data == l])
        number(len(ids))
        for x in np.diff(ids, prepend=0):
            number(int(x))
share = json.loads((RESULTS / "details_tuning.json").read_text())["chosen"]
f = json.loads((SITE / "films.json").read_text())
v = unit(np.frombuffer((SITE / "vectors.bin").read_bytes(), np.int8).reshape(d.n, -1)).astype(np.float64)
w = d.weights(d.has)
pick = lambda *t: [f["titles"].index(x) for x in t]
checks = []
for films in (pick("Alien"), pick("Emma", "Mean Girls"), pick("The Godfather", "Finding Nemo")):
    q = v[films].sum(0)
    s = (1 - share) * (v @ (q / np.linalg.norm(q))) + share * np.sqrt(np.maximum((w[films] @ w.T).toarray(), 0)).mean(0)
    s[films] = -9
    checks.append({"films": films, "top": [[int(i), round(float(s[i]), 4)] for i in np.argsort(-s, kind="stable")[:10]]})
# The examples on the page. A group is the average of its films, in details as in numbers.
groups = {g["key"]: g["films"] for g in f["groups"]}
root = lambda films: np.sqrt(np.maximum((w @ (lambda q: q / np.linalg.norm(q))(np.asarray(w[films].sum(0)).ravel())), 0))
presets = []
for p in f["presets"]:
    terms = [(t["sign"], [t["film"]] if "film" in t else groups[t["group"]]) for t in p["terms"]]
    q = sum(s * v[m].mean(0) for s, m in terms)
    s = (1 - share) * (v @ (q / np.linalg.norm(q))) + share * sum(g * root(m) for g, m in terms) / sum(g > 0 for g, _ in terms)
    s[[i for _, m in terms for i in m]] = -9
    presets.append([[int(i), round(float(s[i]), 4)] for i in np.argsort(-s, kind="stable")[:10]])
    print(p["name"], [f["titles"][i] for i, _ in presets[-1][:5]])
names, grades = tell(raw["names"], d.has)
(SITE / "details.bin").write_bytes(bytes(out))
(SITE / "details.json").write_text(json.dumps({"count": d.n, "names": names, "tell": "".join(map(str, grades)), "up": raw["up"], "films": raw["films_with"], "level": LEVEL, "broader": BROADER, "steps": STEPS, "share": share, "checks": checks, "presets": presets}, ensure_ascii=False, separators=(",", ":")))
save_json("details.json", {"details": len(raw["names"]), "listed": int(d.has.nnz), "median_per_film": float(np.median(np.diff(d.has.indptr))),
                           "gzipped_bytes": {n: len(gzip.compress((SITE / n).read_bytes(), 9)) for n in ("details.bin", "details.json")}})
print((RESULTS / "details.json").read_text())
for p in SITE.iterdir():
    print(p.name, len(gzip.compress(p.read_bytes(), 9)))
