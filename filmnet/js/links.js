import { MOODS } from "./moods.js";

// Addresses for sharing: what's on screen, written after the # so no server is
// needed. Films go by their MovieLens number, which doesn't change if the data
// is rebuilt.
//   #film=2324   #inside=2324   #mix=1099,g:muppets,-g:genre-children,m:funny:60   #play
//   d:70 in a mix: how much small details count, out of 100
//   #journey=2324-480   #years=1985   #taste=2324-480-1

/** state: {view, film, terms, trip}, with films as positions in the data. */
export function write({ view, film, terms, trip, year, liked, moods = {}, small = null }, data) {
  const id = (i) => data.movieIds[i];
  if (view === "play") return "#play";
  if (view === "network" && film >= 0) return `#inside=${id(film)}`;
  if (view === "taste" && liked?.length) return `#taste=${liked.map(id).join("-")}`;
  if (view === "journey" && trip?.length > 1) return `#journey=${id(trip[0])}-${id(trip.at(-1))}`;
  const set = MOODS.filter((m) => moods[m.key]).map((m) => `m:${m.key}:${moods[m.key]}`);
  if (view === "equation" && (terms.length || set.length))
    return `#mix=${[...(small === null ? [] : [`d:${Math.round(small * 100)}`]), ...terms.map((t) => (t.sign < 0 ? "-" : "") + (t.group ? `g:${t.group}` : id(t.film))), ...set].join(",")}`;
  if (view === "galaxy" && film >= 0) return `#film=${id(film)}`;
  if (view === "galaxy" && year) return `#years=${year}`;
  return "";
}

/** The same back again. Anything it doesn't know is left out. */
export function read(hash, data) {
  const [key, value = ""] = hash.replace(/^#/, "").split("=");
  const at = (x) => (/^\d+$/.test(x) ? data.movieIds.indexOf(Number(x)) : -1);
  if (key === "play") return { view: "play" };
  if (key === "film" || key === "inside") {
    const film = at(value);
    return film < 0 ? null : { view: key === "film" ? "galaxy" : "network", film };
  }
  if (key === "taste") {
    const liked = [...new Set(value.split("-").slice(0, 12).map(at))].filter((i) => i >= 0);
    return liked.length ? { view: "taste", liked } : null;
  }
  if (key === "years") return /^(19|20)\d\d$/.test(value) ? { view: "galaxy", year: Number(value) } : null;
  if (key === "journey") {
    const [from, to, extra] = value.split("-").map(at);
    return extra === undefined && from >= 0 && to >= 0 && from !== to ? { view: "journey", from, to } : null;
  }
  if (key === "mix") {
    const seen = new Set();
    const moods = {};
    let small = null;
    const terms = decodeURIComponent(value).split(",").slice(0, 20).flatMap((raw) => {
      const [, count] = raw.match(/^d:(\d{1,3})$/) ?? [];
      if (count) { small = Math.min(100, Number(count)) / 100; return []; }
      const [, mood, much] = raw.match(/^m:([a-z]+):(-?\d{1,3})$/) ?? [];
      if (mood) {
        if (MOODS.some((m) => m.key === mood) && Number(much)) moods[mood] = Math.max(-100, Math.min(100, Number(much)));
        return [];
      }
      const sign = raw.startsWith("-") ? -1 : 1;
      const name = raw.replace(/^-/, "");
      if (seen.has(name)) return [];
      seen.add(name);
      if (name.startsWith("g:")) return data.groups.some((g) => g.key === name.slice(2)) ? [{ sign, group: name.slice(2) }] : [];
      const film = at(name);
      return film < 0 ? [] : [{ sign, film }];
    });
    return terms.length || Object.keys(moods).length ? { view: "equation", terms, moods, ...(small !== null && { small }) } : null;
  }
  return null;
}
