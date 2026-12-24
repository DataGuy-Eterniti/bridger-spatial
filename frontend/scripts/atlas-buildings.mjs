// Builds the Atlas building detail pilots: outlines and tags from Overture Buildings, heights from
// Google Open Buildings 2.5D Temporal. Only the few remote tiles that cover each pilot are read, by
// HTTP range request, so nothing large is downloaded or stored. Run: npm run atlas:buildings
// Writes public/spatial-command/data/buildings-<area>.json and buildings-index.json (coverage report).
import { createHash } from "node:crypto";
import { readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gunzipSync, inflateSync } from "node:zlib";
import { PbfReader } from "pbf";
import { VectorTile } from "@mapbox/vector-tile";
import { areaOf, inPolygon, polygonsOf } from "../public/spatial-command/atlas-core.mjs";

const OVERTURE = "2026-12-16.0", PMTILES = `https://tiles.overturemaps.org/${OVERTURE}/buildings.pmtiles`;
const GOOGLE = "https://storage.googleapis.com/open-buildings-temporal-data/v1/geotiffs/10364_2023_06_30/";
// bbox: west, south, east, north. The neighbouring S2 cell (1037c) is empty over both pilots.
export const AREAS = [
  { id: "ago-market", label: "Ago Market, Ilorin", bbox: [4.535, 8.488, 4.560, 8.500], rasters: ["tile_N0NnpuUoQog.tif", "tile_p4y6ljOuZ0I.tif"] },
  { id: "unilorin", label: "UNILORIN campus", bbox: [4.665, 8.480, 4.685, 8.496], rasters: ["tile_N0NnpuUoQog.tif", "tile_p4y6ljOuZ0I.tif"] },
];
/** Below this model score a pixel is treated as ground, not building. */
export const PRESENCE = 0.5;
/** Fewer building pixels than this share of the outline means no height is reported. */
export const MIN_SHARE = 0.5;

async function range(url, offset, length) {
  for (let attempt = 0; ; attempt++) {
    try {
      const r = await fetch(url, { headers: { range: `bytes=${offset}-${offset + length - 1}`, "user-agent": "atlas-import/1.0" }, signal: AbortSignal.timeout(30000) });
      if (r.status !== 206) throw Error("HTTP " + r.status + " " + url);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) { if (attempt === 2) throw e; }
  }
}
async function pool(items, size, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => { while (queue.length) await work(queue.shift()); }));
}

/* ---------- PMTiles v3 (only what a single-tile read needs) ---------- */
export function readDirectory(b) {
  let p = 0;
  const v = () => { let r = 0, s = 1, x; do { x = b[p++]; r += (x & 127) * s; s *= 128; } while (x > 127); return r; };
  const list = Array.from({ length: v() }, () => ({})); let id = 0;
  for (const e of list) e.id = id += v();
  for (const e of list) e.run = v();
  for (const e of list) e.length = v();
  list.forEach((e, i) => { const o = v(); e.offset = o === 0 && i ? list[i - 1].offset + list[i - 1].length : o - 1; });
  return list;
}
/** Hilbert tile id used by PMTiles. */
export function tileId(z, x, y) {
  let base = 0, d = 0;
  for (let i = 0; i < z; i++) base += 4 ** i;
  for (let s = 2 ** (z - 1); s >= 1; s /= 2) {
    const rx = x & s ? 1 : 0, ry = y & s ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    x &= s - 1; y &= s - 1;
    if (!ry) { if (rx) { x = s - 1 - x; y = s - 1 - y; } [x, y] = [y, x]; }
  }
  return base + d;
}
async function openTiles(url) {
  const h = await range(url, 0, 127), n = i => Number(h.readBigUInt64LE(i));
  if (h.toString("latin1", 0, 7) !== "PMTiles" || h[7] !== 3) throw Error("Not a PMTiles v3 archive");
  const open = (b, c) => c === 2 ? gunzipSync(b) : b, root = readDirectory(open(await range(url, n(8), n(16)), h[97])), leaf = n(40), data = n(56);
  return async (z, x, y) => {
    const id = tileId(z, x, y); let entries = root;
    for (let depth = 0; depth < 4; depth++) {
      const e = entries.findLast(k => k.id <= id); if (!e) return null;
      if (e.run) return id < e.id + e.run ? new VectorTile(new PbfReader(open(await range(url, data + e.offset, e.length), h[98]))) : null;
      entries = readDirectory(open(await range(url, leaf + e.offset, e.length), h[97]));
    }
    return null;
  };
}

/* ---------- GeoTIFF (deflate, floating point predictor, separate planes, 512 px tiles) ---------- */
export function decodeFloatTile(raw, size = 512) {
  const out = new Float32Array(size * size), row = Buffer.alloc(size * 4), v = Buffer.alloc(4);
  for (let r = 0; r < size; r++) {
    raw.copy(row, 0, r * size * 4, (r + 1) * size * 4);
    for (let c = 1; c < row.length; c++) row[c] = (row[c] + row[c - 1]) & 255;
    for (let c = 0; c < size; c++) { v[0] = row[c]; v[1] = row[c + size]; v[2] = row[c + size * 2]; v[3] = row[c + size * 3]; out[r * size + c] = v.readFloatBE(0); }
  }
  return out;
}
export async function openRaster(url) {
  const h = await range(url, 0, 65536), tag = {}, ifd = h.readUInt32LE(4);
  for (let i = 0; i < h.readUInt16LE(ifd); i++) { const e = ifd + 2 + i * 12; tag[h.readUInt16LE(e)] = { n: h.readUInt32LE(e + 4), v: h.readUInt32LE(e + 8), s: h.readUInt16LE(e + 8) }; }
  if (tag[259].s !== 8 || tag[317].s !== 3 || tag[284].s !== 2 || tag[322].s !== 512) throw Error("Unexpected raster layout " + url);
  const width = tag[256].v, height = tag[257].v, across = Math.ceil(width / 512), perBand = tag[324].n / tag[277].s;
  const scale = h.readDoubleLE(tag[33550].v), x0 = h.readDoubleLE(tag[33922].v + 24), y0 = h.readDoubleLE(tag[33922].v + 32), cache = new Map();
  return { url, scale, x0, y0, width, height, cache,
    tile(band, tx, ty) {
      const i = band * perBand + ty * across + tx;
      if (!cache.has(i)) cache.set(i, range(url, h.readUInt32LE(tag[324].v + i * 4), h.readUInt32LE(tag[325].v + i * 4)).then(b => decodeFloatTile(inflateSync(b))));
      return cache.get(i);
    } };
}
/** WGS84 to UTM zone 31N, metres. */
export function utm31(lng, lat) {
  const a = 6378137, f = 1 / 298.257223563, k = .9996, e2 = f * (2 - f), r = Math.PI / 180, p = lat * r, ep = e2 / (1 - e2);
  const N = a / Math.sqrt(1 - e2 * Math.sin(p) ** 2), T = Math.tan(p) ** 2, C = ep * Math.cos(p) ** 2, A = (lng - 3) * r * Math.cos(p);
  const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p) + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p) - (35 * e2 ** 3 / 3072) * Math.sin(6 * p));
  return [k * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep) * A ** 5 / 120) + 5e5, k * (M + N * Math.tan(p) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep) * A ** 6 / 720))];
}

/** Median raster height over the building pixels of one outline, or null when too little of it reads as building. */
export function heightFrom(heights, presences) {
  const kept = []; let seen = 0;
  for (let i = 0; i < heights.length; i++) { if (heights[i] === -99 || presences[i] === -99) continue; seen++; if (presences[i] >= PRESENCE && heights[i] > 0) kept.push(heights[i]); }
  if (!seen || kept.length / seen < MIN_SHARE) return null;
  kept.sort((a, b) => a - b);
  return Math.round(kept[kept.length >> 1] * 2) / 2; // the raster itself is in 0.5 m steps
}
async function sampleHeight(rasters, rings) {
  const metric = rings.map(ring => ring.map(([x, y]) => utm31(x, y))), xs = metric[0].map(p => p[0]), ys = metric[0].map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const r = rasters.find(q => x0 >= q.x0 && x1 < q.x0 + q.width * q.scale && y1 <= q.y0 && y0 > q.y0 - q.height * q.scale);
  if (!r) return null;
  const heights = [], presences = [];
  for (let py = Math.floor((r.y0 - y1) / r.scale); py <= (r.y0 - y0) / r.scale; py++) for (let px = Math.floor((x0 - r.x0) / r.scale); px <= (x1 - r.x0) / r.scale; px++) {
    if (!inPolygon([r.x0 + (px + .5) * r.scale, r.y0 - (py + .5) * r.scale], metric)) continue;
    const i = (py & 511) * 512 + (px & 511), [h, p] = await Promise.all([r.tile(1, px >> 9, py >> 9), r.tile(2, px >> 9, py >> 9)]);
    heights.push(h[i]); presences.push(p[i]);
  }
  return heightFrom(heights, presences);
}

const at = (lng, lat, z = 14) => { const n = 2 ** z; return [Math.floor((lng + 180) / 360 * n), Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n)]; };
const PROVIDERS = { OpenStreetMap: "osm", "Google Open Buildings": "google", "Microsoft ML Buildings": "microsoft" };
const positive = v => Number(v) > 0 ? Number(v) : undefined;
export function describe(p) {
  const src = JSON.parse(p.sources || "[]")[0] || {}, name = p["@name"] || (p.names ? JSON.parse(p.names).primary : undefined);
  const out = { id: p.id, src: PROVIDERS[src.dataset] || src.dataset || "unknown", rec: src.dataset === "OpenStreetMap" ? src.record_id : undefined, conf: src.confidence == null ? undefined : Math.round(src.confidence * 100) / 100,
    name, subtype: p.subtype, class: p.class, floors: positive(p.num_floors), hr: positive(p.height), roof: p.roof_shape, roofH: positive(p.roof_height), roofDir: p.roof_direction, roofMat: p.roof_material, parts: p.has_parts || undefined };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined && v !== ""));
}
export function coverageOf(list) {
  const n = f => list.filter(f).length, share = v => ({ count: v, percent: list.length ? Math.round(v / list.length * 1000) / 10 : null });
  return { buildings: list.length, recordedHeight: share(n(b => b.hr)), satelliteHeight: share(n(b => b.hs)), anyHeight: share(n(b => b.hr || b.hs || b.floors)), floors: share(n(b => b.floors)), classification: share(n(b => b.class || b.subtype)), roof: share(n(b => b.roof)), parts: share(n(b => b.parts)), named: share(n(b => b.name)),
    outlines: Object.fromEntries(["osm", "google", "microsoft"].map(s => [s, n(b => b.src === s)])) };
}

async function build(area, tiles, rasters) {
  const [w, s, e, n] = area.bbox, [x0, y0] = at(w, n), [x1, y1] = at(e, s), found = new Map(); let partShapes = 0;
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    const tile = await tiles(14, x, y); if (!tile) continue;
    partShapes += tile.layers.building_part?.length || 0;
    const layer = tile.layers.building;
    for (let i = 0; i < (layer?.length || 0); i++) {
      const f = layer.feature(i), g = f.toGeoJSON(x, y, 14).geometry, size = areaOf(g), known = found.get(f.properties.id);
      if (!known || size > known.size) found.set(f.properties.id, { g, size, p: f.properties }); // an outline cut at a tile edge is whole in one of the two
    }
  }
  const list = [];
  for (const { g, size, p } of found.values()) {
    const rings = polygonsOf(g).sort((a, b) => areaOf({ type: "Polygon", coordinates: b }) - areaOf({ type: "Polygon", coordinates: a }))[0], ring = rings[0];
    const cx = ring.reduce((m, q) => m + q[0] / ring.length, 0), cy = ring.reduce((m, q) => m + q[1] / ring.length, 0);
    if (cx < w || cx >= e || cy < s || cy >= n || size < 4 || p.is_underground) continue;
    list.push({ ...describe(p), rings: rings.map(r => r.map(([a, b]) => [Math.round(a * 1e6), Math.round(b * 1e6)])) });
  }
  await pool(list, 24, async b => { const h = await sampleHeight(rasters, b.rings.map(r => r.map(([a, c]) => [a / 1e6, c / 1e6]))); if (h) b.hs = h; });
  list.sort((a, b) => a.id < b.id ? -1 : 1);
  // Coordinates are stored as steps from the previous point, in millionths of a degree.
  let px = 0, py = 0;
  const step = ([a, b]) => { const d = [a - px, b - py]; px = a; py = b; return d; };
  const rows = list.map(({ rings, ...props }) => JSON.stringify([rings.map(r => r.slice(0, -1).flatMap(step)), props]));
  return { list, partShapes, text: `{"schema":1,"area":"${area.id}","buildings":[\n${rows.join(",\n")}\n]}\n` };
}

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
  const out = fileURLToPath(new URL("../public/spatial-command/data/", import.meta.url));
  const tiles = await openTiles(PMTILES), rasters = await Promise.all(AREAS[0].rasters.map(f => openRaster(GOOGLE + f)));
  const index = { schema: 1, sources: [
    { name: "Overture Maps Buildings " + OVERTURE, license: "ODbL 1.0", url: "https://docs.overturemaps.org/attribution/", note: "Outlines and tags from OpenStreetMap, Google Open Buildings and Microsoft ML Buildings. Outline precision about 0.6 m." },
    { name: "Google Open Buildings 2.5D Temporal v1", license: "CC BY 4.0", url: "https://sites.research.google/gr/open-buildings/temporal/", date: "2023-06-30", note: "Model estimate from Sentinel-2, about 4 m effective detail. Google reports 1.5 m mean error, measured outside Africa." }], areas: [] };
  for (const f of readdirSync(out)) if (/^buildings-.*-[0-9a-f]{16}\.json$/.test(f)) unlinkSync(out + f);
  for (const area of AREAS) {
    const { list, partShapes, text } = await build(area, tiles, rasters);
    const file = `buildings-${area.id}-${createHash("sha256").update(text).digest("hex").slice(0, 16)}.json`;
    writeFileSync(out + file, text);
    index.areas.push({ id: area.id, label: area.label, bbox: area.bbox, file, coverage: { ...coverageOf(list), partShapes } });
    console.log(area.label, (text.length / 1024).toFixed(0) + " KB", JSON.stringify(index.areas.at(-1).coverage));
    const both = list.filter(b => b.floors && b.hs), ratio = both.map(b => b.hs / b.floors).sort((a, b) => a - b);
    if (both.length) console.log("  satellite metres per recorded floor: median", ratio[ratio.length >> 1].toFixed(2), JSON.stringify(Object.entries(Object.groupBy(both, b => b.floors)).map(([k, v]) => [k + " floors", v.length, v.map(b => b.hs).sort((a, b) => a - b)[v.length >> 1] + " m median"])));
  }
  writeFileSync(out + "buildings-index.json", JSON.stringify(index, null, 2) + "\n");
}
