"""What kinds of character are in each film: a fourth description, beside tags,
facts and plot. "Kermit the Frog" gives frog, then amphibian, then vertebrate.

Kinds are WordNet's nouns for people, animals and spirits, and the broader kinds
it files them under. Which ones a character is comes from three places:
  - Wikidata's entry for the character, for characters it links to the film, or
    whose full name is in the film's cast list
  - the character's own name ("Mr Toad", "Detective Mills")
  - the cast list's description ("a retired detective")

A tag, fact or plot word hidden for the scores is hidden here too."""
import json
import re
from collections import Counter, defaultdict

import numpy as np
import pandas as pd
import scipy.sparse as sp
import nltk
from gensim.parsing.porter import PorterStemmer

from common import DATA, RAW, load_split, save_json
from wiki_pages import load_wiki

MIN_FILMS, MAX_SHARE = 5, 0.15
OUT = DATA / "wiki"
lines = lambda n: {j["id"]: j["got"] for j in map(json.loads, open(OUT / f"{n}.jsonl"))}
who, what = lines("who"), lines("what")
split = load_split()
films = split["films"]
links = pd.read_csv(RAW / "links.csv", dtype={"imdbId": str}).set_index("movieId").imdbId
imdb = ["tt" + links[m] for m in films]
info = load_wiki(OUT, imdb)

nltk.data.path.insert(0, str(DATA / "nltk"))
from nltk.corpus import wordnet as wn  # noqa: E402

ALIVE = {"noun.person", "noun.animal"}
# Characters WordNet files as things, with the broader kinds they need.
MORE = {"robot": ["machine"], "android": ["robot", "machine"], "cyborg": ["robot", "machine"], "computer": ["machine"], "doll": ["toy"], "puppet": ["toy"], "toy": [], "teddy bear": ["toy"],
        "alien": ["extraterrestrial"], "extraterrestrial": [], "dinosaur": ["reptile"], "dragon": ["monster"], "zombie": ["undead", "monster"], "vampire": ["undead", "monster"], "mummy": ["undead", "monster"],
        "ghost": ["undead", "spirit"], "werewolf": ["monster"], "monster": [], "superhero": ["hero"], "supervillain": ["villain"], "mutant": [], "clone": [], "mermaid": ["sea creature"]}
VAGUE = {"person", "organism", "living thing", "whole", "object", "physical entity", "entity", "causal agent", "chordate", "vertebrate", "being", "somebody", "soul", "individual", "adult", "man", "woman", "male", "female",
         "worker", "star", "member", "lead", "relative", "case", "character", "one", "do", "it", "guy", "head", "contact", "subject", "love", "beloved", "face", "party", "second", "third", "back", "black", "white"}
# Nationality, race and faith say where someone is from, not what they do in the film.
ORIGIN = {"inhabitant.n.01", "person_of_color.n.01", "white.n.01", "religious_person.n.01", "ethnic_group.n.01", "slavonic.n.01", "slav.n.01", "amerindian.n.01", "native.n.01", "homosexual.n.01", "sick_person.n.01", "cripple.n.01"}
JUDGED = re.compile(r"\bperson$|^(unfortunate|oldster|rotter|crazy|lunatic|kinsman|kinswoman|peer|expert|negotiator|representative|employee|owner|acquirer|articulator|speaker|participant|user|consumer|enrollee|superior|authority|dependant|associate|supporter)$")
nice = lambda s: s.lemma_names()[0].replace("_", " ").lower()


def look(word):
    """A word's kinds, narrowest first, if its commonest meaning is a person or animal."""
    if word in MORE:
        return [word, *MORE[word]]
    got = wn.synsets(word.replace(" ", "_"), "n")
    if not got or got[0].lexname() not in ALIVE or got[0].instance_hypernyms():
        return []
    above = list(got[0].closure(lambda x: x.hypernyms()))
    if got[0].lemma_names()[0][0].isupper():         # "African", "Peter Pan"
        return []
    if ORIGIN & {h.name() for h in [got[0], *above]}:
        return []
    out = [nice(got[0])]
    for h in above:
        if h.lexname() in ALIVE:
            if h.lemma_names()[0][0].isupper():
                continue
            out.append(nice(h))
            out += MORE.get(out[-1], [])
    return [k for k in dict.fromkeys(out) if k not in VAGUE and not JUDGED.search(k)]


# "Frank" and "Robin" nearly always have a capital in plots, so they are names.
upper, lower = Counter(), Counter()
for x in info:
    for w in re.findall(r"(?<=[a-z,] )[A-Za-z]+", x["plot"]):
        (upper if w[0].isupper() else lower)[w.lower()] += 1
named = {w for w in upper if upper[w] > 2 * lower[w]} - {"king", "queen", "prince", "princess", "captain", "detective", "inspector", "colonel", "sergeant", "general", "lieutenant", "professor", "doctor", "sheriff", "major", "lord", "lady", "sir", "duke", "count", "emperor", "pope"}
cache = {}
WORDS = re.compile(r"[a-z]+(?:-[a-z]+)?")


def looked_up(text):
    w, out = WORDS.findall(text.lower()), set()
    for t in [*w, *(f"{a} {b}" for a, b in zip(w, w[1:]))]:
        if t not in cache:
            cache[t] = look(t) if len(t) > 2 and t not in VAGUE and t not in named else []
        out.update(cache[t])
    return out


of_person = {c: {k for _, _, l in g for k in looked_up(l)} for c, g in what.items()}
by_name = defaultdict(list)
for g in who.values():
    for c, n in g:
        if " " in n:
            by_name[n.lower()].append(c)
# Surnames that are also kinds: the name alone says nothing.
SURNAME = set("smith baker cook carter miller taylor turner hunter fisher fox wolf king bishop cooper mason judge knight page marshall butler potter gardener gardner shepherd parker "
              "archer barber clerk duke earl pope prince abbot chandler dean weaver singer driver porter sawyer noble major".split())
bags = []                                            # per film: {source name: kinds}
for i, x in zip(imdb, info):
    b = defaultdict(set)
    for c, n in who[i]:
        b[n.lower()] |= of_person.get(c, set())
    for n in x["character"]:
        ids = set(by_name.get(n.lower(), []))
        if len(ids) == 1:
            b[n.lower()] |= of_person.get(next(iter(ids)), set())
        parts = n.split()
        # "King Arthur" and "Mr Fox" are what they say; "John Fox" isn't.
        said = [p for k, p in enumerate(parts) if p.lower() not in SURNAME or (k == 0 and len(parts) > 1) or parts[0].lower() in ("mr", "mrs", "the") or (k and parts[k - 1].lower() == "the")]
        b[n.lower()] |= looked_up(" ".join(said))
    b["*"] |= looked_up(x["about"])
    bags.append(b)

df = Counter(k for b in bags for k in set().union(*b.values()))
some = sum(any(b.values()) for b in bags)
names = sorted(k for k, n in df.items() if MIN_FILMS <= n <= MAX_SHARE * some)
col = {k: i for i, k in enumerate(names)}
hid = np.load(DATA / "hidden.npz")
tags, facts, words = (DATA / "vocab.txt").read_text().split("\n"), json.loads((DATA / "facts_vocab.json").read_text())["names"], (DATA / "words.txt").read_text().split("\n")
hidden = {int(f): [tags[t], facts[a] if a >= 0 else "", words[w] if w >= 0 else ""] for f, t, a, w in zip(hid["films"], hid["tag"], hid["fact"], hid["word"])}
stem = PorterStemmer().stem


def matrix(hide):
    r, c = [], []
    for i, b in enumerate(bags):
        tag, fact, word = hidden.get(i, ("", "", "")) if hide else ("", "", "")
        ks = set().union(*(v for n, v in b.items() if n != fact))
        for k in ks:
            if k in col and k not in (tag, fact) and not (word and word in [stem(w) for w in WORDS.findall(k)]):
                r.append(i); c.append(col[k])
    return sp.csr_matrix((np.ones(len(r), np.float32), (r, c)), shape=(len(films), len(names)))


for x, h in (("", False), ("_train", True)):
    sp.save_npz(DATA / f"all_kinds{x}.npz", matrix(h))
(DATA / "kinds.txt").write_text("\n".join(names))
m = sp.load_npz(DATA / "all_kinds.npz")
top = np.argsort(-split["likes"], kind="stable")[:10_000]
n = np.asarray(m.sum(1)).ravel()
save_json("characters.json", {"films_with_characters_on_wikidata": sum(map(bool, who.values())), "characters": len(what), "kinds": len(names),
                              "share_of_the_10000_most_liked_with_a_kind": round(float((n[top] > 0).mean()), 3), "median_kinds_where_any": float(np.median(n[n > 0]))})
if __name__ == "__main__":
    print((DATA.parent / "results/characters.json").read_text())
    print(", ".join(f"{k} {df[k]}" for k in sorted(names, key=lambda k: -df[k])[:150]))
    from common import load_movies
    mv = load_movies(); pos = {int(f): i for i, f in enumerate(films)}
    for t in ("The Lion King", "Alien", "Shrek", "Se7en", "Clueless", "Ratatouille", "The Muppet Movie", "The Adventures of Ichabod and Mr. Toad"):
        for f in mv.index[mv.title == t][:1]:
            if f in pos: print(t, [names[j] for j in m[pos[f]].indices])
