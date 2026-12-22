# BRIDGER Atlas — PICO Space Program work in progress

BRIDGER Atlas extends my earlier BRIDGER vehicle and agency synchronization prototype into an interactive spatial infrastructure atlas for Kwara State, Nigeria.

## Implemented browser prototype
- Real OpenStreetMap vector geometry via OpenFreeMap, with selectable mapped features.
- Regional satellite imagery and elevation relief via Mapterhorn.
- Tanke and University of Ilorin street-level camera presets, local road and building detail where mapped, and public amenity inspection.
- Map data attribution, visible coverage limits, source failure fallback, and accessible controls.

Run the existing frontend development server and open /spatial-command/index.html.

## PICO development status
The current build is a browser prototype. Native PICO SDK integration, APK packaging, PICO OS 6 compatibility and headset testing are pending. No claim of competition eligibility or verification is made. The prior BRIDGER project is reused and disclosed here; the new spatial viewer is the development work for this project.

No live traffic or camera feed is connected. No tracking of individuals or vehicle identities. Mapping completeness, building heights and imagery resolution vary by source. The application must not be relied on for live emergency response.

## Mapping sources
- OpenStreetMap contributors / ODbL: https://www.openstreetmap.org/copyright
- OpenFreeMap: https://openfreemap.org/
- Mapterhorn source attribution: https://mapterhorn.com/attribution/
- geoBoundaries: https://www.geoboundaries.org/
