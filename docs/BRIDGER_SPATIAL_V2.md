# BRIDGER Spatial v2 — Kwara command map and recovery

## Purpose
Standalone, lightweight geographic command map integrated into the existing /spatial route without replacing agency workflow logic. It uses actual OpenStreetMap-based vector tiles and an optional one-time, reproducible Kwara inventory. It does not claim live traffic, surveyed structures, full junction coverage, or native PICO compatibility.

## Installation (Windows PowerShell 5.1)
Close other coding agents first. Extract the ZIP to a new directory under your home folder. Inspect Install-BridgerSpatial.ps1. Run it from the extracted package:

    & .\Install-BridgerSpatial.ps1 -Project "$HOME\bridger-spatial"

No dependency installation, network import or Git actions happen during installation. A timestamped backup is placed under your home folder; the original Spatial page is preserved as SpatialWorkflow.tsx. Existing nonempty tests are not replaced. The untracked 186 MB building file is untouched; the new map never loads it. Vite may still copy it to dist because it remains in public/geo. Avoid staging or publishing that file; move it outside public only once you've checked whether the preserved workflow references it.

## Validate locally
From project root, run:

    .\.venv\Scripts\python.exe .\scripts\test_fetch_kwara_v2.py

Then, for one intentional OSM import:

    .\.venv\Scripts\python.exe .\scripts\fetch_kwara_v2.py

The script requests only the NG-KW administrative boundary, selected major-road classes, conventional and mini roundabout features, traffic signal nodes and settlement nodes. It rejects incomplete boundary geometry or unexpectedly empty inventories, limits the response to 40 MiB, and writes provenance and hashes to frontend/public/spatial-command/data/manifest.json. A network timeout, insufficient OSM coverage or provider failure is possible. Do not repeatedly retry bulk requests; the base map remains usable without the supplemental inventory. Use --force only for an intentional later refresh. Cached snapshot counts are not a physical infrastructure census. OSM roundabout ways can represent portions of one physical roundabout; report feature counts as such. Derived junctions include degree >=3 nodes of the mapped major-road network and mapped traffic signal nodes; not every intersection.

Run from the actual frontend directory, not repository root:

    Set-Location "$HOME\bridger-spatial\frontend"
    .\node_modules\.bin\vitest.cmd run
    .\node_modules\.bin\tsc.cmd --noEmit
    npm run build
    npm run dev

Open http://localhost:5173/spatial or http://localhost:5173/spatial-command/index.html. Use the original workflow replay toggle to confirm the existing workflow remains accessible. If restored historical tests fail because the legacy interface changed, diagnose the assertions and implementation; do not delete, skip or weaken tests simply to report success. The recovered assertions use native DOM and Vitest APIs rather than adding a jest-dom dependency. Run backend tests from the project root using the existing .venv.

## Data sources
- OpenFreeMap public vector styles and tiles: https://openfreemap.org/ ; https://tiles.openfreemap.org/styles/dark
- OpenStreetMap data, ODbL and contributor attribution: https://www.openstreetmap.org/copyright
- One-time inventory retrieval: https://overpass.private.coffee/api/interpreter ; https://osm.hpi.de/overpass/
- MapLibre GL JS, pinned browser library version 6.23.0: https://maplibre.org/maplibre-gl-js/docs/ (v6 uses its ESM CDN entrypoint)
- Optional terrain tiles: https://tiles.mapterhorn.com/tilejson.json ; see the MapLibre terrain example https://maplibre.org/maplibre-gl-js/docs/ (v6 uses its ESM CDN entrypoint)examples/3d-terrain/
- 3D building display: https://maplibre.org/maplibre-gl-js/docs/ (v6 uses its ESM CDN entrypoint)examples/display-buildings-in-3d/

The renderer, styles and tiles require internet connectivity. Terrain and 3D buildings are off by default for lower-end hardware. Map provider data and licensing terms apply. No 186 MB buildings GeoJSON is read by the new map, no hardcoded fake roads are rendered, and no traffic measurements are generated.

## Evidence gate before publication
1. Confirm OSM snapshot timestamp, source, counts, hashes and sample roads against the base map.
2. Capture actual browser screenshots at statewide and local zoom; inspect attribution, controls, building coverage and map fallbacks.
3. Run the full app test and build suites. Record actual results and distinguish offline fixture tests from live integration tests.
4. Confirm no credentials, large GeoJSON blobs, temporary backups, root npm artifacts or accidental test files are staged. Stage only reviewed code and licensed, appropriately sized data.
5. Native PICO compatibility remains unverified; describe it as a browser-based prototype until target validation. No remote commit/push/deployment is authorized by this package.

## Validation of the delivered patch
The Python importer was executed against synthetic **test fixtures**, not live OSM data. Five offline tests passed for topology, boundary stitching, invalid geometry rejection, and manifested hashes/counts. JavaScript syntax was checked, and a Node VM smoke test passed for the map controller with a mocked renderer and synthetic fixture (counts, search, selection, camera, terrain toggle and manifest rejection). A headless-browser launch could not run because the environment lacked its Chromium executable. The full React application, PowerShell installer, external tile availability, live Overpass data and PICO emulator were not run in the ChatGPT environment; verify on the user's actual Windows workspace.
