"""Eight skip-gram runs on a subset of films, and a small grid for PPMI+SVD,
scored on the validation films only. The Muppet test plays no part here."""
import sys

import numpy as np

from common import SEED, load_split, recall, save_json
from models import ppmi_svd, skipgram, write_corpus

split = load_split()


def tune_ppmi():
    runs = []
    grid = [(a, s, p) for a in (0.75, 1.0) for s in (1, 3) for p in (0.0, 0.5, 1.0)]
    grid += [(1.0, s, p) for s in (6, 12, 25) for p in (0.5, 1.0)]      # the best was at the edge
    for alpha, shift, power in grid:
        r, _ = recall(ppmi_svd(split["train"], alpha, shift, power), split, "val")
        runs.append({"alpha": alpha, "shift": shift, "power": power, "val_recall@10": round(r, 4)})
        print(runs[-1], flush=True)
    save_json("tuning_ppmi.json", {"films": split["train"].shape[0], "runs": runs, "best": max(runs, key=lambda r: r["val_recall@10"])})


def tune_skipgram():
    rng = np.random.default_rng(SEED + 1)
    n = split["train"].shape[0]
    rest = np.setdiff1d(np.arange(n), split["val_films"])
    keep = np.sort(np.concatenate([split["val_films"], rng.choice(rest, 7_000, replace=False)]))
    where = np.full(n, -1)
    where[keep] = np.arange(len(keep))
    sub = {**split, "train": split["train"][keep], "val_films": where[split["val_films"]]}
    corpus = write_corpus(sub["train"], "corpus_tune")
    runs = []

    def run(**cfg):
        vecs, secs = skipgram(corpus, epochs=20, **cfg)
        r, _ = recall(vecs, sub, "val")
        runs.append({**cfg, "epochs": 20, "val_recall@10": round(r, 4), "seconds": round(sum(secs))})
        print(runs[-1], flush=True)
        save_json("tuning_skipgram.json", {"films": len(keep), "runs": runs, "best": max(runs, key=lambda r: r["val_recall@10"])})

    best = lambda: {k: max(runs, key=lambda r: r["val_recall@10"])[k] for k in ("ns_exponent", "sample", "negative")}
    for e in (-0.5, 0.0, 0.5, 0.75, 1.0):
        run(ns_exponent=e, sample=1e-4, negative=10)
    start = best()
    for change in (dict(sample=1e-5), dict(sample=1e-3), dict(negative=20)):
        run(**{**start, **change})


if __name__ == "__main__":
    {"ppmi": tune_ppmi, "skipgram": tune_skipgram}[sys.argv[1]]()
