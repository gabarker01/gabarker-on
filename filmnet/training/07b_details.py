"""The small things in each film, beside its 100 numbers: a list of tags, settings,
characters, kinds of character and things named in the plot, for the page's films.

The 100 numbers are a summary, so one frog gets lost in them. Here every detail
keeps its own place and counts for more the fewer films have it (details.py).

Words for the same thing are one detail (WordNet: "car" and "automobile", "frog"
and "toad"). Each detail also names the next kind up, if it has one: a violin is
a bowed stringed instrument. Three levels say how sure and how central it is."""
import json
import re
from functools import cache
from collections import Counter

import nltk
import numpy as np
import pandas as pd
import scipy.sparse as sp
from gensim.parsing.porter import PorterStemmer

from common import DATA, RAW, SITE, load_split
from wiki_pages import load_wiki

nltk.data.path.insert(0, str(DATA / "nltk"))
from nltk.corpus import names as first_names, wordnet as wn  # noqa: E402

import actions  # noqa: E402
from details import MOST, MOST_ACTIONS, tidy_weights  # noqa: E402
from series import sources  # noqa: E402

STATED, OFTEN, ONCE, ACTION, SOURCE = 0, 1, 2, 3, 4
is_act = lambda k: isinstance(k, tuple)          # (who, verb, preposition, whom), from actions.py
LEAST, MOST_SHARE = 3, 0.06        # films a detail must be in; largest share of films
LEAST_ACTS = 4                      # and an action
THINGS = {f"noun.{x}" for x in "artifact animal person food plant substance phenomenon object event act body ".split()}
GENERAL = {"entity", "physical entity", "abstraction", "object", "whole", "thing", "matter", "causal agent", "psychological feature", "act", "activity", "action", "event", "group", "state", "relation", "measure",
           "attribute", "instrumentality", "artifact", "organism", "living thing", "person", "structure", "device", "way", "man", "woman", "time", "home", "place", "life", "end", "day", "night", "film", "story", "plot",
           "scene", "movie", "work", "part", "help", "use", "return", "name", "group action", "change", "covering", "container", "equipment", "implement", "communication", "social group", "gathering", "body part", "location",
           "region", "area", "district", "possession", "condition", "substance", "article", "creation", "product", "position", "point", "line", "attempt", "order", "message", "statement", "status", "happening", "speech act",
           "male offspring", "female offspring", "male sibling", "female sibling", "male child", "adjudicator", "fictional character", "imaginary being", "great", "sir", "do", "take", "make", "run", "fall", "turn",
           "start", "stop", "try", "look", "show", "kill", "leave", "leaves", "meet", "have", "note", "following", "sequence", "ending", "beginning", "opening", "break", "shot", "pair", "couple", "number", "credits", "conveyance"}
WORD = re.compile(r"[A-Za-z]+(?:-[A-Za-z]+)?|[.!?:;,\"“”()]")

films = json.loads((SITE / "films.json").read_text())
ids, n = films["movieIds"], films["count"]
split = load_split()
row = {int(m): i for i, m in enumerate(split["films"])}
at = [row[m] for m in ids]
links = pd.read_csv(RAW / "links.csv", dtype={"imdbId": str}).set_index("movieId").imdbId
info = load_wiki(DATA / "wiki", ["tt" + links[m] for m in ids])


# ------------------------------------------------- one name for each thing
@cache
def sense(text):
    """The usual meaning of a word or phrase, if it's a noun for something you could
    see or do. Words with no one usual meaning ("strain", "tip") are left out."""
    base = wn.morphy(text.replace(" ", "_"), "n")
    got = wn.synsets(base, "n") if base else []
    if not got or got[0].lexname() not in THINGS or got[0].instance_hypernyms():
        return None
    if " " not in text:
        uses = lambda pos: [sum(l.count() for l in s.lemmas() if l.name().lower() == (wn.morphy(text, pos) or "")) for s in wn.synsets(text, pos)]
        noun = uses("n")
        if sum(noun) < max(sum(uses(p)) for p in "var") or (noun[0] < 0.6 * sum(noun) if sum(noun) else len(noun) > 3):
            return None
    return got[0]


@cache
def one(text):
    """(key, synset or None). The key is shared by words that mean the same."""
    text = re.sub(r"^the ", "", text.lower().strip())
    text = re.sub(r"^([2-9]0s)$", r"19\1", text)
    s = sense(text)
    if s:
        return s.name(), s
    head, _, last = text.rpartition(" ")
    last = (wn.morphy(last, "n") or last) if len(last) > 3 else last
    return (head + " " + last).strip(), None


exec(re.search(r"EXPLICIT = set.*?\.split\(\"\|\"\)\)", (DATA.parent / "09_words.py").read_text(), re.S)[0])   # the same list
called = {}                                  # key -> how often each spelling was used
bags = [dict() for _ in range(n)]            # key -> level


def add(i, text, level):
    if len(text) < 3 or text.lower() in GENERAL or text.lower() in EXPLICIT:
        return
    key, s = one(text)
    say = (wn.morphy(text.lower().replace(" ", "_"), "n") or text).replace("_", " ") if s else text
    if say.lower() in GENERAL:
        return
    called.setdefault(key, Counter())[say] += 1
    bags[i][key] = min(level, bags[i].get(key, 9))


tags = (DATA / "vocab.txt").read_text().split("\n")
full = split["full"][at][:, :len(tags)].tocsr()
kinds = (DATA / "kinds.txt").read_text().split("\n")
K = sp.load_npz(DATA / "all_kinds.npz").tocsr()[at]

# Names have a capital nearly every time; see 03_combine.py.
upper, lower, tokens = Counter(), Counter(), []
for x in info:
    out, start = [], True
    for w in WORD.findall(x["plot"] + " . " + x["about"]):
        if not w[0].isalpha():
            start = w in ".!?:\"“”" or start and w != ","
            out.append(None)
            continue
        if not start:
            (upper if w[0].isupper() else lower)[w.lower()] += 1
        out.append(w)
        start = False
    tokens.append(out)
name = {w for w in upper if upper[w] > 2 * lower[w]}

people = {x.lower() for x in first_names.words()}


@cache
def above(kind):
    s = sense(kind)
    return {l for h in s.closure(lambda q: q.hypernyms()) for l in h.lemma_names()} if s else set()


def animals(t, cast):
    """Animals used as names: "Toad", "Mr. Mole". Not "Robin", nor "Crane" in a
    film with an Ichabod Crane."""
    t = [*t, None, *(w for c in cast for w in [*c.split(), None])]
    found, surname = Counter(), Counter()
    for before, w in zip([None, *t], t):
        if w and w[0].isupper() and (k := w.lower()) not in people and (s := sense(k)) and s.lexname() == "noun.animal":
            found[k] += 1
            if before and before[0].isupper() and before.lower() not in ("the", "mr", "mrs", "miss", "old", "big", "brer"):
                surname[k] += 1
    return [k for k, c in sorted(found.items()) if c > 1 and surname[k] < 0.2 * c]


for i, x in enumerate(info):
    for j, c in zip(full[i].indices, full[i].data):
        add(i, tags[j], STATED if c >= 2 else OFTEN)
    for p, countries in sorted(x["place"].items()):
        add(i, p, STATED)
    for p in sorted({*x["period"], *x["subject"]}):
        add(i, p, STATED)
    for c in sorted(x["character"]):
        if " " in c or c.lower() in x["known"]:
            add(i, c, STATED)
    mine = [kinds[j] for j in K[i].indices]
    wider = {l.replace("_", " ").lower() for k in mine for l in above(k)}
    for k in mine:
        if k not in wider:                   # the page works out the broader ones itself
            add(i, k, STATED)
    for a in animals(tokens[i], x["character"]):
        add(i, a, STATED)
    said, t = Counter(), tokens[i]
    k = 0
    while k < len(t):
        pair = t[k:k + 2]
        if len(pair) == 2 and None not in pair and not {w.lower() for w in pair} & name and sense(" ".join(pair).lower()):
            said[" ".join(pair).lower()] += 1
            k += 2
            continue
        w = t[k]
        if w and w.lower() not in name and len(w) > 2 and sense(w.lower()):
            said[wn.morphy(w.lower(), "n")] += 1
        k += 1
    for w, c in said.items():
        add(i, w, OFTEN if c > 1 else ONCE)

# The story it's based on: Clueless and Emma share one, whatever else they don't.
based = sources()
for i, got in enumerate(based[int(m)] for m in ids):
    for how, q, name in got:
        if how == "work" and not re.fullmatch(r"Q\d+", name) and "…" not in name:
            called.setdefault(f"story {q}", Counter())["based on " + name] += 1
            bags[i][f"story {q}"] = SOURCE

# What named characters are, for actions.py: from Wikidata, or a name like "Toad".
lines = lambda f: {j["id"]: j["got"] for j in map(json.loads, open(DATA / "wiki" / f"{f}.jsonl"))}
who, what = lines("who"), lines("what")


def cast(m):
    i = place[m]
    known = [(label, kind) for c, label in who["tt" + links[m]] for _, _, k in what.get(c, []) if (kind := re.sub(r"\b(fictional|anthropomorphic|animated|mythical)\b|\(.*?\)", "", k.lower()).strip()) and sense(kind)]
    return known + [(a.capitalize(), a) for a in animals(tokens[i], info[i]["character"])]


place = {m: i for i, m in enumerate(ids)}
acted, broader_act, act_words = actions.build(ids, sense, one, cast)

# The next kind up, for anything with a WordNet meaning.
parent = {}
for key in sorted({k for b in bags for k in b}):
    while not is_act(key) and re.fullmatch(r".+\.n\.\d\d", key) and key not in parent:
        up = min(wn.synset(key).hypernyms(), key=lambda s: s.name(), default=None)
        say = up and up.lemma_names()[0].replace("_", " ")
        if not up or say.lower() in GENERAL or up.min_depth() < 4:
            break
        parent[key] = up.name()
        called.setdefault(up.name(), Counter())[say] += 0
        key = up.name()


def family(k):
    out = [k]
    while out[-1] in parent and len(out) < 9:
        out.append(parent[out[-1]])
    return out


parent.update(broader_act)
for b, acts in zip(bags, acted):
    b.update(dict.fromkeys(acts, ACTION))

df = Counter(k for b in bags for k in {f for key in b for f in family(key)})
fits = lambda k: (LEAST_ACTS if is_act(k) else 2 if k.startswith("story Q") else LEAST) <= df[k] <= MOST_SHARE * n
keep = sorted({k for b in bags for key in b for k in family(key) if fits(k)}, key=str)
for k in keep:
    if is_act(k):
        called[k] = Counter([act_words(k)])
col = {k: j for j, k in enumerate(keep)}
up = [next((col[f] for f in family(k)[1:] if f in col), -1) for k in keep]
# Something too rare to keep still counts as the first kind above it that isn't.
rows = []
for i, b in enumerate(bags):
    mine = {}
    for key, l in b.items():
        k = next((f for f in family(key) if f in col), None)
        if k and (k == key or df[key] < LEAST):
            mine[col[k]] = min(mine.get(col[k], 9), l)
    rows.append(mine)
idf = np.log(n / np.array([df[k] for k in keep]))
top = lambda m, most: sorted(m, key=lambda x: (-tidy_weights(x[1], idf[x[0]]), x[0]))[:most]
rows = [dict(top([x for x in m.items() if x[1] not in (ACTION, SOURCE)], MOST) + [x for x in m.items() if x[1] == SOURCE] + top([x for x in m.items() if x[1] == ACTION], MOST_ACTIONS)) for m in rows]


def matrix(rows):
    r, c, v = zip(*[(i, j, l + 1) for i, m in enumerate(rows) for j, l in m.items()])
    return sp.csr_matrix((np.array(v, np.int8), (r, c)), shape=(n, len(keep)))


m = matrix(rows)
sp.save_npz(DATA / "details.npz", m)
# The same without the tag, fact and plot word hidden from each test film, for 07c_blend.py.
hid = dict(np.load(DATA / "hidden.npz"))
fact_names, stems = json.loads((DATA / "facts_vocab.json").read_text())["names"], (DATA / "words.txt").read_text().split("\n")
here, stem = {f: i for i, f in enumerate(at)}, cache(PorterStemmer().stem)
spelt = {col[k]: {stem(w) for t in c for w in re.findall(r"[a-z]+", t.lower())} for k, c in called.items() if k in col}
for f, t, a, w in zip(hid["films"], hid["tag"], hid["fact"], hid["word"]):
    if (i := here.get(f)) is not None:
        gone = {one(tags[t])[0]} | ({one(fact_names[a])[0]} if a >= 0 else set())
        rows[i] = {j: l for j, l in rows[i].items() if keep[j] not in gone and not (is_act(keep[j]) and gone & {keep[j][0], keep[j][3]}) and not (w >= 0 and stems[w] in spelt[j])}
sp.save_npz(DATA / "details_train.npz", matrix(rows))
# Names keep their capitals where any source gives them: tags are all lower case.
spelling = lambda k: next((t for t, _ in called[k].most_common() if t != t.lower() and not is_act(k) and k not in parent and ".n." not in k), called[k].most_common(1)[0][0])
say = [re.sub(r"^The (.+)", lambda m: m[1].lower(), re.sub(r"^the ", "", spelling(k))) for k in keep]     # "The Judge" is a judge
(DATA / "details.json").write_text(json.dumps({"names": say, "up": up, "films_with": [df[k] for k in keep]}, ensure_ascii=False))
size = np.diff(m.indptr)
print(len(keep), "details; per film, median", np.median(size), "least", size.min(), "total", m.nnz)
for t in ("The Muppet Christmas Carol", "Mr. Toad's Wild Ride", "Clueless", "Jurassic Park", "Ratatouille", "Emma", "Jaws", "Heat", "Robin Hood"):
    a = m[films["titles"].index(t)]
    o = sorted(range(a.nnz), key=lambda j: -tidy_weights(a.data[j] - 1, idf[a.indices[j]]))
    print(f"\n{t}:", ", ".join(say[a.indices[j]] for j in o if a.data[j] != ACTION + 1))
    print("   DOES:", ", ".join(say[a.indices[j]] for j in o if a.data[j] == ACTION + 1))
print("\nfilms with a frog or toad:", ", ".join(films["titles"][i] for i in m[:, say.index("frog")].nonzero()[0]))
