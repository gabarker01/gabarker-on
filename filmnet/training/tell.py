"""What the page says when it explains a match, and in what order. This changes only the
words under a match, never which films match.

Each detail gets a grade: 3 the most telling, 2 as it is, 1 only if there's little else,
0 never said. RENAME swaps dictionary words for ones people say; two details given the
same words are said once. The lists come from reading through what the page said most."""
import re

import nltk
from nltk.corpus import wordnet as wn

from common import DATA

nltk.data.path.insert(0, str(DATA / "nltk"))

RENAME = dict(x.split(" = ") for x in """pusher = drug dealer|hog = pig|bull = cow|lumberman = lumberjack|maestro = conductor|research worker = scientist|autobiographer = memoir writer|deserts = desert
anthropomorphic animal = talking animals|animal that acts human = talking animals|animals = animals|extraterrestrial life = alien|extraterrestrial = alien|extraterrestrial being = alien|alien contact = first contact
spies = spies|espionage = spies|spy = spies|secret agent = spies|cia central intelligence agency = CIA|cia = CIA|fbi = FBI|kgb = KGB|mi6 = MI6|nasa = NASA|dna = DNA|cgi = CGI|usa = United States
nyc = New York|manhattan new york city = Manhattan|london england = London|los angeles california = Los Angeles|paris france = Paris|chicago illinois = Chicago|washington d.c. = Washington, D.C.|miami = Miami|Miami metropolitan area = Miami|Dublin (city) = Dublin|Rio de Janeiro (city) = Rio de Janeiro|San Francisco Bay Area = San Francisco|Westchester County, New York = Westchester
world war two = World War II|lgbt = LGBT|homosexual = LGBT|sport:boxing = boxing|sport:american football = American football|american football = American football|sexual inuendo = innuendo|usa president = US President|general officer = army general
marvel = Marvel|disney = Disney|pixar = Pixar|dc comics = DC Comics|studio ghibli = Studio Ghibli|aardman = Aardman|star wars = Star Wars|star trek = Star Trek|muppets = the Muppets|muppet = the Muppets|monty python = Monty Python|batman = Batman|iron man = Iron Man|hulk = the Hulk|dracula = Dracula|tolkien = Tolkien|shakespeare = Shakespeare|hitler = Hitler|christmas carol = A Christmas Carol
alien / predator series = Alien and Predator|rocky series = Rocky|android(s)/cyborg(s) = android|altering history = changing history|escape from prison = prison escape|human versus computer = man versus machine|british secret service = MI6
black widow = Black Widow|swat team = SWAT team|u.s. navy = US Navy|u.s. army = US Army|us history = US history|nazi = Nazis|holocaust = the Holocaust|aids = AIDS|ptsd = PTSD|fairy tale = fairy tale|british = British|japanese = Japanese|italian = Italian|irish = Irish|russian = Russian|spanish = Spanish|indian = Indian|jewish = Jewish|catholic = Catholic|native american = Native American|buddhism = Buddhism|jesus = Jesus
sibling relationship = siblings|sister sister relationship = sisters|parent child relationship = parent and child|family relationships = family|male female relationship = romance|older man younger woman relationship = age-gap romance|grandmother grandson relationship = grandmother|ascending throne = ascending the throne|winning pennant = winning the pennant|mindfuck = mind-bending|italian mafia = Italian mafia|english = English|romans = ancient Rome""".replace("\n", "|").split("|"))

listed = lambda t: {x for x in t.replace("\n", "|").split("|") if x}

# Says nothing, reads wrongly, or isn't fit for this page.
NEVER = listed("""seller|accessory|world|down|manufacturer|maker|presenter|juvenile|dealer|major|lady|telepresence|curate|usher|helmsman|combatant|feather|perversion|ways|looking for|male|female|humans|mine|jurist|specialist|achiever|aide|custodian|ace|speaker|complex|host|case|cell|system|study|movement|national|production|achievement|force|floor|tape|master|escape|authority|young man|young mammal|important person|perpetrator|patron|client|guest|resident|protagonist|involvement|avenger|diapsid|bovid|hood|hatchet man|corvine bird|pensioner|mate|messenger|urbane|sexy|scantily clad female|masochism|erotic|sexual|sexuality|virginity|pantie|underwear|urination|eroticism|creep|articulator|digit|lap|synovial joint|gliding joint|animal tissue|macromolecule|acquirer|acquiring|acquisition|electro-acoustic transducer|optical device|measuring instrument|defensive structure|change of magnitude|change of integrity|unskilled person|have-not|plant organ|geological phenomenon|causing|realization|due process|depository|lever|chemical element|celestial body|supervisor|mechanical device|one day|bad science|noise in space|business is the antagonist|based on real person|1980|1944|1945|low budget sci fi movie|cameo|production|footage|body count|f word|twenty something|video nasty|midnight movie|gay director|female director|death|killing|penetration|pill|terminal|opportunity|occasion|duty|protest|narrated|life lessons|complicated|modern|unpredictable|competitor|candidate|adviser|collector|artisan|scholar|steward|deck|mariner|sailing master|voyage|classmate|mother-in-law|slavery in the united states|swordsman|warrior ethos|wisecrack humor|visually stunning|strange|smart|clever|voyeurism|voyeur|breast|nipple|rape|incest|orgasm|prostitute|hooker|foul language|over the top|sex comedy|sexual obsession
runt|cipher|scombroid|commoner|spirit|fall guy|what is happiness?|vital principle|quarters|embodiment|meta|regular|forceful|lie|chosen|upstart|nonworker|segment|local|elder|blond|blonde|darling|spectator|tactician|draftsman|footman|promoter|curator|back|chest|leg|arm|block|current|sale|dish|cards|course|routine|exit|married|swedish|minion|wing|literate|senior|right-hand man|technician|irreligion|new hollywood|intimate|hustle|management|competitive sport|crying man|playing recreation|indicating reviews|featuring tracks|resulting in death|paying attention|pulling attention|reverting to a form|crossing a line|playing a parent|defeating a block|setting up school|cleansing agent|answering machine|drinking establishments|attending the premiere|completing season|winning trophy|infiltrating establishment|killing dealers|killing millions|making love|die hard scenario|heroine in tight suit|rape and revenge|bestiality|semen|erection|vagina|female masturbation|masturbation|sadomasochism|cunnilingus|sexual attraction|exhibitionism|undressing|vomiting|flatulence|promiscuous woman|n word|pedophile|pedophilia|child murder|murder of a child|sexual predator|sexual violence|pervert|fetish|male prostitute|flood of tears|human sexuality|sexual awakening|torture porn|miscarriage of justice""")

# Moods, and things in so many films that they only fill a gap.
WEAK = listed("""cute|sweet|silly|quirky|witty|whimsical|tense|scary|creepy|weird|dark|gritty|emotional|touching|intense|romantic|epic|campy|cheesy|clever|cerebral|disturbing|thought-provoking|bittersweet|stylized|stylish|futuristic|psychological|psychology|feel-good|heartwarming|inspirational|inspiring|depressing|depression|philosophical|philosophy|satirical|realistic|intelligent|cynical|eerie|bleak|poignant|understated|enigmatic|reflective|meditative|melancholy|slow paced|action packed|dialogue driven|special effects|controversial|absurd|political|politics|historical|history|hallucinatory|sentimental|irreverent|deadpan|brutal|ominous|childish|nostalgic|dreamlike|surreal|suspenseful|moody|visceral|wistful|elegiac|lyrical|sweeping|lavish|downbeat|menacing|claustrophobic|paranoid|frightening|furry|easygoing|lighthearted|insightful|exciting|happy ending|sad ending|sad|macho|humorous|gross-out|crude humor|cult classic|80's classic|black and white|animation|mystery|horror|fantasy|drama|comedy|science|technology|nature|business|money|relationships|marriage|survival|corruption|military|religion|future|love story|space|sky|color|scenic|atmospheric|beautiful|colourful|colorful|good vs evil|evil|modern fantasy|short film|holiday|1980s|1990s|2000s|period piece|costume drama|period drama|biography|adventure|british|French|spanish|italian|russian|United States|Europe|girlfriend|classmate|aunt|cousin|dad|mom|nephew|sibling|grandmother|grandfather|mother|president|foreman|inspector|corporate executive|manager|secretary|coach|judge|sergeant|colonel|commanding officer|enlisted man|Private|executive officer|army officer|naval officer|lieutenant commander|lieutenant colonel|staff sergeant|rear admiral|ensign|general|deputy|marshal|specialist|rival|editor|engineer|accountant|machinist|farmer|philanthropist|socialite|noble|baron|consort|sovereign|ruler|head of state|cook|manufacturer|fighter|hero|important person|villain|henchman|survivor|passenger|patient|cop|crime|violence|chase|apartment building|building|mansion|airport|library|mountain|sea|ocean|lake|forest|farm|cliff|highway|floor|clothes|tower|narrator|complex characters|character study|sequel|remake|franchise|original|great soundtrack|memorable characters|good soundtrack|storytelling|dialogue|great acting|oscar|ensemble cast|repetition|deja vu|one location movie|identity|memory|honor|bravery|heroism|greed|jealousy|responsibility|human nature|existentialism|meaning of life|friendship|love|life|family|childhood|old age|aging|innocence lost|experiment|investigation|party|dancing|dance|concert|television|studio lots|movie business|cinemas and movie theaters|film director|screenwriter|filmmaker|producer|cannabis|weed|marijuana
mascot|iconic|unconventional|retro|edgy|episodic|literature|terrifying|sappy|sad but good|motivational|landscape|meaning of love|tear jerker|tearjerker|uplifting|heartbreaking|gruesome|biting|wry|harsh|warm|elegant|artistic|poetic|somber|grim|crude|raunchy|passionate|compassionate|fanciful|macabre|trippy|melancholic|dramatic|experimental|symbolic|symbolism|nocturnal|fast paced|tension|existential|ancient|rural|domestic|family|happiness|truth|secret|beauty|ambition|passion|culture|environment|leadership|competition|education|finance|food|travel|writing|books|media|law|court|quest|game|camp|church|train|snow|train station|government|art house|absurdism|psychothriller|summer|brutality|realism|depressing without being uplifting|touching story|presiding officer|commanding officer|teammate|roommate|undergraduate|technician|veteran|disease|accident|destruction|medicine|computing|african american|black people|german|greek|korean|mexican|australian|brazilian|danish|landlord|teacher|housekeeper|critic|advocate|losing interest|paying a visit|crossing paths|listening to music""") | {"alternate universe", "fictional countries", "universities and colleges", "school"}

# Noticed in the plots rather than listed as what a film is about, but worth saying.
KEEP = listed("""ghost|queen|witch|hunter|boxing|baseball|football|racing|tiger|puppet|bear|wolf|shark|frog|toad|monk|jail|motel|saloon|zoo|circus|submarine|spacecraft|spaceship|space station|torture|surveillance|election|scam|con artist|drug dealer|heroin|cocaine|plague|tomb|cave|waterfall|sleigh|piano|guitar|throne|sword|duel|poker|makeover|stagecoach|pyramid|graveyard|chainsaw|skeleton|monastery|nanotechnology|genius|fugitive|mansion|mutiny|killer robot|trapped in space|car race|time bomb|assassination attempt|birthday party|wheelchair|treason|terrorist plot|police chase|motorcycle chase|natural horror|animal horror|old dark house|death row|hitchhiking|tap dancing|rodeo|martial arts master|shipwreck|fighter jet|hijacker|stakeout|framed for murder|suicide bomber|ransom|bank robbery|jewelry|escort|rebel|boxing match|political campaign|space marine|cannibalism|psychopathic killer|killing spree|gadget car|mexican standoff|gun battle|street shootout|sword duel|teenage superhero|super computer|bunker|clown|flood|cooking|cryptography|expedition|gold|convict|psychotherapy|lottery|swindle|revolution|golf|tournament|kidnapper|informant|biopunk|ranch|outlaw|judge|anomaly|megacorporation|love of one's life|due date|concentration camp|laser gun|rocket launcher|female spy|undercover cop|stand-off|puppy|dinosaur|pterosaur|velociraptor|bow and arrow|parachute|hot tub|slapstick comedy|absurd comedy|teen horror|back from the dead|rise and fall|street race|extramarital affair|divorce|graduation|surgery|hunting|playoff|touchdown|running back|swimming|shootout|orchestra|ballet|chess|roller skate|volcano|avalanche|tornado|hurricane|earthquake|castle|lighthouse|treasure|circus performer|musician|band|dog|cat|rat|mouse|horse|penguin|elephant|monkey|snake|spider|bee|ant|fish|dolphin|whale|chicken|pig|sheep|lion|bird|owl|duck|rabbit|crow|turtle|crab|octopus""")

# Verbs that make a scene you'd remember, with nearly anything after them.
STRONG = set("""killing stealing robbing hijacking kidnapping rescuing escaping destroying murdering assassinating poisoning capturing freeing infiltrating blackmailing impersonating faking staging avenging torturing smuggling
exploding defusing sabotaging hunting haunting marrying seducing befriending adopting disguising crashing drowning burning raiding ambushing chasing training inheriting forging bribing cheating embezzling interrogating imprisoning
executing betraying conquering crowning cloning building developing inventing exploring sinking hijack triggering winning fighting defeating dueling drinking burying exhuming resurrecting transforming possessing summoning shrinking
arresting hiring recruiting coaching teaching performing singing dancing playing painting writing directing filming publishing solving investigating surviving fleeing sneaking dying eloping proposing confessing reuniting mourning
attacking shooting stabbing strangling impaling robotic gambling betting racing flying piloting boarding changing breaking rigging framing enlisting quitting collecting committing celebrating raising ruling saving selling serving hitting
ascending forming challenging hiding planting testing curing injecting infecting evacuating digging climbing hosting crossing losing uncovering launching landing overthrowing swallowing eating biting""".split())
# Objects too plain to make a scene, whatever is done to them.
PLAIN = set("""son daughter wife husband father mother brother sister friend girlfriend boyfriend parent parents cousin uncle aunt nephew niece child children sibling grandparent grandparents roommate boy girl employee employees employer employers
worker workers businessman businessmen businessperson executive executives official officials visitor visitors expert personnels personnel player players supervisor trainer competitor competitors professional victim victims target adventurer representative criminal criminals
thing recreation creation machine series power attention contact word lines ground mind information money hands hand head face arm limb limbs door window floor room table chair furniture bag phone letter picture images photos card box bottle clothes food drink
offer request decision deal price sum ticket order orders meeting performance ability authority belief knowledge happiness love feelings trust respect right loss charge charges crisis role identity office building apartment base country hometown village vehicle vehicles
balance victory freedom team game job session season round body dish cell chemical forces perception relationship engagement family rule rules habit item items object supplies supply note message call test wall fall jump part guard lead life lives shift date hold parts music songs song contest sunset fight fire""".split())
# Scenes everyone knows, whatever the rules above make of them.
SCENE = listed("""breaking a spell|breaking a curse|winning the race|winning a race|winning a championship|winning the championship|changing history|sinking a ship|hitting a home run|kissing a princess|rescuing a princess|marrying a prince|falling in love|triggering an avalanche|collecting a bounty|hiding the body|burying the body|stealing a car|robbing a bank|robbing a casino|defusing a bomb|planting a bomb|developing a vaccine|breaking a loop|driving off into the sunset|celebrating a birthday|celebrating christmas|escaping from prison|starting a band|forming a band|winning a tournament|challenging to a duel|killing a dragon|playing chess|solving a murder|investigating a murder|faking death|selling drugs|playing baseball|playing football|forming a posse|ascending the throne|killing vampires|drinking blood|picking up a hitchhiker|raiding a village|attacking a village|destroying a planet|driving a truck|driving a taxi|winning the lottery|selling the soul|inheriting money|writing a novel|saving the world|coaching a team|losing a game|winning a game|stealing money|robbing a train|saving christmas""")
CRUDE = re.compile(r"fellatio|sex|lingerie|urinat|orgasm|naked|breast|suicide|hanging|overdos|wrists|child$|children$|little girl|baby", re.I)


def tell(names, has):
    """(the words to say, a grade for each)."""
    never = {x.lower() for x in NEVER}
    c = has.tocsc()
    say, grade = [], []
    for j, n in enumerate(names):
        got = c.data[c.indptr[j]:c.indptr[j + 1]]
        if (got == 4).any() or " someone" in n or re.match(r"[a-z]+ing (?:[a-z]+ )*(?:a|an|the) ", n):
            say.append(RENAME.get(n, n))
            grade.append(act(n, len(got)))
            continue
        if (got == 5).any():                     # the story it's based on
            say.append(n)
            grade.append(3)
            continue
        say.append(RENAME.get(n, re.sub(r"^setting:(.)", lambda m: m[1].upper(), n)))
        named = bool(re.search(r"[A-Z0-9]", n))
        low = n.lower()
        if low in never:
            grade.append(0)
        elif n in WEAK or low in WEAK:
            grade.append(1)
        elif low in KEEP or named or (len(got) and (got == 1).mean() >= 0.2):
            grade.append(2)
        elif not len(got) and not sum(l.count() for s in wn.synsets(low.replace(" ", "_"), "n") for l in s.lemmas() if l.name().lower() == low.replace(" ", "_")):
            grade.append(0)                      # a kind only the dictionary uses: "scombroid"
        else:
            grade.append(1)                      # only ever noticed in passing, or a broad kind of thing
    return say, grade


def act(n, films):
    if n in NEVER or CRUDE.search(n):
        return 0
    if n in WEAK:
        return 1
    if n in SCENE:
        return 3
    if re.search(r" someone$", n):
        return 3
    if not re.match(r"[a-z]+ing\b", n):         # "shark attacks"
        return 2
    first, last = n.split()[0], n.split()[-1]
    if not films or last in PLAIN:
        return 1
    return 2 if first in STRONG else 1
