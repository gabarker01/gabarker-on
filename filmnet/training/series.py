"""Which films belong together as a series: Wikidata's series and franchises, joined where
a film is in more than one, plus films that share three or more characters by name."""
import json
import re
from collections import Counter

import pandas as pd

from common import DATA, RAW

# Lists of a studio's films and the like, rather than a series.
NOT = re.compile(r"^list of|feature film|100 Greatest|productions|filmography|trilogy of|anthology", re.I)


def sources():
    """{MovieLens number: [[how, Wikidata id, name]]}"""
    imdb = pd.read_csv(RAW / "links.csv", dtype={"imdbId": str}).set_index("movieId").imdbId
    got = {j["id"]: j["got"] for j in map(json.loads, open(DATA / "wiki" / "source.jsonl"))}
    return {int(m): got.get(f"tt{i}", []) for m, i in imdb.items()}


def series_of(ids, titles, characters):
    """A number for each film's series, 0 for none. characters: a list of names per film.
    Two films with one title, before any colon, and one story or its writer count as well."""
    have, over = sources(), list(range(len(ids)))

    def top(i):
        while over[i] != i:
            i = over[i]
        return i

    lines = lambda f: {j["id"]: j["got"] for j in map(json.loads, open(DATA / "wiki" / f"{f}.jsonl"))}
    real = {q for q, got in lines("what").items() if any(how == "is" and t == "Q5" for how, t, _ in got)}
    # Two films with Nixon and Kissinger in them aren't a series.
    people = {name for got in lines("who").values() for q, name in got if q in real}
    first, met = {}, {}
    for i, m in enumerate(ids):
        for how, q, name in have[int(m)]:
            if how in ("series", "franchise") and not NOT.search(name):
                over[top(i)] = top(first.setdefault(q, i))
            elif how in ("work", "author"):
                over[top(i)] = top(first.setdefault((q, titles[i].split(":")[0]), i))
        for c in {c for c in characters[i] if " " in c and c not in people}:
            met.setdefault(c, []).append(i)
    pairs = Counter((a, b) for f in met.values() if len(f) < 40 for k, a in enumerate(f) for b in f[k + 1:])
    for (a, b), n in sorted(pairs.items()):
        if n >= 3:
            over[top(a)] = top(b)
    size = Counter(top(i) for i in range(len(ids)))
    number = {}
    return [number.setdefault(top(i), len(number) + 1) if size[top(i)] > 1 else 0 for i in range(len(ids))]
