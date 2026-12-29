"""Settings and characters from a Wikipedia film page's own markup: its "Films
set in ..." categories and its cast list ("Actor as Character")."""
import json
import re

SET_IN = re.compile(r"\[\[\s*Category\s*:\s*(?:[\w' -]*?\b)?(?:films|movies) set in ([^\]|]+)", re.I)
PERIOD = re.compile(r"\d{3,4}|century|\bfuture\b|world war|middle ages|\bera\b|\bperiod\b|antiquity|ancient|prehist|\bbc\b|dynasty|medieval|victorian|edwardian|regency", re.I)
CAST = re.compile(r"^==+\s*(?:[\w ]*\b)?(?:cast|characters|voice cast)\b[^=\n]*==+\s*$", re.I | re.M)
NOBODY = re.compile(r"^(him|her|them|it)sel(f|ves)$|uncredited|^(the )?(narrator|voice|various|additional|archive|cameo)|^(a|an|one of|part of|well)\b", re.I)


def settings(text):
    """(places, periods)"""
    places, periods = [], []
    for name in SET_IN.findall(text):
        name = re.sub(r"\s+", " ", name).strip()
        name = re.sub(r"^the (?=\d|[A-Z][a-z]+ era|future|Middle)", "", name)
        name = re.sub(r"^the (?=Las Vegas|Caribbean|French|British|Mediterranean)| \((?:U\.S\. )?state\)$| Valley$(?<=Las Vegas Valley)", "", name)
        name = re.sub(r"^(.*?),? (?:in |by )?(?:fiction|by country|by city)$", r"\1", name)
        into = periods if PERIOD.search(name) else places
        if name and name not in into:
            into.append(name)
    return places, periods


def plain(s):
    s = re.sub(r"<ref[^>/]*/>|<ref.*?</ref>|<!--.*?-->", "", s, flags=re.S)
    s = re.sub(r"\{\{(?:cast ?list(?:ing)?|div col[^|{}]*|plainlist|columns-list)\s*\|?", "\n", s, flags=re.I)
    s = re.sub(r"\{\{[^{}]*\}\}", "", s)
    s = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", s)
    return re.sub(r"'{2,}|<[^>]+>", "", s)


def cast_lines(text):
    """What follows "as" on each line of the cast list."""
    for m in CAST.finditer(text):
        body = re.split(r"^==[^=]", text[m.end():], maxsplit=1, flags=re.M)[0]
        for line in plain(body).split("\n"):
            hit = re.match(r"\s*[*|;:]+\s*[^:]{2,60}? as (.{2,})", line)
            if hit:
                yield re.sub(r"\b(Dr|Mrs?|Ms|Lt|Sgt|Capt|Col|Gen|St|Jr|Sr|Prof|Det|Cpl|Pvt|Maj|Rev|[A-Z])\.", r"\1", hit[1])


def characters(text, most=25):
    """(names, descriptions): "Earl Stone, a drug mule" gives one of each."""
    names, about = [], []
    for role in cast_lines(text):
        name = re.split(r"\s*[,:;(–—/|\"“]| - |\. | who | and | the (?=[a-z])", role)[0]
        about.append(role[len(name):])
        name = name.strip(" .'")
        if 1 < len(name) < 40 and name[0].isupper() and not NOBODY.search(name) and name not in names:
            names.append(name)
    return names[:most], " . ".join(about)


def merged(wikidata, page):
    """Everything known about one film's setting and people, from both sources.
    {"place": {name: [countries]}, "period": [], "character": [], "subject": [], "about": str}"""
    places, periods = settings(page)
    names, about = characters(page)
    low = {p.lower() for p in wikidata["place"]}
    lead = {c.lower() for c in wikidata["character"]}
    return {"place": {**wikidata["place"], **{p: [] for p in places if p.lower() not in low}},
            "period": list(dict.fromkeys([*wikidata["period"], *periods])),
            "character": names + [c for c in wikidata["character"] if c.lower() not in {n.lower() for n in names}],
            "known": lead, "subject": wikidata["subject"], "about": about}


SHORT = 150          # words; a plot under this gets what the article's opening says as well


def load_articles(folder):
    """{IMDb ID: name of its Wikipedia article}. Wikidata gives most of them, by that ID."""
    out = {j["imdb"]: j["article"] for j in map(json.loads, open(folder / "facts.jsonl"))}
    out.update(json.loads((folder / "found.json").read_text()))
    return out


def load_plots(folder):
    """{IMDb ID: plot}, from 02_fetch_wiki.py and, where that has little, 02e_fetch_rest.py."""
    read = lambda f: map(json.loads, open(folder / f))
    article = load_articles(folder)
    main, rest = {j["article"]: j["plot"] or "" for j in read("plots.jsonl")}, {j["article"]: j for j in read("rest.jsonl")}
    out = {}
    for i, a in article.items():
        text, more = main.get(a, ""), rest.get(a)
        if more and len(text.split()) < SHORT:
            text = max(text, more["plot"], key=len)
            if len(text.split()) < SHORT:
                text = f"{text} {more['about']}".strip()
        out[i] = text
    return out


def load_wiki(folder, imdb):
    """One merged() record per IMDb ID, with the plot added."""
    facts = {j["imdb"]: j for j in map(json.loads, open(folder / "facts.jsonl"))}
    plots = load_plots(folder)
    want = {facts[i]["article"]: i for i in imdb}
    out = {}
    for line in open(folder / "pages.jsonl"):
        j = json.loads(line)
        if j["article"] in want:
            out[j["article"]] = merged(facts[want[j["article"]]], j["text"])
    empty = lambda i: merged(facts[i], "")
    return [{**(out.get(facts[i]["article"]) or empty(i)), "article": facts[i]["article"], "plot": plots[i]} for i in imdb]
