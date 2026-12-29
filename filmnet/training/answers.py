"""How the page scores answers to a sum. The same as bestOf in js/details.js.

  like(a film added)  = (1 - SHARE) x cosine of the numbers + SHARE x shared details
  score               = the average over what's added
                        - LOPSIDED x how unevenly the answer is like each of them
                        - AWAY x like(each thing taken away) / how many are added

The first and last lines are the plain sum of vectors, with what's taken away at AWAY of
its length. Taking all of it away leaves mostly noise when two films are much alike. The
middle line is there because a sum can't tell a film that's a bit like both from one
that's exactly like the first, so sequels used to fill the answers.

A group is the average of its films. With anything else added, an answer also loses SLOPE
of whatever it falls short of coming WAY of the distance towards the group from the rest
(js/mix.js), or The Godfather + Pixar films gives more of The Godfather. moods, on the page, join the sum of vectors only."""
import numpy as np

from details import AWAY, LOPSIDED, SHARE

WAY, SLOPE = 0.5, 0.5


class Answers:
    def __init__(self, v, w, share=SHARE, away=AWAY, lopsided=LOPSIDED):
        """v: films x numbers, each 1 long. w: films x details, from Details.weights."""
        self.v, self.w, self.share, self.away, self.lopsided = v, w, share, away, lopsided

    def details(self, films):
        q = np.asarray(self.w[films].sum(0)).ravel()
        return np.sqrt(np.maximum(self.w @ (q / max(np.linalg.norm(q), 1e-12)), 0))

    def short(self, group, others):
        """How far each film falls short of coming WAY of the distance towards a group."""
        way = self.v[group].mean(0) - self.v.mean(0)
        along = self.v @ (way / np.linalg.norm(way))
        start = np.mean([along[m].mean() for m in others])
        return np.maximum(0, start + WAY * max(0, along[group].mean() - start) - along)

    def score(self, terms, groups=()):
        """terms: [(1 or -1, [films])]. groups: which of them are groups, but not genres. One number per film, -9 for those in the sum."""
        plus = [m for s, m in terms if s > 0]
        size = lambda s: 1 if s > 0 else -self.away if plus else -1
        middle = lambda m: self.v[m].astype(np.float64).mean(0)
        total = sum(size(s) * middle(m) for s, m in terms)
        long = sum(np.linalg.norm(middle(m)) for m in plus) or np.linalg.norm(total)
        small = [self.details(m) for _, m in terms]
        out = (1 - self.share) * (self.v @ total) / long + self.share * sum(size(s) * x for (s, _), x in zip(terms, small)) / (len(plus) or len(terms))
        if len(plus) > 1:
            like = np.array([(1 - self.share) * (self.v @ middle(m)) / np.linalg.norm(middle(m)) + self.share * x for (s, m), x in zip(terms, small) if s > 0])
            out = out - self.lopsided * np.abs(like - like.mean(0)).mean(0)
        for g in groups:
            others = [m for i, (s, m) in enumerate(terms) if s > 0 and i != g]
            if terms[g][0] > 0 and others:
                out = out - SLOPE * self.short(terms[g][1], others)
        out[[i for _, m in terms for i in m]] = -9
        return out
