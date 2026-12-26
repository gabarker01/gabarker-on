"""Does averaging several training runs help? Same bar and same validation films
as 03_joint_tune.py, trying its winner and the runner-up on facts."""
import json

import numpy as np

from common import DATA, RESULTS, SEED, hidden_recall, joint, load_hidden, save_json, unit
from models import skipgram, squeeze, write_corpus

d = load_hidden()
tuned = json.loads((RESULTS / "tuning_joint.json").read_text())
base, best = tuned["before"], tuned["best"]
before = np.load(DATA / "before.npy")
fit = {k: best[k] for k in ("ns_exponent", "sample", "epochs")}
rows = []


def attempt(v, **cfg):
    s = {k: round(hidden_recall(v, d, k, "val"), 4) for k in ("tag", "fact", "word")}
    rows.append({**cfg, **s, "gain": round((s["fact"] / base["fact"] + s["word"] / base["word"]) / 2 - 1, 3), "tags_no_worse": s["tag"] >= base["tag"]})
    print(rows[-1], flush=True)
    ok = [r for r in rows if r["tags_no_worse"]]
    save_json("tuning_steady.json", {"before": base, "rows": rows, "best": max(ok, key=lambda r: r["gain"])})


for facts in (best["facts"], 4):
    corpus = write_corpus(joint(d, "_train", facts, best["words"]), "corpus_steady", cap=400)
    runs = []
    for n in range(4):
        runs.append(skipgram(corpus, seed=SEED + n, dbow_words=0, negative=10, **fit)[0])
        np.save(DATA / f"steady_{facts}_{n}.npy", runs[-1])
        if n in (0, 1, 3):
            attempt(squeeze(runs) if n else runs[0], facts=facts, words=best["words"], runs=n + 1, centred=False)
    c = squeeze(runs)
    attempt(unit(c) - unit(c).mean(0), facts=facts, words=best["words"], runs=4, centred=True)
