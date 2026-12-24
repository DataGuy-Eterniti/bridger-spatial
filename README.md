[![BRIDGER Atlas — Spatial Infrastructure Intelligence](docs/assets/bridger-atlas-banner.svg)](docs/assets/bridger-atlas-banner.svg)

**Spatial infrastructure intelligence for Kwara State, Nigeria.** BRIDGER Atlas brings public geographic data, a regional aerial view, street-level map geometry and governance workflow replay into one interactive browser-based spatial workspace.

**Original BRIDGER governance project — inherited foundation:**

<p align="center">Agentic Governance System for Public Service: an AI agent that investigates KW-IRS, VIO and FRSC record mismatches, fixes routine cases behind a policy gate and routes the rest.</p>

**Live demo:** [Original BRIDGER](https://eterniti-bridger.hf.space/) · [Scenarios](https://eterniti-bridger.hf.space/scenarios)

<!-- VIDEO --><a href="https://drive.google.com/file/d/1F7KWgFKzBAXhO61dADFjnJrNuuG7PO9u/view">Google Drive</a><!-- /VIDEO --> · <!-- DECK --><a href="https://drive.google.com/file/d/1JtbSb_wZethzqHBNrfcDqGTpTNPdLksY/view?usp=sharing">Google Drive</a><!-- /DECK -->

**Current build:** v3.1 · **Pilot area:** Ilorin, Tanke and the University of Ilorin · **Program:** [PICO Space Program](https://picospaceprogram.com/) · **Development status:** [PICO_PROJECT.md](PICO_PROJECT.md)

![PICO Space Program](https://img.shields.io/badge/PICO_Space_Program-Builder_Project-D4F53C?style=for-the-badge&labelColor=081919)
![Kwara State](https://img.shields.io/badge/Kwara_State-Nigeria-57BFB9?style=for-the-badge&labelColor=081919)
![Browser prototype](https://img.shields.io/badge/Status-Browser_Prototype-A6D4BD?style=for-the-badge&labelColor=081919)

[![CI](https://github.com/DataGuy-Eterniti/bridger-spatial/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/DataGuy-Eterniti/bridger-spatial/actions/workflows/ci.yml)
![Tests](https://img.shields.io/badge/Frontend_tests-68%2F68_passed-D4F53C?style=flat-square&labelColor=0C0D10)
![MapLibre](https://img.shields.io/badge/MapLibre_GL-Geospatial-57BFB9?style=flat-square&labelColor=0C0D10)
![React](https://img.shields.io/badge/React-TypeScript-57BFB9?style=flat-square&logo=react&logoColor=57BFB9&labelColor=0C0D10)
![Three.js](https://img.shields.io/badge/Three.js-Workflow_3D-A6D4BD?style=flat-square&logo=threedotjs&logoColor=A6D4BD&labelColor=0C0D10)
![Python](https://img.shields.io/badge/Python-3.12-57BFB9?style=flat-square&logo=python&logoColor=57BFB9&labelColor=0C0D10)
![FastAPI](https://img.shields.io/badge/FastAPI-Backend-57BFB9?style=flat-square&logo=fastapi&logoColor=57BFB9&labelColor=0C0D10)
![Traffic feeds](https://img.shields.io/badge/Live_traffic-Not_connected-E1B971?style=flat-square&labelColor=0C0D10)

[**Try it**](#-try-it) · [**What Atlas does**](#-what-atlas-does) · [**How it works**](#-how-it-works) · [**Results**](#-results) · [**PICO roadmap**](#-pico-roadmap) · [**Quick start**](#-quick-start) · [**AI disclosure**](#-ai-agents-and-tools-used)

---

## ◼ What Atlas does

**BRIDGER Atlas is the spatial extension of [BRIDGER](https://github.com/DataGuy-Eterniti/bridger), an agentic governance prototype originally developed for the Kwara AI Summit 2.0 hackathon.**

The original project investigates record mismatches across simulated KW-IRS, VIO and FRSC services. Atlas adds geographic context: users can explore the state, move into Ilorin neighbourhoods and inspect mapped roads, settlements, public amenities and available building geometry. A separate workflow replay retains the governance model and its nine synthetic scenarios.

> **Explore the infrastructure. Understand the process. Preserve the authority.**

Atlas does not claim to provide a live surveillance system, traffic enforcement, licence issuance or access to operational government records.

## ◼ The problem

Infrastructure information and public-service workflows are often encountered separately. A geographic viewer can make it easier to understand how roads, settlements and public facilities relate to the wider state, while agency workflow replay demonstrates how institutional handoffs and exceptions can be handled.

Atlas explores a spatial approach to these two problems:

| Need | Atlas response |
| --- | --- |
| Regional context | Kwara overview, administrative boundary and settlements |
| Neighbourhood detail | Explore mapped roads, smaller streets, buildings and public amenities |
| Spatial orientation | Tilt, zoom, pan, orbit and presets for Ilorin, Tanke and UNILORIN |
| Feature-level information | Search visible map names and inspect available provider attributes |
| Governance understanding | Replay the inherited synthetic agency workflow scenarios |
| Trustworthy information | Label map provenance, geographic coverage and missing observations rather than inventing data |

The original BRIDGER research is retained in [research/REFERENCES.md](research/REFERENCES.md) and [research/LIMITATIONS.md](research/LIMITATIONS.md). Atlas is a prototype, not a measured assessment of real-world road coverage, government performance or safety outcomes.

## ◼ Try it

**Atlas runs locally.** Open the [Quick start](#-quick-start) below, then visit `localhost:5173/spatial-command/index.html` (or `localhost:5173/spatial` for the combined map and workflow experience).

### Explore Kwara in 30 seconds

1. Open **Kwara** to see the state-level view.
2. Select **Relief** or **Satellite**, then use **Aerial** or **Orbit** to explore terrain.
3. Select **Tanke** or **UNILORIN** to move into the street-detail view.
4. Zoom further to inspect mapped roads and buildings; click a mapped feature to see its available attributes.
5. Open the combined `/spatial` route and select the workflow view to replay the inherited agency scenarios.

The map needs internet access for external tiles and browser modules, and a compatible WebGL renderer. No private traffic key or paid model call is required for browsing Atlas.

### Atlas gallery

[Recording guide and source credits](docs/ATLAS_FILM.md) · The 45-second V2 film and the original cut are not stored in the repository because of their size.

| Ilorin city centre | Old Yidi Road near Ago Market |
| --- | --- |
| ![Road hierarchy and mapped footprints in Ilorin](docs/assets/screens/atlas-v2/01-ilorin.png) | ![Oblique view along Old Yidi Road](docs/assets/screens/atlas-v2/02-old-yidi.png) |
| **Ilorin blocks** | **Tanke** |
| ![Provider-estimated volumes west of Ago Market](docs/assets/screens/atlas-v2/03-orbit.png) | ![Mapped local streets in Tanke](docs/assets/screens/atlas-v2/04-tanke.png) |
| **UNILORIN inspector** | **Builder project** |
| ![University of Ilorin feature and source](docs/assets/screens/atlas-v2/05-unilorin.png) | ![BRIDGER Atlas and PICO Space Program builder project closing credits](docs/assets/screens/atlas-v2/06-builder.png) |

Select **Ago Market** or **Ilorin blocks** for the new close views. **Network** restores the regional map. The video shows a browser project with a separate simulated agency workflow.

### Four map modes

| Mode | What appears | Data |
| --- | --- | --- |
| Network | Roads, administrative boundary when loaded, settlements | OpenFreeMap / OpenStreetMap and local inventory |
| Relief | Shaded elevation and optional 3D terrain | Mapterhorn DEM |
| Satellite | Regional earth imagery and optional elevation | Sentinel-2 imagery via Mapterhorn; 10 m global source |
| Street detail | Local roads, service roads, paths, building footprints and named public amenities where mapped | OpenStreetMap vector tiles via OpenFreeMap |

At street zoom, vector geometry provides additional mapped detail; it does **not** turn regional satellite imagery into a live or high-resolution street feed.

### Street-detail coverage

| Zoom | Detail |
| --- | --- |
| 14+ | Local street and path network |
| 14.5+ | 3D building volumes where provider render heights are available |
| 15+ | Mapped building footprints and selected named amenities |
| 16.6 | Initial aerial preset for Tanke and the University of Ilorin |

Coverage varies with the source. Missing buildings or roads are not fabricated. Street counts represent visible tile fragments, not an exhaustive statewide census.

## ◼ How it works

```mermaid
flowchart LR
    O["OpenStreetMap / OpenFreeMap"] --> T["Vector road and building tiles"]
    M["Mapterhorn"] --> D["Elevation and satellite tiles"]
    G["geoBoundaries + OSM import"] --> I["Validated local inventory"]
    T --> A["Atlas scene controller"]
    D --> A
    I --> A
    A --> V["MapLibre browser map"]
    V --> C["Camera, overlays and feature inspector"]
    S["Synthetic scenario fixtures"] --> R["Three.js workflow replay"]
    C --> U["BRIDGER Spatial workspace"]
    R --> U
    B["Inherited BRIDGER API"] --> W["Policy-gated investigations"]
    W --> P["Simulated KW-IRS / VIO / FRSC"]
```

**Two independent experiences:** the Atlas geographic viewer and the inherited governance workflow. The map does not use simulated agency events as real street observations. The workflow does not receive live government or traffic feeds.

- **MapLibre GL** renders geographic layers, camera movements, imagery, terrain and 3D building volumes.
- **Local geographic inventory** is loaded separately from public vector tiles. A missing import does not require a fabricated substitute.
- **Three.js** retains the original spatial workflow representation and scenario interactions.
- **The existing FastAPI application** continues to provide the original sandbox agency workflows, role-based permissions and audit trails.

## ◼ Results

Local validation recorded on 22 December 2026, after repairing the Vitest setup:

| Frontend suite | Passed |
| --- | ---: |
| Scenarios | 23 / 23 |
| Application smoke | 20 / 20 |
| Spatial controls and lifecycle | 10 / 10 |
| User guide | 8 / 8 |
| Theme contrast | 6 / 6 |
| Contrast report | 1 / 1 |
| **Total** | **68 / 68** |

**Production build:** TypeScript and Vite succeeded. One large-chunk optimization warning remains. The ten spatial tests cover the workflow controls and lifecycle; the count does not establish live map tile availability, street-data completeness or native headset support.

The Atlas upgrade was also checked with mocked map-controller and installer tests before local installation. These are not substitutes for end-to-end WebGL, network or device testing.

Continuous integration: [GitHub Actions](https://github.com/DataGuy-Eterniti/bridger-spatial/actions). The dynamic CI badge reflects the repository workflow, rather than assuming all remote jobs have passed.

## ◼ Original BRIDGER workflow





The initial hackathon application remains the foundation of this project. Its original nine-case model evaluation compared a deterministic process against a tool-calling agent, separately from the map.

| Inherited evaluation (synthetic data, one run per case) | Deterministic workflow | AI agent |
| --- | ---: | ---: |
| Scenarios passed | 9 / 9 | 9 / 9 |
| Tool calls across nine runs | 90 | 58 |
| Mean investigation time | 1.13 s | 8.55 s |
| Recorded model cost across nine runs | USD 0 | USD 0.0264 |
| Sandbox writes without policy approval | 0 | 0 |

Source and evaluation limits: [results/EVALUATION.md](results/EVALUATION.md) · [original BRIDGER repository](https://github.com/DataGuy-Eterniti/bridger).

### Original workflow screenshots

These are the inherited governance interface, not the Atlas map. Click an image for the full size.

| | |
| --- | --- |
| **01 · Investigation guide**<br>[![Original BRIDGER operations guide](docs/assets/screens/01-judge-guide.webp)](docs/assets/screens/01-judge-guide.webp) | **02 · Policy-approved sandbox reconciliation**<br>[![Original BRIDGER resolved case](docs/assets/screens/02-agent-run-resolved.webp)](docs/assets/screens/02-agent-run-resolved.webp) |
| **03 · Workflow scenarios**<br>[![Original scenario replay interface](docs/assets/screens/05-scenarios-plain-words.webp)](docs/assets/screens/05-scenarios-plain-words.webp) | **04 · Evaluation comparison**<br>[![Original deterministic and agent comparison](docs/assets/screens/06-results-compare.webp)](docs/assets/screens/06-results-compare.webp) |

**Original project materials, not the Atlas deployment:** [live governance demo](https://eterniti-bridger.hf.space/) · [original scenarios](https://eterniti-bridger.hf.space/scenarios) · [demo video](https://drive.google.com/file/d/1F7KWgFKzBAXhO61dADFjnJrNuuG7PO9u/view) · [pitch deck](https://drive.google.com/file/d/1JtbSb_wZethzqHBNrfcDqGTpTNPdLksY/view).

## ◼ PICO roadmap

This project is being developed for the PICO Space Program. The current deliverable is a **browser-based spatial prototype**, not a native PICO application or a certified headset build.

| Milestone | Status | Evidence |
| --- | --- | --- |
| Spatial workflow prototype | ✅ Implemented | [Spatial workflow](frontend/src/pages/SpatialWorkflow.tsx) |
| Real geographic viewer | ✅ Implemented | [Atlas map](frontend/public/spatial-command/index.html) |
| Satellite imagery and terrain | ✅ Implemented | [Scene controller](frontend/public/spatial-command/atlas-scene.mjs) |
| Street-detail camera and overlays | ✅ Implemented | [Map controller](frontend/public/spatial-command/app.js) |
| Staged state boundary and settlements | ✅ Imported | [Data manifest](frontend/public/spatial-command/data/manifest.json) |
| Complete statewide road, roundabout and signal inventory | ⏳ Partial / pending | [Import tooling](scripts/fetch_kwara_v3.py) |
| Authorized aggregate traffic information | ⏳ Planned | Verify local coverage and permissions before integration |
| Native PICO SDK and APK | ⏳ Pending | [PICO project status](PICO_PROJECT.md) |
| PICO emulator and hardware validation | ⏳ Pending | No compatibility claim |

A native build will require a supported PICO development path and emulator or device validation. Repository publication alone is not evidence of competition acceptance or technical certification.

## ◼ Tech stack

![Python, FastAPI, React, TypeScript, Tailwind, Vite, SQLite, Docker and Git](https://skillicons.dev/icons?i=py,fastapi,react,ts,tailwind,vite,sqlite,docker,git&theme=dark)

| Layer | Choice |
| --- | --- |
| Geographic rendering | MapLibre GL JS |
| Street tiles | OpenFreeMap / OpenStreetMap |
| Terrain and imagery | Mapterhorn |
| Administrative data | geoBoundaries gbOpen, staged source manifest |
| Workflow visualisation | Three.js |
| Browser shell | React, TypeScript, Vite, Tailwind CSS |
| Backend | Python, FastAPI, SQLite |
| Runtime agent, inherited | OpenRouter tool-calling implementation; simulated agencies |
| Quality checks | Vitest, Testing Library, pytest, GitHub Actions and Docker |

## ◼ Quick start

### Atlas map only (Windows PowerShell)

From a fresh checkout:

```powershell
git clone https://github.com/DataGuy-Eterniti/bridger-spatial.git
Set-Location bridger-spatial/frontend

npm ci --include=dev
npm run dev
```

Open `localhost:5173/spatial-command/index.html`. This view does not require the backend or an OpenRouter key. Its map services need a working network connection. Use a supported modern Node.js version consistent with the repository and its frontend dependencies.

### Full BRIDGER workspace

In terminal 1, from the repository root:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

In terminal 2, start the frontend using the Atlas map-only commands above (without cloning again). Open `localhost:5173/spatial` for the combined spatial workspace, or `localhost:5173/spatial-command/index.html` for the standalone Atlas page. The backend runs at port 8000. The sandbox/API uses simulated records; consult [deployment documentation](docs/DEPLOYMENT.md) for demo-mode configuration and the optional runtime agent. Keep credentials in the local environment and never commit them.

### Validation

```powershell
# Repository root, Python environment active
python -m pytest -q -m "not live"
python scripts/test_fetch_kwara_v2.py
python scripts/test_fetch_kwara_v3.py

Set-Location frontend
npm test
npm run build
npm run contrast
```

The backend command explicitly excludes tests marked live; consult the original project instructions before running optional credit-consuming model tests. The Atlas map itself requires no paid model inference.

## ◼ Data sources and limitations

| Source | Uses | Attribution |
| --- | --- | --- |
| OpenStreetMap contributors | Roads, settlements, amenities and building geometry | [ODbL and copyright](https://www.openstreetmap.org/copyright) |
| OpenFreeMap | Vector tile delivery | [OpenFreeMap](https://openfreemap.org/) |
| Mapterhorn | Elevation and Sentinel-2 imagery | [Source attribution](https://mapterhorn.com/attribution/) |
| geoBoundaries gbOpen | Administrative outline | [geoBoundaries](https://www.geoboundaries.org/) |

The staged [geographic manifest](frontend/public/spatial-command/data/manifest.json) records source and acquisition details for locally imported layers. The map exposes data attribution in the UI.

- Regional imagery is historical geographic imagery, not street-level video or a live satellite feed.
- Source-provided building heights are visual estimates, not survey-grade heights.
- Tile data is incomplete and may be outdated. An absent feature does not establish that it does not exist.
- There is no live traffic, vehicle identification, personal movement tracking or camera feed connected.
- All agency records are synthetic. There is no real government API access, enforcement decision, biometric processing or licence issuance. Production use would require authorized agreements, independent privacy/security assessment and appropriate validation.

## ◼ AI agents and tools used

| Tool | Role |
| --- | --- |
| Claude Code / Claude | Initial BRIDGER architecture, implementation and milestone workflow |
| OpenAI Codex | Assisted development of the spatial workflow prototype |
| ChatGPT | Atlas view implementation, data-source review, upgrades, testing assistance and documentation |
| OpenRouter | Runtime tool-calling agent in the inherited governance sandbox, not the geographic viewer |
| Figma | Original project branding and visual design |
| GitHub Actions | CI tests, build, contrast, Docker smoke test and secret scan |

The author retains project ownership and review responsibility. See [AI_USAGE.md](AI_USAGE.md) for development disclosure and [BUILD_LOG.md](BUILD_LOG.md) for the original build history.

Original dependencies are disclosed in [requirements.txt](requirements.txt) and [frontend/package.json](frontend/package.json). Additional geographic layers use MapLibre GL, public map data and the providers listed above. Conceptual spatial interface research included [God's Eye View](https://github.com/bilawalsidhu/gods-eye-view); Atlas has its own implementation, BRIDGER branding and public infrastructure focus.

## ◼ Acknowledgements

BRIDGER originated at the **Kwara AI Summit 2.0 AI Hackathon**, hosted by Ilorin Innovation Hub with the Kwara State Government. Atlas is the project's subsequent spatial exploration for the PICO Space Program. Event and reference credits do not imply endorsement, partnership or official government deployment.

---

**BRIDGER ATLAS · Spatial Infrastructure Intelligence · Ilorin, Nigeria**

Built by Adeniji Elijah Adetomiwa ([@DataGuy-Eterniti](https://github.com/DataGuy-Eterniti)).
