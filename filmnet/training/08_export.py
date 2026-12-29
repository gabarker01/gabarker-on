"""Everything the page loads: vectors.bin (int8) and films.json, with the
presets' answers worked out here so the page can be checked against them."""
import gzip
import json

import numpy as np
import pandas as pd
import umap

from common import DATA, HERE, RAW, RESULTS, SEED, SITE, load_movies, load_split, muppet_ids, save_json, unit
from details import AWAY
from groups import GROUPS
from series import series_of
from wiki_pages import load_articles, load_wiki

TOP = 10_000
movies = load_movies()
split = load_split()
d = np.load(DATA / "winner.npz")
allv, vocab = unit(d["vecs"]), d["vocab"]
order = vocab[np.argsort(-split["likes"], kind="stable")]       # vocab is split["films"]
muppets, muppet_xmas = muppet_ids(movies)
extra = [m for m in order[TOP:] if m in set(muppets + muppet_xmas)]
ids = np.concatenate([order[:TOP], np.array(extra, dtype=order.dtype)])
row = {int(m): i for i, m in enumerate(vocab)}
v = allv[[row[int(m)] for m in ids]]
idx = {int(m): i for i, m in enumerate(ids)}

# Each film's numbers are scaled so its largest fills the int8 range; the page
# rescales every film to length 1, so the scale itself needn't be sent.
q = np.round(v / np.abs(v).max(1, keepdims=True) * 127).astype(np.int8)
qv = unit(q)


def top(m, k):
    s = m @ m.T
    np.fill_diagonal(s, -np.inf)
    return np.argsort(-s, 1, kind="stable")[:, :k], s


a, sa = top(v, 10)
b, sb = top(qv, 10)
np.fill_diagonal(sa, 0), np.fill_diagonal(sb, 0)
quant = {"top10_overlap": round(float(np.mean([len(set(x) & set(y)) / 10 for x, y in zip(a, b)])), 4),
         "same_nearest_film": round(float((a[:, 0] == b[:, 0]).mean()), 4),
         "mean_abs_similarity_change": float(f"{np.abs(sa - sb).mean():.2e}"),
         "max_abs_similarity_change": float(f"{np.abs(sa - sb).max():.2e}")}

xyz = umap.UMAP(n_components=3, metric="cosine", n_neighbors=20, min_dist=0.15,
                random_state=SEED).fit_transform(qv)
xyz -= np.median(xyz, 0)
r = np.linalg.norm(xyz, axis=1)
lim = np.percentile(r, 99.5)        # pull the furthest stragglers in to the edge
xyz *= np.minimum(1, lim / np.maximum(r, 1e-9))[:, None] / lim
xyz = np.round(xyz * 1000).astype(int)

# The eight tags that say most about each film: used by many people here, and
# not on every other film. Only for reading; the vectors do the work.
tags = (DATA / "vocab.txt").read_text().split("\n")
rows = split["full"][[row[int(m)] for m in ids]][:, :split["n_tags"]].tocsr()
idf = np.log(split["full"].shape[0] / np.asarray((split["full"][:, :split["n_tags"]] > 0).sum(0)).ravel())
said = [rows.indices[a:b][np.argsort(-rows.data[a:b] * idf[rows.indices[a:b]], kind="stable")][:8]
        for a, b in zip(rows.indptr, rows.indptr[1:])]
used_tags = sorted({int(j) for x in said for j in x})
tag_at = {j: i for i, j in enumerate(used_tags)}

genres = sorted({g for gs in movies.genres for g in gs})
mask = [sum(1 << genres.index(g) for g in movies.genres[m]) for m in ids]

# Settings and characters, as Wikidata and Wikipedia state them. Only for reading, like the tags.
links = pd.read_csv(RAW / "links.csv", dtype={"imdbId": str}).set_index("movieId").imdbId
info = load_wiki(DATA / "wiki", ["tt" + links[m] for m in ids])
facts, fact_at = [], {}


def fact_ids(names, most):
    out = []
    for n in names[:most]:
        if n not in fact_at:
            fact_at[n] = len(facts)
            facts.append(n)
        out.append(fact_at[n])
    return out


places = [fact_ids(list(x["place"]), 4) for x in info]
periods = [fact_ids(sorted(x["period"]), 4) for x in info]
people = [fact_ids(x["character"], 5) for x in info]

groups = []


def add_group(key, label, members):
    members = [idx[int(m)] for m in members if int(m) in idx]
    if len(members) > 1:
        groups.append({"key": key, "label": label, "films": sorted(members)})


add_group("muppets", "Muppet films", muppets)
for key, (label, titles) in GROUPS.items():
    found = movies[movies.raw_title.isin(titles)]
    missing = set(titles) - set(found.raw_title)
    if missing:
        print("not in movies.csv:", key, missing)
    add_group(key, label, found.index)
for g in genres:
    if g == "IMAX":
        continue
    members = [m for m in ids if g in movies.genres[m]]
    if g == "Children":
        # As in the Muppet test: a film inside a group can't be an answer.
        members = [m for m in members if m not in muppet_xmas]
    add_group("genre-" + g.lower(), {"Children": "Children's films"}.get(g, f"{g} films"), members)
by_key = {g["key"]: g["films"] for g in groups}


def solve(terms, vecs, k=10):
    total, used = np.zeros(vecs.shape[1], np.float64), set()
    for t in terms:
        f = [t["film"]] if "film" in t else by_key[t["group"]]
        used |= set(f)
        total += (1 if t["sign"] > 0 else -AWAY) * vecs[f].astype(np.float64).mean(0)
    s = vecs @ (total / np.linalg.norm(total))
    s[list(used)] = -np.inf
    return s, np.argsort(-s, kind="stable")[:k]


presets, agree = [], []
for p in json.loads((HERE / "presets.json").read_text()):
    terms = [{**t, "film": idx[t["movieId"]]} if "movieId" in t else dict(t) for t in p["terms"]]
    for t in terms:
        t.pop("movieId", None)
    s, best = solve(terms, qv)
    _, exact = solve(terms, v)
    agree.append(len(set(best) & set(exact)))
    presets.append({"name": p["name"], "terms": terms,
                    "expected": [[int(i), round(float(s[i]), 4)] for i in best]})
    print(p["name"], [f"{movies.title[ids[i]]} {s[i]:.3f}" for i in best])

# The Muppet test's own sum, as the page has it, whichever examples the page suggests.
s, _ = solve([{"sign": 1, "film": idx[1099]}, {"sign": 1, "group": "muppets"}, {"sign": -1, "group": "genre-children"}], qv)
target = next(idx[m] for m in muppet_xmas if movies.title[m] == "The Muppet Christmas Carol")
muppet_rank = int((s > s[target]).sum()) + 1

titles, years = [movies.title[m] for m in ids], [int(movies.year[m]) for m in ids]


def article(title, year, name):
    """Its Wikipedia article: 1, 2 or 3 if it's named as most are (js/wiki.js), 0 if there's none."""
    name = (name or "").replace("_", " ")
    usual = ["", title, f"{title} (film)", f"{title} ({year} film)"]
    return usual.index(name) if name in usual else name


named = load_articles(DATA / "wiki")
wiki = [article(t, y, named.get(f"tt{links[m]}")) for m, t, y in zip(ids, titles, years)]
SITE.mkdir(exist_ok=True)
(SITE / "vectors.bin").write_bytes(q.tobytes())
films = {"count": len(ids), "dim": q.shape[1], "genres": genres, "movieIds": [int(m) for m in ids],
         "titles": titles, "years": years,
         "masks": mask, "tags": [tags[j] for j in used_tags], "said": [[tag_at[int(j)] for j in x] for x in said],
         "facts": facts, "places": places, "periods": periods, "people": people, "series": series_of(ids, titles, years, [x["character"] for x in info]), "wiki": wiki,
         "xyz": xyz.ravel().tolist(), "groups": groups, "presets": presets}
text = json.dumps(films, ensure_ascii=False, separators=(",", ":"))
(SITE / "films.json").write_text(text)
size = {f.name: {"bytes": f.stat().st_size, "gzipped": len(gzip.compress(f.read_bytes(), 9))}
        for f in (SITE / "vectors.bin", SITE / "films.json")}
save_json("export.json", {"films": len(ids), "extra_muppet_films": len(extra), "quantisation": quant,
                          "preset_top10_kept_after_quantising": agree,
                          "muppet_rank_on_the_page": muppet_rank, "files": size})
print((RESULTS / "export.json").read_text())
