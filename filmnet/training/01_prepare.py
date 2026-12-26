"""tags.csv -> one bag of descriptions per film, plus its genres.

A tag counts once per person, and its weight grows slowly with the number of
people who used it (1 + log2 n), so one keen tagger can't swamp a film. Ratings
are used only to rank films by likes (4 stars or more). For the scores, one tag
is hidden from each of 10,000 films."""
import numpy as np
import pandas as pd
import scipy.sparse as sp

from common import DATA, MIN_COUNT, RAW, SEED, load_movies, save_json
from tag_rules import clean

N_VAL = N_TEST = 5_000
MIN_USERS = 5          # people who must have used a tag, anywhere
MIN_TAGS = 3           # usable tags a film needs to be placed at all
MIN_TAGS_TO_HIDE = 6
GENRE_WEIGHT = 2

rng = np.random.default_rng(SEED)
movies = load_movies()
r = pd.read_csv(RAW / "ratings.csv", usecols=["movieId", "rating"], dtype={"movieId": np.int32, "rating": np.float32})
likes = r[r.rating >= 4].movieId.value_counts()

t = pd.read_csv(RAW / "tags.csv", usecols=["userId", "movieId", "tag"], keep_default_na=False)
n_raw = len(t)
cleaned = {x: clean(x) for x in t.tag.unique()}
t["tag"] = t.tag.map(cleaned)
t = t.dropna().drop_duplicates()
n_content = len(t)
stats = t.groupby("tag").agg(films=("movieId", "nunique"), users=("userId", "nunique"))
vocab = sorted(stats.index[(stats.films >= MIN_COUNT) & (stats.users >= MIN_USERS)])
t = t[t.tag.isin(vocab)]
c = t.groupby(["movieId", "tag"]).size().reset_index(name="n")
n_tags = c.groupby("movieId").size()
muppet = movies.index[movies.raw_title.str.contains(r"\bMuppet", regex=True)]
films = np.array(sorted(m for m in n_tags.index if m in movies.index and (n_tags[m] >= MIN_TAGS or m in muppet)))
c = c[c.movieId.isin(films)]
row = {m: i for i, m in enumerate(films)}
col = {x: i for i, x in enumerate(vocab)}
genres = sorted({g for gs in movies.genres for g in gs if g != "IMAX"})

w = np.rint(1 + np.log2(c.n)).astype(np.float32)
rows, cols = c.movieId.map(row).to_numpy(), c.tag.map(col).to_numpy()
gr = [(i, len(vocab) + genres.index(g)) for i, m in enumerate(films) for g in movies.genres[m] if g != "IMAX"]
gi, gj = np.array(gr).T
shape = (len(films), len(vocab) + len(genres))
full = sp.csr_matrix((np.concatenate([w, np.full(len(gi), GENRE_WEIGHT, np.float32)]),
                      (np.concatenate([rows, gi]), np.concatenate([cols, gj]))), shape=shape)

# Test films come from the better-known ones, as those are what the page shows.
liked = np.array([likes.get(m, 0) for m in films])
known = np.argsort(-liked, kind="stable")[:N_VAL + N_TEST + 5_000]
enough = known[n_tags[films[known]].to_numpy() >= MIN_TAGS_TO_HIDE]
held = rng.permutation(enough)[:N_VAL + N_TEST]
hidden = np.array([rng.choice([j for j in full[f].indices if j < len(vocab)]) for f in held])
train = full.tolil()
train[held, hidden] = 0
train = train.tocsr()
train.eliminate_zeros()

sp.save_npz(DATA / "full.npz", full)
sp.save_npz(DATA / "train.npz", train)
half = len(held) // 2
np.savez(DATA / "split.npz", films=films, likes=liked, n_tags=len(vocab), val_films=held[:half], val_tags=hidden[:half],
         test_films=held[half:], test_tags=hidden[half:])
(DATA / "vocab.txt").write_text("\n".join(vocab))
save_json("data.json", {
    "tag_applications": n_raw, "kept_after_cleaning_and_deduplicating": n_content,
    "distinct_tags_used": len(vocab), "genre_tokens": len(genres), "films_described": len(films),
    "median_tags_per_film": float(np.median(n_tags[films])),
    "validation_films": half, "test_films": len(held) - half, "seed": SEED})
print((DATA.parent / "results/data.json").read_text())
