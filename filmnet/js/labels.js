// Film names over the 3D view: plain HTML, placed around their point, most
// important first, and hidden when there's no free spot.
export function createLabels(root) {
  const pool = [];
  const sizes = new Map(); // text + class -> [w, h], so we measure each once

  function measure(el, key) {
    if (!sizes.has(key)) sizes.set(key, [el.offsetWidth, el.offsetHeight]);
    return sizes.get(key);
  }
  document.fonts?.addEventListener?.("loadingdone", () => sizes.clear());

  // Sides: 0 right, 1 left, 2 above, 3 below.
  /** items: [{text, cls, x, y, gap, sides, alpha}] in screen pixels, in priority order.
      area: {left, top, right, bottom} that labels must stay inside. Returns which had room. */
  return function draw(items, area) {
    while (pool.length < items.length) {
      const el = root.appendChild(document.createElement("span"));
      pool.push({ el, side: 0, key: "" });
    }
    const taken = [];
    pool.forEach((p, n) => {
      const it = items[n];
      if (!it) { p.el.hidden = true; return; }
      const key = `${it.cls || ""}|${it.text}`;
      if (p.key !== key) {
        p.key = key;
        p.el.textContent = it.text;
        p.el.className = it.cls || "";
        p.side = it.sides?.[0] ?? 0;
      }
      p.el.hidden = false;
      p.el.style.opacity = it.alpha ?? "";
      const [w, h] = measure(p.el, key);
      const g = it.gap ?? 8;
      const spots = [
        [it.x + g, it.y - h / 2], [it.x - g - w, it.y - h / 2],
        [it.x - w / 2, it.y - g - h], [it.x - w / 2, it.y + g],
      ];
      let done = false;
      // Try the side it used last first, so names don't jump about as you turn.
      for (const side of [p.side, ...(it.sides || [0, 1, 2, 3])]) {
        const [x, y] = spots[side];
        if (x < area.left || y < area.top || x + w > area.right || y + h > area.bottom) continue;
        if (taken.some((t) => x < t[2] && x + w > t[0] && y < t[3] && y + h > t[1])) continue;
        p.side = side;
        taken.push([x - 3, y - 1, x + w + 3, y + h + 1]);
        p.el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
        done = true;
        break;
      }
      if (!done) p.el.hidden = true;
    });
    return items.map((_, n) => !pool[n].el.hidden);
  };
}
