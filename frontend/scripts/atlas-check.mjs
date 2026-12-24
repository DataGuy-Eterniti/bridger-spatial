// Browser check of the standalone Atlas page (public/spatial-command) with the real tile services.
// Needs Edge and a running dev or production server: BRIDGER_URL, default http://127.0.0.1:5194.
// Writes screenshots and browser-check.json to results/atlas_ui/. Pages run sequentially to reduce GPU pressure:
// four WebGL maps at once can crash the browser on integrated graphics. Pass group names
// (desktop styles phone tablet offline) to run only those.
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const url = (process.env.BRIDGER_URL ?? "http://127.0.0.1:5194") + "/spatial-command/index.html";
const out = fileURLToPath(new URL("../../results/atlas_ui/", import.meta.url));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "msedge", headless: true });
const results = [], began = Date.now();

async function open(name, viewport, { offline = false, ...options } = {}) {
  const context = await browser.newContext({ viewport, reducedMotion: "reduce", ...options });
  const page = await context.newPage(), errors = [], passed = [];
  page.on("pageerror", e => errors.push(e.message));
  if (offline) await page.route(/openfreemap|mapterhorn/, r => r.abort());
  await page.goto(url);
  if (!offline) {
    await page.waitForFunction(() => document.querySelector("#layer-controls input"), null, { timeout: 45000 });
    await page.evaluate(async () => { window.A = (await import("./app.js")).state; });
  }
  const t = {
    page, check(value, label) { if (!value) throw Error(name + ": " + label); passed.push(label); if (process.env.ATLAS_VERBOSE) console.log(((Date.now() - began) / 1000).toFixed(1), name, label); },
    async settle() {
      await page.waitForTimeout(250);
      await page.waitForFunction(() => A.map.loaded() && A.map.areTilesLoaded() && !A.map.isMoving(), null, { timeout: 30000 });
      await page.waitForFunction(() => !document.querySelector("[data-pending]"), null, { timeout: 15000 });
      await page.waitForTimeout(250);
    },
    shot: file => page.screenshot({ path: out + file + ".png" }), text: sel => page.locator(sel).innerText(),
    async done() { t.check(!errors.length, "no page errors " + errors.join("; ")); results.push({ name, viewport, passed }); await context.close(); },
  };
  return t;
}
// Visible chrome must stay on screen and must not cover other chrome.
const layout = page => page.evaluate(() => {
  const box = s => { const e = document.querySelector(s), r = e?.getBoundingClientRect(); return r?.width && r.height && getComputedStyle(e).visibility !== "hidden" ? [s, r] : null; };
  const list = [".rail", "#inventory-panel", "#inspection-panel", ".mode-group", ".camera-group", ".maplibregl-ctrl-top-right .maplibregl-ctrl-group", ".camera-stack", ".context-cards", ".strip", "#map-legend"].map(box).filter(Boolean), bad = [];
  if (document.documentElement.scrollWidth > innerWidth) bad.push("horizontal overflow");
  list.forEach(([a, r], i) => {
    if (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1) bad.push(a + " off screen");
    for (const [b, q] of list.slice(i + 1)) if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 1 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 1) bad.push(a + " covers " + b);
  });
  return bad;
});

async function desktop() {
  const t = await open("desktop 1440", { width: 1440, height: 900 }), { page, check } = t;
  await t.settle();
  check(await t.text("#count-towns") === "334", "statewide settlement count");
  check(await page.evaluate(() => A.scene.mode === "city" && A.map.queryRenderedFeatures({ layers: ["atlas-building-volume"] }).length > 0 && A.map.getLayoutProperty("atlas-satellite", "visibility") === "visible"), "opens on the 3D city over imagery");
  check(await page.locator("#road-mix circle[data-tip]").count() > 1 && await page.locator("#footprint-chart .bar").count() > 1 && await page.locator("#density-map .cell").count() > 50, "road, footprint and density charts drawn");
  await page.locator("#terrain-profile .line").waitFor({ timeout: 15000 }); check(true, "terrain profile drawn from the elevation tile");
  await page.locator("#footprint-chart .bar").first().hover(); check(/m²/.test(await t.text(".chart-tip")), "chart marks show a tooltip");
  const clipped = await page.evaluate(() => [...document.querySelectorAll(".strip .card")].filter(c => c.scrollHeight > c.clientHeight + 1 || c.scrollWidth > c.clientWidth + 1).map(c => c.querySelector("h2").textContent));
  check(!clipped.length, "no card is clipped " + clipped.join(", "));
  await t.shot("00-city"); await page.click("#reset"); await t.settle();
  check(await t.text("#count-roads") === "Unavailable" && await t.text("#street-building-count") === "Unavailable", "missing data reads Unavailable");
  check(await page.evaluate(() => A.map.queryRenderedFeatures({ layers: ["kwara-border"] }).length > 0 && !!A.map.getTerrain()), "boundary and terrain rendered");
  await t.shot("01-overview");
  const audit = await page.evaluate(() => {
    const ids = [...document.querySelectorAll("[id]")].map(e => e.id);
    return { twice: ids.filter((id, i) => ids.indexOf(id) !== i), unnamed: [...document.querySelectorAll("button,a[href],input")].filter(e => !(e.getAttribute("aria-label") || e.innerText?.trim() || e.textContent.trim() || e.labels?.length || e.title || e.querySelector("img[alt]"))).map(e => e.outerHTML.slice(0, 90)) };
  });
  check(!audit.twice.length && !audit.unnamed.length, "unique ids and named controls " + JSON.stringify(audit).slice(0, 200));
  // Keyboard: search, choose, inspect.
  await page.keyboard.press("/"); await page.keyboard.type("offa"); await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter"); await t.settle();
  check(/offa/i.test(await t.text("#feature-name")), "keyboard search selects a settlement");
  check(await page.evaluate(() => { const c = A.map.getCenter(); return Math.abs(c.lat - 8.15) < .1 && Math.abs(c.lng - 4.72) < .1; }), "search result flies the camera");
  await page.click("#clear-selection"); await page.click("#close-right");
  await page.locator('[data-section="overview"]').focus(); await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter");
  check(await page.locator('[data-panel="roads"]').isVisible(), "keyboard navigation opens Road network");
  // Street view, filters and per-building selection.
  await page.click('[data-mode="street"]'); await page.click("#market"); await t.settle();
  const count = async id => Number((await t.text(id)).replace(/,/g, ""));
  const roads = await count("#street-road-count"), buildings = await count("#street-building-count");
  check(roads > 0 && buildings > 50, `street fragments counted (${roads} roads, ${buildings} buildings)`);
  check(await page.locator("#road-list .row").count() > 0, "named roads listed");
  await t.shot("02-roads");
  await page.getByRole("checkbox", { name: "Local, service and paths" }).uncheck(); await t.settle();
  check(await count("#street-road-count") < roads, "road class filter changes map and count");
  await page.getByRole("checkbox", { name: "Local, service and paths" }).check(); await t.settle();
  await page.click('[data-section="buildings"]');
  // One query for the outlines, then test a few on-screen centres for a clear click target.
  const at = await page.evaluate(() => {
    const outlines = A.map.queryRenderedFeatures({ layers: ["atlas-street-footprints"] }).flatMap(f => f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [f.geometry.coordinates]);
    const centres = outlines.map(([ring]) => A.map.project([0, 1].map(k => ring.reduce((n, q) => n + q[k] / ring.length, 0)))).filter(q => q.x > 600 && q.x < 1050 && q.y > 420 && q.y < 590);
    for (const { x, y } of centres.slice(0, 25)) { const f = A.map.queryRenderedFeatures([[x - 5, y - 5], [x + 5, y + 5]]); if (f.some(g => g.sourceLayer === "building") && !f.some(g => /^(transportation|poi|place)/.test(g.sourceLayer) || g.layer.id === "settlement-point")) return [x, y]; }
  });
  check(at, "a building is clear to click");
  const stage = await page.locator("#map").boundingBox();
  await page.mouse.click(stage.x + at[0], stage.y + at[1]); await t.settle();
  check(await t.text("#feature-name") === "Mapped building" && await page.evaluate(() => A.selected.geometry.type) === "Polygon", "click selects one building outline");
  const facts = await t.text("#feature-detail");
  check(/satellite estimate|Unavailable/.test(facts) && /Roof\s+Not recorded/.test(facts), "height names its source and a missing roof is stated");
  const both = await layout(page); check(!both.length, "layout with both panels " + both.join(", "));
  await t.shot("03-building-inspector");
  await page.click("#focus-building"); await t.settle();
  check(await page.evaluate(() => A.focus && A.map.getZoom() > 17 && A.orbitTimer === null), "focus frames the building and respects reduced motion");
  await page.locator(".preview-canvas").focus(); const turn = await page.getAttribute(".preview-canvas", "aria-valuenow"); await page.keyboard.press("ArrowRight");
  check(await page.getAttribute(".preview-canvas", "aria-valuenow") !== turn, "preview turns from the keyboard");
  await t.shot("11-building-focus"); await page.keyboard.press("Escape"); check(await page.evaluate(() => !A.focus), "Escape leaves focus"); await page.click("#market"); await t.settle();
  await page.click("#close-right"); await page.click('[data-section="amenities"]');
  const pois = await count("#street-poi-count"); check(pois > 0 && await page.locator("#amenity-list .row").count() === pois, "amenity list matches its count");
  await t.shot("04-public-infrastructure");
  // Saved location survives a camera move.
  await page.click('[data-section="saved"]'); await page.fill("#bookmark-name", "Old Yidi Road"); await page.click("#bookmark-save");
  await page.click("#reset"); await t.settle(); await page.click("#bookmark-list .row"); await t.settle();
  check(await page.evaluate(() => Math.abs(A.map.getZoom() - 17.35) < .05 && A.scene.mode === "street"), "saved location restores camera and style");
  await t.shot("05-saved-locations");
  await page.click("#fullscreen");
  check(!await page.locator(".rail").isVisible() && !await page.locator(".top").isVisible() && await page.locator("#exit-map-only").isVisible(), "map-only hides the workspace");
  await t.settle(); await t.shot("06-map-only");
  await page.keyboard.press("Escape"); check(await page.locator(".rail").isVisible(), "Escape leaves map-only");
  await t.done();
}
async function styles() {
  const t = await open("laptop 1280", { width: 1280, height: 720 }), { page, check } = t;
  await t.settle(); const bad = await layout(page); check(!bad.length, "layout " + bad.join(", "));
  check(await page.evaluate(() => !performance.getEntriesByType("resource").some(r => /buildings-(ago|uni)/.test(r.name))), "no building detail is fetched before zooming in");
  await page.click("#reset"); await page.click('[data-mode="imagery"]'); await t.settle();
  check(await page.evaluate(() => A.scene.mode === "imagery" && A.map.queryRenderedFeatures !== undefined && !A.view.failed.size), "satellite style active");
  await page.click('[data-section="layers"]'); await t.shot("07-satellite-layers");
  await page.click('[data-mode="network"]'); await page.locator("#layer-controls").getByLabel("Kwara boundary").uncheck({ force: true }); await t.settle();
  check(await page.evaluate(() => !A.map.queryRenderedFeatures({ layers: ["kwara-border"] }).length), "layer toggle hides the boundary");
  for (const id of ["ilorin", "blocks", "tanke", "unilorin"]) { await page.click("#" + id); await t.settle(); check(await page.evaluate(() => A.map.queryRenderedFeatures({ layers: ["atlas-street-roads"] }).length > 0), id + " preset renders streets"); }
  await page.waitForFunction(() => A.detail.active === "unilorin" && A.map.queryRenderedFeatures({ layers: ["atlas-detail-volume"] }).length > 0, null, { timeout: 15000 }); check(true, "UNILORIN detail replaces the default volumes");
  await page.click('[data-section="buildings"]'); await page.check("#height-basis"); await t.settle(); await t.shot("12-height-sources"); await page.uncheck("#height-basis");
  await page.click("#tanke"); await t.settle(); check(await page.evaluate(() => A.detail.active === null && A.map.getPaintProperty("atlas-building-volume", "fill-extrusion-height") !== 0), "outside the pilots the basic volumes return");
  await page.click('[data-section="workflow"]'); check(/SIMULATED/.test(await t.text('[data-panel="workflow"]')), "workflow labelled simulated");
  await page.click('[data-panel="workflow"] a'); await page.getByText("SYNTHETIC REPLAY", { exact: true }).waitFor({ timeout: 15000 }); check(true, "workflow link opens the replay");
  await t.done();
}
async function small(name, width, height) {
  const t = await open(name, { width, height }, { hasTouch: true }), { page, check } = t;
  await t.settle(); let bad = await layout(page); check(!bad.length, "layout " + bad.join(", "));
  await page.click("#ilorin"); await t.settle(); await t.shot("08-" + name.replace(" ", "-"));
  await page.click('[data-section="amenities"]'); bad = await layout(page); check(!bad.length, "layout with a panel " + bad.join(", "));
  await page.fill("#search", "offa"); await page.locator("#search-results button").first().click(); await t.settle();
  check(await page.locator("#inspection-panel").isVisible(), "search opens the inspector");
  bad = await layout(page); check(!bad.length, "layout with the inspector " + bad.join(", "));
  await t.shot("09-" + name.replace(" ", "-") + "-inspector"); await t.done();
}
async function offline() {
  const t = await open("tiles blocked", { width: 1280, height: 720 }, { offline: true }), { page, check } = t;
  await page.waitForFunction(() => /unavailable/.test(document.querySelector("#map-status-text").textContent), null, { timeout: 25000 });
  check(await page.locator("#map-error").isVisible(), "map failure explained");
  check(await t.text("#count-towns") === "334", "imported inventory still loads");
  check(await t.text("#street-road-count") === "Unavailable", "view counts read Unavailable without tiles");
  await page.fill("#search", "ilorin"); check(await page.locator("#search-results button").count() > 0, "settlement search still works");
  await page.locator("#search-results button").first().click(); check(await page.locator("#inspection-panel").isVisible(), "inspector still works");
  check(await page.locator("#focus").isDisabled(), "camera actions disabled without a map");
  await t.shot("10-tiles-unavailable"); await t.done();
}
try {
  const groups = { desktop, styles, offline, phone: () => small("phone 375", 375, 780), tablet: () => small("tablet 820", 820, 1100) };
  const only = process.argv.slice(2), queue = Object.entries(groups).filter(([k]) => !only.length || only.includes(k)), failed = [];
  const deadlineMs = Number(process.env.ATLAS_CHECK_TIMEOUT_MS || 180000);
  if (!Number.isFinite(deadlineMs) || deadlineMs < 75000) {
    throw Error("Invalid ATLAS_CHECK_TIMEOUT_MS");
  }
  const worker = async () => {
    for (let job; (job = queue.shift());) {
      let timer; const started = Date.now();
      try { await Promise.race([job[1](), new Promise((_, no) => { timer = setTimeout(() => { const skipped = queue.splice(0).map(([name]) => name); no(Error(job[0] + ": exceeded " + deadlineMs / 1000 + " s; remaining groups skipped: " + skipped.join(", "))); }, deadlineMs); })]); }
      catch (e) { failed.push(e.message); }
      clearTimeout(timer); console.log(job[0], ((Date.now() - started) / 1000).toFixed(0) + " s");
    }
  };
  await worker();
  if (!only.length) writeFileSync(out + "browser-check.json", JSON.stringify({ checkedAt: new Date().toISOString(), browser: browser.version(), failed, results }, null, 2) + "\n");
  for (const r of results) console.log("PASS", r.name, r.passed.length, "checks");
  for (const f of failed) console.log("FAIL", f);
  process.exitCode = failed.length ? 1 : 0;
} finally { await Promise.race([browser.close(), new Promise(r => setTimeout(r, 5000))]); process.exit(); }
