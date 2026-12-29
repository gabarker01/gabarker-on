// Sums for "Surprise me": MovieLens film numbers, genres and groups, minus for what's taken away, each with an
// answer worth finding. tests/filmnet.test.mjs checks that each answer is still near the top.
export const SURPRISES = [
  { sum: [1265, 1407], answer: "Happy Death Day" },               // Groundhog Day + Scream
  { sum: [1265, 2028], answer: "Edge of Tomorrow" },              // Groundhog Day + Saving Private Ryan
  { sum: [596, 541], answer: "A.I. Artificial Intelligence" },    // Pinocchio + Blade Runner
  { sum: [260, 2791], answer: "Spaceballs" },                     // Star Wars + Airplane!
  { sum: [63992, 8874], answer: "What We Do in the Shadows" },    // Twilight + Shaun of the Dead
  { sum: [7451, 1285], answer: "Jawbreaker" },                    // Mean Girls + Heathers
  { sum: [1339, 2791], answer: "Dracula: Dead and Loving It" },   // Dracula + Airplane!
  { sum: [586, 8957], answer: "The Collector" },                  // Home Alone + Saw
  { sum: [106696, 1258], answer: "Coraline" },                    // Frozen + The Shining
  { sum: [858, 6377], answer: "Shark Tale" },                     // The Godfather + Finding Nemo
  { sum: [3751, 1262], answer: "Valiant" },                       // Chicken Run + The Great Escape
  { sum: [593, 50872], answer: "Eyes Without a Face" },           // The Silence of the Lambs + Ratatouille
  { sum: [587, -597], answer: "The Sixth Sense" },                // Ghost - Pretty Woman
  { sum: [8874, -51255], answer: "Dawn of the Dead" },            // Shaun of the Dead - Hot Fuzz
  { sum: [4896, 7451], answer: "Dead Poets Society" },            // Harry Potter + Mean Girls
  { sum: [1721, -8533], answer: "A Night to Remember" },          // Titanic - The Notebook
  { sum: [586, "-comedy"], answer: "The Collector" },             // Home Alone
  { sum: [500, "-comedy"], answer: "Kramer vs. Kramer" },         // Mrs. Doubtfire
  { sum: [7451, "-comedy"], answer: "Carrie" },                   // Mean Girls
  { sum: [50872, "-animation"], answer: "Burnt" },                // Ratatouille
  { sum: [60069, "-animation"], answer: "Silent Running" },       // WALL-E
  { sum: [2571, "-action"], answer: "Ex Machina" },               // The Matrix
  { sum: [4447, "-comedy"], answer: "The Paper Chase" },          // Legally Blonde
  { sum: [2571, "romance", "-action"], answer: "Eternal Sunshine of the Spotless Mind" },
  { sum: [595, "horror", "-animation"], answer: "The Company of Wolves" },   // Beauty and the Beast
  { sum: [260, "comedy"], answer: "Spaceballs" },                 // Star Wars
  { sum: [1954, "sci-fi"], answer: "Real Steel" },                // Rocky
  { sum: [1954, "animation"], answer: "Kung Fu Panda" },
  { sum: [39, "horror"], answer: "Buffy the Vampire Slayer" },    // Clueless
  { sum: [34, "horror"], answer: "Black Sheep" },                 // Babe
  { sum: [318, "animation"], answer: "Paddington 2" },            // The Shawshank Redemption
  { sum: [1214, "western"], answer: "Cowboys & Aliens" },         // Alien
  { sum: [4226, 6377], answer: "50 First Dates" },                // Memento + Finding Nemo
  { sum: [3247, "-comedy"], answer: "The Bells of St. Mary's" },  // Sister Act
  { sum: [2174, "-comedy"], answer: "House on Haunted Hill" },    // Beetlejuice
  { sum: [1682, "-comedy"], answer: "Dark City" },                // The Truman Show
  { sum: [1265, "-comedy"], answer: "Source Code" },              // Groundhog Day
  { sum: [110, "comedy"], answer: "A Knight's Tale" },            // Braveheart
  { sum: [110, "animation"], answer: "Brave" },
  { sum: [1101, "comedy"], answer: "Hot Shots!" },                // Top Gun
  { sum: [527, "comedy"], answer: "Life Is Beautiful" },          // Schindler's List
  { sum: [6936, "horror"], answer: "Krampus" },                   // Elf
  { sum: [73017, "animation"], answer: "The Great Mouse Detective" },// Sherlock Holmes
  { sum: [4022, "sci-fi"], answer: "The Martian" },               // Cast Away
  { sum: [6539, "sci-fi"], answer: "Treasure Planet" },           // Pirates of the Caribbean
  { sum: [8533, 4226], answer: "Eternal Sunshine of the Spotless Mind" },// The Notebook + Memento
  { sum: [166461, 4022], answer: "Life of Pi" },                  // Moana + Cast Away
  { sum: [8376, 1954], answer: "The Karate Kid" },                // Napoleon Dynamite + Rocky
  { sum: [4816, 5418], answer: "Johnny English Reborn" },         // Zoolander + The Bourne Identity
  { sum: [2791, "-comedy"], answer: "Airport" },                  // Airplane!
  { sum: [1278, "-comedy"], answer: "Frankenstein" },             // Young Frankenstein
  { sum: [1136, "-comedy"], answer: "King Arthur" },              // Monty Python and the Holy Grail
  { sum: [2019, "western"], answer: "The Magnificent Seven" },    // Seven Samurai
  { sum: [1027, "comedy"], answer: "Robin Hood: Men in Tights" }, // Robin Hood: Prince of Thieves
  { sum: [1203, "comedy"], answer: "My Cousin Vinny" },           // 12 Angry Men
  { sum: [81591, "animation"], answer: "Perfect Blue" },          // Black Swan
  { sum: [2059, "horror"], answer: "Sleepaway Camp" },            // The Parent Trap
  { sum: [3948, 858], answer: "Analyze This" },                   // Meet the Parents + The Godfather
  { sum: [3751, 1262], answer: "Valiant" },                       // Chicken Run + The Great Escape
  { sum: [2294, 2728], answer: "300" },                           // Antz + Spartacus
  { sum: [1214, "pixar"], answer: "Lightyear" },                  // Alien
  { sum: [1032, "ghibli"], answer: "The Cat Returns" },           // Alice in Wonderland
  { sum: [5541, "-comedy"], answer: "Top Gun: Maverick" },        // Hot Shots!
  { sum: [61132, "-comedy"], answer: "Full Metal Jacket" },       // Tropic Thunder
  { sum: [1517, "-comedy"], answer: "GoldenEye" },                // Austin Powers
  { sum: [364, "-animation"], answer: "Born Free" },              // The Lion King
  { sum: [2648, "comedy"], answer: "Young Frankenstein" },        // Frankenstein
  { sum: [1213, "children"], answer: "Bugsy Malone" },            // Goodfellas
  { sum: [1213, "musical"], answer: "Jersey Boys" },
  { sum: [150, "horror"], answer: "Apollo 18" },                  // Apollo 13
  { sum: [56367, "horror"], answer: "Jennifer's Body" },          // Juno
  { sum: [95449, 3967], answer: "The Full Monty" },               // Magic Mike + Billy Elliot
  { sum: [3668, 6377], answer: "Gnomeo & Juliet" },               // Romeo and Juliet + Finding Nemo
  { sum: [596, 1240], answer: "A.I. Artificial Intelligence" },   // Pinocchio + The Terminator
  { sum: [1387, "starwars"], answer: "Alien" },                   // Jaws
];

/** The sums as terms for the mix, less any whose films aren't here. */
export function surprises({ movieIds, groups }) {
  const has = (key) => groups.some((g) => g.key === key);
  const term = (x) => {
    if (typeof x === "number") return { sign: Math.sign(x), film: movieIds.indexOf(Math.abs(x)) };
    const key = x.replace(/^-/, "");
    return { sign: x[0] === "-" ? -1 : 1, group: has(key) ? key : `genre-${key}` };
  };
  return SURPRISES.map(({ sum, answer }) => ({ answer, terms: sum.map(term) }))
    .filter((s) => s.terms.every((t) => (t.group ? has(t.group) : t.film >= 0)));
}
/** Deals the list out in a random order, starting again only when all have been seen. */
export function dealer(list, random = Math.random) {
  let left = [], last = null;
  return () => {
    if (!left.length) left = list.filter((x) => x !== last || list.length === 1);
    return last = left.splice(Math.floor(random() * left.length), 1)[0];
  };
}
