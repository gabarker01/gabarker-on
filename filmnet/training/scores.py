"""Two more scores, beside the hidden-word ones in common.py. Both use only the
10,000 films the page shows."""
import numpy as np
import scipy.sparse as sp

from common import DATA, SEED, hidden_recall, load_hidden, unit

FEW, MANY = 5, 400        # films a word must be in to count as saying something


class Scores:
    def __init__(self):
        self.d = d = load_hidden()
        useful = lambda m: m[:, [i for i, n in enumerate(np.asarray((m > 0).sum(0)).ravel()) if FEW <= n <= MANY]]
        self.top = np.argsort(-np.load(DATA / "split.npz")["likes"], kind="stable")[:10_000]
        self.words = useful(sp.hstack([d["tags"][:, :d["n_tags"]] > 0, d["facts"] > 0]).tocsr().astype(np.float32))[self.top]
        self.kinds = useful(sp.load_npz(DATA / "all_kinds.npz").tocsr())[self.top]

    def mix(self, v, which, n=1500):
        """Add two films picked at random. Of the ten answers, the share with a tag
        or fact in common with both of them. 0: chosen on; 1: reported."""
        u, w = unit(v)[self.top], self.words
        ok = np.flatnonzero(np.asarray(w.sum(1)).ravel() >= 3)
        a, b = np.random.default_rng(SEED + (which == "test")).choice(ok, (n, 2)).T
        s, row = (u[a] + u[b]) @ u.T, np.arange(n)
        s[row, a] = s[row, b] = -np.inf
        near = np.argpartition(-s, 10, 1)[:, :10]
        like = lambda x: ((w[x] @ w.T).toarray() > 0)[row[:, None], near]
        return (like(a) & like(b)).mean(1)

    def cast(self, v, which, n=2000):
        """Of a film's ten nearest, the share with an unusual kind of character in
        common. The model is told the kinds, so this checks it took them in."""
        u, k = unit(v)[self.top], self.kinds
        ok = np.random.default_rng(SEED).permutation(np.flatnonzero(np.asarray(k.sum(1)).ravel() > 0))
        a, row = (ok[:n] if which == "val" else ok[n:2 * n]), np.arange(n)
        s = u[a] @ u.T
        s[row, a] = -np.inf
        near = np.argpartition(-s, 10, 1)[:, :10]
        return ((k[a] @ k.T).toarray() > 0)[row[:, None], near].mean(1)

    def all(self, v, which):
        """{name: one number per film or pair}"""
        return {**{k: hidden_recall(v, self.d, k, which, hits_only=True).astype(float) for k in ("tag", "fact", "word")},
                "mix": self.mix(v, which), "cast": self.cast(v, which)}

    def means(self, v, which="val"):
        return {k: round(float(x.mean()), 4) for k, x in self.all(v, which).items()}
