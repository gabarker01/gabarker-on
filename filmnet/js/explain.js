// What each part of the network does, in words, with its real values for one film.
import { KINDS } from "./data.js";
import { wordSum } from "./maths.js";

const signed = (x, places = 2) => `${x < 0 ? "−" : "+"}${Math.abs(x).toFixed(places)}`;
const plus = "var(--plus)", minus = "var(--minus)", plain = "var(--soft)";
const tone = (x) => (x < 0 ? minus : plus);
const percent = (x) => (x < 0.001 ? "under 0.1%" : `${(x * 100).toFixed(1)}%`);

let usual = null;
/** The average film's numbers, worked out once. */
function average({ vecs, dim, count }) {
  if (!usual) {
    usual = new Float64Array(dim);
    for (let i = 0; i < vecs.length; i++) usual[i % dim] += vecs[i] / count;
  }
  return usual;
}

/** chosen: {part} with maybe d (one number) or k (one word).
    Returns {title, text: [...], lists: [{title, rows: [{name, note, value, size, color, go}]}]} */
export function explain(chosen, { data, words, now }) {
  const { film, scores, chances, order, top } = now;
  const title = data.titles[film], { dim, vecs } = data;
  const word = (k) => words.words[k];
  const num = (n) => n.toLocaleString("en-GB");
  const v = (d) => vecs[film * dim + d];
  const right = (i) => (words.right[film] >> i) & 1;

  /** The sum behind one word's score, as rows that really add up. */
  function sum(k) {
    const { parts, start, score } = wordSum(vecs, dim, film, words, k);
    const best = [...parts.keys()].sort((a, b) => Math.abs(parts[b]) - Math.abs(parts[a])).slice(0, 5);
    const big = Math.abs(parts[best[0]]);
    // Add up the figures as shown, so anyone checking by hand gets the same total.
    const r = (x) => Math.round(x * 100) / 100;
    const rest = r(score) - r(start) - best.reduce((s, d) => s + r(parts[d]), 0);
    const weight = (d) => words.weights[k * dim + d] * words.scale[k];
    return [
      ...best.map((d) => ({ name: `Number ${d + 1}`, note: `${signed(v(d), 3)} × weight ${signed(weight(d), 1)}`, value: signed(parts[d]), size: Math.abs(parts[d]) / big, color: tone(parts[d]), go: { part: 1, d } })),
      { name: `The other ${dim - 5} numbers`, value: signed(rest), color: tone(rest), size: Math.min(1, Math.abs(rest) / big) },
      { name: "Head start", note: "Common words begin higher", value: signed(start), color: tone(start), size: Math.min(1, Math.abs(start) / big) },
      { name: "Score", value: signed(score), total: true },
    ];
  }

  if (chosen.part === 0) return {
    title: "The film goes in",
    text: [`Every film has a switch. ${title}'s is on and the rest are off. That's all the network is told.`],
    lists: [{ title: "Example switches", rows: [film, ...[0, 1, 2, 3].filter((i) => i !== film).slice(0, 3)].map((i) => ({ name: data.titles[i], value: i === film ? "1" : "0", size: i === film ? 1 : 0, color: KINDS[data.kinds[i]].color })) }],
  };

  if (chosen.part === 1 && chosen.d !== undefined) {
    const { d } = chosen;
    const known = Array.from({ length: 1500 }, (_, i) => i).sort((a, b) => vecs[b * dim + d] - vecs[a * dim + d]);
    const push = words.words.map((_, k) => k).sort((a, b) => words.weights[b * dim + d] * words.scale[b] - words.weights[a * dim + d] * words.scale[a]);
    const films = (list) => list.map((i) => ({ name: data.titles[i], value: signed(vecs[i * dim + d], 3), size: Math.min(1, Math.abs(vecs[i * dim + d]) * 1.5), color: tone(vecs[i * dim + d]), film: i }));
    return {
      title: `Number ${d + 1} of ${dim}`,
      text: [`${title} has ${signed(v(d), 3)}. High favours words like ${push.slice(0, 3).map(word).join(", ")}. Low favours ${push.slice(-3).reverse().map(word).join(", ")}.`,
        vecs[known[0] * dim + d] * vecs[known.at(-1) * dim + d] > 0 ? "It's much the same for every film, so it says little about any one of them." :
        "Nobody decided what this number means. The network found its own use for it, and it's often a blend of ideas."],
      lists: [{ title: "Highest among well-known films", rows: films(known.slice(0, 3)) }, { title: "Lowest", rows: films(known.slice(-3).reverse()) }],
    };
  }
  if (chosen.part === 1) {
    const mean = average(data), gap = (d) => Math.abs(v(d) - mean[d]);
    const big = Array.from({ length: dim }, (_, d) => d).sort((a, b) => gap(b) - gap(a)).slice(0, 6);
    const most = Math.max(...big.map((d) => Math.abs(v(d))));
    return {
      title: `${dim} numbers`,
      text: [`The switch looks up ${dim} numbers: all the network remembers about ${title}. Tap one to see what it picks up.`, "These numbers are the film's embedding. They also place it in the galaxy and do the sums in Mix. Red is above zero and teal is below."],
      lists: [{ title: "Where it differs most from the average film", rows: big.map((d) => ({ name: `Number ${d + 1}`, value: signed(v(d), 3), size: Math.abs(v(d)) / most, color: tone(v(d)), go: { part: 1, d } })) }],
    };
  }
  if (chosen.part === 2) return {
    title: "The weights",
    text: [`Every word has ${dim} weights. Multiply each of the film's numbers by its weight, add them up, and that's the word's score.`, `Red wires push a word up and teal ones pull it down.`],
    lists: [{ title: `How “${word(top[0])}” gets its score`, rows: sum(top[0]) }],
  };
  if (chosen.k !== undefined) {
    const { k } = chosen, rank = order.indexOf(k);
    return {
      title: `“${word(k)}”`,
      text: [`It comes ${rank === 0 ? "top" : `number ${num(rank + 1)}`} of ${num(order.length)} words for ${title}, with a ${percent(chances[k])} chance.${rank < top.length ? (right(rank) ? " It's right: that is one of the film's words." : " It's a wrong guess: nobody gave the film that word.") : ""}`],
      lists: [{ title: "How it gets its score", rows: sum(k) }],
    };
  }
  if (chosen.part === 3) {
    const some = [0, 1, 2, 99, 999, order.length - 1].map((r) => order[r]);
    const lo = scores[some[5]], hi = scores[some[0]];
    return {
      title: "Word scores",
      text: [`Each of ${num(order.length)} words gets a score for ${title}. Tap one to see its sum.`],
      lists: [{ title: "From best to worst", rows: some.map((k) => ({ name: word(k), note: `Number ${num(order.indexOf(k) + 1)}`, value: signed(scores[k]), size: (scores[k] - lo) / (hi - lo), color: plain, go: { part: 3, k } })) }],
    };
  }
  if (chosen.part === 4) return {
    title: "The guesses",
    text: [`The scores become chances that add up to 100%.`,
      `In training, whenever the network guessed badly, all its numbers were nudged to do a little better. That was repeated for every film, many times over. It's how films with words in common ended up with similar numbers.`],
    lists: [{ title: `Its best guesses for ${title}`, rows: top.map((k, i) => ({ name: word(k), note: right(i) ? "Right" : "Wrong", value: percent(chances[k]), size: chances[k] / chances[top[0]], color: right(i) ? plus : plain, go: { part: 4, k } })) }],
  };
  return {
    title: "Inside the network",
    text: [`${title} goes in on the left, and guesses at the words that describe it come out on the right. Tap any part to see what it does.`],
    lists: [],
    note: `Simplified. The network that made these numbers also has a hidden layer of 512 units before them; this shows the last step, from numbers to words. The weights here were relearned from the finished film numbers, without plot words or explicit ones. ${Math.round(words.accuracy * 100)}% of its top ${words.shown} guesses are right, but it learned from these same words, so that isn't a test.`,
  };
}
