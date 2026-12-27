"""Who does what to whom in each plot, by parsing its grammar with spaCy. "Scrooge is
visited by three ghosts" and "three ghosts visit Scrooge" come out the same.

Writes data/wiki/actions.jsonl (gitignored), one film a line:
  acts   [who, verb, preposition or "", whom], each of who and whom being
         [text, "name" or "noun", form] or null
  roles  [name, noun] where the plot says what someone is: "Scrooge, a miser",
         "detective Mills", "Neo is a hacker" """
import json

import numpy as np
import pandas as pd
import spacy

from common import DATA, RAW, SITE

SUBJECT, PASSIVE = {"nsubj"}, {"nsubjpass"}


def thing(t):
    """A noun with the word before it if they belong together: "motor car"."""
    if t.pos_ == "PROPN":
        name = [*[c for c in t.lefts if c.dep_ == "compound" and c.pos_ == "PROPN"], t]
        return [" ".join(x.text for x in name), "name", ""]
    if t.pos_ != "NOUN":
        return None
    before = [c for c in t.lefts if c.dep_ in ("compound", "amod") and c.i == t.i - 1]
    det = next((c.lower_ for c in t.lefts if c.dep_ == "det"), "")
    form = "many" if t.tag_ == "NNS" else "a" if det in ("a", "an") else "the" if det or any(c.dep_ == "poss" for c in t.lefts) else "bare"
    return [(before[0].lower_ + " " if before else "") + t.lemma_.lower(), "noun", form]


def every(t):
    """A noun and any joined to it: "a car and a boat"."""
    return [t, *(c for c in t.conjuncts if c.i > t.i)]


def doers(verb):
    """(who does it, who it is done to) from the verb, or the one it hangs from."""
    for _ in range(4):
        by = [o for c in verb.children if c.dep_ == "agent" for o in c.children if o.dep_ == "pobj"]
        does = [c for c in verb.children if c.dep_ in SUBJECT]
        done = [c for c in verb.children if c.dep_ in PASSIVE]
        if does or done or by:
            return does + by, done
        if verb.dep_ not in ("conj", "xcomp", "advcl") or verb.head.pos_ != "VERB":
            break
        verb = verb.head
    return [], []


def read(doc):
    acts, roles = [], []
    for t in doc:
        if t.dep_ == "appos" and t.pos_ == "NOUN" and t.head.pos_ == "PROPN":
            roles.append([thing(t.head)[0], thing(t)[0]])
        elif t.dep_ == "appos" and t.pos_ == "PROPN" and t.head.pos_ == "NOUN":
            roles.append([thing(t)[0], thing(t.head)[0]])
        elif t.pos_ == "PROPN" and t.dep_ != "compound":
            roles += [[thing(t)[0], c.lemma_.lower()] for c in t.lefts if c.dep_ == "compound" and c.pos_ == "NOUN"]
        elif t.dep_ == "attr" and t.pos_ == "NOUN" and t.head.lemma_ in ("be", "become"):
            roles += [[thing(s)[0], thing(t)[0]] for s in t.head.children if s.dep_ == "nsubj" and s.pos_ == "PROPN"]
        if t.pos_ != "VERB" or any(c.dep_ == "neg" for c in t.children):
            continue
        does, done = doers(t)
        who = [w for s in does for x in every(s) if (w := thing(x))] or [None]
        own_passive = any(c.dep_ in ("auxpass", "nsubjpass") for c in t.children)
        whom = [("", x) for c in t.children if c.dep_ == "dobj" for x in every(c)]
        if own_passive:
            whom += [("", x) for s in done for x in every(s)]
        if not own_passive:
            whom += [(p.lower_, x) for p in t.children if p.dep_ == "prep" for c in p.children if c.dep_ == "pobj" for x in every(c)]
        particle = next((" " + c.lower_ for c in t.children if c.dep_ == "prt"), "")
        verb = t.lemma_.lower() + particle
        got = [(p, w) for p, x in whom if (w := thing(x))]
        for w in who:
            acts += [[w, verb, p, o] for p, o in got] or ([[w, verb, "", None]] if w else [])
    return {"acts": acts, "roles": roles}


if __name__ == "__main__":
    links = pd.read_csv(RAW / "links.csv", dtype={"imdbId": str}).set_index("movieId").imdbId
    ids = json.loads((SITE / "films.json").read_text())["movieIds"]
    article = {j["imdb"]: j["article"] for j in map(json.loads, open(DATA / "wiki" / "facts.jsonl"))}
    plots = {j["article"]: j["plot"] for j in map(json.loads, open(DATA / "wiki" / "plots.jsonl"))}
    path = DATA / "wiki" / "actions.jsonl"
    done = {json.loads(l)["id"] for l in open(path)} if path.exists() else set()
    todo = [(p, m) for m in ids if m not in done and (p := plots.get(article["tt" + links[m]]))]
    nlp = spacy.load("en_core_web_sm")
    with open(path, "a") as f:
        for n, (doc, m) in enumerate(nlp.pipe(todo, as_tuples=True, batch_size=40, n_process=4), 1):
            f.write(json.dumps({"id": m, **read(doc)}, ensure_ascii=False) + "\n")
            if n % 500 == 0:
                f.flush()
                print(n, "of", len(todo), flush=True)
    print("done", flush=True)
