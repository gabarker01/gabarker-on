"""What each named character is (frog, ghost, detective...), from Wikidata: its
"instance of" and occupation, and the broader kinds those belong to. Films are
matched by IMDb ID. Kept in data/wiki (gitignored), so it can carry on."""
import json
import re
import time

import numpy as np
import pandas as pd
from importlib import import_module

from common import DATA, RAW

fetch = import_module("02_fetch_wiki")
OUT, ask = fetch.OUT, fetch.ask
URL, HEAD = "https://query.wikidata.org/sparql", {"Accept": "application/sparql-results+json"}

# A film's characters: listed as such, or as the part a cast member plays.
WHO = """SELECT DISTINCT ?imdb ?c ?cLabel WHERE {
  VALUES ?imdb { %s }
  ?film wdt:P345 ?imdb .
  { ?film wdt:P674 ?c } UNION { ?film p:P161/pq:P453 ?c } UNION { ?film p:P725/pq:P453 ?c }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul". }
}"""
WHAT = """SELECT DISTINCT ?c ?how ?t ?tLabel WHERE {
  VALUES ?c { %s }
  { ?c wdt:P31 ?t . BIND("is" AS ?how) } UNION { ?c wdt:P106 ?t . BIND("does" AS ?how) }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul". }
}"""
UP = """SELECT DISTINCT ?c ?t ?tLabel WHERE {
  VALUES ?c { %s }
  ?c wdt:P279 ?t .
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul". }
}"""
val = lambda b, k: b[k]["value"] if k in b else ""
qid = lambda b, k: val(b, k).rsplit("/", 1)[-1]


def rows(query, part):
    time.sleep(0.5)
    return ask("POST", URL, data={"query": query % part}, headers=HEAD)["results"]["bindings"]


def step(name, query, todo, size, quote, key, make):
    """One JSON line per item asked about, skipping those already there."""
    path = OUT / f"{name}.jsonl"
    have = {json.loads(l)["id"] for l in open(path)} if path.exists() else set()
    todo = [t for t in todo if t not in have]
    with open(path, "a") as f:
        for s in range(0, len(todo), size):
            part = todo[s:s + size]
            got = {t: [] for t in part}
            for b in rows(query, " ".join(quote(t) for t in part)):
                got[key(b)].append(make(b))
            f.writelines(json.dumps({"id": t, "got": g}, ensure_ascii=False) + "\n" for t, g in got.items())
            f.flush()
            print(name, s + len(part), "of", len(todo), flush=True)
    return {j["id"]: j["got"] for j in map(json.loads, open(path))}


if __name__ == "__main__":
    d = np.load(DATA / "split.npz")
    links = pd.read_csv(RAW / "links.csv", dtype={"imdbId": str}).set_index("movieId").imdbId
    imdb = ["tt" + links[m] for m in d["films"][np.argsort(-d["likes"], kind="stable")]]
    wd = lambda q: f"wd:{q}"
    who = step("who", WHO, imdb, 400, lambda t: f'"{t}"', lambda b: val(b, "imdb"), lambda b: [qid(b, "c"), val(b, "cLabel")])
    people = sorted({c for g in who.values() for c, _ in g if re.fullmatch(r"Q\d+", c)})
    what = step("what", WHAT, people, 400, wd, lambda b: qid(b, "c"), lambda b: [val(b, "how"), qid(b, "t"), val(b, "tLabel")])
    todo = sorted({t for g in what.values() for _, t, _ in g})
    for _ in range(4):                       # up to four steps broader
        up = step("up", UP, todo, 300, wd, lambda b: qid(b, "c"), lambda b: [qid(b, "t"), val(b, "tLabel")])
        todo = sorted({t for g in up.values() for t, _ in g} - set(up))
        if not todo:
            break
    print("films with characters", sum(map(bool, who.values())), "characters", len(people), "kinds", len(up), flush=True)
