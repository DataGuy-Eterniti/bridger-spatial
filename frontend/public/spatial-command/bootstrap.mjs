// MapLibre v6 is ES-module only; an explicit dynamic import lets the local UI show an honest fallback.
try {
  window.maplibregl = await import("https://unpkg.com/maplibre-gl@6.23.0/dist/maplibre-gl.mjs");
} catch (error) {
  console.warn("MapLibre module unavailable", error);
}
await import("./app.js");
