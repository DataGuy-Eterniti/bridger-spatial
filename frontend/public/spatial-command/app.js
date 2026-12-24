/* Original BRIDGER Atlas controller; scene modes independent of geographic inventory. */
import {AtlasScene, MODE_NOTES, TERRAIN_SCALE} from "./atlas-scene.mjs";
import {BASES, BuildingDetail, buildingFacts, focusZoom, heightOf} from "./atlas-detail.mjs";
import {buildingPreview} from "./atlas-preview.mjs";
import {columns, densityMap, donut, installTips, profile} from "./atlas-charts.mjs";
import {
  STREET_MODES, densityCells, footprintBins, nearestSettlements, roadMix, stateStatistics, terrarium, tileAt,
  AMENITY_GROUPS, BOOKMARK_LIMIT, ROAD_GROUPS, amenityGroupOf, areaOf, centerOf, emptyCollection, featureName, fold,
  heightSummary, insideCollection, lengthOf, maskOutside, nearestSettlement, normalizeBase, partAt, polygonsOf, readBookmarks,
  roadGroupOf, searchFeatures, settlementClasses, typeOf, writeBookmarks,
} from "./atlas-core.mjs";
const maplibregl = window.maplibregl;
const $ = id => document.getElementById(id);
const KEYS = ["boundary", "roads", "roundabouts", "junctions", "towns"];
const SOURCES = {
  boundary: { label: "Kwara boundary", color: "#d4f53c", layerIds: ["kwara-mask", "kwara-fill", "kwara-border"] },
  roads: { label: "Imported major roads", color: "#59d8d4", layerIds: ["roads-halo", "roads-line"] },
  roundabouts: { label: "Roundabouts", color: "#a7ee88", layerIds: ["round-halo", "round-point"] },
  junctions: { label: "Junctions and signals", color: "#f3cb77", layerIds: ["junction-point"] },
  towns: { label: "Settlements", color: "#b5efff", layerIds: ["settlement-point", "settlement-label"] },
};
const PLACE_CLASSES = [["city", "Cities"], ["town", "Towns"], ["village", "Villages"]];
const SECTIONS = { overview: "Overview", roads: "Road network", buildings: "Buildings", amenities: "Public infrastructure", layers: "Geographic layers", saved: "Saved locations", workflow: "Agency workflow" };
const all = groups => new Set(groups.map(g => g.id));
const state = { map:null, boundary:null, manifest:null, index:[], available:new Set(), invalid:new Set(), inventoryDone:false, ready:false, viewportIndex:[], amenities:[], scene:null, view:null, selected:null, orbitTimer:null, importedKeys:[], visibleEnabled:new Map(),
  section:"overview", searchType:"all", roadGroups:all(ROAD_GROUPS), amenityGroups:all(AMENITY_GROUPS), places:new Set(PLACE_CLASSES.map(p => p[0])), variedHeights:false, bookmarks:[], tiles:"loading", detail:null, focus:null, illustrative:false };

/** Small DOM builder. Text always goes through textContent, never innerHTML. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "text") node.textContent = v;
    else if (k === "color") node.style.setProperty("--c", v);
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (k in node && k !== "list") node[k] = v; else node.setAttribute(k, v);
  }
  node.append(...children);
  return node;
}
const hint = text => el("p", { className:"hint", text });
const phone = () => window.matchMedia?.("(max-width: 760px)").matches || false;
const isStreet = () => STREET_MODES.includes(state.view?.mode);
const num = v => Math.round(v).toLocaleString("en-GB");
const reduceMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || false;
let warningTimer;
function problem(message, transient = false) {
  const box = $("map-error");
  box.replaceChildren(message);
  if (!transient) box.append(el("button", { type:"button", text:"Reload", onclick:() => location.reload() }));
  box.hidden = false; clearTimeout(warningTimer);
  if (transient) warningTimer = setTimeout(() => box.hidden = true, 9000);
}

/* ---------- Workspace: panels, sections, map-only mode ---------- */
function panel(which, on) {
  const left = which === "left", stage = $("stage");
  if (on && window.matchMedia?.("(max-width: 1000px)").matches) panel(left ? "right" : "left", false); // no room for both
  stage.dataset[left ? "left" : "right"] = String(on);
  $(left ? "inventory-panel" : "inspection-panel").hidden = !on;
  $(left ? "layers-panel" : "inspect-panel").setAttribute("aria-expanded", String(on));
  if (left) markSection();
}
function markSection() {
  const open = $("stage").dataset.left === "true";
  document.querySelectorAll("[data-section]").forEach(b => b.setAttribute("aria-expanded", String(open && b.dataset.section === state.section)));
}
function showSection(name) {
  state.section = name;
  $("panel-title").textContent = SECTIONS[name];
  document.querySelectorAll("[data-panel]").forEach(p => p.hidden = p.dataset.panel !== name);
  panel("left", true);
}
function closeLeft() {
  const focused = $("inventory-panel").contains(document.activeElement);
  panel("left", false);
  if (focused) document.querySelector(`[data-section="${state.section}"]`).focus();
}
function strip(on) {
  $("stage").dataset.strip = String(on);
  $("strip-toggle").setAttribute("aria-expanded", String(on));
  $("strip-toggle").textContent = on ? "Hide analytics" : "Show analytics";
}
function mapOnly(on) {
  document.body.dataset.maponly = $("stage").dataset.maponly = String(on);
  $("exit-map-only").hidden = !on;
  $(on ? "exit-map-only" : "fullscreen").focus();
}
/** Keep the target of a camera move clear of whatever is floating over the map right now. */
const box = q => { const r = document.querySelector(q)?.getBoundingClientRect(); return r?.width && r.height ? r : null; };
function padding() {
  const stage = $("stage").getBoundingClientRect(), pad = { top:36, bottom:36, left:36, right:36 };
  const tools = box(".map-tools"), low = [".strip", ".rail"].map(box);
  if (tools) pad.top = tools.bottom - stage.top + 16;
  if (phone()) {
    for (const r of [...low, box(".left"), box(".right")]) if (r) pad.bottom = Math.max(pad.bottom, stage.bottom - r.top + 12);
  } else {
    if (low[0]) pad.bottom = stage.bottom - low[0].top + 16;
    for (const r of [low[1], box(".left")]) if (r) pad.left = Math.max(pad.left, r.right - stage.left + 16);
    const right = box(".right") || box(".context-cards"); if (right) pad.right = stage.right - right.left + 16;
  }
  // Never let the chrome claim more than about two thirds of either axis.
  const fit = (a, b, size) => { const k = Math.min(1, size * .66 / (pad[a] + pad[b])); pad[a] *= k; pad[b] *= k; };
  if (stage.width) { fit("left", "right", stage.width); fit("top", "bottom", stage.height); }
  return pad;
}

/* ---------- Camera ---------- */
// Public area overview presets (not private locations or live observation).
// Jalala/Tanke bounds: DOI 10.20428/jst.v30i8.3048; campus centre approximation:
// UNILORIN official 2025 physical infrastructure report. Market: mapped Old Yidi Road frontage
// (OpenFreeMap POI). Blocks: dense cluster identified offline in the local OSM footprint inventory.
const PRESETS = {
  ilorin:{ center:[4.55, 8.49], zoom:15.3, pitch:57, bearing:-22 },
  market:{ center:[4.54744935, 8.49494282], zoom:17.35, pitch:58, bearing:22 },
  blocks:{ center:[4.5462616, 8.4934874], zoom:17.85, pitch:61, bearing:-33 },
  tanke:{ center:[4.63075, 8.4744], zoom:16.6, pitch:52, bearing:-17 },
  unilorin:{ center:[4.674608, 8.48743], zoom:16.6, pitch:52, bearing:-17 },
};
const CITY = { center:[4.5525, 8.4905], zoom:14.55, pitch:62, bearing:-28 };
/** Clickable place names above the city view; they lead to the same presets as the toolbar. */
function placeCallouts(map) {
  if (!maplibregl.Marker) return;
  const presets = Object.entries({ market:"Ago Market", tanke:"Tanke", unilorin:"UNILORIN" }).map(([id, text]) => [text, PRESETS[id].center, () => $(id).click(), ""]);
  // Cities and towns come from the imported settlements; a place mapped twice gets one label.
  const seen = new Set(), towns = state.index.filter(f => ["city", "town"].includes(f.properties?.place) && f.properties.name).map(f => [f.properties.name.split(",")[0], centerOf(f), () => selectFeature(f), f.properties.place === "city" ? " tall" : ""]).filter(([name]) => { const k = fold(name); return !seen.has(k) && seen.add(k); });
  state.callouts = [...presets, ...towns].map(([text, at, act, tall]) => new maplibregl.Marker({ anchor:"bottom", element:el("div", { className:"callout-wrap" + tall }, el("button", { type:"button", className:"callout", text, onclick:e => { e.stopPropagation(); act(); } })) }).setLngLat(at).addTo(map));
  showCallouts();
}
const showCallouts = () => { const z = state.map.getZoom(), on = state.view?.mode === "city" && z > 11 && z < 16.5; for (const m of state.callouts || []) m.getElement().hidden = !on;
  if (!state.callouts || state.calloutsOn === on) return; // restyling redraws the map, so only on a change
  state.calloutsOn = on;
  if (state.map.getLayer("settlement-label")) state.map.setPaintProperty("settlement-label", "text-opacity", on ? ["match", ["get", "place"], ["city", "town"], 0, 1] : 1); };
function stopOrbit() {
  if (state.orbitTimer !== null) { clearInterval(state.orbitTimer); state.orbitTimer = null; }
  $("orbit").setAttribute("aria-pressed", "false"); $("orbit").title = "Orbit";
}
function go(options) { if (!state.ready) return; stopOrbit(); exitFocus(); state.map.flyTo({ ...options, padding:padding(), duration:reduceMotion() ? 0 : 950 }); }
function fitBoundary() {
  if (!state.map) return; stopOrbit();
  const pitch = state.view?.mode === "network" ? 0 : 46;
  if (state.boundary) {
    const bounds = new maplibregl.LngLatBounds();
    for (const f of state.boundary.features) for (const rings of polygonsOf(f.geometry)) for (const p of rings.flat()) if (Number.isFinite(p[0]) && Number.isFinite(p[1])) bounds.extend(p);
    if (!bounds.isEmpty()) {
      // Camera padding from an earlier flight would be added to the fit, so measure without it.
      const m = state.map, pad = padding(), kept = m.getPadding(), camera = (m.setPadding({ top:0, bottom:0, left:0, right:0 }), m.cameraForBounds(bounds, { padding:pad, bearing:-15, maxZoom:10 }));
      m.setPadding(kept);
      if (camera) { go({ center:bounds.getCenter(), zoom:camera.zoom + (pitch ? .25 : .1), pitch, bearing:-15 }); return; }
    }
  }
  // Approximate initial viewing area only, not a boundary.
  go({ center:[4.73, 8.82], zoom:7.3, bearing:-15, pitch });
}
function toggleOrbit() {
  if (!state.ready) return;
  if (state.orbitTimer !== null) { stopOrbit(); state.map.stop(); return; }
  if (reduceMotion()) { problem("Orbit is off because this device asks for reduced motion.", true); return; }
  state.map.stop(); $("orbit").setAttribute("aria-pressed", "true"); $("orbit").title = "Stop orbit";
  const tick = () => { if (document.hidden) { stopOrbit(); return; } state.map.rotateTo(state.map.getBearing() + 9, { duration:1700, easing:t => t }); };
  tick(); state.orbitTimer = setInterval(tick, 1800);
}
function updateCamera() {
  if (!state.ready) return;
  const m = state.map, c = m.getCenter();
  $("coords").textContent = Math.abs(c.lat).toFixed(4) + "° " + (c.lat < 0 ? "S" : "N") + "  " + Math.abs(c.lng).toFixed(4) + "° " + (c.lng < 0 ? "W" : "E");
  $("zoom-readout").textContent = "Zoom " + m.getZoom().toFixed(1);
  $("bearing-readout").textContent = "Bearing " + Math.round((m.getBearing() + 360) % 360) + "°";
  $("pitch-readout").textContent = "Pitch " + Math.round(m.getPitch()) + "°";
  let altitude = null;
  try { if (state.view?.terrain) altitude = m.queryTerrainElevation?.(c) / TERRAIN_SCALE; } catch (_) {}
  $("elevation-readout").textContent = Number.isFinite(altitude) ? "Terrain " + Math.round(altitude) + " m" : "Terrain off";
}
function setView(mode) {
  if (!state.ready) return; stopOrbit(); exitFocus();
  // Street geometry only exists in the tiles from zoom 14, so entering this style moves the camera to it.
  const street = STREET_MODES.includes(mode);
  if (street && state.map.getZoom() < 11) { state.scene.setMode(mode); go(CITY); return; }
  state.scene.setMode(mode);
  const camera = { pitch:mode === "network" ? 0 : mode === "city" ? 60 : mode === "street" ? 48 : 50, bearing:mode === "network" ? 0 : -18, duration:reduceMotion() ? 0 : 650 };
  if (street && state.map.getZoom() < 14) camera.zoom = 15;
  state.map.easeTo(camera);
}

/* ---------- Building focus: one building, neighbours dimmed, one slow turn ---------- */
const focusButton = () => document.querySelector("#focus-building");
function exitFocus() {
  if (!state.focus) return;
  clearTimeout(state.focus.timer); state.focus = null; stopOrbit(); state.detail.setFocus(false);
  delete $("stage").dataset.focus; focusButton()?.setAttribute("aria-pressed", "false"); if (focusButton()) focusButton().textContent = "Focus building";
}
function enterFocus() {
  const feature = state.selected, pt = feature && centerOf(feature); if (!state.ready || !pt) return;
  if (!STREET_MODES.includes(state.view?.mode)) state.scene.setMode("street");
  if (!state.view.buildings) state.scene.setBuildings(true);
  const pad = padding(), stage = $("stage").getBoundingClientRect(), height = heightOf(feature.properties).metres;
  go({ center:pt, zoom:focusZoom(feature.geometry, pt[1], stage.width - pad.left - pad.right, height), pitch:60, bearing:state.map.getBearing() });
  state.focus = { timer:setTimeout(() => {
    if (reduceMotion() || !state.focus || state.orbitTimer !== null) return;
    toggleOrbit(); state.focus.timer = setTimeout(stopOrbit, 72000); // 9 degrees every 1.8 s: one full turn, then the map rests
  }, reduceMotion() ? 0 : 1100) };
  $("stage").dataset.focus = "true"; state.detail.setFocus(true); showSelection(feature);
  focusButton()?.setAttribute("aria-pressed", "true"); if (focusButton()) focusButton().textContent = "Exit focus";
}

/* ---------- Selection and inspector ---------- */
const NO_SELECTION = "Select a road, building, amenity or settlement on the map, or choose one from search.";
function clearSelection() {
  exitFocus(); state.detail?.hide(null);
  state.selected = null;
  if (state.ready) state.map.getSource("atlas-selection")?.setData(emptyCollection());
  $("feature-name").textContent = "No feature selected"; $("feature-detail").textContent = NO_SELECTION;
  $("feature-coverage").textContent = "Select a feature to see where its record comes from.";
  for (const id of ["focus", "save-selection", "clear-selection"]) $(id).disabled = true;
}
function coverageOf(props) {
  if (props.detail) return "Building detail pilot. " + (state.detail?.index?.sources || []).map(s => s.name + " (" + s.license + "). " + s.note).join(" ");
  if (props.osm_id) {
    const t = state.manifest?.layers?.towns?.timestamp;
    return "Statewide import from OpenStreetMap" + (t ? ", snapshot " + String(t).slice(0, 10) : "") + ". Places nobody has mapped are missing.";
  }
  return "Read from the map tile on screen (OpenFreeMap, OpenStreetMap data). Geometry can be cut at tile edges, so lengths and areas describe this fragment.";
}
const size = (v, unit) => (v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString("en-GB")) + " " + unit;
/** Highlight on the map, at the same height as the volume that is drawn for it. */
function showSelection(feature) {
  if (!feature.geometry || !state.ready) return;
  state.detail?.hide(feature.properties.detail && feature.properties.id);
  const h = heightOf(feature.properties), metres = feature.properties.detail ? h.metres : state.detail?.active ? 0 : h.metres || h.shown || 0;
  state.map.getSource("atlas-selection")?.setData({ type:"FeatureCollection", features:[{ type:"Feature", geometry:feature.geometry, properties:{ height:typeOf(feature) === "building" && state.view?.buildings && metres ? metres + .4 : 0 } }] });
}
/** Preview, focus control and the illustrative switch for one building outline. */
function buildingFigure(feature) {
  const preview = buildingPreview(feature, { illustrative:state.illustrative }), caption = el("figcaption", { className:"foot", text:preview.caption() });
  return el("figure", { className:"building-figure" }, preview.view, caption,
    el("label", { className:"check" }, el("input", { type:"checkbox", id:"illustrative", checked:state.illustrative && preview.canIllustrate, disabled:!preview.canIllustrate, onchange:e => { state.illustrative = e.target.checked; preview.setIllustrative(state.illustrative); caption.textContent = preview.caption(); } }), el("span", { text:"Add illustrative details" })),
    el("button", { type:"button", id:"focus-building", text:"Focus building", disabled:!state.ready, "aria-pressed":"false", onclick:() => state.focus ? exitFocus() : enterFocus() }));
}
function selectFeature(feature, fly = false) {
  // A merged tile feature is many buildings; inspect one outline of it.
  if (typeOf(feature) === "building" && feature.geometry?.type === "MultiPolygon") feature = { ...feature, geometry:partAt(feature.geometry, centerOf(feature)) };
  const props = feature.properties || {}, pt = centerOf(feature), type = typeOf(feature);
  state.selected = feature; panel("right", true);
  exitFocus();
  showSelection(feature);
  $("focus").disabled = $("save-selection").disabled = !pt || !state.ready; $("clear-selection").disabled = false;
  $("feature-name").textContent = featureName(feature);
  const length = type === "road" ? lengthOf(feature.geometry) : 0, outline = type === "building" && feature.geometry?.type === "Polygon";
  const fields = outline ? buildingFacts(feature) : [
    ["Type", props.kind || props.highway || props.class || "Mapped feature"],
    ["Class", props.place || props.highway || props.class],
    ["Detail", props.subclass !== props.class ? props.subclass : null],
    ["Reference", props.ref],
    ["Surface", props.surface],
    ["One way", String(props.oneway) === "1" ? "Yes" : String(props.oneway) === "0" ? "No" : null],
    ["Length", length ? size(length, "m") + " (fragment)" : null],
    ["Coordinates", pt ? Number(pt[1]).toFixed(5) + ", " + Number(pt[0]).toFixed(5) : null],
    ["OSM ID", props.osm_id],
    ["Source", props.source || "OpenStreetMap / OpenFreeMap"],
  ];
  const dl = el("dl");
  for (const [k, v] of fields) if (v) dl.append(el("dt", { text:k }), el("dd", { text:String(v), className:["Coordinates", "OSM ID"].includes(k) ? "mono" : "" }));
  $("feature-detail").replaceChildren(...(outline ? [buildingFigure(feature)] : []), dl);
  $("feature-coverage").textContent = coverageOf(props);
  if (fly && pt) go({ center:pt, zoom:Math.max(state.map.getZoom(), 14), pitch:state.view?.mode === "network" ? 35 : 52 });
}
/** Pick the feature under a screen point: imported inventory first, then the base map. */
function inspectAt(point, lngLat) {
  const map = state.map, hit = [[point.x - 5, point.y - 5], [point.x + 5, point.y + 5]];
  const own = ["round-point", "junction-point", "settlement-point", "roads-line"].filter(id => map.getLayer(id));
  const imported = own.length ? map.queryRenderedFeatures(hit, { layers:own }) : [];
  if (imported.length) { selectFeature(imported[0]); return true; }
  // A building face drawn exactly under the pointer hides whatever is behind it.
  if (state.detail?.active) {
    const face = map.queryRenderedFeatures([point.x, point.y], { layers:["atlas-detail-volume", "atlas-detail-footprint", ...["atlas-street-amenities", "atlas-street-amenity-label"].filter(id => map.getLayer(id))] })[0];
    if (face?.layer.id.startsWith("atlas-detail")) { state.detail.full(face.properties.id, state.detail.active).then(f => f && selectFeature(f)); return true; }
  }
  const layers = baseSearchLayers(map, true);
  const found = layers.length ? map.queryRenderedFeatures(hit, { layers }) : [];
  const chosen = found.find(f => ["transportation", "transportation_name", "poi", "place"].includes(f.sourceLayer)) || found[0];
  if (!chosen) return false;
  const feature = normalizeBase(chosen);
  if (chosen.sourceLayer === "building") feature.geometry = partAt(chosen.geometry, [lngLat.lng, lngLat.lat]);
  // Road geometry and road names are separate tile layers; join them when both sit under the pointer.
  if (chosen.sourceLayer === "transportation" && !feature.properties.name) {
    const named = found.find(f => f.sourceLayer === "transportation_name" && f.properties.class === chosen.properties.class);
    feature.properties.name = named?.properties.name || named?.properties.ref || "Unnamed road";
  }
  selectFeature(feature);
  // Selecting a building inside a pilot fetches its detailed record even from further out.
  if (chosen.sourceLayer === "building" && state.detail) state.detail.find(centerOf(feature)).then(f => { if (f && state.selected === feature) selectFeature(f); });
  return true;
}

/* ---------- Map layers ---------- */
function installInventoryLayers(map, inventory) {
  const source = (name, data) => map.getSource(name) ? map.getSource(name).setData(data) : map.addSource(name, { type:"geojson", data });
  const layer = spec => { if (!map.getLayer(spec.id)) map.addLayer(spec); };
  for (const name of KEYS) source("inventory-" + name, inventory[name] || emptyCollection());
  source("atlas-mask", maskOutside(inventory.boundary));
  source("atlas-selection", emptyCollection());
  const roadColor = ["match", ["get", "highway"], ["motorway", "trunk"], "#d4f53c", "primary", "#86c98a", "#59d8d4"];
  layer({ id:"kwara-mask", source:"atlas-mask", type:"fill", paint:{ "fill-color":"#081315", "fill-opacity":["interpolate", ["linear"], ["zoom"], 8, .68, 13, .4] } });
  layer({ id:"kwara-fill", source:"inventory-boundary", type:"fill", paint:{ "fill-color":"#59d8d4", "fill-opacity":["interpolate", ["linear"], ["zoom"], 8, .05, 12, 0] } });
  layer({ id:"kwara-border", source:"inventory-boundary", type:"line", paint:{ "line-color":"#d4f53c", "line-width":1.6, "line-opacity":.9 } });
  layer({ id:"roads-halo", source:"inventory-roads", type:"line", minzoom:7, paint:{ "line-color":roadColor, "line-width":["interpolate", ["linear"], ["zoom"], 7, 2, 11, 7, 15, 11], "line-opacity":.2, "line-blur":3 } });
  layer({ id:"roads-line", source:"inventory-roads", type:"line", minzoom:7, paint:{ "line-color":roadColor, "line-width":["interpolate", ["linear"], ["zoom"], 7, .6, 11, 1.5, 15, 3], "line-opacity":.92 } });
  layer({ id:"round-halo", source:"inventory-roundabouts", type:"circle", minzoom:8, paint:{ "circle-radius":10, "circle-color":"#9af988", "circle-opacity":.17, "circle-blur":.65 } });
  layer({ id:"round-point", source:"inventory-roundabouts", type:"circle", minzoom:8, paint:{ "circle-radius":["interpolate", ["linear"], ["zoom"], 8, 3, 16, 6], "circle-color":"#a4fa87", "circle-stroke-width":1, "circle-stroke-color":"#123432" } });
  layer({ id:"junction-point", source:"inventory-junctions", type:"circle", minzoom:12, paint:{ "circle-radius":3.5, "circle-color":"#f3cb77", "circle-opacity":.9, "circle-stroke-color":"#4c3722", "circle-stroke-width":1 } });
  const byPlace = (city, town, other) => ["match", ["get", "place"], "city", city, "town", town, other];
  layer({ id:"settlement-point", source:"inventory-towns", type:"circle", minzoom:5, paint:{ "circle-radius":["interpolate", ["linear"], ["zoom"], 6, byPlace(5, 3.2, 1.7), 11, byPlace(7, 5, 3.4)], "circle-color":"#b5efff", "circle-opacity":byPlace(1, .95, .7), "circle-stroke-width":byPlace(2, 1, 0), "circle-stroke-color":"#0b2328" } });
  // Use the base style's glyphs; if unavailable, the point layer still works.
  if (map.getStyle().glyphs) layer({ id:"settlement-label", source:"inventory-towns", type:"symbol", minzoom:9, layout:{ "text-field":["get", "name"], "text-font":["Noto Sans Regular"], "text-size":byPlace(14, 12.5, 11), "text-offset":[0, 1.2], "text-anchor":"top" }, paint:{ "text-color":"#d9f1f6", "text-halo-color":"#0b1b1f", "text-halo-width":1.2 } });
  const shape = (...types) => ["match", ["geometry-type"], types, true, false];
  layer({ id:"atlas-selected-line", source:"atlas-selection", type:"line", filter:shape("LineString", "MultiLineString"), layout:{ "line-cap":"round" }, paint:{ "line-color":"#f3ffc0", "line-width":5, "line-opacity":.95 } });
  layer({ id:"atlas-selected-polygon", source:"atlas-selection", type:"fill", filter:["all", shape("Polygon", "MultiPolygon"), ["==", ["get", "height"], 0]], paint:{ "fill-color":"#d4f53c", "fill-opacity":.55, "fill-outline-color":"#ecffc7" } });
  layer({ id:"atlas-selected-volume", source:"atlas-selection", type:"fill-extrusion", filter:["all", shape("Polygon", "MultiPolygon"), [">", ["get", "height"], 0]], paint:{ "fill-extrusion-color":"#d4f53c", "fill-extrusion-height":["get", "height"], "fill-extrusion-opacity":1 } });
  layer({ id:"atlas-selected-point", source:"atlas-selection", type:"circle", filter:shape("Point", "MultiPoint"), paint:{ "circle-radius":11, "circle-color":"#d4f53c", "circle-opacity":.24, "circle-stroke-width":2, "circle-stroke-color":"#d4f53c" } });
  map.on("click", e => inspectAt(e.point, e.lngLat));
  for (const id of ["round-point", "junction-point", "settlement-point", "roads-line", "atlas-street-amenities"]) {
    map.on("mouseenter", id, () => map.getCanvas().style.cursor = "pointer"); map.on("mouseleave", id, () => map.getCanvas().style.cursor = "");
  }
}
function filterPlaces() {
  const on = [...state.places];
  // An unlisted class stays visible with villages rather than disappearing silently.
  const rule = on.length === PLACE_CLASSES.length ? null : ["match", ["get", "place"], ["city"], state.places.has("city"), ["town"], state.places.has("town"), state.places.has("village")];
  if (state.ready) for (const id of SOURCES.towns.layerIds) if (state.map.getLayer(id)) state.map.setFilter(id, rule);
}
function baseSearchLayers(map, includeBuildings = false) {
  return (map.getStyle().layers || []).filter(l => (["transportation", "transportation_name", "place", "poi"].includes(l["source-layer"]) || includeBuildings && l["source-layer"] === "building") && ["line", "symbol", "circle", "fill", "fill-extrusion"].includes(l.type)).map(l => l.id);
}

/* ---------- Side panel content ---------- */
function check({ label, detail = "", color, checked, bar, change }) {
  const row = el("label", { className:"check", color:color || "#d4f53c" }, el("input", { type:"checkbox", checked, onchange:e => change(e.target.checked) }), el("span", { text:label }), el("small", { text:detail }));
  if (bar != null) { const line = el("i", { className:"bar" }); line.style.setProperty("--w", Math.max(1, bar * 100) + "%"); row.append(line); }
  return row;
}
function groupFilters(host, groups, selected, apply) {
  $(host).replaceChildren(...groups.map(g => check({ label:g.label, color:g.color, checked:selected.has(g.id), change:on => { on ? selected.add(g.id) : selected.delete(g.id); apply(); } })));
}
function renderSettlements() {
  const towns = state.available.has("towns") ? state.index.filter(f => typeOf(f) === "settlement") : null;
  if (!towns) { $("settlement-classes").replaceChildren(hint(state.inventoryDone ? "Settlement inventory unavailable." : "Loading inventory")); return; }
  const counts = settlementClasses(towns), unnamed = towns.filter(f => !f.properties?.name).length;
  $("settlement-classes").replaceChildren(...PLACE_CLASSES.map(([key, label]) => check({ label, detail:(counts[key] || 0).toLocaleString("en-GB"), color:"#59d8d4", checked:state.places.has(key), bar:(counts[key] || 0) / towns.length,
    change:on => { on ? state.places.add(key) : state.places.delete(key); filterPlaces(); } }))); $("gap-unnamed").textContent = unnamed; $("gap-unnamed").dataset.available = "true";
}
function renderAvailability() {
  const failed = state.view?.failed, raster = (id, on) => failed?.has(id) ? ["error", "Failed"] : on ? ["ok", "Active"] : ["", "On request"];
  const rows = [
    ["Vector map tiles", ...{ ok:["ok", "Loaded"], warn:["warn", "Some missing"], loading:["", "Connecting"], error:["error", "Unavailable"] }[state.tiles]],
    ["Terrain model", ...raster("atlas-dem", state.view?.terrain)],
    ["Sentinel-2 imagery", ...raster("atlas-imagery", ["imagery", "city"].includes(state.view?.mode))],
    ["Building detail pilots", ...(state.detail?.status === "ok" ? state.detail.failed.size ? ["warn", "Some missing"] : ["ok", state.detail.active ? "Active" : "Ready"] : state.detail?.status === "error" ? ["error", "Unavailable"] : ["", "Loading"])],
    ...KEYS.map(k => [SOURCES[k].label, ...(state.available.has(k) ? ["ok", "Imported"] : state.invalid.has(k) ? ["error", "Failed check"] : state.inventoryDone ? ["", "Not imported"] : ["", "Loading"])]),
  ];
  $("data-availability").replaceChildren(...rows.map(([name, tone, text]) => el("li", {}, el("i", { className:"dot " + tone }), el("span", { text:name }), el("small", { text }))));
  const n = state.available.size;
  const [tone, text] = state.tiles === "error" ? ["error", "Map tiles unavailable"] : state.tiles === "warn" ? ["warn", "Some map tiles unavailable"] : state.tiles === "loading" ? ["loading", "Loading map tiles"] : ["ok", "Map tiles loaded"];
  $("map-status").dataset.state = tone;
  if ($("map-status-text").textContent !== text) $("map-status-text").textContent = text;
  $("tile-status").replaceChildren(el("i", { className:"dot " + (tone === "loading" ? "" : tone) }), el("span", { text }));
  $("map-status").title = text + ". " + n + " of " + KEYS.length + " inventory files imported.";
}
function makeToggle({ label, sub, color, checked, enabled, change }) {
  $("layer-controls").append(el("label", { className:"layer-row", color }, el("i", { className:"key" }), el("span", { className:"layer-label" }, label, el("small", { text:sub })),
    el("input", { type:"checkbox", className:"layer-toggle", checked, disabled:!enabled, "aria-label":label, onchange:e => change(e.target.checked) })));
}
function renderLayerControls() {
  if (!state.scene || !state.ready) return;
  const v = state.view || {}, focused = document.activeElement?.closest?.("#layer-controls") && document.activeElement.getAttribute("aria-label");
  $("layer-controls").replaceChildren();
  makeToggle({ label:"Base road network", sub:"Map tiles, not inventory", color:"#86c98a", checked:v.roads, enabled:state.scene.baseRoads.length > 0, change:on => { state.scene.setRoads(on); rebuildViewport(); } });
  for (const key of KEYS) {
    const meta = SOURCES[key], has = state.available.has(key);
    makeToggle({ label:meta.label, sub:has ? "Imported inventory" : "Not imported", color:meta.color, checked:has && state.visibleEnabled.get(key) !== false, enabled:has,
      change:on => { state.visibleEnabled.set(key, on); for (const id of meta.layerIds) if (state.map.getLayer(id)) state.map.setLayoutProperty(id, "visibility", on ? "visible" : "none"); } });
  }
  makeToggle({ label:"Elevation relief", sub:v.failed?.has("atlas-dem") ? "Source unavailable" : "Mapterhorn terrain model, 1.2× vertical", color:"#83a080", checked:v.terrain, enabled:!v.failed?.has("atlas-dem"), change:on => state.scene.setTerrain(on) });
  makeToggle({ label:"3D building volumes", sub:"Provider heights, zoom 14.5 and closer", color:"#84a3a2", checked:v.buildings, enabled:v.buildingAvailable, change:on => state.scene.setBuildings(on) });
  // Re-rendering replaces the toggle that was just used; hand keyboard focus back to it.
  if (focused) $("layer-controls").querySelector(`[aria-label="${focused}"]`)?.focus();
}
function renderLegend() {
  const street = isStreet(), item = (label, color, cls = "") => el("li", {}, el("i", { className:"key " + cls, color }), label);
  const rows = ROAD_GROUPS.map(g => item(g.label, g.map, "line"));
  if (street) rows.push(...(state.detail?.active && state.detail.byBasis ? BASES.map(b => item(b.label, b.color, "area")) : [item("Building, estimated height", "#84a3a2", "area")]), ...(state.view.mode === "street" ? [item("Vegetation", "#1c4637", "area"), item("Water", "#14525f", "area")] : []), ...AMENITY_GROUPS.map(g => item(g.label, g.color)));
  else rows.push(item("Settlement", "#b5efff"), item("Kwara boundary", "#d4f53c", "line"));
  $("legend-items").replaceChildren(...rows);
}
function featureRow(feature, color, detail, fly = false) {
  return el("button", { type:"button", className:"row", color, onclick:() => { selectFeature(feature, fly); $("search-panel").hidden = true; $("search").setAttribute("aria-expanded", "false"); } }, el("i"), el("b", { text:featureName(feature) }), el("small", { text:detail }));
}
const roadColorOf = cls => ROAD_GROUPS.find(g => g.id === roadGroupOf(cls))?.color || "#7f9c9f";
const amenityColorOf = p => AMENITY_GROUPS.find(g => g.id === amenityGroupOf(p))?.color || "#9fb2af";
function renderLists() {
  if (!state.ready) return;
  const q = fold($("road-filter").value);
  const roads = state.view?.roads === false ? [] : state.viewportIndex.filter(f => typeOf(f) === "road" && state.roadGroups.has(roadGroupOf(f.properties.class)) && fold(featureName(f)).includes(q));
  $("road-list-count").textContent = roads.length || "";
  $("road-list").replaceChildren(...(roads.length ? roads.slice(0, 60).map(f => featureRow(f, roadColorOf(f.properties.class), f.properties.class || "")) : [hint(state.view?.roads === false ? "The base road layer is hidden. Turn it on under Layers." : q ? "No road in view matches that name." : "No named roads in view. Zoom in or pan to a town.")]));
  if (roads.length > 60) $("road-list").append(hint("Showing 60 of " + roads.length + ". Filter by name to narrow the list."));
  const close = isStreet() && state.map.getZoom() >= 14;
  $("amenity-list-count").textContent = close && state.amenities.length || "";
  $("amenity-list").replaceChildren(...(close && state.amenities.length ? state.amenities.slice(0, 60).map(f => featureRow(f, amenityColorOf(f.properties), f.properties.subclass || f.properties.class || "")) : [hint(close ? "No named amenity of these categories is drawn in view." : "Public places appear in City 3D and Street detail at zoom 14 and closer.")]));
}

/* ---------- Viewport analytics ---------- */
function metric(id, value, note, settled = true) {
  if (!settled && value !== null) { value = null; $(id).dataset.pending = "true"; } else delete $(id).dataset.pending; // a count is only shown once its tiles have arrived
  const node = $(id), has = value !== null && value !== undefined;
  node.textContent = has ? value.toLocaleString("en-GB") : node.dataset.pending ? "Loading" : "Unavailable"; node.dataset.available = String(has);
  const small = $(id.replace("-count", "-note")); if (small && small !== node) { small.textContent = note || ""; small.title = note || ""; }
}
// Counts of visible tile fragments. The same road or building can be split
// across tiles, so these are not counts of distinct physical objects.
function updateStreetCounts(map) {
  const street = isStreet(), zoom = map.getZoom(), query = id => map.getLayer(id) ? map.queryRenderedFeatures(undefined, { layers:[id] }) : null;
  $("street-zoom").textContent = "Tile fragments, not a census.";
  const settled = map.areTilesLoaded?.() !== false;
  const local = street && zoom >= 14, rows = state.view?.roads ? query(local ? "atlas-street-roads" : "atlas-network-halo") : null;
  const filtered = state.roadGroups.size < ROAD_GROUPS.length;
  metric("street-road-count", rows ? rows.length : null, !rows ? "Road layer hidden" : filtered ? "Selected classes only" : local ? "All mapped classes" : "Main roads only", settled);
  const footprints = street && zoom >= 14 ? query("atlas-street-footprints") : null;
  let heights = null, areas = null;
  if (footprints) {
    // One tile feature can hold thousands of merged outlines: count the outlines that fall on screen.
    heights = []; areas = []; const { clientWidth:w, clientHeight:h } = map.getCanvas();
    for (const f of footprints) for (const rings of polygonsOf(f.geometry)) { const p = map.project(rings[0][0]); if (p.x >= 0 && p.y >= 0 && p.x <= w && p.y <= h) { heights.push(f.properties.render_height); areas.push(areaOf({ type:"Polygon", coordinates:rings })); } }
  }
  metric("street-building-count", heights ? heights.length : null, heights ? "Mapped footprints" : "From zoom 14", settled);
  const pois = street && zoom >= 14 ? query("atlas-street-amenities") : null, seen = new Set();
  state.amenities = (pois || []).map(normalizeBase).filter(f => { const k = fold(f.properties.name); if (!k || seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => featureName(a).localeCompare(featureName(b)));
  metric("street-poi-count", pois ? state.amenities.length : null, pois ? (state.amenityGroups.size < AMENITY_GROUPS.length ? "Selected categories only" : "Distinct names") : "From zoom 14", settled);
  renderBuildings(settled ? heights : null, settled); renderFootprints(settled ? areas : null, settled); renderRoadMix(settled ? rows : null, settled, local);
}
function renderBuildings(heights, settled = true) {
  $("gap-heights").textContent = settled ? "Unavailable" : "Loading"; $("gap-heights").dataset.available = "false";
  if (!heights) { $("building-summary").replaceChildren(hint(!settled ? "Loading map tiles" : "Footprints appear in City 3D and Street detail at zoom 14 and closer.")); return; }
  const s = heightSummary(heights); if (s.total) { $("gap-heights").textContent = Math.floor(s.standard / s.total * 100) + "% in view"; $("gap-heights").dataset.available = "true"; }
  const n = v => v.toLocaleString("en-GB"), dl = el("dl", { className:"mini" });
  for (const [k, v] of [["Fragments in view", n(s.total)], ["At 5 m, likely default", n(s.standard)], ["Other height value", n(s.varied)], ["No height", n(s.missing)], ["Tallest value", s.max === null ? "Unavailable" : s.max + " m"]]) dl.append(el("dt", { text:k }), el("dd", { text:v, "data-available":"true" }));
  $("building-summary").replaceChildren(dl);
}
/** Coverage of each pilot, as counted by the import script. */
function renderPilots() {
  const d = state.detail, host = $("detail-coverage"); if (!d) return;
  if (d.status !== "ok") { host.replaceChildren(hint(d.status === "error" ? "Building detail files unavailable." : "Loading pilots")); return; }
  const go = { "ago-market":"market", unilorin:"unilorin" };
  host.replaceChildren(...d.index.areas.map(a => {
    const c = a.coverage, dl = el("dl", { className:"mini" });
    for (const [k, v] of [["Usable height", c.anyHeight], ["Recorded height", c.recordedHeight], ["Satellite height", c.satelliteHeight], ["Floor count", c.floors], ["Classification", c.classification], ["Roof information", c.roof], ["Building parts", c.parts]]) dl.append(el("dt", { text:k }), el("dd", { text:v.count && v.percent === 0 ? "<0.1%" : v.percent + "%", title:num(v.count) + " of " + num(c.buildings), "data-available":"true" }));
    return el("section", { className:"pilot" }, el("button", { type:"button", className:"row", disabled:!state.ready, onclick:() => $(go[a.id]).click() }, el("i", { color:d.active === a.id ? "#d4f53c" : "#5f7a7d" }), el("b", { text:a.label }), el("small", { text:num(c.buildings) + " buildings" })), dl);
  }));
}
function renderFootprints(areas, settled) {
  if (!areas?.length) { $("footprint-chart").replaceChildren(hint(!settled ? "Loading map tiles" : areas ? "No footprints mapped in this view." : "Unavailable here. Open City 3D or Street detail.")); return; }
  const bins = footprintBins(areas).map(b => ({ ...b, tip:num(b.value) + " outlines, " + (b.hi === Infinity ? b.lo + " m² or more" : b.lo + " to " + b.hi + " m²") }));
  $("footprint-chart").replaceChildren(columns(bins, "Outlines by footprint area. " + bins.map(b => b.tip).join("; ")), el("p", { className:"foot", text:"Measured from mapped outlines." }));
}
function renderRoadMix(rows, settled, local) {
  $("road-mix-note").textContent = rows && !local ? "Main roads on screen" : "On screen";
  const mix = rows ? roadMix(rows).filter(g => g.metres > 0) : [], total = mix.reduce((n, g) => n + g.metres, 0);
  if (!total) { $("road-mix").replaceChildren(hint(!settled ? "Loading map tiles" : rows ? "No mapped roads in this view." : "The base road layer is hidden.")); return; }
  const share = m => { const p = m / total * 100; return p < 1 ? "<1%" : Math.round(p) + "%"; }, parts = mix.map(g => ({ ...g, value:g.metres, tip:g.label + ": " + num(g.metres / 1000) + " km, " + share(g.metres) }));
  $("road-mix").replaceChildren(el("div", { className:"donut" }, donut(parts, "Mapped road length by class. " + parts.map(p => p.tip).join("; ")), el("p", {}, el("b", { text:num(total / 1000) }), "km")),
    el("ul", { className:"key-list" }, ...parts.map(p => el("li", {}, el("i", { className:"key", color:p.color }), el("span", { text:p.label }), el("b", { text:share(p.metres) })))));
}
/* Elevation along the west to east line through the view centre, read from one Mapterhorn tile. */
const demTiles = new Map(); let profileKey = "";
async function renderProfile() {
  const c = state.map.getCenter(), t = tileAt([c.lng, c.lat], Math.max(5, Math.min(12, Math.floor(state.map.getZoom()) - 2))), key = [t.z, t.x, t.y].join("/"), px = v => Math.min(511, Math.floor(v * 512)), now = key + ":" + px(t.u) + ":" + px(t.v);
  if (now === profileKey) return; profileKey = now;
  try {
    if (!demTiles.has(key)) {
      if (demTiles.size > 8) demTiles.delete(demTiles.keys().next().value);
      demTiles.set(key, (async () => {
        const response = await fetch("https://tiles.mapterhorn.com/" + key + ".webp"); if (!response.ok) throw Error("HTTP " + response.status);
        const image = await createImageBitmap(await response.blob(), { colorSpaceConversion:"none", premultiplyAlpha:"none" }), canvas = document.createElement("canvas"); canvas.width = canvas.height = 512;
        const g = canvas.getContext("2d", { willReadFrequently:true }); g.drawImage(image, 0, 0, 512, 512); image.close(); return g;
      })());
    }
    const g = await demTiles.get(key); if (now !== profileKey) return;
    const d = g.getImageData(0, px(t.v), 512, 1).data, values = Array.from({ length:512 }, (_, i) => terrarium(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]));
    const lo = Math.min(...values), hi = Math.max(...values), here = values[px(t.u)];
    $("terrain-span").textContent = num(t.km) + " km";
    $("terrain-profile").replaceChildren(el("p", { className:"elevation" }, el("b", { text:num(here) + " m" }), "at view centre"), profile(values, t.u, `Elevation from ${num(lo)} to ${num(hi)} metres along ${num(t.km)} kilometres`, t.km), el("p", { className:"foot", text:`Lowest ${num(lo)} m, highest ${num(hi)} m. Terrain model, not a survey.` }));
  } catch (e) { demTiles.delete(key); profileKey = ""; $("terrain-span").textContent = ""; $("terrain-profile").replaceChildren(hint("Elevation unavailable for this view.")); console.warn("Terrain profile", e); }
}
function renderNearest(pt) {
  const rows = nearestSettlements(state.index, pt);
  $("nearest-list").replaceChildren(...(rows.length ? rows.map(({ f, metres, heading }) => featureRow(f, "#b5efff", (metres < 10000 ? (metres / 1000).toFixed(1) : num(metres / 1000)) + " km " + heading, true)) : [hint("Settlement inventory unavailable.")]));
}
function renderStatewide() {
  const s = stateStatistics(state.boundary, state.index.filter(f => typeOf(f) === "settlement")), value = (v, unit, digits = 0) => v == null ? "Unavailable" : v.toLocaleString("en-GB", { maximumFractionDigits:digits }) + unit;
  $("state-stats").replaceChildren(...[["Area", value(s.km2, " km²")], ["Boundary length", value(s.border, " km")], ["Per 1,000 km²", value(s.perThousand, " places", 1)], ["Typical spacing", value(s.spacing, " km", 1)]].flatMap(([k, v]) => [el("dt", { text:k }), el("dd", { text:v, "data-available":String(v !== "Unavailable") })]));
  if (!$("state-stats").nextElementSibling) $("state-stats").after(el("p", { className:"foot", text:"Spacing: median distance to the next mapped settlement." }));
  renderDensity();
}
function renderDensity() {
  const towns = state.index.filter(f => typeOf(f) === "settlement");
  if (!state.boundary || !towns.length) { $("density-map").replaceChildren(hint(state.inventoryDone ? "Needs the boundary and settlement files." : "Loading inventory")); return; }
  const cells = densityCells(towns), max = Math.max(...cells.map(c => c.count)), c = state.ready ? state.map.getCenter() : null;
  $("density-map").replaceChildren(densityMap(state.boundary.features.flatMap(f => polygonsOf(f.geometry).map(r => r[0])), cells, .15, c && [c.lng, c.lat], `Settlements per grid cell across Kwara, up to ${max} in one cell`), el("p", { className:"foot", text:`Up to ${max} per 16 km cell` }));
}
function updatePlace() {
  const c = state.map.getCenter(), pt = [c.lng, c.lat];
  const wide = state.map.getZoom() < 9.5, near = !wide ? nearestSettlement(state.index, pt) : null;
  $("place-context").textContent = !wide && state.boundary && !insideCollection(state.boundary, pt) ? "View centre is outside Kwara" : near ? "Nearest settlement: " + near.name : "Statewide view";
  renderNearest(pt); renderDensity(); if (box("#context-cards")) renderProfile();
}
function rebuildViewport() {
  if (!state.ready || !state.map.queryRenderedFeatures) return;
  try {
    const layers = baseSearchLayers(state.map), data = layers.length ? state.map.queryRenderedFeatures(undefined, { layers }) : [];
    const seen = new Set(); state.viewportIndex = [];
    for (const raw of data) {
      const f = normalizeBase(raw);
      if (!f.properties.name || !centerOf(f)) continue;
      const key = f.properties.kind + "|" + f.properties.name;
      if (seen.has(key)) continue; seen.add(key); state.viewportIndex.push(f);
      if (state.viewportIndex.length >= 1000) break;
    }
    updateStreetCounts(state.map); renderLists(); updatePlace(); searchScope();
    $("viewport-status").textContent = state.viewportIndex.length.toLocaleString("en-GB") + " names on screen, all searchable.";
    if ($("search").value.trim() && !$("search-panel").hidden) searchInventory();
  } catch (error) { console.warn("Visible map search unavailable", error); }
}
// "idle" can fire in bursts while tiles settle; one pass after the last is enough.
let viewportTimer = null;
function scheduleViewport() { clearTimeout(viewportTimer); viewportTimer = setTimeout(rebuildViewport, 120); }

/* ---------- Search ---------- */
const searchScope = () => {
  if ($("search").value.trim().length >= 2) return;
  $("search-scope").textContent = !state.index.length ? "Searching names on the visible map only." : state.ready ? "Settlements statewide, plus roads and amenities on the visible map." : "Searching imported settlements.";
};
function searchInventory() {
  const query = $("search").value, out = $("search-results"); out.replaceChildren();
  if (query.trim().length < 2) { searchScope(); return; }
  const matches = searchFeatures([...state.index, ...state.amenities, ...state.viewportIndex], query, { type:state.searchType });
  $("search-scope").textContent = matches.length ? matches.length + (matches.length === 25 ? "+" : "") + (matches.length === 1 ? " result" : " results") : "No matches in the settlement inventory or on the visible map. Pan or zoom to search another area.";
  for (const f of matches) {
    const p = f.properties, type = typeOf(f), color = type === "road" ? roadColorOf(p.class || p.highway) : type === "amenity" ? amenityColorOf(p) : "#b5efff";
    out.append(featureRow(f, color, p.place || p.subclass || p.class || p.kind || "", true));
  }
}
function openSearch(on) { $("search-panel").hidden = !on; $("search").setAttribute("aria-expanded", String(on)); if (on) searchInventory(); }
function setupSearch() {
  const box = document.querySelector(".search");
  $("search").addEventListener("input", () => openSearch(true)); $("search").addEventListener("focus", () => openSearch(true));
  document.addEventListener("pointerdown", e => { if (!box.contains(e.target)) openSearch(false); });
  box.addEventListener("focusout", e => { if (e.relatedTarget && !box.contains(e.relatedTarget)) openSearch(false); });
  document.querySelectorAll("[data-search-type]").forEach(b => b.onclick = () => {
    state.searchType = b.dataset.searchType;
    document.querySelectorAll("[data-search-type]").forEach(x => x.setAttribute("aria-pressed", String(x === b))); searchInventory();
  });
  box.addEventListener("keydown", e => {
    const rows = [...$("search-results").querySelectorAll("button")], at = rows.indexOf(document.activeElement);
    if (e.key === "ArrowDown" && rows.length) { e.preventDefault(); rows[Math.min(at + 1, rows.length - 1)].focus(); }
    else if (e.key === "ArrowUp" && at >= 0) { e.preventDefault(); (at ? rows[at - 1] : $("search")).focus(); }
    else if (e.key === "Enter" && e.target === $("search") && rows.length) { e.preventDefault(); rows[0].click(); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); $("search").focus(); openSearch(false); }
  });
}

/* ---------- Saved locations ---------- */
const store = () => { try { return window.localStorage; } catch (_) { return null; } };
function saveBookmarks(next, message) {
  if (!writeBookmarks(store(), next)) { $("bookmark-message").textContent = "This browser blocked local storage, so nothing was saved."; return false; }
  state.bookmarks = next; $("bookmark-message").textContent = message; renderBookmarks(); return true;
}
function addBookmark(name, camera) {
  if (state.bookmarks.length >= BOOKMARK_LIMIT) { $("bookmark-message").textContent = "The limit is " + BOOKMARK_LIMIT + " locations. Delete one first."; return false; }
  const m = state.map, c = m.getCenter();
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  return saveBookmarks([{ id, name:name.trim().slice(0, 60), center:[c.lng, c.lat], zoom:m.getZoom(), pitch:m.getPitch(), bearing:m.getBearing(), mode:state.view?.mode || "network", ...camera }, ...state.bookmarks], "Saved “" + name.trim().slice(0, 60) + "” in this browser.");
}
function renderBookmarks() {
  const label = { city:"City 3D", network:"Network", relief:"Relief", imagery:"Satellite", street:"Street detail" };
  $("bookmark-list").replaceChildren(...(state.bookmarks.length ? state.bookmarks.map(b => el("li", { className:"bookmark" },
    el("button", { type:"button", className:"row", disabled:!state.ready, onclick:() => { state.scene.setMode(b.mode); go({ center:b.center, zoom:b.zoom, pitch:b.pitch, bearing:b.bearing }); } }, el("b", { text:b.name }), el("small", { text:label[b.mode] + ", zoom " + b.zoom.toFixed(1) })),
    el("button", { type:"button", className:"close", text:"×", "aria-label":"Delete " + b.name, onclick:() => { if (saveBookmarks(state.bookmarks.filter(x => x.id !== b.id), "Deleted “" + b.name + "”.")) $("bookmark-name").focus(); } }))) : [el("li", {}, hint("No saved locations yet. Move the map, name the view and save it."))]));
}

/* ---------- Imported inventory ---------- */
async function readJSON(name) {
  const response = await fetch("./data/" + name, { cache:"no-cache" });
  if (!response.ok) throw Error(name + " HTTP " + response.status);
  return response.json();
}
async function loadInventory() {
  const loaded = {}; state.index = []; state.boundary = null; state.manifest = null; state.inventoryDone = false; state.available.clear(); state.invalid.clear();
  $("boundary-credit").hidden = true;
  const base = "Map tiles: OpenFreeMap, OpenMapTiles, OpenStreetMap contributors";
  let entries = {};
  try {
    const manifest = await readJSON("manifest.json");
    if (manifest.region !== "NG-KW" || ![1, 2].includes(manifest.schema) || manifest.schema === 1 && manifest.source !== "OpenStreetMap") throw Error("Unrecognized inventory manifest");
    // A legacy manifest remains all-or-nothing. A staged manifest admits verified independent layers.
    entries = manifest.schema === 1 ? Object.fromEntries(KEYS.map(k => [k, { file:k + ".geojson", count:manifest.counts?.[k], source:"OpenStreetMap", license:"ODbL 1.0", timestamp:manifest.osm_timestamp }])) : manifest.layers || {};
    for (const key of KEYS) {
      const item = entries[key]; if (!item) continue;
      try {
        if (!["OpenStreetMap", "geoBoundaries gbOpen"].includes(item.source) || !item.license || !/^([a-z]+)(-[0-9a-f]{16})?\.geojson$/.test(item.file) || !item.file.startsWith(key)) throw Error("Invalid layer metadata");
        const file = await readJSON(item.file);
        if (file.type !== "FeatureCollection" || !Array.isArray(file.features) || file.features.length !== item.count) throw Error("Count mismatch");
        loaded[key] = file;
      } catch (e) { state.invalid.add(key); if (manifest.schema === 1) throw e; console.warn("Skipped invalid layer", key, e); }
    }
    state.manifest = manifest; state.boundary = loaded.boundary || null;
    for (const [k, fc] of Object.entries(loaded)) { state.available.add(k); if (k !== "boundary") state.index.push(...fc.features); }
  } catch (e) { for (const k of Object.keys(loaded)) delete loaded[k]; console.warn("Inventory unavailable", e); }
  const imported = Object.keys(loaded); state.importedKeys = imported; state.inventoryDone = true;
  for (const k of KEYS) if (k !== "boundary") metric("count-" + k, loaded[k] ? loaded[k].features.length : null);
  $("inventory-status").textContent = imported.length + " of " + KEYS.length;
  $("inventory-detail").textContent = imported.length ? imported.map(k => SOURCES[k].label).join(", ") : "None imported, map tiles only";
  $("inventory-pips").replaceChildren(...KEYS.map(k => el("b", { className:loaded[k] ? "on" : "" })));
  $("provenance").replaceChildren(...[base, "Terrain and Sentinel-2 imagery: Mapterhorn, Copernicus", ...imported.map(k => { const e = entries[k]; return SOURCES[k].label + ": " + [e.source, e.attribution, e.license, e.timestamp && "data " + String(e.timestamp).slice(0, 10)].filter(Boolean).join(", "); })].map(text => el("li", { text })));
  $("boundary-credit").hidden = !loaded.boundary || entries.boundary.source !== "geoBoundaries gbOpen";
  $("search").disabled = !state.index.length && !state.ready;
  renderSettlements(); renderStatewide(); renderAvailability(); searchScope(); rebuildViewport();
  return loaded;
}
function showScene(v) {
  state.view = v;
  document.querySelectorAll("[data-mode]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.mode === v.mode)));
  $("mode-note").textContent = MODE_NOTES[v.mode] + (v.mode === "imagery" && !v.terrain ? " · flat terrain" : "");
  $("building-volumes").checked = v.buildings; $("building-volumes").disabled = !v.buildingAvailable;
  renderLayerControls(); renderLegend(); renderAvailability(); updateCamera(); scheduleViewport(); showCallouts(); state.detail?.update();
}

/* ---------- Start ---------- */
function setupWorkspace() {
  document.querySelectorAll("[data-section]").forEach(b => b.onclick = () => state.section === b.dataset.section && $("stage").dataset.left === "true" ? panel("left", false) : showSection(b.dataset.section));
  document.querySelector(".rail").addEventListener("keydown", e => {
    const step = { ArrowDown:1, ArrowRight:1, ArrowUp:-1, ArrowLeft:-1 }[e.key]; if (!step) return;
    const items = [...e.currentTarget.querySelectorAll("button")].filter(b => b.offsetParent !== null || !b.classList.contains("rail-toggle"));
    e.preventDefault(); items[(items.indexOf(document.activeElement) + step + items.length) % items.length].focus();
  });
  $("layers-panel").onclick = () => panel("left", $("stage").dataset.left !== "true");
  $("inspect-panel").onclick = () => panel("right", $("stage").dataset.right !== "true");
  $("close-left").onclick = closeLeft; $("close-right").onclick = () => { exitFocus(); panel("right", false); $("inspect-panel").focus(); };
  $("fullscreen").onclick = () => mapOnly(true); $("exit-map-only").onclick = () => mapOnly(false);
  $("strip-toggle").onclick = () => strip($("stage").dataset.strip !== "true");
  $("legend-toggle").onclick = () => { const on = $("legend-items").hidden; $("legend-items").hidden = !on; $("legend-toggle").setAttribute("aria-expanded", String(on)); };
  if (document.documentElement.requestFullscreen && document.fullscreenEnabled !== false) {
    $("browser-fullscreen").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => problem("This browser refused full screen.", true));
    document.addEventListener("fullscreenchange", () => $("browser-fullscreen").setAttribute("aria-pressed", String(Boolean(document.fullscreenElement))));
  } else $("browser-fullscreen").hidden = true;
  document.addEventListener("keydown", e => {
    if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest?.("input,textarea,select") && !$("search").disabled) { e.preventDefault(); if (document.body.dataset.maponly === "true") mapOnly(false); $("search").focus(); }
    else if (e.key === "Escape" && document.body.dataset.maponly === "true") mapOnly(false);
    else if (e.key === "Escape") exitFocus();
  });
  groupFilters("road-groups", ROAD_GROUPS, state.roadGroups, () => { state.scene?.setRoadGroups(state.roadGroups); scheduleViewport(); });
  groupFilters("amenity-groups", AMENITY_GROUPS, state.amenityGroups, () => { state.scene?.setAmenityGroups(state.amenityGroups); scheduleViewport(); });
  $("road-filter").addEventListener("input", renderLists);
  $("building-volumes").onchange = e => state.scene?.setBuildings(e.target.checked);
  $("varied-heights").onchange = e => { state.variedHeights = e.target.checked; state.scene?.setVariedHeights(e.target.checked); };
  $("height-basis").onchange = e => { state.detail?.setByBasis(e.target.checked); renderLegend(); };
  $("buildings-here").onclick = $("amenities-here").onclick = () => setView("street"); $("buildings-dense").onclick = () => $("blocks").click();
  $("bookmark-form").onsubmit = e => { e.preventDefault(); const name = $("bookmark-name").value; if (state.ready && name.trim() && addBookmark(name)) $("bookmark-name").value = ""; };
  $("focus").onclick = () => { const pt = state.selected && centerOf(state.selected); if (pt) go({ center:pt, zoom:Math.max(state.map.getZoom(), 14.5), pitch:50 }); };
  $("save-selection").onclick = () => { const pt = centerOf(state.selected); addBookmark(featureName(state.selected), { center:pt, zoom:Math.max(state.map.getZoom(), 14) }); showSection("saved"); };
  $("clear-selection").onclick = clearSelection;
  installTips(); setupSearch(); clearSelection(); renderLegend(); renderAvailability();
  state.bookmarks = readBookmarks(store()); renderBookmarks();
  if (phone()) panel("left", false);
  if (phone() || window.innerHeight < 640) strip(false);
  if (window.innerWidth < 1700) $("legend-toggle").click(); // the road chart already names the road colours
  const clock = () => $("local-clock").textContent = new Intl.DateTimeFormat("en-GB", { timeZone:"Africa/Lagos", hour:"2-digit", minute:"2-digit", hourCycle:"h23" }).format(new Date()) + " WAT";
  clock(); setInterval(clock, 15000);
}
function setup() {
  setupWorkspace();
  const mapButtons = document.querySelectorAll(".map-tools button,.camera-stack button,.stack button");
  mapButtons.forEach(b => b.disabled = true);
  const inventory = loadInventory(); // local files: independent of the renderer and of the tile provider
  const fail = message => { state.tiles = "error"; renderAvailability(); problem(message); $("street-zoom").textContent = "Map not loaded"; for (const id of ["street-road-count", "street-building-count", "street-poi-count"]) metric(id, null, "Needs the map"); for (const id of ["footprint-chart", "road-mix", "terrain-profile"]) $(id).replaceChildren(hint("Needs the map, which did not load.")); for (const id of ["building-summary", "detail-coverage", "road-list", "amenity-list", "layer-controls"]) $(id).replaceChildren(hint("Needs the map, which did not load.")); };
  if (!window.maplibregl) { fail("The map renderer could not load. Check the internet connection. The imported settlement list still works."); return; }
  try {
    // Pixel ratio is capped: above 1.5 an integrated GPU pays for detail nobody sees.
    const map = new maplibregl.Map({ container:"map", style:"https://tiles.openfreemap.org/styles/dark", center:[4.73, 8.82], zoom:7.3, pitch:40, bearing:-15, maxPitch:65, minZoom:5, maxZoom:19, renderWorldCopies:false, pixelRatio:Math.min(window.devicePixelRatio || 1, 1.5), canvasContextAttributes:{ antialias:false, powerPreference:"low-power" }, attributionControl:{ compact:true } });
    state.map = map; map.addControl(new maplibregl.NavigationControl({ visualizePitch:true }), "top-right"); map.addControl(new maplibregl.ScaleControl({ unit:"metric" }), "bottom-right");
    document.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => setView(b.dataset.mode));
    map.on("error", e => {
      console.warn("Map error", e.error);
      if (state.scene?.handleError(e.sourceId)) return;
      if (e.sourceId) { state.tiles = "warn"; renderAvailability(); } // a tile failed, not a font or an icon
    });
    map.on("load", async () => {
      $("map-error").hidden = true;
      state.scene = new AtlasScene(map, { onChange:showScene, onWarning:message => problem(message, true) }); state.scene.initialize();
      installInventoryLayers(map, await inventory);
      state.ready = true; if (state.tiles !== "warn") state.tiles = "ok";
      state.scene.setRoadGroups(state.roadGroups); state.scene.setAmenityGroups(state.amenityGroups); state.scene.setVariedHeights(state.variedHeights); filterPlaces();
      // Open on the city: imagery, mapped roads and footprints. "Kwara" returns to the whole state.
      state.scene.setMode("city"); map.jumpTo({ ...CITY, padding:padding() }); placeCallouts(map); rebuildViewport(); renderBookmarks();
      state.detail = new BuildingDetail(map, state.scene, { onChange:() => { renderPilots(); renderAvailability(); renderLegend(); if (state.selected) showSelection(state.selected); }, onWarning:message => problem(message, true) }); state.detail.start();
      $("search").disabled = false; $("bookmark-save").disabled = false;
      mapButtons.forEach(b => b.disabled = false);
    });
    map.on("movestart", () => { if (state.tiles === "warn") { state.tiles = "ok"; renderAvailability(); } }); // a new view gets a fresh verdict
    map.on("idle", () => { scheduleViewport(); updateCamera(); });
    // Tiles still arriving: say so now. Otherwise "idle" follows at once and does the single full pass.
    map.on("moveend", () => { if (!map.areTilesLoaded()) scheduleViewport(); showCallouts(); state.detail?.update(); }); map.on("move", updateCamera); map.on("dragstart", stopOrbit); map.on("rotatestart", e => { if (e.originalEvent) stopOrbit(); });
    map.on("mousedown", stopOrbit); map.on("touchstart", stopOrbit); map.on("wheel", stopOrbit);
    map.getCanvas().addEventListener("keydown", e => {
      if (e.key !== "Enter" || !state.ready) return;
      const c = map.getCenter(); if (!inspectAt(map.project(c), c)) problem("Nothing mapped at the centre of the view.", true);
    });
    $("reset").onclick = () => { if (state.ready && isStreet()) state.scene.setMode("relief"); fitBoundary(); };
    $("flat").onclick = () => { stopOrbit(); exitFocus(); map.easeTo({ pitch:0, bearing:0, duration:reduceMotion() ? 0 : 450 }); };
    $("tilt").onclick = () => { if (!state.ready) return; stopOrbit(); exitFocus(); state.scene.setBuildings(true); map.easeTo({ pitch:57, bearing:-22, duration:reduceMotion() ? 0 : 600 }); };
    $("orbit").onclick = toggleOrbit;
    for (const [id, camera] of Object.entries(PRESETS)) $(id).onclick = () => { if (!state.ready) return; state.scene.setMode(state.view?.mode === "city" ? "city" : "street"); go(camera); };
    document.addEventListener("visibilitychange", () => { if (document.hidden) { stopOrbit(); map.stop(); } });
    window.setTimeout(() => { if (!state.ready) fail("The map did not start. Check the internet connection and WebGL support."); }, 16000);
  } catch (error) { fail("This browser could not start the map renderer (WebGL)."); console.error(error); }
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setup); else setup();
export {state,setup,loadInventory,searchInventory,selectFeature,fitBoundary,toggleOrbit,stopOrbit};
