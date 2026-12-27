"""How details are compared. The page does the same in js/details.js.

  weight of a detail in a film = LEVEL x ln(films / films with it)
  each kind above it           = the same again, shrunk by BROADER per step

Two films' details score the cosine between their weights, square-rooted to sit
on the same scale as the 100 numbers. In a mix every film is compared on its own
and the scores averaged. The root then favours a film with a little of both over
one with a lot of either."""
import json

import numpy as np
import scipy.sparse as sp

from common import DATA

LEVEL = [1.0, 0.6, 0.4]         # stated, or in the plot more than once, or once
BROADER, STEPS, MOST = 0.4, 3, 60


def tidy_weights(level, idf):
    return LEVEL[level] * idf


class Details:
    def __init__(self):
        self.has = sp.load_npz(DATA / "details.npz").tocsr()
        j = json.loads((DATA / "details.json").read_text())
        self.names, self.up = j["names"], np.array(j["up"])
        self.n = self.has.shape[0]
        self.idf = np.log(self.n / np.array(j["films_with"]))
        # detail -> itself and the kinds above it
        r, c, v = [], [], []
        for k in range(len(self.up)):
            a, w = k, 1.0
            for _ in range(STEPS + 1):
                r.append(k), c.append(a), v.append(w)
                a, w = self.up[a], w * BROADER
                if a < 0:
                    break
        self.widen = sp.csr_matrix((v, (r, c)), shape=(len(self.up),) * 2)

    def weights(self, has):
        """films x details, each film's row 1 long."""
        a = has.copy().astype(np.float64)
        a.data = np.array([0, *LEVEL])[has.data.astype(int)]
        # The strongest route to a detail counts, not the sum of them.
        out = sp.csr_matrix(a.shape)
        step = sp.csr_matrix(self.widen)
        for w in sorted(set(step.data), reverse=True):
            s = step.copy()
            s.data = np.where(s.data == w, w, 0.0)
            s.eliminate_zeros()
            for l in LEVEL:
                b = a.copy()
                b.data = np.where(b.data == l, 1.0, 0.0)
                b.eliminate_zeros()
                x = (b @ s)
                x.data[:] = w * l
                out = out.maximum(x)
        out = (out @ sp.diags(self.idf)).tocsr()
        return (sp.diags(1 / np.maximum(np.sqrt(np.asarray(out.multiply(out).sum(1)).ravel()), 1e-12)) @ out).tocsr()
