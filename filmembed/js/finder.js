import { search, fold } from "./maths.js";

/** A search box with a list of suggestions under it (the ARIA combobox
    pattern). options: {root, label, placeholder, data, groups, onPick}. */
export function createFinder({ root, label, placeholder, data, groups = false, onPick }) {
  const id = root.id;
  root.innerHTML = `<input type="search" role="combobox" aria-expanded="false" aria-autocomplete="list" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" id="${id}-input" aria-controls="${id}-list"><ul role="listbox" id="${id}-list" hidden></ul>`;
  const input = root.querySelector("input");
  const list = root.querySelector("ul");
  input.placeholder = placeholder;
  input.setAttribute("aria-label", label);
  list.setAttribute("aria-label", label);
  const groupKeys = data.groups.map((g) => fold(g.label));
  let found = [];
  let active = 0;

  function close() {
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }
  function mark() {
    [...list.children].forEach((li, i) => li.setAttribute("aria-selected", String(i === active)));
    const li = list.children[active];
    if (li?.id) { input.setAttribute("aria-activedescendant", li.id); li.scrollIntoView({ block: "nearest" }); }
  }
  function update() {
    const q = input.value;
    if (!q.trim()) { found = []; close(); return; }
    const g = groups ? search(q, groupKeys, 3).map((i) => ({ group: data.groups[i].key, text: data.groups[i].label, side: `${data.groups[i].films.length} films` })) : [];
    const f = search(q, data.keys, 8).map((i) => ({ film: i, text: data.titles[i], side: data.years[i] || "" }));
    found = [...g, ...f].slice(0, 8);
    active = 0;
    list.replaceChildren(...found.map((x, i) => {
      const li = document.createElement("li");
      li.id = `${id}-${i}`;
      li.setAttribute("role", "option");
      const side = document.createElement("span");
      side.textContent = x.side;
      li.append(x.text, side);
      // pointerdown would blur the input before the tap lands
      li.addEventListener("pointerdown", (e) => e.preventDefault());
      li.addEventListener("click", () => choose(i));
      return li;
    }));
    if (!found.length) {
      const li = document.createElement("li");
      li.className = "none";
      li.textContent = `No match for “${q.trim()}” in these ${data.count.toLocaleString("en-GB")} films`;
      list.append(li);
    }
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    if (found.length) mark();
  }
  function choose(i) {
    const x = found[i];
    if (!x) return;
    input.value = "";
    close();
    onPick(x.film !== undefined ? { film: x.film } : { group: x.group });
  }
  input.addEventListener("input", update);
  input.addEventListener("focus", update);
  input.addEventListener("blur", close);
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!found.length) return;
      e.preventDefault();
      active = (active + (e.key === "ArrowDown" ? 1 : found.length - 1)) % found.length;
      mark();
    } else if (e.key === "Enter") { e.preventDefault(); choose(active); }
    else if (e.key === "Escape") { input.value = ""; close(); input.blur(); }
  });
  return { focus: () => input.focus(), input };
}
