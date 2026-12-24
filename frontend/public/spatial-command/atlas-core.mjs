// Pure helpers for BRIDGER Atlas: no DOM and no map, so they can be unit tested.
// Everything here derives from geometry and tags that are already loaded. Nothing is invented.

export const ROAD_GROUPS = [
  { id: "trunk", label: "Motorway and trunk", color: "#8ea41c", map: "#d6ee54", classes: ["motorway", "trunk"] },
  { id: "primary", label: "Primary", color: "#1fa6a2", map: "#45d3ce", classes: ["primary"] },
  { id: "secondary", label: "Secondary and tertiary", color: "#d9823b", map: "#ffa350", classes: ["secondary", "tertiary"] },
  { id: "local", label: "Local, service and paths", color: "#6b8588", map: "#6b8588", classes: ["minor", "service", "track", "path"] },
];
export const ROAD_CLASSES = ROAD_GROUPS.flatMap(g => g.classes);

export const AMENITY_GROUPS = [
  { id: "health", label: "Health", color: "#ff9d8a", classes: ["hospital", "clinic", "doctors", "pharmacy"] },
  { id: "education", label: "Education", color: "#8fc7ff", classes: ["school", "college", "university", "library"] },
  { id: "market", label: "Markets and shops", color: "#f3cb77", classes: ["marketplace", "shop"] },
  { id: "transport", label: "Transport and fuel", color: "#59d8d4", classes: ["bus", "bus_station", "fuel"] },
  { id: "civic", label: "Civic and recreation", color: "#d4f53c", classes: ["townhall", "public_building", "police", "fire_station", "park", "sports_centre", "stadium"] },
];
// The provider tags some places by class and others only by subclass.
export const amenityGroupOf = p => {
  const has = (g, v) => g.classes.includes(v);
  return (AMENITY_GROUPS.find(g => has(g, p?.subclass)) || AMENITY_GROUPS.find(g => has(g, p?.class)))?.id ?? null;
};
export const roadGroupOf = cls => ROAD_GROUPS.find(g => g.classes.includes(cls))?.id ?? null;
const classesOf = (groups, ids) => groups.filter(g => ids.has(g.id)).flatMap(g => g.classes);

/** Hide unselected road classes; features that are not roads (rail, piers) are left alone. */
export function roadFilter(original, ids) {
  if (ids.size === ROAD_GROUPS.length) return original ?? null;
  const cls = ["get", "class"];
  const rule = ["any", ["!", ["in", cls, ["literal", ROAD_CLASSES]]], ["in", cls, ["literal", classesOf(ROAD_GROUPS, ids)]]];
  return original ? ["all", original, rule] : rule;
}
// Same precedence as amenityGroupOf (subclass first), so map, list and count always agree.
export function amenityFilter(ids) {
  const branches = () => AMENITY_GROUPS.flatMap(g => [g.classes, ids.has(g.id)]);
  return ["all", ["has", "name"], ["match", ["get", "subclass"], ...branches(), ["match", ["get", "class"], ...branches(), false]]];
}

export const fold = text => String(text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
export const featureName = f => String(f?.properties?.name || f?.properties?.ref || "Unnamed mapped feature");
export const emptyCollection = () => ({ type: "FeatureCollection", features: [] });

const finite = p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
const mean = ring => {
  const pts = (ring || []).filter(finite);
  return pts.length ? pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]) : null;
};
export function centerOf(feature) {
  const g = feature?.geometry;
  if (!g) return null;
  if (g.type === "Point") return finite(g.coordinates) ? g.coordinates : null;
  if (g.type === "LineString") return g.coordinates[Math.floor(g.coordinates.length / 2)] ?? null;
  if (g.type === "MultiLineString") { const l = g.coordinates[0]; return l?.length ? l[Math.floor(l.length / 2)] : null; }
  if (g.type === "Polygon") return mean(g.coordinates[0]);
  if (g.type === "MultiPolygon") return mean(g.coordinates[0]?.[0]);
  return null;
}

/** Vector tile feature -> the shape used by search, lists and the inspector. */
export function normalizeBase(f) {
  const p = f.properties || {};
  const layer = f.sourceLayer || f.layer?.["source-layer"];
  const settlement = ["city", "town", "village", "suburb", "hamlet", "quarter", "neighbourhood", "isolated_dwelling"].includes(p.class);
  const kind = layer === "place" ? (settlement ? "Visible settlement" : "Map place label")
    : layer === "building" ? "Building footprint" : layer === "poi" ? "Mapped amenity" : "Visible map road / feature";
  return { type: "Feature", geometry: f.geometry, properties: {
    name: p.name || p["name:en"] || p.ref || (layer === "building" ? "Mapped building" : null),
    ref: p.ref, kind, class: p.class || p.subclass, subclass: p.subclass, surface: p.surface, oneway: p.oneway,
    render_height: p.render_height, source: "OpenFreeMap / OpenStreetMap (visible tile)" } };
}

/** settlement | road | amenity | building | other */
export function typeOf(f) {
  const p = f?.properties || {}, kind = String(p.kind || "").toLowerCase();
  if (kind.includes("settlement")) return "settlement";
  if (kind.includes("building")) return "building";
  if (kind.includes("amenity")) return "amenity";
  if (p.highway || kind.includes("road") || kind.includes("highway")) return "road";
  return "other";
}

/** Name search over loaded features. Diacritics are ignored; names that start with the query come first. */
export function searchFeatures(features, query, { type = "all", limit = 25 } = {}) {
  const q = fold(query);
  if (q.length < 2) return [];
  const seen = new Set(), hits = [];
  for (const f of features) {
    if (type !== "all" && typeOf(f) !== type) continue;
    const p = f.properties || {}, name = fold(p.name || p.ref);
    if (!fold([p.name, p.kind, p.ref, p.osm_id, p.class].filter(Boolean).join(" ")).includes(q)) continue;
    // Two villages may share a name, so imported features are keyed by their OSM id.
    const key = p.osm_id || name + "|" + p.kind;
    if (seen.has(key)) continue;
    seen.add(key);
    hits.push({ f, rank: name === q ? 0 : name.startsWith(q) ? 1 : name.includes(q) ? 2 : 3 });
  }
  return hits.sort((a, b) => a.rank - b.rank).slice(0, limit).map(h => h.f);
}

export const polygonsOf = g => g?.type === "MultiPolygon" ? g.coordinates : g?.type === "Polygon" ? [g.coordinates] : [];
function inRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export const inPolygon = (pt, rings) => inRing(pt, rings[0]) && !rings.slice(1).some(h => inRing(pt, h));
export const insideCollection = (fc, pt) => (fc?.features || []).some(f => polygonsOf(f.geometry).some(r => inPolygon(pt, r)));

/**
 * The provider merges buildings with equal tags into one multi-part tile feature.
 * Return only the part that was clicked (or the nearest one, since a tilted roof
 * projects beyond its footprint).
 */
export function partAt(geometry, pt) {
  const parts = polygonsOf(geometry);
  if (parts.length < 2) return geometry;
  let best = parts.find(r => inPolygon(pt, r));
  if (!best) {
    let min = Infinity;
    for (const r of parts) { const c = mean(r[0]), d = c ? (c[0] - pt[0]) ** 2 + (c[1] - pt[1]) ** 2 : Infinity; if (d < min) { min = d; best = r; } }
  }
  return { type: "Polygon", coordinates: best };
}

const RAD = Math.PI / 180, R = 6371008.8;
export function distance(a, b) {
  const h = Math.sin((b[1] - a[1]) * RAD / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin((b[0] - a[0]) * RAD / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const ringArea = ring => {
  const k = Math.cos(ring[0][1] * RAD) * (R * RAD) ** 2, [ox, oy] = ring[0];
  let sum = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) sum += (ring[j][0] - ox) * (ring[i][1] - oy) - (ring[i][0] - ox) * (ring[j][1] - oy);
  return Math.abs(sum / 2) * k;
};
export const areaOf = g => polygonsOf(g).reduce((n, [outer, ...holes]) => n + ringArea(outer) - holes.reduce((h, r) => h + ringArea(r), 0), 0);
export const lengthOf = g => (g?.type === "MultiLineString" ? g.coordinates : g?.type === "LineString" ? [g.coordinates] : [])
  .reduce((n, line) => n + line.slice(1).reduce((s, p, i) => s + distance(line[i], p), 0), 0);

export function nearestSettlement(features, pt) {
  let best = null;
  for (const f of features) {
    if (f.geometry?.type !== "Point" || !f.properties?.name || typeOf(f) !== "settlement") continue;
    const m = distance(pt, f.geometry.coordinates);
    if (!best || m < best.metres) best = { name: f.properties.name, metres: m };
  }
  return best;
}
export const settlementClasses = features => features.reduce((n, f) => { const k = f.properties?.place || "unclassified"; n[k] = (n[k] || 0) + 1; return n; }, {});

/** 5 m is the value the tiles carry for almost every building here, so it reads as a provider default. */
export const DEFAULT_HEIGHT = 5;
export function heightSummary(heights) {
  const s = { total: heights.length, standard: 0, varied: 0, missing: 0, max: null };
  for (const raw of heights) {
    const h = raw == null ? NaN : Number(raw);
    if (!Number.isFinite(h) || h <= 0) s.missing++;
    else { if (h === DEFAULT_HEIGHT) s.standard++; else s.varied++; s.max = Math.max(s.max ?? 0, h); }
  }
  return s;
}

/** Polygon covering everything except the state, used to dim the surroundings. */
export function maskOutside(fc) {
  const holes = (fc?.features || []).flatMap(f => polygonsOf(f.geometry).map(r => r[0]));
  if (!holes.length) return emptyCollection();
  return { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-30, -30], [40, -30], [40, 45], [-30, 45], [-30, -30]], ...holes] } }] };
}

// Saved locations: this browser only.
export const BOOKMARK_KEY = "bridger.atlas.bookmarks.v1";
export const BOOKMARK_LIMIT = 40;
const MODES = ["city", "network", "relief", "imagery", "street"];
const within = (v, lo, hi) => typeof v === "number" && v >= lo && v <= hi;
export function validBookmark(b) {
  return Boolean(b && typeof b.id === "string" && typeof b.name === "string" && b.name.trim() && finite(b.center) && within(b.center[0], -180, 180) && within(b.center[1], -85, 85)
    && within(b.zoom, 0, 22) && within(b.pitch, 0, 85) && Number.isFinite(b.bearing) && MODES.includes(b.mode));
}
export function readBookmarks(storage) {
  try { const list = JSON.parse(storage.getItem(BOOKMARK_KEY) || "[]"); return Array.isArray(list) ? list.filter(validBookmark).slice(0, BOOKMARK_LIMIT) : []; }
  catch { return []; }
}
/** False when the browser refuses storage, so the UI can say so instead of pretending it saved. */
export function writeBookmarks(storage, list) {
  try { storage.setItem(BOOKMARK_KEY, JSON.stringify(list)); return true; } catch { return false; }
}

// ---- Card analytics ----
export const STREET_MODES = ["city", "street"];
/** Mapped length per road group, in metres. Tile fragments can run past the edge of the view. */
export function roadMix(features) {
  const sum = Object.fromEntries(ROAD_GROUPS.map(g => [g.id, 0]));
  for (const f of features) { const id = roadGroupOf(f.properties?.class); if (id) sum[id] += lengthOf(f.geometry); }
  return ROAD_GROUPS.map(g => ({ ...g, metres: sum[g.id] }));
}
export const FOOTPRINT_BINS = [["<50", 0, 50], ["50+", 50, 100], ["100+", 100, 200], ["200+", 200, 400], ["400+", 400, Infinity]];
export const footprintBins = areas => FOOTPRINT_BINS.map(([label, lo, hi]) => ({ label, lo, hi, value: areas.filter(a => a >= lo && a < hi).length }));
/** Area on a sphere, for outlines large enough that a flat approximation drifts. */
export const sphericalArea = g => polygonsOf(g).reduce((n, [ring]) => {
  let s = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += (ring[i][0] - ring[j][0]) * RAD * (2 + Math.sin(ring[j][1] * RAD) + Math.sin(ring[i][1] * RAD));
  return n + Math.abs(s * R * R / 2);
}, 0);
const pointsOf = features => features.filter(f => f.geometry?.type === "Point").map(f => f.geometry.coordinates);
export function stateStatistics(boundary, settlements) {
  const pts = pointsOf(settlements), shapes = (boundary?.features || []).map(f => f.geometry);
  const km2 = shapes.reduce((n, g) => n + sphericalArea(g), 0) / 1e6;
  const border = shapes.reduce((n, g) => n + polygonsOf(g).reduce((m, [ring]) => m + lengthOf({ type: "LineString", coordinates: ring }), 0), 0) / 1000;
  const nearest = pts.map((p, i) => pts.reduce((m, q, j) => i === j ? m : Math.min(m, distance(p, q)), Infinity)).filter(Number.isFinite).sort((a, b) => a - b);
  return { km2: km2 || null, border: border || null, perThousand: km2 && pts.length ? pts.length / km2 * 1000 : null, spacing: nearest.length ? nearest[Math.floor(nearest.length / 2)] / 1000 : null };
}
export function densityCells(settlements, size = .15) {
  const cells = new Map();
  for (const [x, y] of pointsOf(settlements)) { const cx = Math.floor(x / size), cy = Math.floor(y / size), k = cx + "|" + cy; if (!cells.has(k)) cells.set(k, { x: cx * size, y: cy * size, count: 0 }); cells.get(k).count++; }
  return [...cells.values()];
}
export function nearestSettlements(features, pt, limit = 4) {
  return features.filter(f => f.geometry?.type === "Point" && f.properties?.name && typeOf(f) === "settlement").map(f => ({ f, metres: distance(pt, f.geometry.coordinates), heading: heading(pt, f.geometry.coordinates) })).sort((a, b) => a.metres - b.metres).slice(0, limit);
}
export function heading(a, b) {
  const deg = Math.atan2((b[0] - a[0]) * Math.cos(a[1] * RAD), b[1] - a[1]) / RAD;
  return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round((deg + 360) % 360 / 45) % 8];
}
/** Web Mercator tile holding a point, with the point's position inside it (0..1). */
export function tileAt([lng, lat], z) {
  const n = 2 ** z, fx = (lng + 180) / 360 * n, fy = (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2 * n, x = Math.floor(fx), y = Math.floor(fy);
  return { z, x, y, u: fx - x, v: fy - y, km: 40075.017 * Math.cos(lat * RAD) / n };
}
export const terrarium = (r, g, b) => r * 256 + g + b / 256 - 32768;
