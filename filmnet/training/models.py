"""Two ways to turn bags of tags into 100 numbers per film."""
import time

import numpy as np
import scipy.sparse as sp
from gensim.models.callbacks import CallbackAny2Vec
from gensim.models.doc2vec import Doc2Vec
from sklearn.utils.extmath import randomized_svd

from common import CAP, DATA, DIM, MIN_COUNT, SEED, unit


def write_corpus(m, name, cap=CAP):
    """One film per line: its tags as an unordered sentence, a tag repeated by
    its weight, capped at random. gensim reads the file off the GIL."""
    rng = np.random.default_rng(SEED)
    path = DATA / f"{name}.txt"
    m = m.tocsr()
    with open(path, "w") as f:
        for i in range(m.shape[0]):
            a, b = m.indptr[i], m.indptr[i + 1]
            x = np.repeat(m.indices[a:b], m.data[a:b].astype(int))
            f.write(" ".join(map(str, rng.permutation(x)[:cap])) + "\n")
    return str(path)


class Log(CallbackAny2Vec):
    def __init__(self):
        self.t, self.seconds = time.time(), []

    def on_epoch_end(self, model):
        self.seconds.append(round(time.time() - self.t, 1))
        self.t = time.time()


def skipgram(corpus, workers=4, seed=SEED, **kw):
    """Skip-gram in which the film itself is the word doing the predicting
    (gensim's Doc2Vec, PV-DBOW), trained together with tag-to-tag skip-gram. The
    window covers the whole list, so order doesn't matter. With several workers
    gensim isn't bit-for-bit repeatable even with a fixed seed; workers=1 is."""
    opts = dict(vector_size=DIM, dm=0, dbow_words=1, window=CAP, shrink_windows=False, hs=0,
                negative=10, sample=1e-4, min_count=MIN_COUNT, epochs=20)
    opts.update(kw)
    log = Log()
    m = Doc2Vec(corpus_file=corpus, seed=seed, workers=workers, callbacks=[log], **opts)
    return m.dv.vectors.copy(), log.seconds


def ppmi_svd(m, alpha=0.75, shift=1.0, power=0.5):
    """Positive PMI between films and tags, then truncated SVD. alpha smooths tag
    frequency, shift is log(k), power is the exponent on the singular values."""
    m = sp.csr_matrix(m, dtype=np.float64)
    film = np.asarray(m.sum(1)).ravel()
    tag = np.asarray(m.sum(0)).ravel() ** alpha
    tag /= tag.sum()
    c = m.tocoo()
    v = np.log(c.data / (film[c.row] * tag[c.col])) - np.log(shift)
    p = sp.csr_matrix((np.maximum(v, 0), (c.row, c.col)), shape=m.shape)
    p.eliminate_zeros()
    u, s, _ = randomized_svd(p, DIM, n_iter=7, random_state=SEED)
    return (u * s ** power).astype(np.float32)


def squeeze(runs):
    """Several sets of vectors -> one set of DIM numbers per film that keeps as
    much of all of them as it can. Averages out each run's own noise."""
    x = np.hstack([unit(v) for v in runs])
    _, axes = np.linalg.eigh((x.T @ x).astype(np.float64))
    return (x @ axes[:, ::-1][:, :DIM]).astype(np.float32)
