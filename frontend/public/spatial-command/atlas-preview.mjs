// Small 3D preview of one building, drawn as SVG so it costs no second WebGL context.
// The outline and height are the data. Windows and an assumed roof appear only on request and are labelled illustrative.
import { FLOOR_METRES, heightOf, toMetres } from "./atlas-detail.mjs";

const signed = ring => ring.reduce((n, p, i) => { const q = ring[(i + 1) % ring.length]; return n + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
/** Corners of the outline once nearly straight points are dropped. */
export function corners(ring) {
  return ring.filter((p, i) => { const a = ring.at(i - 1), b = ring[(i + 1) % ring.length], u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]]; return Math.abs(u[0] * v[1] - u[1] * v[0]) > .12 * Math.hypot(...u) * Math.hypot(...v); });
}
/** Faces in metres, wound so that a face turned to the viewer projects clockwise on screen. */
export function buildFaces(rings, height, { floors = 0, gable = false, windows = false } = {}) {
  const solid = rings.map((r, i) => { const open = r.slice(0, -1); return signed(open) > 0 === (i === 0) ? open : open.reverse(); });
  if (!height) return [{ kind: "ground", loops: solid.map(r => r.map(([x, y]) => [x, y, 0])) }];
  const quad = solid.length === 1 ? corners(solid[0]) : [], pitched = gable && quad.length === 4;
  const length = i => Math.hypot(quad[(i + 1) % 4][0] - quad[i][0], quad[(i + 1) % 4][1] - quad[i][1]);
  const rise = pitched ? Math.min(height * .35, Math.min(length(0), length(1)) * .28) : 0, eaves = height - rise, faces = [];
  for (const ring of pitched ? [quad] : solid) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], A = [...a, 0], B = [...b, 0], C = [...b, eaves], D = [...a, eaves], width = Math.hypot(b[0] - a[0], b[1] - a[1]), marks = [], lines = [];
    const at = (u, z) => [...lerp(a, b, u), z];
    for (let f = 1; f < floors; f++) lines.push([at(0, eaves * f / floors), at(1, eaves * f / floors)]);
    if (windows) {
      const rows = floors || Math.max(1, Math.round(eaves / FLOOR_METRES)), across = Math.min(14, Math.floor(width / 3)), step = eaves / rows;
      for (let r = 0; r < rows; r++) for (let c = 0; c < across; c++) { const u = (c + .5) / across, half = .6 / width, z = step * r; marks.push([at(u - half, z + step * .35), at(u + half, z + step * .35), at(u + half, z + step * .75), at(u - half, z + step * .75)]); }
    }
    faces.push({ kind: "wall", loops: [[A, B, C, D]], lines, marks });
  });
  if (pitched) {
    const q = length(0) >= length(1) ? quad : [...quad.slice(1), quad[0]], e = q.map(p => [...p, eaves]), r1 = [...lerp(q[1], q[2], .5), height], r0 = [...lerp(q[3], q[0], .5), height];
    faces.push({ kind: "gable", loops: [[e[1], e[2], r1]] }, { kind: "gable", loops: [[e[3], e[0], r0]] }, { kind: "roof", loops: [[e[0], e[1], r1, r0]] }, { kind: "roof", loops: [[e[2], e[3], r0, r1]] });
  } else faces.push({ kind: "roof", loops: solid.map(r => r.map(([x, y]) => [x, y, height])) });
  return faces;
}
/** Parallel projection. Back faces are dropped, the rest are ordered far to near with roofs last. */
export function project(faces, yaw, tilt = 32) {
  const c = Math.cos(yaw * Math.PI / 180), s = Math.sin(yaw * Math.PI / 180), st = Math.sin(tilt * Math.PI / 180), ct = Math.cos(tilt * Math.PI / 180);
  const point = ([x, y, z]) => [x * c - y * s, -(x * s + y * c) * st - z * ct], far = loops => loops[0].reduce((n, [x, y]) => n + x * s + y * c, 0) / loops[0].length;
  return faces.map(f => {
    const loops = f.loops.map(l => l.map(point)), [a, b] = f.loops[0], edge = [(b[0] - a[0]) * c - (b[1] - a[1]) * s, (b[0] - a[0]) * s + (b[1] - a[1]) * c];
    return { ...f, loops, lines: (f.lines || []).map(l => l.map(point)), marks: (f.marks || []).map(l => l.map(point)), facing: -signed(loops[0]), depth: far(f.loops), light: edge[0] / (Math.hypot(...edge) || 1) };
  }).filter(f => f.facing > 1e-6).sort((a, b) => ["roof", "gable"].includes(a.kind) - ["roof", "gable"].includes(b.kind) || b.depth - a.depth);
}

const NS = "http://www.w3.org/2000/svg";
const svg = (tag, attributes, ...children) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attributes)) n.setAttribute(k, v); n.append(...children); return n; };
const path = (loops, close = true) => loops.map(l => "M" + l.map(p => p.map(v => v.toFixed(2)).join(" ")).join("L") + (close ? "Z" : "")).join("");
const shade = (base, k) => "rgb(" + base.map(v => Math.round(Math.min(255, v * k))).join(" ") + ")";

/** Drag or use the arrow keys to turn it. Redraws only when it changes, never on a timer. */
export function buildingPreview(feature, { yaw = -32, illustrative = false } = {}) {
  const p = feature.properties, h = heightOf(p), height = h.metres, { rings } = toMetres(feature.geometry.coordinates), recordedGable = p.roof === "gabled";
  const radius = Math.max(...rings[0].map(q => Math.hypot(...q)), 3), pad = radius * .16, top = height * .848 + radius * .53 + pad, low = radius * .53 + pad;
  const view = svg("svg", { viewBox: [-radius - pad, -top, (radius + pad) * 2, top + low].map(v => v.toFixed(2)).join(" "), class: "preview-canvas", role: "slider", tabindex: "0", "aria-label": "Building preview, rotate with the arrow keys", "aria-valuemin": "0", "aria-valuemax": "359" });
  const state = { yaw, illustrative: illustrative && height > 0 };
  const draw = () => {
    const faces = project(buildFaces(rings, height, { floors: p.floors || 0, gable: recordedGable || state.illustrative, windows: state.illustrative }), state.yaw), ground = project(buildFaces(rings, 0), state.yaw);
    const turn = Math.round((state.yaw % 360 + 360) % 360); view.setAttribute("aria-valuenow", turn); view.setAttribute("aria-valuetext", turn + " degrees");
    view.replaceChildren(...ground.map(g => svg("path", { d: path(g.loops), class: height ? "preview-base" : "preview-flat", "fill-rule": "evenodd" })),
      ...(height ? faces : []).flatMap(f => [svg("path", { d: path(f.loops), fill: f.kind === "roof" ? "#dcebe5" : shade([132, 166, 166], .78 + .3 * f.light), "fill-rule": "evenodd", class: "preview-face" }),
        ...(f.marks.length ? [svg("path", { d: path(f.marks), class: "preview-window" })] : []), ...(f.lines.length ? [svg("path", { d: path(f.lines, false), class: "preview-floor" })] : [])]));
  };
  let from = null;
  view.addEventListener("pointerdown", e => { from = [e.clientX, state.yaw]; view.setPointerCapture?.(e.pointerId); });
  view.addEventListener("pointermove", e => { if (from) { state.yaw = from[1] + (e.clientX - from[0]) * .8; draw(); } });
  for (const end of ["pointerup", "pointercancel"]) view.addEventListener(end, () => { from = null; });
  view.addEventListener("keydown", e => { const step = { ArrowLeft: -15, ArrowRight: 15 }[e.key]; if (step) { e.preventDefault(); e.stopPropagation(); state.yaw += step; draw(); } });
  draw();
  const shape = !height ? "Outline only. No usable height is available, so none is drawn." : "Mapped outline raised to " + height.toFixed(1) + " m (" + h.text + ")." + (p.floors ? " Lines mark the recorded floors, evenly spaced." : "") + (recordedGable ? " Gabled roof is recorded; its pitch is assumed." : "");
  return { view, canIllustrate: height > 0, caption: () => state.illustrative ? "Illustrative windows and roof shape, not a reconstruction. Only the outline and height come from data." : shape, setIllustrative(on) { state.illustrative = on && height > 0; draw(); } };
}
