// Building detail for the pilot areas. Files are built by scripts/atlas-buildings.mjs and fetched only
// when someone zooms into a pilot or selects a building there. Every height says where it came from.
import { DEFAULT_HEIGHT, areaOf, centerOf, emptyCollection, inPolygon } from "./atlas-core.mjs";

export const FLOOR_METRES = 3;
export const DETAIL_ZOOM = 16;
export const BASES = [
  { id: "recorded", label: "Recorded height", color: "#b8901f" },
  { id: "satellite", label: "Satellite estimate, 2023", color: "#4f82e0" },
  { id: "floors", label: "From recorded floors", color: "#d9639f" },
  { id: "unknown", label: "Height unknown", color: "#5f7a7d" },
];
/** The best height available and its origin: recorded, then satellite, then floors. Never a filler value. */
export function heightOf(p = {}) {
  const v = x => { const n = x == null ? NaN : Number(x); return n > 0 ? n : 0; };
  if (v(p.hr)) return { metres: v(p.hr), basis: "recorded", text: "recorded" };
  if (v(p.hs)) return { metres: v(p.hs), basis: "satellite", text: "satellite estimate, 2023" };
  if (v(p.floors)) return { metres: v(p.floors) * FLOOR_METRES, basis: "floors", text: `estimated at ${FLOOR_METRES} m per recorded floor` };
  if (v(p.render_height)) return v(p.render_height) === DEFAULT_HEIGHT
    ? { metres: 0, shown: DEFAULT_HEIGHT, basis: "unknown", text: "likely provider default" }
    : { metres: v(p.render_height), basis: "provider", text: "provider estimate" };
  return { metres: 0, basis: "unknown", text: "Unavailable" };
}

/** Compact file -> GeoJSON. Coordinates are steps from the previous point in millionths of a degree. */
export function decodeBuildings(file) {
  if (file?.schema !== 1 || !Array.isArray(file.buildings)) throw Error("Unrecognized building file");
  let x = 0, y = 0;
  return { type: "FeatureCollection", features: file.buildings.map(([rings, p]) => {
    const coordinates = rings.map(flat => { const ring = []; for (let i = 0; i < flat.length; i += 2) ring.push([(x += flat[i]) / 1e6, (y += flat[i + 1]) / 1e6]); ring.push(ring[0]); return ring; });
    const { metres, basis } = heightOf(p);
    return { type: "Feature", geometry: { type: "Polygon", coordinates }, properties: { ...p, name: p.name || "Mapped building", kind: "Building footprint", detail: file.area, height: metres, basis } };
  }) };
}

const words = s => String(s).replace(/_/g, " ");
const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
export function classificationOf(p) {
  const parts = [p.subtype, p.class].filter((v, i, a) => v && a.indexOf(v) === i).map(words);
  return parts.length ? capital(parts.join(", ")) : null;
}
/** Longest and shortest side of the tightest rectangle around the outline, in metres. */
export function extentOf(geometry) {
  const ring = toMetres(geometry.coordinates).rings[0]; let best = null;
  for (let i = 1; i < ring.length; i++) {
    const a = Math.atan2(ring[i][1] - ring[i - 1][1], ring[i][0] - ring[i - 1][0]), c = Math.cos(a), s = Math.sin(a);
    const u = ring.map(([x, y]) => x * c + y * s), v = ring.map(([x, y]) => y * c - x * s), w = Math.max(...u) - Math.min(...u), d = Math.max(...v) - Math.min(...v);
    if (!best || w * d < best.w * best.d) best = { w, d };
  }
  return { long: Math.max(best.w, best.d), short: Math.min(best.w, best.d) };
}
/** Rings in metres around the middle of the outline's bounding box. */
export function toMetres(rings) {
  const xs = rings[0].map(p => p[0]), ys = rings[0].map(p => p[1]), mid = v => (Math.min(...v) + Math.max(...v)) / 2, ox = mid(xs), oy = mid(ys), k = 111195.08;
  return { origin: [ox, oy], rings: rings.map(r => r.map(([x, y]) => [(x - ox) * k * Math.cos(oy * Math.PI / 180), (y - oy) * k])) };
}
const OUTLINES = { osm: "OpenStreetMap", google: "Google Open Buildings", microsoft: "Microsoft ML Buildings" };
/** Inspector rows. Missing facts are stated, because in this region they are the normal case. */
export function buildingFacts(feature) {
  const p = feature.properties, h = heightOf(p), metres = h.metres || h.shown, e = extentOf(feature.geometry), round = v => v < 10 ? v.toFixed(1) : String(Math.round(v)), detail = Boolean(p.detail), none = detail ? "Not recorded" : "Not in the map tile", pt = centerOf(feature);
  return [
    ["Type", "Building footprint"],
    ["Class", classificationOf(p) || none],
    ["Footprint", Math.round(areaOf(feature.geometry)).toLocaleString("en-GB") + " m² (from mapped outline)"],
    ["Extent", round(e.long) + " × " + round(e.short) + " m"],
    ["Floors", p.floors ? p.floors + " (recorded in OpenStreetMap)" : none],
    ["Height", metres ? metres.toFixed(1) + " m (" + h.text + ")" : "Unavailable"],
    ["Floor check", p.floors && ["recorded", "satellite"].includes(h.basis) ? p.floors * FLOOR_METRES + " m at " + FLOOR_METRES + " m per floor" : null],
    ["Roof", p.roof ? capital(words(p.roof)) + " (recorded)" : none],
    ["Parts", p.parts ? "Mapped separately" : detail ? "None mapped" : none],
    ["Outline", detail ? (OUTLINES[p.src] || p.src) + (p.conf ? ", " + Math.round(p.conf * 100) + "% model confidence" : "") : "OpenStreetMap"],
    ["OSM ID", p.rec ? p.rec.replace(/^w/, "way ").replace(/^r/, "relation ").replace(/@.*/, "") : null],
    ["Coordinates", pt ? pt[1].toFixed(5) + ", " + pt[0].toFixed(5) : null],
    ["Source", detail ? "Overture Maps Buildings" + (p.hs ? ", Google Open Buildings 2.5D" : "") : p.source || "OpenStreetMap / OpenFreeMap"],
  ].filter(([, v]) => v);
}
/** Zoom that shows a building of this size across roughly a third of the free width. */
export const focusZoom = (geometry, lat, freePixels, height = 0) => {
  const metres = Math.max(extentOf(geometry).long, height * 1.6, 12);
  return Math.max(DETAIL_ZOOM + .3, Math.min(19, Math.log2(78271.517 * Math.cos(lat * Math.PI / 180) * Math.max(200, freePixels) * .36 / metres)));
};

const inside = ([x, y], [w, s, e, n]) => x >= w && x < e && y >= s && y < n;
const HEIGHT = ["get", "height"];
export class BuildingDetail {
  constructor(map, scene, { base = "./data/", onChange = () => {}, onWarning = () => {} } = {}) {
    Object.assign(this, { map, scene, base, onChange, onWarning, index: null, status: "loading", active: null, shown: null, wanted: null, byBasis: false, focused: false });
    this.files = new Map(); this.failed = new Set();
  }
  async json(name) { const r = await fetch(this.base + name, { cache: "no-cache" }); if (!r.ok) throw Error(name + " HTTP " + r.status); return r.json(); }
  async start() {
    try {
      const index = await this.json("buildings-index.json");
      if (index.schema !== 1 || !index.areas.every(a => /^buildings-[a-z-]+-[0-9a-f]{16}\.json$/.test(a.file) && a.bbox?.length === 4)) throw Error("Unrecognized building index");
      this.index = index; this.status = "ok"; this.install();
    } catch (e) { this.status = "error"; console.warn("Building detail unavailable", e); }
    this.onChange(); this.update();
  }
  install() {
    const m = this.map, before = m.getLayer("atlas-street-names") ? "atlas-street-names" : undefined;
    m.addSource("atlas-detail", { type: "geojson", data: emptyCollection(), tolerance: .1, attribution: '<a href="https://docs.overturemaps.org/attribution/">Overture Maps Foundation</a>, <a href="https://sites.research.google/gr/open-buildings/temporal/">Google Open Buildings</a>' });
    m.addLayer({ id: "atlas-detail-footprint", source: "atlas-detail", type: "fill", minzoom: DETAIL_ZOOM, filter: ["==", HEIGHT, 0], layout: { visibility: "none" }, paint: { "fill-color": "#5f7a7d", "fill-outline-color": "#a9c4c0" } }, before);
    m.addLayer({ id: "atlas-detail-volume", source: "atlas-detail", type: "fill-extrusion", minzoom: DETAIL_ZOOM, filter: [">", HEIGHT, 0], layout: { visibility: "none" }, paint: { "fill-extrusion-color": "#84a3a2", "fill-extrusion-height": HEIGHT, "fill-extrusion-vertical-gradient": true } }, before);
    this.paint();
  }
  areaAt(pt) { return this.index?.areas.find(a => inside(pt, a.bbox)) || null; }
  /** One request per file for the life of the page; a failed file is reported once and not retried. */
  load(area) {
    if (!this.files.has(area.id)) this.files.set(area.id, this.json(area.file).then(file => {
      const data = decodeBuildings(file);
      if (data.features.length !== area.coverage.buildings) throw Error("Count mismatch");
      return { data, byId: new Map(data.features.map(f => [f.properties.id, f])) };
    }).catch(e => { this.failed.add(area.id); console.warn("Building detail", area.id, e); this.onWarning("Building detail for " + area.label + " could not load. Showing the basic footprints."); this.onChange(); return null; }));
    return this.files.get(area.id);
  }
  /** Show detail when the view is close enough and its centre is inside a pilot; otherwise the V4 volumes. */
  async update() {
    if (!this.index) return;
    const c = this.map.getCenter(), on = this.scene.buildings && this.map.getZoom() >= DETAIL_ZOOM, area = on ? this.areaAt([c.lng, c.lat]) : null;
    this.wanted = area?.id || null;
    const file = area && await this.load(area);
    if (this.wanted !== (area?.id || null)) return; // the view moved on while the file was loading
    const next = file ? area.id : null;
    if (next === this.active) return;
    if (next && this.shown !== next) { this.map.getSource("atlas-detail").setData(file.data); this.shown = next; }
    this.active = next;
    for (const id of ["atlas-detail-footprint", "atlas-detail-volume"]) this.map.setLayoutProperty(id, "visibility", next ? "visible" : "none");
    // The same outlines exist in the base tiles, so there they drop to flat footprints instead of overlapping.
    this.scene.setFlat(Boolean(next)); this.onChange();
  }
  async full(id, areaId) { return (await this.files.get(areaId))?.byId.get(id) || null; }
  /** The detailed record under a point, loading that pilot if needed. */
  async find(pt) {
    const area = this.areaAt(pt), file = area && await this.load(area);
    return file?.data.features.find(f => Math.abs(f.geometry.coordinates[0][0][0] - pt[0]) < .005 && inPolygon(pt, f.geometry.coordinates)) || null;
  }
  /** The highlight draws this building itself; two copies of the same walls would flicker. */
  hide(id) {
    if (this.map.getLayer("atlas-detail-volume")) this.map.setFilter("atlas-detail-volume", id ? ["all", [">", HEIGHT, 0], ["!=", ["get", "id"], id]] : [">", HEIGHT, 0]);
  }
  setByBasis(on) { this.byBasis = on; this.paint(); }
  setFocus(on) { this.focused = on; this.scene.setDim(on); this.paint(); }
  paint() {
    if (!this.map.getLayer("atlas-detail-volume")) return;
    const ramp = ["interpolate", ["linear"], HEIGHT, 2, "#587880", 5, "#7fa09f", 9, "#b4cdc8", 20, "#f4fbf6"];
    this.map.setPaintProperty("atlas-detail-volume", "fill-extrusion-color", this.focused ? "#34494d" : this.byBasis ? ["match", ["get", "basis"], ...BASES.slice(0, 3).flatMap(b => [b.id, b.color]), "#84a3a2"] : ramp);
    this.map.setPaintProperty("atlas-detail-footprint", "fill-color", this.focused ? "#26383b" : "#5f7a7d");
  }
}
