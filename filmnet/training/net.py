"""A network with hidden layers, for comparison with models.skipgram.

  words of a film, half of them blanked out at random
    -> 512 tanh units -> DIM numbers -> a score for every word

It learns to fill in the blanks. Every layer has biases. The DIM numbers in the
middle are what the page would use.

It can also start out knowing English: `known` holds 300 numbers for each word,
learned from 6 billion words of text (GloVe). They feed the first layer and
shape the last, so "frog" and "toad" start alike however few films have them.

`links` teaches it that films sharing small things belong together. Each step also
takes PAIRS films and one partner each, picked from the films with most in common.
From its 100 numbers, a film has to tell its partner from everyone else's.

`read` is what a language model made of each plot (03c_read_plots.py): some numbers per
film, or none for a film without a plot. They join the first layer, and are left out for
a random half of the films so the words still have to do their share."""
import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

from common import DIM, SEED


PAIRS, LINK_HEAT, PARTNERS = 256, 10.0, 20


class Net(nn.Module):
    def __init__(self, n, known=None, dim=DIM, hidden=512, drop=0.5, heat=10.0, read=0):
        super().__init__()
        self.inp = nn.Parameter(torch.randn(n, hidden) * 0.02)
        self.bias = nn.Parameter(torch.zeros(hidden))
        self.mid = nn.Linear(hidden, dim)
        self.out = nn.Parameter(torch.randn(n, dim) * 0.02)
        self.start = nn.Parameter(torch.zeros(n))
        self.drop, self.heat = drop, heat
        self.known = known
        self.r_in = nn.Linear(read, hidden, bias=False) if read else None
        if known is not None:
            self.k_in, self.k_out = nn.Linear(known.shape[1], hidden, bias=False), nn.Linear(known.shape[1], dim, bias=False)

    def encode(self, x, r=None):
        h = x @ self.inp + self.bias
        if self.known is not None:
            h = h + self.k_in(x @ self.known)
        if r is not None:
            h = h + self.r_in(r)
        return F.normalize(self.mid(torch.tanh(h)), dim=1)

    def forward(self, x, r=None):
        if r is not None and self.training:
            r = r * (torch.rand(len(r), 1) < 0.5)
        z = self.encode(F.dropout(x, self.drop, self.training), r)
        w = self.out if self.known is None else self.out + self.k_out(self.known)
        return self.heat * (z @ w.T) + self.start


class Links:
    """w: film x detail weights, each row 1 long, or empty for a film without any."""
    def __init__(self, w, strength, seed):
        self.w, self.strength, self.pick = w.astype(np.float32).tocsr(), strength, np.random.default_rng(seed + 1)
        self.films = np.flatnonzero(np.diff(self.w.indptr))
        near, much = [], []
        for s in range(0, len(self.films), 1000):
            f = self.films[s:s + 1000]
            c = (self.w[f] @ self.w[self.films].T).toarray()
            c[np.arange(len(f)), s + np.arange(len(f))] = 0
            top = np.argpartition(-c, PARTNERS, 1)[:, :PARTNERS]
            near.append(self.films[top])
            much.append(np.take_along_axis(c, top, 1) + 1e-9)
        self.near, self.much = np.vstack(near), np.cumsum(np.vstack(much), 1)

    def loss(self, net, inputs):
        r = self.pick.choice(len(self.films), PAIRS, replace=False)
        at = (self.pick.random((PAIRS, 1)) * self.much[r, -1:] > self.much[r]).sum(1)
        a, b = self.films[r], self.near[r, at]
        z = net.encode(F.dropout(inputs(np.concatenate([a, b])), net.drop, True))
        want = torch.from_numpy((self.w[a] @ self.w[b].T).toarray()) ** 2 + 1e-6 * torch.eye(PAIRS)
        want = want / want.sum(1, keepdim=True)
        return -self.strength * (want * F.log_softmax(LINK_HEAT * z[:PAIRS] @ z[PAIRS:].T, 1)).sum(1).mean()


def train(parts, weights, known=None, epochs=30, batch=256, lr=2e-3, seed=SEED, log=None, links=None, read=None, **kw):
    """parts: film x word matrices, one per source. Each source gets its own
    softmax, so one with many words can't drown the others."""
    torch.manual_seed(seed)
    m = [p.tocsr().astype(np.float32) for p in parts]
    n = [p.shape[1] for p in m]
    edges = np.cumsum([0, *n])
    films = m[0].shape[0]
    idf = [np.log(films / np.maximum(np.asarray((p > 0).sum(0)).ravel(), 1)).astype(np.float32) for p in m]

    def inputs(rows):
        x = [torch.from_numpy(p[rows].toarray() * i * w ** 0.5) for p, i, w in zip(m, idf, weights)]
        return F.normalize(torch.cat([F.normalize(a, dim=1) * w ** 0.5 for a, w in zip(x, weights)], 1), dim=1)

    net = Net(sum(n), None if known is None else torch.from_numpy(known), read=0 if read is None else read.shape[1], **kw)
    reads = lambda rows: None if read is None else torch.from_numpy(read[rows])
    opt = torch.optim.Adam(net.parameters(), lr=lr)
    plan = torch.optim.lr_scheduler.OneCycleLR(opt, lr, total_steps=epochs * (films // batch + 1), pct_start=0.1)
    order = np.random.default_rng(seed)
    for e in range(epochs):
        net.train()
        total = 0.0
        for rows in np.array_split(order.permutation(films), films // batch + 1):
            score = net(inputs(rows), reads(rows))
            loss = 0
            for p, w, a, b in zip(m, weights, edges, edges[1:]):
                y = torch.from_numpy((p[rows].toarray() > 0).astype(np.float32))
                share = y / y.sum(1, keepdim=True).clamp(min=1)
                loss = loss - w * (share * F.log_softmax(score[:, a:b], 1)).sum(1).mean()
            if links:
                loss = loss + links.loss(net, inputs)
            opt.zero_grad()
            loss.backward()
            opt.step()
            plan.step()
            total += float(loss.detach())
        if log and (e + 1) % log[0] == 0:
            log[1](e + 1, total / (films // batch + 1), vectors(net, inputs, films, reads))
    return vectors(net, inputs, films, reads), net


@torch.no_grad()
def vectors(net, inputs, films, reads=lambda rows: None, batch=1000):
    net.eval()
    return np.vstack([net.encode(inputs(r := np.arange(s, min(films, s + batch))), reads(r)).numpy() for s in range(0, films, batch)])
