// Small SVG charts for the Atlas cards. Text sits in HTML or text-coloured SVG; marks carry the colour.
const NS = "http://www.w3.org/2000/svg";
export function svg(tag, attrs = {}, ...children) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) node.setAttribute(k, v);
  node.append(...children);
  return node;
}
const frame = (w, h, label) => svg("svg", { viewBox: `0 0 ${w} ${h}`, role: "img", "aria-label": label, class: "chart" });

/** rows: [{label, value, color, tip}] */
export function donut(rows, label) {
  const total = rows.reduce((n, r) => n + r.value, 0), root = frame(120, 120, label), r = 48, round = 2 * Math.PI * r;
  root.append(svg("circle", { cx: 60, cy: 60, r, class: "track", "stroke-width": 13 }));
  let at = 0;
  for (const row of rows) {
    const part = total ? row.value / total * round : 0; if (!part) continue;
    // A 2 px gap separates neighbours; slivers keep at least 1 px so they stay findable.
    root.append(svg("circle", { cx: 60, cy: 60, r, stroke: row.color, "stroke-width": 13, "stroke-dasharray": `${Math.max(1, part - (rows.length > 1 ? 2 : 0))} ${round}`, "stroke-dashoffset": -at, transform: "rotate(-90 60 60)", "data-tip": row.tip }));
    at += part;
  }
  return root;
}
/** bins: [{label, value, tip}], one hue: the title already names the single series. */
export function columns(bins, label) {
  const w = 200, h = 84, root = frame(w, h, label), max = Math.max(1, ...bins.map(b => b.value)), step = w / bins.length, base = 68;
  bins.forEach((b, i) => {
    const tall = b.value ? Math.max(2, b.value / max * 52) : 0, bw = Math.min(24, step - 8), x = i * step + (step - bw) / 2, r = Math.min(4, tall);
    root.append(svg("rect", { x: i * step, y: 0, width: step, height: base, fill: "transparent", "data-tip": b.tip }));
    if (tall) root.append(svg("path", { d: `M${x} ${base}V${base - tall + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${base}z`, class: "bar", "data-tip": b.tip }));
    if (b.value === max && b.value) root.append(svg("text", { x: x + bw / 2, y: base - tall - 5, "text-anchor": "middle", class: "value" }, b.value.toLocaleString("en-GB")));
    root.append(svg("text", { x: x + bw / 2, y: 81, "text-anchor": "middle" }, b.label));
  });
  root.append(svg("line", { x1: 0, x2: w, y1: base, y2: base, class: "axis" }));
  return root;
}
/** values: evenly spaced metres west to east; at: 0..1 position of the view centre. */
export function profile(values, at, label, km) {
  const w = 230, h = 78, root = frame(w, h, label), lo = Math.min(...values), hi = Math.max(...values), y = v => 60 - (v - lo) / Math.max(1, hi - lo) * 48;
  const step = Math.max(1, Math.floor(values.length / 115)), pts = values.filter((_, i) => i % step === 0), x = i => i / (pts.length - 1) * w;
  const line = pts.map((v, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1)).join("");
  root.append(svg("path", { d: line + `L${w} 62L0 62z`, class: "wash" }), svg("path", { d: line, class: "line" }), svg("line", { x1: 0, x2: w, y1: 62, y2: 62, class: "axis" }));
  const i = Math.round(at * (pts.length - 1));
  root.append(svg("circle", { cx: x(i), cy: y(pts[i]), r: 4, class: "dot" }), svg("text", { x: 0, y: 75 }, "West"), svg("text", { x: w, y: 75, "text-anchor": "end" }, "East"));
  // Wide invisible bands make the thin line easy to read with a pointer.
  for (let b = 0; b < 23; b++) { const k = Math.min(pts.length - 1, Math.round((b + .5) / 23 * (pts.length - 1))); root.append(svg("rect", { x: b * 10, y: 0, width: 10, height: 62, fill: "transparent", "data-tip": `${Math.round(pts[k])} m, ${((b + .5) / 23 * km).toFixed(1)} km from the west end` })); }
  return root;
}
/** Settlements per grid cell inside the state outline: one hue, stronger means more. */
export function densityMap(rings, cells, size, centre, label) {
  const pts = rings.flat(), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = 196 / (x1 - x0), X = v => 2 + (v - x0) * k, Y = v => 2 + (y1 - v) * k, h = (y1 - y0) * k + 4, root = frame(200, h.toFixed(0), label), max = Math.max(1, ...cells.map(c => c.count));
  const d = rings.map(r => "M" + r.map(p => X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1)).join("L") + "z").join("");
  root.append(svg("path", { d, class: "state" }));
  for (const c of cells) root.append(svg("rect", { x: X(c.x).toFixed(1), y: Y(c.y + size).toFixed(1), width: (size * k - 1).toFixed(1), height: (size * k - 1).toFixed(1), class: "cell", "fill-opacity": (.22 + .78 * c.count / max).toFixed(2), "data-tip": c.count + (c.count === 1 ? " settlement" : " settlements") + " in this cell" }));
  if (centre && centre[0] > x0 && centre[0] < x1 && centre[1] > y0 && centre[1] < y1) root.append(svg("circle", { cx: X(centre[0]), cy: Y(centre[1]), r: 4, class: "dot", "data-tip": "Centre of the map view" }));
  return root;
}
/** One tooltip for every mark that carries data-tip. */
export function installTips() {
  const tip = document.createElement("div"); tip.className = "chart-tip"; tip.hidden = true; document.body.append(tip);
  document.addEventListener("pointermove", e => {
    const text = e.target.closest?.("[data-tip]")?.dataset.tip; tip.hidden = !text; if (!text) return;
    if (tip.textContent !== text) tip.textContent = text;
    tip.style.transform = `translate(${Math.max(6, Math.min(innerWidth - tip.offsetWidth - 6, e.clientX + 12))}px,${Math.max(6, e.clientY - tip.offsetHeight - 10)}px)`;
  });
}
