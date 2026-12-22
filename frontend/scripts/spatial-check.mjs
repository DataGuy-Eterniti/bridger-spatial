// Production-preview browser check. Uses installed Edge; downloads no browser.
// Auth discovery is stubbed as signed-out; the spatial replay itself is local.
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PerspectiveCamera, Vector3 } from "three";
const base = process.env.BRIDGER_URL ?? "http://127.0.0.1:4173";
const out = new URL("../../results/spatial/", import.meta.url);
mkdirSync(out, { recursive: true });
const check = (value, message) => { if (!value) throw new Error(message); };
const browser = await chromium.launch({ channel: "msedge", headless: true });
const results = [];
try {
  for (const width of [1280, 375]) for (const theme of ["dark", "light"]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 } });
    await context.addInitScript(t => localStorage.setItem("bridger.theme", t), theme);
    const page = await context.newPage();
    const errors = [], writes = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("request", req => { if (req.method() !== "GET") writes.push(req.url()); });
    await page.route("**/api/**", route => route.fulfill({ status: route.request().url().endsWith("/me") ? 401 : 200,
      contentType: "application/json", body: JSON.stringify({ accounts: [], demo_login: false }) }));
    await page.goto(`${base}/spatial`);
    const canvas = page.locator(".spatial-scene canvas");
    await canvas.waitFor();
    await page.getByRole("heading", { name: "Kwara, connected." }).waitFor();
    await page.waitForTimeout(300);
    check(await canvas.evaluate(c => Boolean(c.getContext("webgl2"))), "WebGL2 not available");
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "Horizontal overflow");
    const before = await canvas.screenshot();
    await canvas.focus(); await page.keyboard.press("ArrowRight");
    const after = await canvas.screenshot();
    check(!before.equals(after), "Keyboard orbit did not change the rendered scene");
    await page.getByRole("button", { name: "Reset camera", exact: true }).click();
    const bounds = await canvas.boundingBox();
    const camera = new PerspectiveCamera(42, bounds.width / bounds.height, .1, 100);
    camera.position.set(10, 13, 15); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
    const point = new Vector3(3.3, .65, -.7).project(camera);
    await page.mouse.click(bounds.x + (point.x + 1) * bounds.width / 2, bounds.y + (1 - point.y) * bounds.height / 2);
    await page.getByRole("complementary").getByRole("heading", { name: "FRSC", exact: true }).waitFor();
    // Mouse drag and wheel both affect the actual rendered scene.
    const preDrag = await canvas.screenshot();
    await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
    await page.mouse.down(); await page.mouse.move(bounds.x + bounds.width / 2 + 45, bounds.y + bounds.height / 2 + 20, { steps: 5 }); await page.mouse.up();
    check(!preDrag.equals(await canvas.screenshot()), "Mouse orbit did not change scene");
    const preZoom = await canvas.screenshot(); await page.mouse.wheel(0, -120); await page.waitForTimeout(100);
    check(!preZoom.equals(await canvas.screenshot()), "Mouse zoom did not change scene");
    await page.getByRole("button", { name: "Reset camera", exact: true }).click();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await page.waitForFunction(() => Number(document.querySelector("progress").value) >= 1);
    const packetA = await canvas.screenshot(); await page.waitForTimeout(200);
    check(!packetA.equals(await canvas.screenshot()), "Exchange animation is static");
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await page.getByLabel("Scenario", { exact: true }).selectOption("S05");
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next step", exact: true }).click();
    await page.getByRole("button", { name: /FRSC/ }).click();
    check((await page.getByRole("complementary").innerText()).includes("unavailable"), "Outage not exposed");
    await page.getByLabel("Scenario", { exact: true }).selectOption("S02");
    while (await page.getByRole("button", { name: "Next step", exact: true }).isEnabled()) await page.getByRole("button", { name: "Next step", exact: true }).click();
    await page.getByRole("button", { name: /FRSC/ }).click();
    check((await page.getByRole("complementary").innerText()).includes("VERIFIED"), "Payment not updated");
    await page.screenshot({ path: fileURLToPath(new URL(`${theme}-${width}.png`, out)), fullPage: true });
    await page.getByRole("link", { name: /Open full scenario/ }).click();
    await page.getByRole("heading", { name: "Nine cases, one agent" }).waitFor();
    check(await page.locator(".spatial-scene canvas").count() === 0, "Canvas leaked on navigation");
    await page.goBack(); await page.locator(".spatial-scene canvas").waitFor();
    check(await page.locator(".spatial-scene canvas").count() === 1, "Scene remount failed");
    check(!errors.length, errors.join("\n")); check(!writes.length, "Unexpected record write");
    results.push({ width, theme, result: "pass", checks: ["WebGL2", "keyboard orbit", "mouse orbit/zoom", "tower selection", "animated exchange", "outage", "payment sync", "navigation cleanup", "no writes", "no overflow"] });
    await context.close();
  }
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.route("**/api/**", r => r.fulfill({ status: 401, body: "{}" }));
  await page.goto(`${base}/spatial`);
  await page.getByText(/Reduced motion: packet animation/).waitFor();
  await page.locator(".spatial-scene canvas").waitFor();
  await page.locator(".spatial-scene canvas").evaluate(c => c.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
  await page.getByRole("heading", { name: "3D rendering unavailable" }).waitFor();
  await page.getByRole("button", { name: "Next step", exact: true }).click();
  check(await page.getByRole("progressbar").getAttribute("value") === "1", "Fallback replay failed");
  results.push({ result: "pass", checks: ["reduced motion", "actual context loss fallback"] });
  await context.close();
  writeFileSync(new URL("browser-check.json", out), JSON.stringify({ checkedAt: new Date().toISOString(), browser: browser.version(), auth: "stubbed signed-out", results }, null, 2) + "\n");
  console.log(JSON.stringify(results, null, 2));
} finally { await browser.close(); }
