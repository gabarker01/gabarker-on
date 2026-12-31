# FilmNet

**gabarker.com/filmnet**: 10,000 films placed by the plots, settings, characters,
themes and moods they share, to explore in 3D and to add and subtract like numbers.

No build step and no backend: plain HTML, CSS and JavaScript modules, with
three.js and the fonts in `vendor/`. Nothing loads from another site.

```
index.html, css/, js/   the page
  js/maths.js           all the arithmetic (also run by tests/filmnet.test.mjs)
  js/scene.js           the galaxy and the mix arrows
  js/daily.js, play.js   the daily film: the same one for everyone, by local date
  js/journey.js          the way from one film to another
  js/taste.js            the films you like, kept in the browser, and suggestions from them
  js/mix.js             the answers to a mix: films, groups, genres and moods together
  js/wiki.js            the link to a film's Wikipedia page
  js/moods.js            what "Funny" and the other moods mean as directions
  js/details.js         the small things in each film, and what two films share
  js/surprises.js       the sums "Surprise me" deals out, with the answers tests check
  js/links.js           what the address says, so any view can be shared
data/                   what the page loads, written by training/08_export.py
  vectors.bin           100 int8 numbers per film
  details.bin, .json    up to 60 small things per film
  films.json            titles, years, genres, main tags, 3D positions, groups, presets
training/               Python that makes data/, and results/ with every metric
```

After rebuilding `data/`, bump `VERSION` in `js/data.js`.

## What the numbers mean

Each film is a bag of words from four places:

- **Tags** from MovieLens members ("time travel", "bittersweet") plus genres. Tags
  about cast, quality, awards and disc formats are dropped by hand-written rules in
  `training/tag_rules.py`.
- **Facts**: where and when it is set, named characters and subjects, from Wikidata
  and from Wikipedia's "Films set in" categories and cast lists.
- **Plot**: the 20 words that say most about each film's Wikipedia plot and roles.
  People's names are left out, or every film with a Jack in it would look alike.

Plots come from Wikipedia itself for the films on the page. For the 21,000 that only teach
the net, and for films on the page with under 150 words of plot, they come from Wikimedia's
copy on Hugging Face (`training/02e_fetch_rest.py`), with what the article's opening says of
the story where the plot is short. That took films with a plot from 9,957 to 25,515, and
films on the page without one from 356 to 144. Against the net before, hidden tags went from
22.3% to 23.3%, settings, characters and subjects from 39.6% to 40.7%, sums from 25.3% to
25.6%, and shared kinds of character from 39.0% to 38.7%. The questions below barely moved.

- **Kinds of character**: Kermit the Frog is a frog, so also an amphibian. From
  Wikidata, cast lists and WordNet (`training/03b_characters.py`).

A neural network with a hidden layer (`training/net.py`) sees a film's words with half
blanked out, squeezes them through 512 units into 100 numbers, and guesses them all. It
starts out with GloVe's meanings for each word, so "frog" and "toad" begin alike. The
result is blended with a simpler one-layer model (gensim's PV-DBOW).

On hidden words of test films, and on sums of two random films
(`training/results/metrics_layers.json`):

| | One layer | Now |
|---|---|---|
| hidden tag guessed within ten | 20.4% | 23.3% |
| hidden setting, character or subject | 29.2% | 40.7% |
| hidden plot word | 5.3% | 6.2% |
| answers to film + film that share a tag or fact with both | 11.8% | 25.6% |

The last row uses words the model learned from, so it shows how well sums blend films
rather than how well it guesses unseen things. Who liked a film plays no
part; likes only choose which 10,000 films are shown.

So a high score means *described in similar ways*, not *liked by the same people*
and not *as good as*.

- **Galaxy** positions come from UMAP, which keeps neighbours together but bends
  distances.
- **Mix** arrows use PCA without centring, fitted to the vectors on screen.
  That map is linear, so the arrows add up exactly.
- **Sums** use unit vectors in all 100 dimensions; a group is the plain mean of its
  films, and what's taken away counts at 40%. Films in the sum can't be answers.

- **Years** lights ten years of films at a time, the newest brightest.
- **Journey** is a shortest path through the 2,500 best-known films, using the
  numbers and the small details. Big jumps cost far more than small steps, so it prefers
  several films that each lead to the next. A step costs more if the two films share
  nothing rare (something fewer than 1 in 100 films have), or are from one series. On 60 random journeys, 98% now
  share something rare at every step, against 40% with the numbers alone.
- **Your taste** suggests from the 4,000 best-known films: 75% how near a film is to its
  closest one you like, 25% how near it is to them all together. At most one sequel each.
- **Moods** are the average of the films tagged with a mood, less the average of all
  films, at up to 0.8 of a film's length. On films left out of that average, each one
  ranked a tagged film above an untagged one about 90% of the time.
- **Adding a genre** (`js/mix.js`) keeps the answers to that genre and nudges the sum towards it. It used
  to be treated like any group, whose films can't be answers, so *Star Wars* + Comedy films could
  never find a comedy. Taking a genre away still leaves its films out.
- **Adding a group**, such as Pixar films, to something else marks down answers that don't come halfway
  towards that group from the rest of the mix. Without that, *The Godfather* + Pixar films gave two more
  *Godfather*s. The settings were picked by reading 18 sums with the other groups, none with Muppets.
- **Adding a mood** also marks down answers that aren't clearly more that way than the films in the
  mix, and answers less like those films than their 300th nearest, or *Jaws* made fully Romantic forgets the
  sea. Each series gets two places. These settings were picked by reading the answers for about a dozen films, not by a score.
- **The map turns** once in about two minutes in Explore, starting four seconds after the last touch or as soon as you go home,
  and moving the mouse over it doesn't stop it. Well-known films on the side facing you are named, and others take
  over as it turns, by itself or by hand. It stays still with a film open, and for anyone who has asked for reduced motion.
- **Tapping by a film's name** opens that film, even when another film's dot is nearer the finger.
- **Look inside** (on a film) draws the real model for one film: its 100 numbers, the weights, a score
  for each of 1,978 tags and facts, and the best guesses. It's simplified: training
  picks random wrong words to compare with rather than scoring them all, and the
  weights are relearned by `training/09_words.py` from the finished film numbers.

## Small details

100 numbers are a summary, so one frog gets lost in them. Each film also has a list of
up to 60 details: tags, settings, characters, kinds of character, and things named in
its plot (`training/07b_details.py`). Words for the same thing are one detail, and each
also counts, for less, as the broader kinds above it, both by WordNet.

Each also has up to 15 things that happen in it: who does what (`02c_parse_plots.py`,
`actions.py`). spaCy finds the grammar of every sentence of the plot, so "Scrooge is
visited by three ghosts" and "three ghosts visit Scrooge" are the same. Names become what
the character is, where the plot, the cast list or Wikidata says, and an action is kept if
4 films share it. "Ghost visits someone" links the versions of *A Christmas Carol*. The
parser and the dictionary make mistakes, so a few are odd ("cutting a power").

A detail weighs more the fewer films have it. Two films' details score the square root
of the cosine between them; in a mix, each film is compared separately and the scores
averaged, so an answer needs some of both. That counts for 40% and the numbers for 60%,
in Mix, in a film's matches and in journeys. Taste, moods, the map and the daily film
use the numbers alone. Adding a mood in Mix turns the details down, as they hold a film to its
sequels.

30% did best on hidden words of the validation films
(`training/results/details_tuning.json`); 40% gave more sensible answers (see below). On test
films, among the 10,000 on the page:

| | Numbers alone | With details | And who does what |
|---|---|---|---|
| hidden tag guessed within ten | 21.1% | 21.3% | 21.8% |
| hidden setting, character or subject | 39.1% | 40.7% | 40.9% |
| hidden plot word | 5.4% | 5.3% | 5.3% |
| of the ten best matches, those sharing something fewer than 1 in 100 films have | 63% | 81% | 80% |
| of the ten best matches, those sharing something that happens | 10% | 10% | 13% |

Nothing is hidden for the last two rows: they show that small things now count. Who does
what doesn't help to guess hidden words (the last column is within error of the one
before). It's there because shared events are worth finding and showing. On the validation
films it was given the most weight that cost nothing at any balance of the slider.

### Tried and left out: teaching the net the details

`training/06c_links.py` trains the net on the details too, as words to fill in, as pairs of
films to pull together, or both. On the validation films none of the five versions beat the
net on the page:

| | On the page | Words | Links, a little | Links | Links, a lot | Both |
|---|---|---|---|---|---|---|
| hidden tag | 22.3% | 21.7% | 22.6% | 22.4% | 22.3% | 21.8% |
| hidden setting, character or subject | 41.7% | 41.6% | 42.4% | 42.6% | 42.4% | 43.1% |
| hidden plot word | 4.8% | 4.6% | 4.8% | 4.7% | 4.9% | 5.1% |
| mixes: answers with something of both films | 26.7% | 26.3% | 23.6% | 22.6% | 22.4% | 22.6% |
| average gain | | -1.9% | -2.3% | -3.5% | -2.9% | -1.9% |

Pulling films together makes mixes worse. The details do more good kept beside the numbers.

### The words under a match

`training/tell.py` decides what's said and in what order: dictionary words become everyday
ones ("pusher" is a drug dealer), moods and passing mentions only fill gaps, and some are
never said. The lists were written by reading what the page said most often, so rarer oddities
remain. It changes the words only, never which films match.

### A language model reading the plots

`training/03c_read_plots.py` has bge-small-en-v1.5 (MIT licence) read every plot with the
names taken out, and `training/reading.py` puts that beside the net's numbers, squeezed back
to 100. On the hidden-word test films two scores rise and two fall:

| | Net alone | With the reading | Error of the difference |
|---|---|---|---|
| hidden tag | 22.4% | 23.3% | 0.4 |
| hidden setting, character or subject | 40.7% | 40.7% | 0.5 |
| hidden plot word | 5.4% | 6.2% | 0.3 |
| plain sums: answers with something of both films | 27.6% | 25.6% | 0.3 |
| kinds of character | 41.5% | 38.7% | 0.2 |

It was left out at first for that reason (`06d_reading.py`). It's in now because those scores
ask which words are missing from a film, not whether its matches make sense, and on the
questions below it helped.

## Do the answers make sense?

`training/expected.txt` has 99 questions, such as *Shaun of the Dead* less *Hot Fuzz*, each
with films a fan might expect, written down before the changes they judge. The choices below
were made on 62 of them and scored on the other 37 (`training/10_expected.py`):

| On the 37 kept back | Before | Now |
|---|---|---|
| one film: an expected film in the first ten | 70% | 80% |
| film + film: the same | 80% | 80% |
| film - film: the same | 71% | 71% |
| one film: expected films found in the first thirty | 50% | 49% |
| film + film: the same | 57% | 63% |
| film - film: the same | 53% | 63% |

It's a small set and one opinion of what's sensible, so read it as a sign, not proof. What changed:

- **An answer should be like everything added.** A plain sum can't tell a film a bit like both
  from one exactly like the first, so sequels filled the answers. Now an answer loses half of
  how unevenly it's like the films added (`training/answers.py`, `js/details.js`).
- **Two films at most from one series** in a mix (`fewSequels` in `js/details.js`). When one film
  is only taken from another, its own series has no limit: its sequels are often the right answer there.
- **Taking away is at 40% strength.** Taking all of a film from one much like it leaves noise.
- **The story a film is based on** is a detail, from Wikidata (`02d_fetch_sources.py`), and the
  weightiest. It's how *Clueless* finds *Emma*.
- **Details count 40%**, up from 30%.
- **Journeys avoid series** (`training/series.py`): Wikidata's series, sequels by their titles (*Speed 2* goes with *Speed*), films sharing three or more named
  characters (not real people, or every film with Nixon in it would be one series), and
  retellings with one title. Real people still count as something two films share.

The Muppet, Toad and *Emma* sums were not used for any choice, though a simpler Muppet sum is one of the
page's examples. The Muppet sum still gives *The
Muppet Christmas Carol* first of 29,769. *Emma* + *Mean Girls* gives *Clueless* first, but it's
now partly told: Wikidata says *Clueless* is based on *Emma*. *Scrooge* + *Mr. Toad's Wild
Ride* used to give the Muppets first and now gives them second, after *Mickey's Christmas Carol*,
in which Mr Toad plays Scrooge's old boss.

## Rebuilding

```
cd filmnet/training
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
./00_download.sh                       # 640 MB, MovieLens checksums verified
PYTHON=.venv/bin/python ./run_all.sh   # fetch, train, score, write ../data
```

If curl can't verify files.grouplens.org, its CA list is too old: update it, or point
`CURL_CA_BUNDLE` at certifi's. Seeds are fixed, but gensim with several workers comes
out slightly different each time, and Wikipedia changes.

Raw data, Wikipedia text and models stay in `training/data/`, which git ignores.
**Never commit them.**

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

Settings and characters shown on film pages come from [Wikidata](https://www.wikidata.org/)
(CC0) and [Wikipedia](https://en.wikipedia.org/) (CC BY-SA 4.0). No Wikipedia text is
published here, only facts and the numbers learned from it. Training also uses
[GloVe](https://nlp.stanford.edu/projects/glove/) word vectors and
[WordNet](https://wordnet.princeton.edu/).
