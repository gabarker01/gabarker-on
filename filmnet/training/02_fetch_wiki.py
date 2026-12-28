"""Facts from Wikidata and plot sections from English Wikipedia, for every film
the model covers. Films are matched by the IMDb ID in links.csv, never by title.

Everything lands in data/wiki (gitignored) and is kept, so a second run carries
on where the first stopped. One request at a time, as both sites ask."""
import json
import re
import time

import mwparserfromhell
import numpy as np
import pandas as pd
import requests

from common import DATA, RAW, load_movies, muppet_ids

OUT = DATA / "wiki"
PACE = 3        # seconds between Wikipedia requests of 50 articles each
OUT.mkdir(parents=True, exist_ok=True)
http = requests.Session()
http.headers["User-Agent"] = "FilmNet/1.0 (https://gabarker.com) python-requests"


def ask(method, url, **kw):
    for wait in (5, 15, 30, 60, 120, None):
        try:
            r = http.request(method, url, timeout=90, **kw)
            if r.status_code == 200:
                j = r.json()
                if "error" not in j:
                    return j
                problem = j["error"].get("code")
            else:
                problem = r.status_code
                wait = wait and max(wait, int(r.headers.get("Retry-After", 0) or 0))
        except (requests.RequestException, ValueError) as e:
            problem = type(e).__name__
        if wait is None:
            raise SystemExit(f"{url} kept failing: {problem}")
        print("waiting", wait, "s:", problem, flush=True)
        time.sleep(wait)


FACTS = """SELECT ?imdb ?article ?kind ?value ?valueLabel ?countryLabel WHERE {
  VALUES ?imdb { %s }
  ?film wdt:P345 ?imdb .
  OPTIONAL { ?article schema:about ?film ; schema:isPartOf <https://en.wikipedia.org/> . }
  OPTIONAL {
    { ?film wdt:P840 ?value . BIND("place" AS ?kind) OPTIONAL { ?value wdt:P17 ?country . } }
    UNION { ?film wdt:P2408 ?value . BIND("period" AS ?kind) }
    UNION { ?film wdt:P674 ?value . BIND("character" AS ?kind) }
    UNION { ?film wdt:P921 ?value . BIND("subject" AS ?kind) }
  }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en,mul". }
}"""


def fetch_facts(imdb):
    path = OUT / "facts.jsonl"
    done = {json.loads(l)["imdb"] for l in open(path)} if path.exists() else set()
    todo = [i for i in imdb if i not in done]
    with open(path, "a") as f:
        for s in range(0, len(todo), 250):
            part = todo[s:s + 250]
            q = FACTS % " ".join(f'"{i}"' for i in part)
            j = ask("POST", "https://query.wikidata.org/sparql", data={"query": q}, headers={"Accept": "application/sparql-results+json"})
            films = {i: {"imdb": i, "article": None, "place": {}, "period": [], "character": [], "subject": []} for i in part}
            for b in j["results"]["bindings"]:
                x = films[b["imdb"]["value"]]
                if "article" in b:
                    x["article"] = requests.utils.unquote(b["article"]["value"].split("/wiki/", 1)[1]).replace("_", " ")
                name = b.get("valueLabel", {}).get("value", "")
                if "kind" not in b or not name or re.fullmatch(r"Q\d+", name):
                    continue
                kind = b["kind"]["value"]
                if kind == "place":
                    c = b.get("countryLabel", {}).get("value")
                    x["place"].setdefault(name, [])
                    if c and c not in x["place"][name]:
                        x["place"][name].append(c)
                elif name not in x[kind]:
                    x[kind].append(name)
            f.writelines(json.dumps(x, ensure_ascii=False) + "\n" for x in films.values())
            f.flush()
            print("facts", s + len(part), "of", len(todo), flush=True)
            time.sleep(1)


PLOT = re.compile(r"^(plot|plot summary|summary|synopsis|story|storyline|premise|plot synopsis|plot and .*|overview|content|contents|segments|film synopsis|narrative)$", re.I)


def plot_of(wikitext):
    code = mwparserfromhell.parse(wikitext)
    for sec in code.get_sections(levels=[2, 3], include_lead=False, include_headings=True):
        head = sec.filter_headings()
        if head and PLOT.match(head[0].title.strip_code().strip()):
            for h in sec.filter_headings():
                sec.remove(h)
            for t in sec.filter_tags(matches=lambda n: str(n.tag).lower() in ("ref", "gallery")):
                try:
                    sec.remove(t)
                except ValueError:
                    pass
            for l in sec.filter_wikilinks(matches=lambda n: re.match(r"\s*(file|image)\s*:", str(n.title), re.I)):
                try:
                    sec.remove(l)
                except ValueError:
                    pass
            text = re.sub(r"\s+", " ", sec.strip_code()).strip()
            if len(text) > 100:
                return text
    return None


def fetch_plots(imdb):
    imdb = set(imdb)
    facts = [x for x in map(json.loads, open(OUT / "facts.jsonl")) if x["imdb"] in imdb]
    titles = list(dict.fromkeys(x["article"] for x in facts if x["article"]))
    path = OUT / "plots.jsonl"
    kept = OUT / "pages.jsonl"
    done = {json.loads(l)["article"] for l in open(kept)} if kept.exists() else set()
    todo = [t for t in titles if t not in done]
    # The whole page is kept too, for its cast list and "Films set in" categories.
    with open(path, "a") as f, open(OUT / "pages.jsonl", "a") as pages:
        for s in range(0, len(todo), 50):
            began = time.time()
            part, text, cont = todo[s:s + 50], {}, {}
            moved = {}
            while True:
                j = ask("POST", "https://en.wikipedia.org/w/api.php", data={
                    "action": "query", "prop": "revisions", "rvprop": "content|ids", "rvslots": "main", "redirects": 1,
                    "titles": "|".join(part), "format": "json", "formatversion": 2, "maxlag": 5, **cont})
                for k in ("normalized", "redirects"):
                    moved.update({m["from"]: m["to"] for m in j["query"].get(k, [])})
                for p in j["query"].get("pages", []):
                    if p.get("revisions"):
                        r = p["revisions"][0]
                        text[p["title"]] = (r["revid"], r["slots"]["main"].get("content", ""))
                if "continue" not in j:
                    break
                cont = j["continue"]
            for t in part:
                u = t
                for _ in range(3):
                    u = moved.get(u, u)
                rev, wt = text.get(u, (None, ""))
                f.write(json.dumps({"article": t, "rev": rev, "plot": plot_of(wt)}, ensure_ascii=False) + "\n")
                pages.write(json.dumps({"article": t, "rev": rev, "text": wt}, ensure_ascii=False) + "\n")
            f.flush()
            pages.flush()
            print("plots", s + len(part), "of", len(todo), flush=True)
            time.sleep(max(0, PACE - (time.time() - began)))


if __name__ == "__main__":
    films = np.load(DATA / "split.npz")["films"]
    likes = np.load(DATA / "split.npz")["likes"]
    links = pd.read_csv(RAW / "links.csv", dtype={"imdbId": str}).set_index("movieId").imdbId
    order = films[np.argsort(-likes, kind="stable")]      # best-known first
    fetch_facts(["tt" + links[m] for m in order])
    # Wikipedia limits how fast it can be read, so only the films the page shows.
    # 02e_fetch_rest.py gets the others from Wikimedia's own copy.
    muppets, muppet_xmas = muppet_ids(load_movies())
    fetch_plots(["tt" + links[m] for m in [*order[:10_000], *(set(muppets + muppet_xmas) & set(order.tolist()))]])
    print("done", flush=True)
