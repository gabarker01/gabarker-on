# FilmEmbed

**gabarker.com/filmembed**: 10,000 films placed by the things, themes and moods
they share, to explore in 3D and to add and subtract like numbers.

No build step and no backend: plain HTML, CSS and JavaScript modules, with
three.js and the fonts in `vendor/`. Nothing loads from another site.

```
index.html, css/, js/   the page
  js/maths.js           all the arithmetic (also run by tests/filmembed.test.mjs)
  js/scene.js           the galaxy and the equation arrows
data/                   what the page loads, written by training/06_export.py
  vectors.bin           100 int8 numbers per film
  films.json            titles, years, genres, main tags, 3D positions, groups, presets
training/               Python that makes data/, and results/ with every metric
```

After rebuilding `data/`, bump `VERSION` in `js/data.js`.

## What the numbers mean

Each film is described by the tags MovieLens members gave it ("time travel",
"puppets", "bittersweet") plus its genres. Tags about anything else, such as cast,
quality, awards and disc formats, are dropped by hand-written rules in
`training/tag_rules.py`. Who liked a film plays no part; likes only choose which
10,000 films are shown.

So a high score means *described in similar ways*, not *liked by the same people*
and not *as good as*.

- **Galaxy** positions come from UMAP, which keeps neighbours together but bends
  distances.
- **Equation** arrows use PCA without centring, fitted to the vectors on screen.
  That map is linear, so the arrows add up exactly.
- **Sums** use unit vectors in all 100 dimensions; a group is the plain mean of its
  films. Films in the sum can't be answers.

## Rebuilding

```
cd filmembed/training
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
./00_download.sh                       # 230 MB, checksums verified
PYTHON=.venv/bin/python ./run_all.sh   # tune, train, score
.venv/bin/python 06_export.py          # write ../data
```

If curl can't verify files.grouplens.org, its CA list is too old: update it, or point
`CURL_CA_BUNDLE` at certifi's. The seed is fixed. PPMI+SVD repeats exactly; gensim with
several workers comes out very slightly different each time.

Raw data and models stay in `training/data/`, which git ignores. **Never commit them.**

## Data licence

Built from [MovieLens 32M](https://grouplens.org/datasets/movielens/32m/). Its licence
allows redistributing transformed versions under the same conditions, so these apply
to everything in `data/`:

- acknowledge the dataset (below) and don't suggest the University of Minnesota or
  GroupLens endorses this
- **no commercial or revenue-bearing use** without their permission, which includes
  putting adverts on this page

> F. Maxwell Harper and Joseph A. Konstan. 2015. The MovieLens Datasets: History and
> Context. ACM Transactions on Interactive Intelligent Systems (TiiS) 5, 4: 19:1–19:19.
> https://doi.org/10.1145/2827872
