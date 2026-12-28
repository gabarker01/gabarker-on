"""Plots for the films 02_fetch_wiki.py leaves without a proper one, from Wikimedia's own
copy of English Wikipedia (huggingface.co/datasets/wikimedia/wikipedia, November 2023,
CC BY-SA). That's 41 files, 11.6 GB, read one at a time and deleted, in about ten minutes.

  - films not on the page, which the net only learns from
  - films on the page with no plot, or under SHORT words of one: they get what the
    article's opening says of the story as well
  - films on the page that Wikidata links to no article. These alone are matched by
    title, and only if the article's opening calls it a film of the right year and no
    other film has that article

Writes data/wiki/rest.jsonl: {"article", "plot", "about"} and data/wiki/found.json."""
import json
import re
import tempfile
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pandas as pd
import pyarrow.parquet as pq
import requests

from common import DATA, RAW, SITE
from wiki_pages import SHORT

URL = "https://huggingface.co/datasets/wikimedia/wikipedia/resolve/main/20231101.en/train-{:05d}-of-00041.parquet"
OUT = DATA / "wiki"
PLOT = re.compile(r"^(?:(?:background|description|concept|premise|format|themes?) (?:and|&) )?(plot|plot summary|summary|synopsis|story|storyline|premise|plot synopsis|overview|contents?|segments|narrative|description|subject matter|structure|format)(?: (?:and|&|of|summary|details|outline|overview)\b.*)?$", re.I)
# Sentences about making and selling the film rather than what's in it.
MAKING = re.compile(r"\b(direct(?:ed|or|orial)|produc(?:ed|er|tion)s?|releas(?:e|ed)|premier(?:e|ed)|starr?(?:s|ing)|stars|co-stars?|box office|gross(?:ed|ing)|award|nominat\w+|festival|critic(?:s|al|ally)|review\w*|budget|"
                    r"screenplay|written by|co-written|soundtrack|distribut\w+|filmed|shot (?:in|on|by)|sequel|remake|DVD|Blu-ray|theat(?:er|re)s|theatrical(?:ly)?|cast includes|Rotten Tomatoes|rated|cinematograph\w+|composed|sold|studio|debut|picture (?:was|is)|ranked|listed)\b", re.I)


def heading(block):
    first, _, rest = block.partition("\n")
    first = first.strip()
    return (first, rest) if first and len(first) < 60 and first[-1] not in ".!?,;:\"”" else (None, block)


def told(text):
    """(the plot section, what the opening says of the story)"""
    blocks, plot, opening, on, before = re.split(r"\n\s*\n", text), [], [], False, True
    for b in blocks:
        head, rest = heading(b)
        if head:
            on, before = bool(PLOT.match(head)) and not plot, False
            b = rest
        if on:
            plot.append(b)
        elif before:
            opening += [s for s in re.split(r"(?<=[.!?])\s+(?=[A-Z\"“])", b) if not MAKING.search(s)]
    tidy = lambda x: re.sub(r"\s+", " ", " ".join(x)).strip()
    return tidy(plot), tidy(opening)


def main():
    page = json.loads((SITE / "films.json").read_text())
    links = pd.read_csv(RAW / "links.csv", dtype={"imdbId": str}).set_index("movieId").imdbId
    article = {j["imdb"]: j["article"] for j in map(json.loads, open(OUT / "facts.jsonl"))}
    have = {j["article"]: len((j["plot"] or "").split()) for j in map(json.loads, open(OUT / "plots.jsonl"))}
    want = {a for a in article.values() if a and have.get(a, 0) < SHORT}
    taken, lost = set(article.values()), defaultdict(list)
    for m, title, year in zip(page["movieIds"], page["titles"], page["years"]):
        if not article["tt" + links[m]]:
            for name in (title, f"{title} (film)", f"{title} ({year} film)"):
                lost[name].append((f"tt{links[m]}", year))
    found = {}

    def read(k):
        out = []
        with tempfile.TemporaryDirectory(dir=DATA) as tmp:
            path = Path(tmp) / "part.parquet"
            for go in range(4):
                with requests.get(URL.format(k), stream=True, timeout=60) as r:
                    r.raise_for_status()
                    with open(path, "wb") as f:
                        for c in r.iter_content(1 << 20):
                            f.write(c)
                    if path.stat().st_size == int(r.headers["Content-Length"]):
                        break
            else:
                raise SystemExit(f"part {k} kept coming short")
            for batch in pq.ParquetFile(path).iter_batches(columns=["title", "text"], batch_size=5000):
                text = batch["text"]
                for i, t in enumerate(batch["title"].to_pylist()):
                    if t in want or (t in lost and t not in taken):
                        body = text[i].as_py()
                        if t in lost and t not in taken:
                            for imdb, year in lost[t]:
                                if re.search(rf"\b{year}\b.{{0,60}}\b(film|documentary|special|movie|miniseries|concert|short|anime)\b", body[:300], re.S):
                                    found.setdefault(imdb, t)
                            if t not in found.values():
                                continue
                        plot, about = told(body)
                        out.append({"article": t, "plot": plot, "about": about})
        print("part", k, len(out), flush=True)
        return out

    with ThreadPoolExecutor(2) as pool:
        rows = [x for part in pool.map(read, range(41)) for x in part]
    (OUT / "rest.jsonl").write_text("".join(json.dumps(x, ensure_ascii=False) + "\n" for x in rows))
    (OUT / "found.json").write_text(json.dumps(found, ensure_ascii=False, indent=1))
    print(len(want), "wanted,", len(rows), "found,", sum(len(x["plot"].split()) >= 20 for x in rows), "with a plot,", len(found), "of", len({i for v in lost.values() for i, _ in v}), "matched by title and year", flush=True)


if __name__ == "__main__":
    main()
