"""The Muppet test, run once on the finished model and never tuned on.

  A Christmas Carol + mean(Muppet films) - mean(Children-genre films)

Rules fixed before looking at any result:
- every film vector is scaled to length 1 first; the two means are left as they are
- "A Christmas Carol" is the most-liked film with exactly that title
- Muppet Christmas films are left out of both means (the target can't be an input)
- films used in the sum can't be answers. That removes every Children's film in
  the mean, which could flatter the rank, so it's also given with only
  A Christmas Carol and the Muppet films removed."""
import numpy as np

from common import DATA, load_movies, load_split, muppet_ids, save_json, unit

movies = load_movies()
split = load_split()
likes = dict(zip(split["films"].tolist(), split["likes"].tolist()))
d = np.load(DATA / "winner.npz")
v, vocab = unit(d["vecs"]), d["vocab"]
pos = {int(m): i for i, m in enumerate(vocab)}

name = lambda m: f"{movies.title[m]} ({movies.year[m]})"

muppets, muppet_xmas = muppet_ids(movies)
target = [m for m in muppet_xmas if movies.title[m] == "The Muppet Christmas Carol"]
assert len(target) == 1, target
target = target[0]
carols = [m for m in movies.index[movies.title == "A Christmas Carol"] if m in pos]
carols.sort(key=lambda m: -likes.get(m, 0))
used_muppets = [m for m in muppets if m in pos]
children = [m for m in movies.index[movies.genres.map(lambda g: "Children" in g)]
            if m in pos and m not in muppet_xmas]


def ranks(carol):
    q = v[pos[carol]] + v[[pos[m] for m in used_muppets]].mean(0) - v[[pos[m] for m in children]].mean(0)
    s = v @ (q / np.linalg.norm(q))
    out = {}
    for label, drop in (("all_inputs_excluded", {carol, *used_muppets, *children}),
                        ("children_films_kept", {carol, *used_muppets})):
        t = s.copy()
        t[[pos[m] for m in drop]] = -np.inf
        o = np.argsort(-t, kind="stable")
        out[label] = {"rank": int(np.flatnonzero(o == pos[target])[0]) + 1, "out_of": len(o) - len(drop),
                      "similarity": round(float(s[pos[target]]), 4),
                      "top10": [[name(int(vocab[i])), round(float(t[i]), 4)] for i in o[:10]]}
    return out


base = v @ v[pos[carols[0]]]
base[pos[carols[0]]] = -np.inf
report = {
    "target": name(target), "a_christmas_carol": name(carols[0]),
    "muppet_films": [name(m) for m in used_muppets],
    "muppet_films_not_in_vocabulary": [name(m) for m in muppets if m not in pos],
    "muppet_christmas_films_left_out": [name(m) for m in muppet_xmas],
    "children_films_in_mean": len(children),
    "result": ranks(carols[0]),
    "rank_without_any_arithmetic": int((base > base[pos[target]]).sum()) + 1,
    "same_sum_with_other_versions": {f"{name(m)}, {likes.get(m, 0)} likes": {k: r["rank"] for k, r in ranks(m).items()} for m in carols[1:]},
}
save_json("muppet.json", report)
print((DATA.parent / "results/muppet.json").read_text())
