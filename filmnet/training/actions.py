"""Turns the parsed sentences of 02c_parse_plots.py into actions films can share.

  Toad steals a car          "frog steals a car", then "stealing a car", "stealing a motor vehicle"
  ghosts visit Scrooge       "ghost visits a miser", then "ghost visits someone"
  the shark attacks          "shark attacks"

Names are replaced by what the character is, where the plot, its cast list or
Wikidata says. Each action names the next broader one, as other details do."""
import json
import re
from collections import Counter

from nltk.corpus import wordnet as wn

from common import DATA

# Verbs that say too little without the rest of the sentence.
WEAK = set("""be have do go get make take say tell see find know want try begin start come give let put seem become keep need ask think look use call show bring leave continue decide appear
happen realize learn feel hear believe reveal explain inform state claim suggest mention involve include follow turn set hold move run work meet help allow cause lead agree refuse offer
return arrive live stay remain talk speak reach receive discover notice enter pass stop end manage attempt intend plan hope wish like share spend consist introduce name base accompany
grow open close send pick consider understand remember watch wait encounter confront join create provide require face force order interrupt sit stand walk respond reply react focus""".split())
NEVER = {"abort", "seduce", "arouse", "undress", "impregnate", "smite", "culminate", "rape", "molest", "masturbate", "abuse", "ejaculate", "fondle", "grope", "penetrate", "fuck", "sexually"}
DULL = {"time", "way", "place", "home", "house", "day", "night", "end", "order", "front", "room", "part", "help", "life", "one", "fact", "case", "point", "back", "side", "group", "people", "man", "woman", "person", "name", "thing", "film",
        "scene", "story", "moment", "morning", "evening", "year", "month", "week", "hour", "minute", "process", "result", "attempt", "return", "search", "middle", "course", "state", "situation", "event", "rest", "couple", "number",
        "town", "city", "area", "plan", "news", "truth", "work", "job", "idea", "reason", "feeling", "relationship", "conversation", "question", "effort", "use", "act", "action", "lot", "other", "others", "everyone", "someone",
        "character", "male", "female", "adult", "member", "past", "future", "while", "spot", "sex", "fashion", "manner", "favor", "response", "circumstance", "condition", "beginning", "chance", "opportunity", "presence", "meantime"}
# Too vague to be a broader kind, and people who are in every film.
LOOSE = {"animal", "activity", "institution", "facility", "performer", "artist", "support", "amount", "organ", "force", "series", "clothing", "garment", "craft", "company", "service", "professional", "expert", "male", "female", "substance", "possession", "property", "way", "representation", "feature", "trait", "decoration", "body",
         "change", "device", "container", "instrument", "compound", "principal", "control", "quantity", "structure", "building", "unit", "motion", "head", "leader", "worker", "goods", "commodity", "equipment", "agent", "material",
         "supporter", "covering", "area", "opening", "surface", "document", "writing", "system", "mechanism", "power", "color", "piece", "attack", "movement", "travel", "disposal", "termination", "killing", "operation", "fixture", "component"}
KIN = {"son", "daughter", "wife", "husband", "father", "mother", "brother", "sister", "friend", "girlfriend", "boyfriend", "parent", "boy", "girl", "kid", "child", "lover", "cousin", "uncle", "aunt", "nephew", "niece", "owner", "partner", "fiance",
       "fiancee", "best friend", "mate", "neighbor", "colleague", "baby", "teenager", "student", "sibling", "grandfather", "grandmother", "roommate", "guy", "lady", "young man", "young woman", "resident", "employee", "guest", "victim", "character"}
# Beings the dictionary files as something else, and other words for them.
BEINGS = {"ghost", "alien", "robot", "zombie", "vampire", "demon", "monster", "werewolf", "dinosaur", "dragon", "witch", "angel", "android", "cyborg", "doll", "toy", "puppet", "mutant", "clone", "devil", "computer", "storm", "ship", "train"}
SAME = {"spirit": "ghost", "phantom": "ghost", "apparition": "ghost", "poltergeist": "ghost", "extraterrestrial": "alien", "the devil": "devil"}
FAMILY = {"son", "daughter", "wife", "husband", "father", "mother", "brother", "sister", "friend", "girlfriend", "boyfriend", "parent", "cousin", "uncle", "aunt", "nephew", "niece", "fiance", "fiancee", "best friend", "sibling", "grandfather", "grandmother", "roommate"}
# Kept off the page.
UNSAID = {"orgasm", "breast", "penis", "vagina", "genital", "genitals", "nipple", "buttock", "buttocks", "semen", "crotch", "testicle", "erection", "homosexuality", "prostitute", "prostitution", "hooker", "whore", "sex", "intercourse", "virginity", "underwear", "panty", "bra", "pornography", "rape", "incest", "affection", "advance"}
PREPS = {"", "from", "into", "with", "for", "in", "on", "at", "to", "against", "as", "over", "through", "by", "under", "onto", "off", "out", "of", "about"}
MOTION = {"in", "on", "at", "for", "as", "of", "by", "to", "with", "about", "over", "through", "under"}     # these only count when the verb nearly always takes them
PLURAL = {"human": "humans", "shaman": "shamans", "german": "germans", "roman": "romans", "man": "men", "woman": "women", "child": "children", "mouse": "mice", "foot": "feet", "tooth": "teeth", "goose": "geese", "wife": "wives", "thief": "thieves", "wolf": "wolves", "knife": "knives", "life": "lives", "person": "people", "police": "police", "sheep": "sheep", "fish": "fish", "deer": "deer", "evidence": "evidence", "clothes": "clothes", "belongings": "belongings", "photo": "photos", "piano": "pianos"}
DOUBLE = re.compile(r"^[^aeiou]*[aeiou][bdgmnprt]$|^(com|ad|per|sub)mit$|^(be|for)g[ie][nt]$|^(re|pre|trans|de)fer$|^occur$|^kidnap$|^(ex|pro|com|re)pel$|^rebel$|^patrol$|^equip$|^unplug$|^abet$|^quit$|^forbid$|^(be|re|for)set$|^regret$|^control$")


def ing(v):
    v, _, rest = v.partition(" ")
    x = v[:-2] + "ying" if v.endswith("ie") else v + "ing" if v.endswith(("ee", "ye", "oe")) else v[:-1] + "ing" if v.endswith("e") else v + v[-1] + "ing" if DOUBLE.match(v) else v + "ing"
    return (x + " " + rest).strip()


def does(v):
    v, _, rest = v.partition(" ")
    x = v + "es" if v.endswith(("s", "x", "z", "ch", "sh", "o")) else v[:-1] + "ies" if re.search(r"[^aeiou]y$", v) else v + "s"
    return (x + " " + rest).strip()


def many(n):
    head, _, last = n.rpartition(" ")
    last = PLURAL.get(last) or next((last[:-len(k)] + p for k, p in PLURAL.items() if last.endswith(k) and len(last) > len(k) and k in ("man", "woman", "child")), None) or does(last)
    return (head + " " + last).strip()


def a(n):
    return ("an " if n[0] in "aeiou" and not n.startswith(("uni", "one", "use")) else "a ") + n


def build(ids, sense, one, animals_of):
    """ids: MovieLens numbers. Returns (a set of keys per film, {key: broader key}, {key: words})."""
    lines = lambda n, k="id": {j[k]: j for j in map(json.loads, open(DATA / "wiki" / f"{n}.jsonl"))}
    acts = lines("actions")
    verbs, nouns, forms = {}, {}, Counter()

    def noun(text):
        """(key, words, synset), falling back from "old rusty car" to "car"."""
        last = text.rpartition(" ")[2]
        if SAME.get(last, last) in BEINGS:
            text = SAME.get(last, last)
        for t in (text, last):
            k, s = one(t)
            if s or " " not in t:
                break
        if t in DULL or t.rpartition(" ")[2] in UNSAID or len(t) < 3 or (not s and not wn.synsets(t, "n")) or s and s.lemma_names()[0] in DULL:
            return None
        nouns.setdefault(k, Counter())[t] += 1
        return k, s

    is_alive = lambda k: nouns[k].most_common(1)[0][0] in BEINGS or ".n." in k and wn.synset(k).lexname() in ("noun.person", "noun.animal")

    def verb(v):
        w = v.split(" ")[0]
        if v in WEAK or w in NEVER or len(w) < 3 or not wn.synsets(w, "v"):
            return None
        s = wn.synsets(v.replace(" ", "_"), "v")
        k = s[0].name() if s else v
        verbs.setdefault(k, Counter())[v] += 1
        return k

    used = Counter(o[0].rpartition(" ")[2] for j in acts.values() for _, _, _, o in j["acts"] if o and o[1] == "noun")
    plain = {}

    def wider(k):
        """The next kind up that people actually say: vehicle, not self-propelled vehicle."""
        if k not in plain:
            up = min(wn.synset(k).hypernyms(), key=lambda s: s.name(), default=None)
            while up and up.min_depth() >= 5 and not (used[(n := up.lemma_names()[0].replace("_", " ").lower())] >= 25 and n not in DULL | LOOSE):
                up = min(up.hypernyms(), key=lambda s: s.name(), default=None)
            plain[k] = up.name() if up and up.min_depth() >= 5 else None
            if plain[k]:
                nouns.setdefault(plain[k], Counter())[up.lemma_names()[0].replace("_", " ").lower()] += 0
        return plain[k]

    people = {}
    for m in ids:
        j = acts.get(m)
        if not j:
            continue
        who = {}
        for name, kind in j["roles"]:
            k = noun(kind)
            if k and is_alive(k[0]):
                for w in name.split():
                    who.setdefault(w, Counter())[k[0]] += 1
        for name, kind in animals_of(m):
            k = noun(kind)
            if k and is_alive(k[0]):
                for w in name.split():
                    who.setdefault(w, Counter())[k[0]] += 3
        # "the Ghost visits him" where the plot also has a ghost
        things = {x[0].rpartition(" ")[2] for a in j["acts"] for x in (a[0], a[3]) if x and x[1] == "noun"}
        for w in sorted({x[0] for a in j["acts"] for x in (a[0], a[3]) if x and x[1] == "name" and " " not in x[0]}):
            t = wn.morphy(w.lower(), "n") or ""
            if (t in things or SAME.get(t, t) == "ghost") and (k := noun(t)) and is_alive(k[0]):
                who.setdefault(w, Counter())[k[0]] += 5
        people[m] = who
    common = Counter(k for who in people.values() for k in {k for c in who.values() for k in c})
    # A verb with a preposition counts as one if they go together often: "escape from".
    alone, together = Counter(), Counter()
    for j in acts.values():
        for _, v, p, o in j["acts"]:
            if o:
                alone[v] += 1
                together[v, p] += 1

    def kinds(x, who):
        """What somebody is: up to two kinds, the most telling first."""
        if x is None:
            return []
        if x[1] == "noun":
            k = noun(x[0])
            return [k[0]] if k else []
        got = Counter()
        for w in x[0].split():
            got.update(who.get(w, {}))
        return [k for k, _ in sorted(got.items(), key=lambda c: (-c[1], common[c[0]], c[0]))[:2]]

    out, broader = [], {}
    ANY = "someone"
    for m in ids:
        mine = set()
        for s, v, p, o in acts.get(m, {"acts": []})["acts"]:
            v0, v = v, verb(v)
            if not v or p not in PREPS or (p in MOTION and together[v0, p] < 0.2 * alone[v0]):
                continue
            who = people.get(m, {})
            S = [k for k in kinds(s, who) if is_alive(k) and nouns[k].most_common(1)[0][0] not in KIN]
            O = kinds(o, who)
            person = o and (o[1] == "name" and bool(who.keys() & set(o[0].split())) or any(map(is_alive, O)))
            if o and o[1] == "noun":
                for k in O:
                    forms[v, p, k, o[2]] += 1
                    forms[k, o[2]] += 1
            for x in O:
                vo = ("", v, p, x)
                mine.add(vo)
                key = vo
                while ".n." in key[3]:               # stealing a car, then a motor vehicle
                    up = wider(key[3])
                    if key in broader or not up:
                        break
                    broader[key] = ("", v, p, up)
                    key = broader[key]
            for w in S:
                for x in O:
                    if x != w:
                        mine.add((w, v, p, x))
                        broader.setdefault((w, v, p, x), (w, v, p, ANY) if person else ("", v, p, x))
                if person:
                    mine.add((w, v, p, ANY))
                if o is None and not (".n." in w and wn.synset(w).lexname() == "noun.person"):
                    mine.add((w, v, "", ""))
        out.append(sorted(mine))

    def words(key):
        w, v, p, x = key
        verb_ = verbs[v].most_common(1)[0][0]
        thing = ""
        if x == ANY:
            thing = x
        elif x:
            n = nouns[x].most_common(1)[0][0]
            # "his car" and "the car" read better here as "a car", if it's something you can count.
            if n in FAMILY:                      # "their sister" would often be untrue
                thing = a(n)
            elif many(n) == n or not is_alive(x) and forms[x, "bare"] >= max(forms[x, "a"], forms[x, "many"]):
                thing = n
            else:
                own = [forms[v, p, x, f] for f in ("many", "a", "the")]
                own = own if sum(own) else [forms[x, f] for f in ("many", "a", "the")]     # a broader kind: go by how it's used elsewhere
                every = [forms[x, f] for f in ("a", "the")]
                # "hitting the ground": things there's one of are nearly always "the"
                thing = many(n) if own[0] > own[1] + own[2] else "the " + n if every[1] > 9 and every[1] > 12 * every[0] else a(n)
        said = f"{nouns[w].most_common(1)[0][0]} {does(verb_)}" if w else ing(verb_)
        return " ".join(t for t in (said, p, thing) if t)

    return out, broader, words
