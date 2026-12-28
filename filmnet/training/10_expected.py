"""Scores the page against expected.txt: sums, and the answers a film fan might expect,
written down before the fixes they judge. READ, the weight of a source story, SHARE, AWAY
and LOPSIDED were chosen on half the questions; the half given here was kept back."""
import json
from collections import Counter

import numpy as np

from answers import Answers
from common import RESULTS, SITE, save_json, unit
from details import Details
from judge import judge, load

d = Details()
v = unit(np.frombuffer((SITE / "vectors.bin").read_bytes(), np.int8).reshape(d.n, -1))
page = Answers(v, d.weights(d.has))


series = json.loads((SITE / "films.json").read_text())["series"]


def answer(add, away):
    s = page.score([(1, [i]) for i in add] + [(-1, [i]) for i in away])
    out, seen = [], Counter()
    for i in np.argsort(-s, kind="stable")[:300]:
        seen[series[i]] += 1
        # Two from any one series are enough in a mix, but for the film's own when one is only
        # taken from another, as on the page.
        if not away and len(add) == 1 or len(add) == 1 and series[i] == series[add[0]] or not series[i] or seen[series[i]] <= 2:
            out.append(int(i))
    return out[:30]


# What the page did before, worked out once with the page's files of 27 December 2026.
before = {"near": {"top10": 0.7, "share30": 0.50}, "plus": {"top10": 0.8, "share30": 0.57}, "minus": {"top10": 0.714, "share30": 0.53}}
save_json("metrics_expected.json", {"kept_back": judge(answer, load("check")), "kept_back_before": before, "chosen_on": judge(answer, load("choose"))})
print((RESULTS / "metrics_expected.json").read_text())
