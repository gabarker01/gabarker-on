// Sums for "Surprise me": MovieLens film numbers, minus for what's taken away, each with an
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
  { sum: [260, 2019], answer: "The Hidden Fortress" },            // Star Wars + Seven Samurai
  { sum: [587, -597], answer: "The Sixth Sense" },                // Ghost - Pretty Woman
  { sum: [8874, -51255], answer: "Dawn of the Dead" },            // Shaun of the Dead - Hot Fuzz
  { sum: [4896, 7451], answer: "Dead Poets Society" },            // Harry Potter + Mean Girls
  { sum: [1721, -8533], answer: "A Night to Remember" },          // Titanic - The Notebook
];

/** The sums as terms for the mix, less any whose films aren't here. */
export function surprises({ movieIds }) {
  return SURPRISES.map(({ sum, answer }) => ({ answer, terms: sum.map((id) => ({ sign: Math.sign(id), film: movieIds.indexOf(Math.abs(id)) })) }))
    .filter((s) => s.terms.every((t) => t.film >= 0));
}
/** Deals the list out in a random order, starting again only when all have been seen. */
export function dealer(list, random = Math.random) {
  let left = [], last = null;
  return () => {
    if (!left.length) left = list.filter((x) => x !== last || list.length === 1);
    return last = left.splice(Math.floor(random() * left.length), 1)[0];
  };
}
