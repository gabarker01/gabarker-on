/** A film's Wikipedia page. wiki: a number if the article is named in one of the usual ways,
    its name if not, 0 if there's none we know of, and then it's a search (training/08_export.py). */
export function wikiLink({ titles, years, wiki }, film) {
  const at = "https://en.wikipedia.org/", title = titles[film], year = years[film], is = wiki[film];
  if (!is) return { found: false, href: `${at}w/index.php?${new URLSearchParams({ search: `${title} ${year || ""} film`.replace(/\s+/g, " ") })}` };
  const name = typeof is === "string" ? is : [title, `${title} (film)`, `${title} (${year} film)`][is - 1];
  return { found: true, href: `${at}wiki/${encodeURIComponent(name.replace(/ /g, "_"))}` };
}
