# BRIDGER Atlas film

## V2 — street geography

The MP4 files are not stored in the repository because of their size. The scripts write them to `results/media/`.

The 45-second second cut (`BRIDGER-Atlas-Cinematic-v2.mp4`) and [six full-HD frames](assets/screens/atlas-v2/) use the runnable Street detail view in `frontend/public/spatial-command/`. The original film and gallery have separate paths. The second cut has no validation card.

### Run the second cut

Use the Windows prerequisites and Vite command below. Keep the supplied handoff folder beside the repository, or set `$env:ATLAS_ASSETS` to its absolute path. From the repository root in a second PowerShell window, run these in order. The survey is optional. Stop on a nonzero exit and inspect the source before continuing.

```powershell
Set-Location frontend
node scripts/atlas-v2.mjs --survey
node scripts/atlas-v2.mjs
node scripts/atlas-workflow.mjs
node scripts/atlas-film-v2.mjs
$film = '../results/media/BRIDGER-Atlas-Cinematic-v2.mp4'
ffprobe -v error -show_entries stream=codec_name,width,height,pix_fmt,avg_frame_rate,nb_frames,duration,channels,sample_rate:format=size -of json $film
ffmpeg -v error -xerror -i $film -f null -
ffmpeg -hide_banner -i $film -af loudnorm=I=-14:TP=-1:print_format=json -f null -
```

Capture reads the existing tile services and installed MapLibre module. The script waits for map and tile readiness at each camera stop, checks for tile errors and sparse captures, and logs camera and feature diagnostics under `frontend/node_modules/.atlas2/`. Individual sequences can be refreshed by passing `region`, `ilorin`, `market`, `blocks`, `tanke` or `unilorin` to the map script. The workflow script refreshes only temporary frames in `.atlas/`. The V2 composer can reuse those frames offline. The V1 composer is unnecessary for V2.

### Coverage and editorial choices

The state outline comes from GRID3 via geoBoundaries gbOpen, 2022, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See the [manifest](../frontend/public/spatial-command/data/manifest.json). Sentinel-2 supplies regional context only. Street shots use OpenFreeMap vector tiles from OpenStreetMap contributors. The street palette separates mapped land use, vegetation, water, paths and roads where present. The renderer draws polygon footprints and only extrudes positive provider render heights. A common 5 m value may be a provider default. No survey accuracy is implied. Multipolygon parts and tile fragments can extend outside the frame or repeat. Diagnostic counts cannot be used as a building census.

| Time in seconds | Picture |
| --- | --- |
| 0–11.9 | BRIDGER, Kwara network, relief and regional imagery |
| 11.9–19.4 | Ilorin approach, zoom 15.3–16.9 |
| 19.4–23.4 | Old Yidi Road near Ago Market, zoom 17.15–17.8 |
| 23.4–27.5 | Dense blocks west of the market, zoom 17.45–17.85 |
| 27.5–31.7 | Tanke streets, zoom 15.85–16.24 |
| 31.7–35.8 | UNILORIN approach and mapped university POI |
| 35.8–40.2 | Condensed synthetic S02 replay |
| 40.2–45 | Builder-project credit and supplied PICO wordmark |

The Old Yidi preset uses the mapped frontage at 4.54744935 E, 8.49494282 N. The blocks preset uses 4.5462616 E, 8.4934874 N, a dense cluster identified offline in the existing OSM inventory. The raw file stays outside the map runtime. Tanke has named minor roads including Stella Maris Road but very few mapped buildings at its centre. UNILORIN has mapped volumes and paths with sparse street names. Captures are eased blends of loaded viewpoints. Fast motion can briefly soften text. They do not represent real-time tracking.

The handoff identifies the original instrumental as generated for this project with OpenAI Sound. The composer uses the supplied 48 kHz WAV, a 4.8 dB gain, oversampled peak limiting and a tail fade. Edit points follow measured musical transients. The supplied PICO SVG appears only in the closing design at its original aspect ratio. Confirm public brand-use permission before publishing. No reference image is composited or required to render. The project remains a browser prototype.

## V1 — original cut

The 43-second silent film uses the existing Atlas map and Three.js workflow. Open `results/media/BRIDGER-Atlas-Cinematic.mp4` locally or browse the [six frames](assets/screens/atlas/). The browser prototype references the PICO Space Program. Native OS 6 support remains untested.

## Reproduce on Windows

Use Node.js, the locked frontend dependencies, Microsoft Edge and FFmpeg with libx264 and ffprobe on PATH. Run from the repository root. The two test counts are fixed captions for the 23 December 2026 run. Check them before rendering a later release. The default pytest configuration excludes the paid live test.

```powershell
.\.venv\Scripts\python.exe -m pytest -q
Set-Location frontend
npm.cmd test -- --testTimeout=30000 --maxWorkers=2
npm.cmd run build
npm.cmd run dev -- --host 127.0.0.1 --port 5194 --strictPort
```

In a second PowerShell window at the repository root, run each script after the previous one succeeds.

```powershell
Set-Location frontend
node scripts/atlas-capture.mjs
node scripts/atlas-workflow.mjs
node scripts/atlas-film.mjs
ffprobe -v error -show_entries stream=codec_name,width,height,avg_frame_rate,nb_frames,duration -of json ../results/media/BRIDGER-Atlas-Cinematic.mp4
```

The map needs internet access. The recording tab serves MapLibre from the installed package and hides controls for composition. It checks that the map is stationary and tiles have loaded, then captures the boundary, satellite imagery, terrain and street layers. Ilorin and Tanke use 31 camera samples each, ending at the application's presets. The editor blends samples, adds slow pushes on held views and composites the official SVG, titles and credits. The recording tab also exposes the existing tile normalizer so the inspector can select the campus feature under overlapping map layers. No application files change during capture.

The workflow script opens the combined workspace, blocks the unused map and simulates signed-out API responses. It steps through the existing synthetic S02 replay with FRSC selected. The video condenses these states. No live transactions or model requests are involved.

The captures stay under `frontend/node_modules/.atlas/`. Reuse them for offline composition, or pass `--campus` to the map script to refresh just the campus shots. Rerendering replaces the MP4 and gallery. Allow roughly 0.5 GB of working space beyond installed dependencies and build output. Browser and tile revisions can change labels, map geometry and timing. Inspect the output before sharing.

## Sources and limits

The map uses [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) via [OpenFreeMap](https://openfreemap.org/), the [local geographic inventory](../frontend/public/spatial-command/data/manifest.json), and [Mapterhorn terrain and Copernicus Sentinel-2 imagery](https://mapterhorn.com/attribution/). Relief uses the application's 1.2× exaggeration. Volumes reflect provider estimates and coverage varies. Some style sprites were unavailable and MapLibre used locally rendered glyphs for missing fonts.

The [Unity setup](https://picospaceprogram.com/setup/unity.md) calls for Unity 6.6, Android modules, the OS 6 SDK and standalone emulator. The [emulator requirements](https://developer.picoxr.com/document/pico-unity-quickstart/pico-emulator/) list 40 GB free and GTX 1060 graphics on Windows. The inspected UHD 620 falls below that graphics requirement. The [Kotlin track](https://picospaceprogram.com/setup/native-kotlin.md) also requires emulator validation. On a supported host, confirm acceleration and storage, obtain approval for downloads, build an OS 6 APK and verify launch, rendering and interaction in the emulator before making compatibility claims.
