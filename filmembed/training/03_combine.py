"""Three descriptions of every film, as film x token matrices:

  tags   MovieLens tags and genres, exactly as 01_prepare.py made them
  facts  places, periods, named characters and subjects, from Wikidata and from
         Wikipedia's "Films set in" categories and cast lists, plus decades
         for years mentioned in the plot
  plot   words of the Wikipedia plot and of the cast list's descriptions. Names of people are dropped, or every
         film with a Jack in it would look alike

For the scores, each of the 10,000 test films that 01_prepare.py chose has one tag, one
fact and one plot word hidden at once. A hidden tag or fact is removed from
both tags and facts, so the same word can't come back through the other."""
import json
import re
from collections import Counter

import numpy as np
import pandas as pd
import scipy.sparse as sp
from gensim.parsing.porter import PorterStemmer
from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS

from common import DATA, RAW, SEED, load_split, save_json
from tag_rules import clean
from wiki_pages import load_wiki

MIN_FACT, MIN_WORD, MAX_WORD = 5, 20, 0.2     # films a token must be in; largest share of plots
MIN_HIDDEN = 10                               # films a hidden fact must be in
rng_fact, rng_word = np.random.default_rng(SEED), np.random.default_rng(SEED + 1)

split = load_split()
films, n_tags = split["films"], split["n_tags"]
vocab = (DATA / "vocab.txt").read_text().split("\n")
links = pd.read_csv(RAW / "links.csv", dtype={"imdbId": str}).set_index("movieId").imdbId
info = load_wiki(DATA / "wiki", ["tt" + links[m] for m in films])
text = [x["plot"] for x in info]

# ---------------------------------------------------------------- facts
def decade(y):
    return f"{y // 10 * 10}s"


def periods(names):
    for p in names:
        p = p.lower()
        m = re.fullmatch(r"(1[5-9]\d\d|20\d\d)", p)
        yield decade(int(p)) if m else p


YEAR = re.compile(r"\b(?:in|In|year|early|late|of|since|during|until|summer|winter|spring|autumn|"
                  r"January|February|March|April|May|June|July|August|September|October|November|December|\d{1,2},) "
                  r"(1[6-9]\d\d|20[0-4]\d)s?\b")
tidy = lambda t: clean(t) or t.lower()
kinds, bags, stated = {}, [], []
for x, t in zip(info, text):
    b = {}
    for name, countries in x["place"].items():
        for n in [name, *countries]:
            b[tidy(n)] = "place"
    for n in periods(x["period"]):
        b[tidy(n)] = "period"
    for n in x["character"]:
        if " " in n or n.lower() in x["known"]:      # a first name alone isn't the same person
            b.setdefault(n.lower(), "character")
    for n in x["subject"]:
        b.setdefault(tidy(n), "subject")
    stated.append(list(b))
    for y in YEAR.findall(t):
        b.setdefault(decade(int(y)), "period")
    bags.append(b)
    for n, k in b.items():
        kinds.setdefault(n, Counter())[k] += 1
df = Counter(n for b in bags for n in b)
fact_vocab = sorted(n for n, c in df.items() if c >= MIN_FACT)
fcol = {n: i for i, n in enumerate(fact_vocab)}
kind = [kinds[n].most_common(1)[0][0] for n in fact_vocab]
i, j = zip(*[(i, fcol[n]) for i, b in enumerate(bags) for n in b if n in fcol])
facts = sp.csr_matrix((np.ones(len(i), np.float32), (i, j)), shape=(len(films), len(fact_vocab)))

# ---------------------------------------------------------------- plot words
WORD = re.compile(r"[A-Za-z]+(?:-[A-Za-z]+)?|[.!?:\"“”]")
upper, lower = Counter(), Counter()
tokens = []
for t in (f"{t} . {x['about']}" for t, x in zip(text, info)):
    out, start = [], True
    for w in WORD.findall(t):
        if not w[0].isalpha():
            start = True
            continue
        if not start:
            (upper if w[0].isupper() else lower)[w.lower()] += 1
        out.append(w.lower())
        start = False
    tokens.append(out)
# A name is a word that nearly always has a capital. Kept only if it is a place
# or a tag ("nazi", "christmas"); everything else is somebody's name.
known = {w for n, k in zip(fact_vocab, kind) if k == "place" for w in re.findall(r"[a-z]+", n)} | set(vocab[:])
name = {w for w in upper if upper[w] > 2 * lower[w] and w not in known}
stem = PorterStemmer().stem
cache = {}
counts = []
for out in tokens:
    c = Counter()
    for w in out:
        if len(w) < 3 or w in ENGLISH_STOP_WORDS or w in name:
            continue
        if w not in cache:
            cache[w] = stem(w)
        c[cache[w]] += 1
    counts.append(c)
dfw = Counter(w for c in counts for w in c)
has_plot = np.array([bool(t) for t in text])
words = sorted(w for w, n in dfw.items() if MIN_WORD <= n <= MAX_WORD * has_plot.sum())
wcol = {w: i for i, w in enumerate(words)}
rows = [(i, wcol[w], round(1 + np.log2(n), 3)) for i, c in enumerate(counts) for w, n in c.items() if w in wcol]
i, j, v = zip(*rows)
plot = sp.csr_matrix((np.array(v, np.float32), (i, j)), shape=(len(films), len(words)))

# ---------------------------------------------------------------- hide things
tcol = {n: i for i, n in enumerate(vocab)}
held = np.concatenate([split["val_films"], split["test_films"]])
hidden_tag = np.concatenate([split["val_tags"], split["test_tags"]])
tags_tr, facts_tr, plot_tr = split["train"].tolil(), facts.tolil(), plot.tolil()
# Only facts the sources state are hidden, never a decade guessed from the plot.
# Nor one of the ten most common (United States, New York City...), which
# always guessing the same ten answers would get right.
sdf = Counter(n for b in stated for n in b)
easy = {n for n, _ in sdf.most_common(10)}
hidden_fact, hidden_word = np.full(len(held), -1), np.full(len(held), -1)
for n, (f, t) in enumerate(zip(held, hidden_tag)):
    if vocab[t] in fcol:
        facts_tr[f, fcol[vocab[t]]] = 0
    pool = [fcol[n] for n in sorted(stated[f]) if sdf[n] >= MIN_HIDDEN and n not in easy and n != vocab[t]]
    if pool:
        h = hidden_fact[n] = rng_fact.choice(pool)
        facts_tr[f, h] = 0
        if fact_vocab[h] in tcol:
            tags_tr[f, tcol[fact_vocab[h]]] = 0
    pool = plot[f].indices
    if len(pool) >= 20:
        h = hidden_word[n] = rng_word.choice(pool)
        plot_tr[f, h] = 0

out = {}
for k, m in dict(tags=split["full"], facts=facts, plot=plot, tags_train=tags_tr, facts_train=facts_tr, plot_train=plot_tr).items():
    m = sp.csr_matrix(m)
    m.eliminate_zeros()
    sp.save_npz(DATA / f"all_{k}.npz", m)
np.savez(DATA / "hidden.npz", films=held, tag=hidden_tag, fact=hidden_fact, word=hidden_word, half=len(split["val_films"]))
(DATA / "facts_vocab.json").write_text(json.dumps({"names": fact_vocab, "kinds": kind}, ensure_ascii=False))
(DATA / "words.txt").write_text("\n".join(words))

top = np.argsort(-split["likes"], kind="stable")[:10_000]
share = lambda m, cols=None: round(float((np.asarray((m[top] if cols is None else m[top][:, cols]).sum(1)).ravel() > 0).mean()), 3)
of = lambda k: [i for i, x in enumerate(kind) if x == k]
save_json("sources.json", {
    "films": len(films), "with_wikidata_match_to_an_article": int(sum(bool(x["article"]) for x in info)), "with_a_plot": int(has_plot.sum()),
    "share_of_the_10000_most_liked": {"a plot": round(float(has_plot[top].mean()), 3), **{f"a {k}": share(facts, of(k)) for k in ("place", "period", "character", "subject")}},
    "fact_vocabulary": dict(Counter(kind)), "plot_words": len(words), "median_plot_words_used": float(np.median(np.diff(plot.indptr)[has_plot])),
    "hidden": {"tags": len(held), "facts": int((hidden_fact >= 0).sum()), "plot_words": int((hidden_word >= 0).sum())}, "seed": SEED})
print(json.dumps(json.loads((DATA.parent / "results/sources.json").read_text()), indent=1))
