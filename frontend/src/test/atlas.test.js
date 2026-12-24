// Standalone Atlas page: pure helpers, plus the real index.html and app.js against a stub map.
// Plain JavaScript because the page is served as static ES modules, outside the TypeScript build.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as core from "../../public/spatial-command/atlas-core.mjs";
import * as detail from "../../public/spatial-command/atlas-detail.mjs";
import { buildFaces, buildingPreview, project } from "../../public/spatial-command/atlas-preview.mjs";

const dir = resolve(process.cwd(), "public/spatial-command");
const read = name => readFileSync(resolve(dir, name), "utf8");
const manifest = JSON.parse(read("data/manifest.json"));
const towns = JSON.parse(read("data/" + manifest.layers.towns.file));
const boundary = JSON.parse(read("data/" + manifest.layers.boundary.file));
const square = (x, y, d = .001) => [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]];

describe("atlas-core", () => {
  it("finds the city whatever the diacritics, and ranks it first", () => {
    expect(core.searchFeatures(towns.features, "ilorin")[0].properties.name).toBe("Ìlọrin");
    expect(core.searchFeatures(towns.features, "i")).toEqual([]);
    expect(core.searchFeatures(towns.features, "ilorin", { type: "road" })).toEqual([]);
  });
  it("keeps distinct places that share a name", () => {
    const twin = id => ({ properties: { osm_id: id, kind: "Settlement", name: "Oke" } });
    expect(core.searchFeatures([twin("node/1"), twin("node/2"), twin("node/2")], "oke")).toHaveLength(2);
  });
  it("places a preset inside Kwara and Lagos outside it", () => {
    expect(core.insideCollection(boundary, [4.55, 8.49])).toBe(true);
    expect(core.insideCollection(boundary, [3.38, 6.52])).toBe(false);
  });
  it("isolates the clicked outline of a merged building, or the nearest one", () => {
    const merged = { type: "MultiPolygon", coordinates: [square(4, 8), square(4.01, 8)] };
    expect(core.partAt(merged, [4.0105, 8.0005]).coordinates).toEqual(square(4.01, 8));
    expect(core.partAt(merged, [3.999, 8]).coordinates).toEqual(square(4, 8));
  });
  it("measures length and area on the ground", () => {
    expect(core.lengthOf({ type: "LineString", coordinates: [[4, 8], [4, 8.01]] })).toBeCloseTo(1112, 0);
    const side = 111.195;
    expect(core.areaOf({ type: "Polygon", coordinates: square(4, 0) }) / side ** 2).toBeCloseTo(1, 2);
  });
  it("separates the default height from other values and reports no invented maximum", () => {
    expect(core.heightSummary([5, 5, 8, null, 0])).toEqual({ total: 5, standard: 2, varied: 1, missing: 2, max: 8 });
    expect(core.heightSummary([]).max).toBeNull();
  });
  it("groups amenities by subclass first, as the map filter does", () => {
    expect(core.amenityGroupOf({ class: "grocery", subclass: "marketplace" })).toBe("market");
    expect(core.amenityGroupOf({ class: "bus", subclass: "bus_stop" })).toBe("transport");
    expect(core.amenityGroupOf({ class: "bank", subclass: "bank" })).toBeNull();
  });
  it("leaves the provider road filter untouched when every class is on", () => {
    const original = ["==", ["get", "class"], "primary"], every = new Set(core.ROAD_GROUPS.map(g => g.id));
    expect(core.roadFilter(original, every)).toBe(original);
    expect(core.roadFilter(original, new Set(["primary"]))[1]).toBe(original);
  });
  it("measures the state and its settlements from the imported files", () => {
    const s = core.stateStatistics(boundary, towns.features);
    expect(s.km2).toBeGreaterThan(30000); expect(s.km2).toBeLessThan(40000);
    expect(s.perThousand).toBeCloseTo(towns.features.length / s.km2 * 1000, 6);
    expect(core.stateStatistics(null, [])).toEqual({ km2: null, border: null, perThousand: null, spacing: null });
    expect(core.densityCells(towns.features).reduce((n, c) => n + c.count, 0)).toBe(towns.features.length);
  });
  it("sums road length by class and puts every footprint in exactly one bin", () => {
    const road = cls => ({ properties: { class: cls }, geometry: { type: "LineString", coordinates: [[4, 8], [4, 8.01]] } });
    expect(core.roadMix([road("trunk"), road("minor"), road("rail")]).map(g => Math.round(g.metres / 1112))).toEqual([1, 0, 0, 1]);
    expect(core.footprintBins([0, 50, 99, 100, 400, 9000]).map(b => b.value)).toEqual([1, 2, 1, 0, 2]);
  });
  it("locates tiles and decodes elevation", () => {
    expect(core.tileAt([0, 0], 1)).toMatchObject({ x: 1, y: 1 });
    expect(core.terrarium(128, 0, 0)).toBe(0); expect(core.terrarium(129, 38, 128)).toBe(294.5);
    expect(core.heading([4, 8], [5, 8])).toBe("E"); expect(core.nearestSettlements(towns.features, [4.55, 8.49], 1)[0].f.properties.name).toBe("Ìlọrin");
  });
  it("drops corrupt bookmarks and reports refused storage", () => {
    const good = { id: "a", name: "Market", center: [4.5, 8.4], zoom: 15, pitch: 50, bearing: 0, mode: "street" };
    const storage = value => ({ getItem: () => value });
    expect(core.readBookmarks(storage(JSON.stringify([good, { ...good, center: ["x", 1] }, { ...good, mode: "live" }, null])))).toEqual([good]);
    expect(core.readBookmarks(storage("{broken"))).toEqual([]);
    expect(core.writeBookmarks({ setItem() { throw Error("quota"); } }, [good])).toBe(false);
  });
});

describe("building detail", () => {
  const index = JSON.parse(read("data/buildings-index.json")), files = index.areas.map(a => detail.decodeBuildings(JSON.parse(read("data/" + a.file))));
  const box = { type: "Polygon", coordinates: square(4, 8, .0002) }, make = p => ({ type: "Feature", geometry: box, properties: { kind: "Building footprint", ...p } });
  it("ranks height sources and never turns a default into a height", () => {
    expect(detail.heightOf({ hr: 9, hs: 6, floors: 2 })).toMatchObject({ metres: 9, basis: "recorded" });
    expect(detail.heightOf({ hs: 6, floors: 4 })).toMatchObject({ metres: 6, basis: "satellite" });
    expect(detail.heightOf({ floors: 4 })).toMatchObject({ metres: 12, basis: "floors" });
    expect(detail.heightOf({ render_height: 5 })).toMatchObject({ metres: 0, basis: "unknown", text: "likely provider default" });
    expect(detail.heightOf({ hr: 0, floors: "0" })).toMatchObject({ metres: 0, basis: "unknown" });
  });
  it("publishes coverage that matches the shipped files, with every outline inside its pilot", () => {
    index.areas.forEach((a, i) => {
      const all = files[i].features, n = f => all.filter(q => f(q.properties)).length, c = a.coverage, [w, s, e, north] = a.bbox;
      expect([c.buildings, c.satelliteHeight.count, c.floors.count, c.classification.count, c.roof.count]).toEqual([all.length, n(p => p.hs), n(p => p.floors), n(p => p.class || p.subtype), n(p => p.roof)]);
      expect(new Set(all.map(f => f.properties.id)).size).toBe(all.length);
      expect(all.every(f => { const [x, y] = f.geometry.coordinates[0][0]; return x > w - .005 && x < e + .005 && y > s - .005 && y < north + .005; })).toBe(true);
    });
  });
  it("states missing facts and keeps floors separate from height", () => {
    const facts = Object.fromEntries(detail.buildingFacts(make({ detail: "x", src: "google", conf: .83, hs: 7, floors: 2 })));
    expect(facts).toMatchObject({ Class: "Not recorded", Roof: "Not recorded", Height: "7.0 m (satellite estimate, 2023)", "Floor check": "6 m at 3 m per floor", Outline: "Google Open Buildings, 83% model confidence" });
    expect(Object.fromEntries(detail.buildingFacts(make({ render_height: 5 }))).Height).toContain("likely provider default");
  });
  it("draws only the outline when the height is unknown", () => {
    const flat = buildingPreview(make({}), { illustrative: true });
    expect(flat.canIllustrate).toBe(false); expect(flat.view.querySelector(".preview-face")).toBeNull(); expect(flat.caption()).toMatch(/^Outline only/);
  });
  it("shows the walls that face the viewer and labels illustrative details", () => {
    const ring = [[0, 0], [10, 0], [10, 6], [0, 6], [0, 0]];
    expect(project(buildFaces([ring], 6), 0).map(f => f.kind)).toEqual(["wall", "roof"]);
    expect(project(buildFaces([[...ring].reverse()], 6), 30).map(f => f.kind)).toEqual(["wall", "wall", "roof"]);
    expect(buildFaces([ring], 6, { gable: true }).filter(f => f.kind === "roof")).toHaveLength(2);
    const p = buildingPreview(make({ hs: 6 })); expect(p.view.querySelector(".preview-window")).toBeNull();
    p.setIllustrative(true); expect(p.view.querySelector(".preview-window")).toBeTruthy(); expect(p.caption()).toContain("not a reconstruction");
  });
  it("keeps raw extracts out of the public folder", () => {
    const big = readdirSync(resolve(dir, ".."), { recursive: true }).filter(f => /json$/.test(f) && statSync(resolve(dir, "..", f)).size > 5e6);
    expect(big).toEqual([]);
  });
});

describe("Atlas page", () => {
  const $ = id => document.getElementById(id), handlers = {}, flights = [];
  let app;
  beforeAll(async () => {
    document.documentElement.innerHTML = read("index.html").replace(/<!doctype html>|<script[\s\S]*?<\/script>|<link[^>]*>/gi, "");
    localStorage.clear();
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("fetch", async url => ({ ok: true, json: async () => JSON.parse(read(url.replace("./", ""))) }));
    const layers = [{ id: "roads", type: "line", source: "v", "source-layer": "transportation" }, { id: "b", type: "fill", source: "v", "source-layer": "building" }];
    const sources = {}, canvas = document.createElement("canvas");
    class FakeMap {
      on(type, a, b) { (handlers[type] ??= []).push(b || a); }
      getStyle() { return { layers, glyphs: "x" }; }
      addLayer(l) { layers.push(l); } getLayer(id) { return layers.find(l => l.id === id); }
      addSource(id) { sources[id] = { setData: vi.fn() }; } getSource(id) { return sources[id]; }
      getCanvas() { return canvas; } getZoom() { return 8; } getPitch() { return 0; } getBearing() { return 0; }
      getCenter() { return { lng: 4.55, lat: 8.49 }; } getPadding() { return {}; } cameraForBounds() { return { zoom: 7 }; }
      queryRenderedFeatures() { return []; } flyTo(o) { flights.push(o); } jumpTo(o) { flights.push(o); } easeTo(o) { flights.push(o); }
    }
    for (const m of ["addControl", "setPaintProperty", "setLayoutProperty", "setLayerZoomRange", "setFilter", "setTerrain", "setPadding", "moveLayer", "stop", "rotateTo"]) FakeMap.prototype[m] = () => {};
    class Bounds { extend() {} isEmpty() { return false; } getCenter() { return [4.4, 8.9]; } }
    window.maplibregl = { Map: FakeMap, NavigationControl: class {}, ScaleControl: class {}, LngLatBounds: Bounds };
    app = await import("../../public/spatial-command/app.js");
    await vi.waitFor(() => expect(app.state.inventoryDone).toBe(true));
    await Promise.all(handlers.load.map(f => f()));
  });

  it("shows imported counts and says unavailable, never zero, for missing data", () => {
    expect($("count-towns").textContent).toBe(String(towns.features.length));
    for (const id of ["count-roads", "count-roundabouts", "count-junctions", "street-building-count", "street-poi-count"]) expect($(id).textContent, id).toBe("Unavailable");
    expect($("inventory-status").textContent).toBe("2 of 5");
    expect($("data-availability").textContent).toContain("RoundaboutsNot imported");
  });
  it("opens one working panel per navigation item and collapses it on a second click", () => {
    $("close-left").click();
    for (const button of document.querySelectorAll("[data-section]")) {
      button.click();
      const open = [...document.querySelectorAll("[data-panel]")].filter(p => !p.hidden);
      expect(open.map(p => p.dataset.panel)).toEqual([button.dataset.section]);
      expect(button.getAttribute("aria-expanded")).toBe("true");
      button.click(); expect($("inventory-panel").hidden).toBe(true);
    }
  });
  it("searches, opens the inspector and flies to the result", () => {
    $("search").value = "ilorin"; $("search").dispatchEvent(new Event("input"));
    flights.length = 0; $("search-results").querySelector("button").click();
    expect($("feature-name").textContent).toBe("Ìlọrin");
    expect($("inspection-panel").hidden).toBe(false);
    expect($("feature-coverage").textContent).toContain("snapshot 2026-05-31");
    expect(flights[0].center[0]).toBeCloseTo(4.548, 2);
    $("clear-selection").click(); expect($("focus").disabled).toBe(true);
  });
  it("inspects a building, focuses it and leaves focus with Escape", async () => {
    await vi.waitFor(() => expect(app.state.detail.status).toBe("ok"));
    expect($("detail-coverage").textContent).toContain("11,378 buildings");
    app.selectFeature({ type: "Feature", geometry: { type: "Polygon", coordinates: square(4.55, 8.49, .0002) }, properties: { kind: "Building footprint", name: "Mapped building", render_height: 5 } });
    expect($("feature-detail").textContent).toContain("likely provider default"); expect($("illustrative").disabled).toBe(true);
    flights.length = 0; $("focus-building").click();
    expect(flights[0].zoom).toBeGreaterThan(16); expect($("stage").dataset.focus).toBe("true"); expect($("focus-building").textContent).toBe("Exit focus");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect($("stage").dataset.focus).toBeUndefined(); expect(app.state.focus).toBeNull(); $("clear-selection").click();
  });
  it("explains an empty search", () => {
    $("search").value = "zzzz"; $("search").dispatchEvent(new Event("input"));
    expect($("search-scope").textContent).toMatch(/^No matches/);
  });
  it("saves, restores and deletes a location in this browser", () => {
    $("bookmark-name").value = "<b>Depot</b>"; $("bookmark-form").dispatchEvent(new Event("submit", { cancelable: true }));
    expect(core.readBookmarks(localStorage)[0].name).toBe("<b>Depot</b>");
    expect($("bookmark-list").querySelector("b b")).toBeNull();
    flights.length = 0; $("bookmark-list").querySelector(".row").click(); expect(flights[0].zoom).toBe(8);
    $("bookmark-list").querySelector(".close").click(); expect(core.readBookmarks(localStorage)).toEqual([]);
  });
  it("enters and leaves map-only mode, also with Escape", () => {
    $("fullscreen").click(); expect($("stage").dataset.maponly).toBe("true"); expect($("exit-map-only").hidden).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); expect($("stage").dataset.maponly).toBe("false");
  });
  it("keeps the names the capture scripts rely on", () => {
    for (const id of ["close-left", "layer-controls", "inspection-panel", "map-legend", "map-error", "reset", "ilorin", "market", "blocks", "tanke", "unilorin", "map-status-text"]) expect($(id), id).toBeTruthy();
    // The recorders hide direct section/nav children of the stage and append their own normalizeBase export.
    for (const node of document.querySelectorAll(".strip,.map-tools,.camera-stack,.rail")) expect(node.parentElement.id).toBe("stage");
    expect(read("app.js")).toMatch(/import \{[^}]*\bnormalizeBase\b/); expect(app.normalizeBase).toBeUndefined();
  });
});
