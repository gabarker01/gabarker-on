"""Scores a way of answering against expected.txt.

  top10    questions with at least one of the expected films in the first 10 answers
  share30  of the expected films, how many are in the first 30

    from judge import load, judge
    judge(answer, load("choose"))    # answer([films added], [films taken away]) -> films, best first"""
import json
import re
from pathlib import Path

import numpy as np

from common import SITE

TITLES = json.loads((SITE / "films.json").read_text())["titles"]


def load(half):
    """{kind: [(added, taken away, expected)]}, as film positions. half: choose or check."""
    out, seen = {"near": [], "plus": [], "minus": []}, {"near": [], "plus": [], "minus": []}
    to = out
    for line in (Path(__file__).parent / "expected.txt").read_text().splitlines():
        if line.startswith("# Tried before"):
            to = seen
        if not line or line[0] == "#":
            continue
        ask, want = re.split(r" = | : (?=[^:]*\|)", line, maxsplit=1)
        kind = "plus" if " plus " in ask else "minus" if " minus " in ask else "near"
        q = [TITLES.index(t) for t in re.split(" plus | minus ", ask)]
        # Two films can share a title: either will do.
        want = [{i for i, t in enumerate(TITLES) if t == w} - set(q) for w in want.split(" | ")]
        to[kind].append(((q, []) if kind == "plus" else (q[:1], q[1:]), [w for w in want if w]))
    return {k: [(*q, w) for q, w in v[half == "check"::2] + (seen[k] if half == "choose" else [])] for k, v in out.items()}


def judge(answer, asked, each=False):
    out = {}
    for kind, items in asked.items():
        top, share = [], []
        for add, away, want in items:
            rank = {f: i for i, f in enumerate(answer(add, away)[:30])}
            at = [min((rank.get(f, 99) for f in w), default=99) for w in want]
            top.append(min(at) < 10)
            share.append(np.mean([a < 30 for a in at]))
        out[kind] = {"top10": round(float(np.mean(top)), 3), "share30": round(float(np.mean(share)), 3), "asked": len(items)}
    return out
