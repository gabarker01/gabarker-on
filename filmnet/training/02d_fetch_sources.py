"""What each film is based on (and what that was based on), who wrote it, and the series
it belongs to, from Wikidata. Kept in data/wiki (gitignored), so it can carry on."""
import numpy as np
import pandas as pd
from importlib import import_module

from common import DATA, RAW

f = import_module("02b_fetch_characters")
SOURCE = """SELECT DISTINCT ?imdb ?how ?s ?sLabel WHERE {
  VALUES ?imdb { %s }
  ?film wdt:P345 ?imdb .
  { ?film wdt:P144 ?s . BIND("work" AS ?how) } UNION { ?film wdt:P144/wdt:P144 ?s . BIND("work" AS ?how) }
  UNION { ?film wdt:P144/wdt:P50 ?s . BIND("author" AS ?how) } UNION { ?film wdt:P144/wdt:P144/wdt:P50 ?s . BIND("author" AS ?how) } UNION { ?film wdt:P1877 ?s . BIND("author" AS ?how) }
  UNION { ?film wdt:P179 ?s . BIND("series" AS ?how) } UNION { ?film wdt:P8345 ?s . BIND("franchise" AS ?how) }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul". }
}"""

if __name__ == "__main__":
    d = np.load(DATA / "split.npz")
    links = pd.read_csv(RAW / "links.csv", dtype={"imdbId": str}).set_index("movieId").imdbId
    imdb = ["tt" + links[m] for m in d["films"][np.argsort(-d["likes"], kind="stable")]]
    got = f.step("source", SOURCE, imdb, 300, lambda t: f'"{t}"', lambda b: f.val(b, "imdb"), lambda b: [f.val(b, "how"), f.qid(b, "s"), f.val(b, "sLabel")])
    print({h: sum(any(x[0] == h for x in g) for g in got.values()) for h in ("work", "author", "series", "franchise")}, flush=True)
