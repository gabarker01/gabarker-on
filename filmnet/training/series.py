"""Which films belong together as a series: Wikidata's series and franchises, joined where
a film is in more than one, plus films that share three or more characters by name, plus
sequels Wikidata has no series for, by their titles."""
import json
import re
from collections import Counter

import pandas as pd

from common import DATA, RAW

# Lists of a studio's films and the like, rather than a series.
NOT = re.compile(r"^list of|feature film|100 Greatest|productions|filmography|trilogy of|anthology", re.I)


# "Speed 2: Cruise Control" goes with "Speed", and "Ace Ventura: ..." with the other one.
NUMBER = re.compile(r"^(.+?)(?:[:,!]+| -)? (?:part )?([2-7]|ii|iii|iv|v|vi|vii|two|three)(?=$|:| -| the )", re.I)
# Titles that look like a sequel's, or don't, checked by reading every pair this finds.
UNRELATED = {"Rush: Beyond the Lighted Stage", "Solo: A Star Wars Story", "Alaska: Spirit of the Wild", "Hamlet 2"}
AFTER = {"Mechanic: Resurrection": "The Mechanic", "Punisher: War Zone": "The Punisher"}


def plain(title):
    return re.sub(r"[^\w]+", " ", title.lower().replace("&", "and")).strip()


def by_title(titles, years):
    """Pairs of films that go together by their titles."""
    short = lambda t: re.sub(r"^(the|a|an) ", "", plain(t))
    at, loose, heads = {}, {}, {}
    for i, t in enumerate(titles):
        at.setdefault(plain(t), []).append(i)
        loose.setdefault(short(t), []).append(i)
    for i, t in enumerate(titles):
        if t in UNRELATED:
            continue
        number, colon = NUMBER.match(t), t.split(":")[0] if ":" in t else None
        first = loose.get(short(number[1]), []) if number else at.get(plain(AFTER.get(t, colon or "")), [])
        # The latest film of that name before this one, if it's near enough to be its first part.
        first = [j for j in first if j != i and (years[j] < years[i] or not years[i]) and years[i] - years[j] <= 25]
        if first:
            yield max(first, key=lambda j: years[j]), i
        head = short(colon or (number[1] if number else ""))
        if " " in head:
            yield heads.setdefault(head, i), i


def sources():
    """{MovieLens number: [[how, Wikidata id, name]]}"""
    imdb = pd.read_csv(RAW / "links.csv", dtype={"imdbId": str}).set_index("movieId").imdbId
    got = {j["id"]: j["got"] for j in map(json.loads, open(DATA / "wiki" / "source.jsonl"))}
    return {int(m): got.get(f"tt{i}", []) for m, i in imdb.items()}


def series_of(ids, titles, years, characters):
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
    for a, b in by_title(titles, years):
        over[top(a)] = top(b)
    size = Counter(top(i) for i in range(len(ids)))
    number = {}
    return [number.setdefault(top(i), len(number) + 1) if size[top(i)] > 1 else 0 for i in range(len(ids))]
