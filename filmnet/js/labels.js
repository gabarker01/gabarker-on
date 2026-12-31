// Film names over the 3D view: plain HTML, placed around their point, most
// important first, fading out when there's no free spot and in when there is.
const REST = 450;       // ms a faint name stays away once it has faded, as long as the fade in the CSS

export function createLabels(root) {
  const pool = new Map();  // key -> {el, side, on, off}: each name keeps its own element, so it can fade
  const sizes = new Map(); // text + class -> [w, h], so we measure each once
  document.fonts?.addEventListener?.("loadingdone", () => sizes.clear());

  function make(it) {
    const el = root.appendChild(document.createElement("span"));
    el.textContent = it.text;
    el.className = it.cls || "";
    el.getBoundingClientRect();   // start from invisible, so it fades in
    return { el, side: it.sides?.[0] ?? 0, on: false, off: -REST };
  }

  // Sides: 0 right, 1 left, 2 above, 3 below.
  /** items: [{text, cls, x, y, gap, sides, film, out, lit}] in screen pixels, in priority order;
      `out` is for one on its way out, which follows its point while it fades, and `lit` for the one under the mouse.
      area: {left, top, right, bottom} that labels must stay inside.
      moving: turning slowly, so place names between pixels rather than step by step.
      Returns each item's box [left, top, right, bottom], or null when it isn't showing,
      those still fading out, and whether to draw again for a name waiting to come back. */
  return function draw(items, area, moving) {
    const now = performance.now(), taken = [], fading = [], used = new Set();
    let waiting = false;
    const boxes = items.map((it) => {
      const kind = `${it.cls || ""}|${it.text}`;
      let key = `${kind}|${it.film ?? ""}`;
      while (used.has(key)) key += "'";
      used.add(key);
      if (!pool.has(key)) pool.set(key, make(it));
      const p = pool.get(key), faint = it.cls === "faint";
      if (!sizes.has(kind)) sizes.set(kind, [p.el.offsetWidth, p.el.offsetHeight]);
      const [w, h] = sizes.get(kind);
      const g = it.gap ?? 8;
      const spots = [
        [it.x + g, it.y - h / 2], [it.x - g - w, it.y - h / 2],
        [it.x - w / 2, it.y - g - h], [it.x - w / 2, it.y + g],
      ];
      // One that isn't showing needs a bit more room, so names don't flicker on the edge of fitting.
      const more = faint && !p.on ? 8 : 0;
      const fits = (side) => {
        const [x, y] = spots[side];
        return x >= area.left && y >= area.top && x + w <= area.right && y + h <= area.bottom
          && !taken.some((t) => x - more < t[2] && x + w + more > t[0] && y - more / 2 < t[3] && y + h + more / 2 > t[1]);
      };
      // Try the side it used last first. A faint name fades out before changing sides, rather than jump.
      const resting = faint && !p.on && now - p.off < REST;
      const sides = it.out || resting ? [] : faint && p.on ? [p.side] : [p.side, ...(it.sides || [0, 1, 2, 3])];
      const side = sides.find(fits);
      const on = side !== undefined;
      if (on) p.side = side;
      if (p.on && !on) p.off = now;
      if (faint && !on && !it.out && now - p.off < REST) waiting = true;
      if (p.on !== on) p.el.classList.toggle("on", on);
      p.el.classList.toggle("lit", !!it.lit);
      p.on = on;
      const [x, y] = spots[p.side];
      p.el.style.transform = moving ? `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)` : `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
      if (!on) { if (now - p.off < REST) fading.push({ film: it.film, box: [x, y, x + w, y + h] }); return null; }
      taken.push([x - 3, y - 1, x + w + 3, y + h + 1]);
      return [x, y, x + w, y + h];
    });
    for (const [key, p] of pool) if (!used.has(key)) { p.el.remove(); pool.delete(key); }
    return { boxes, fading, waiting };
  };
}
