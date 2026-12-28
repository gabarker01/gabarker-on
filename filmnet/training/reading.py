"""The language model's reading of the plots (03c_read_plots.py), put beside the net's
numbers. READ, its share, was chosen with judge.py."""
import numpy as np
import scipy.sparse as sp

from common import DATA, DIM, unit

WIDE = 128                      # directions of the reading to keep
READ = 0.7


def reading(x):
    """films x WIDE: the average of each film's passages, less what all plots have in
    common. The strongest directions (roughly: genre) are toned down by a square root.
    A film without a plot is left at zero."""
    d = np.load(DATA / "reading.npz")
    n = len(np.load(DATA / "split.npz")["films"])
    v, of = d["train" if x else "full"].astype(np.float32), d["of"]
    m = sp.csr_matrix((np.ones(len(of), np.float32), (of, np.arange(len(of)))), shape=(n, len(of))) @ v
    has = np.bincount(of, minlength=n) > 0
    m = unit(m[has])
    m -= m.mean(0)
    var, axes = np.linalg.eigh((m.T @ m / len(m)).astype(np.float64))
    var, axes = var[::-1][:WIDE], axes[:, ::-1][:, :WIDE]
    out = np.zeros((n, WIDE), np.float32)
    out[has] = unit(m @ (axes / var ** 0.25))
    return out


def beside(v, r, share):
    """Films without a reading keep their numbers; the squeeze is learned from the rest."""
    x = np.hstack([unit(v), share * r])
    has = np.abs(r).sum(1) > 0
    _, axes = np.linalg.eigh((x[has].T @ x[has]).astype(np.float64))
    return (x @ axes[:, ::-1][:, :DIM]).astype(np.float32)
