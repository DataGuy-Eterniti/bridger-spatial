"""One-time OSM geographic inventory importer. No credentials, third-party Python packages, or building downloads."""
from __future__ import annotations
import argparse
import datetime as dt
import hashlib
import json
import math
import os
from pathlib import Path
import tempfile
import urllib.parse
import urllib.request

SOURCE = "https://overpass.private.coffee/api/interpreter"
QUERY = """
[out:json][timeout:180][maxsize:134217728];
rel["boundary"="administrative"]["ISO3166-2"="NG-KW"]->.state;
.state out geom;
.state map_to_area->.kwara;
(
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary)(_link)?$"](area.kwara);
  way["junction"="roundabout"](area.kwara);
  node["highway"="mini_roundabout"](area.kwara);
  node["highway"="traffic_signals"](area.kwara);
  node["place"~"^(city|town|village)$"](area.kwara);
);
out geom;
"""
LIMIT_BYTES = 40 * 1024 * 1024
ROAD_CLASSES = {"motorway","trunk","primary","secondary","tertiary"}
KEYS = ("boundary","roads","roundabouts","junctions","towns")


def fetch() -> dict:
    body = urllib.parse.urlencode({"data": QUERY}).encode()
    request = urllib.request.Request(SOURCE, data=body, headers={
        "User-Agent": "BRIDGER-Spatial/2.0 (one-time OSM inventory extraction)",
        "Content-Type": "application/x-www-form-urlencoded",
        "Accept": "application/json",
    })
    with urllib.request.urlopen(request, timeout=210) as response:
        data = response.read(LIMIT_BYTES + 1)
    if len(data) > LIMIT_BYTES:
        raise ValueError("Extraction exceeded the 40 MiB response budget; no output changed.")
    result = json.loads(data)
    if not isinstance(result.get("elements"), list) or result.get("remark"):
        raise ValueError("Overpass returned an incomplete or invalid result: " + str(result.get("remark", "")))
    return result


def coord(entry: dict) -> tuple[float, float]:
    x,y = float(entry["lon"]), float(entry["lat"])
    if not (math.isfinite(x) and math.isfinite(y) and -180<=x<=180 and -90<=y<=90):
        raise ValueError("Invalid geographic coordinate")
    return (x,y)


def line(entry: dict) -> list[tuple[float,float]]:
    return [coord(p) for p in entry.get("geometry", []) if isinstance(p, dict) and "lon" in p and "lat" in p]


def join_rings(parts: list[list[tuple[float,float]]]) -> list[list[tuple[float,float]]]:
    """Stitch OSM multipolygon member ways using shared endpoints; refuse unclosed geometry."""
    pending = [list(x) for x in parts if len(x)>=2]
    closed = []
    while pending:
        ring = pending.pop()
        while ring[0] != ring[-1]:
            for i,other in enumerate(pending):
                if other[0]==ring[-1]: extension=other
                elif other[-1]==ring[-1]: extension=list(reversed(other))
                else: continue
                ring.extend(extension[1:]);pending.pop(i);break
            else: raise ValueError("Boundary is incomplete: cannot join all OSM relation segments.")
        if len(ring)<4: raise ValueError("Degenerate boundary ring.")
        closed.append(ring)
    return closed


def inside(point, ring) -> bool:
    x,y=point; result=False
    for a,b in zip(ring,ring[1:]):
        if (a[1]>y)!=(b[1]>y):
            xcross=(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]
            if x<xcross: result=not result
    return result


def orient(ring, ccw=True):
    area=sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(ring,ring[1:]))
    if abs(area)<1e-14: raise ValueError("Zero area polygon")
    return ring if (area>0)==ccw else list(reversed(ring))


def feature(typ, coordinates, props):
    return {"type":"Feature","geometry":{"type":typ,"coordinates":coordinates},"properties":props}


def fc(features):
    return {"type":"FeatureCollection","features":features}


def props(entry, kind):
    t=entry.get("tags", {})
    result={"osm_id":f'{entry["type"]}/{entry["id"]}',"kind":kind,"source":"OpenStreetMap"}
    for k in ("name","ref","highway","junction","place"):
        if k in t: result[k]=str(t[k])
    return result


def boundary_feature(relation):
    members=relation.get("members", [])
    ways=[m for m in members if m.get("type")=="way" and m.get("role") in ("outer","inner","")]
    if not ways or any(not m.get("geometry") for m in ways):
        raise ValueError("Boundary relation is missing way geometry.")
    outers=join_rings([line(m) for m in ways if m.get("role") in ("outer","")])
    inners=join_rings([line(m) for m in ways if m.get("role")=="inner"])
    if not outers: raise ValueError("No outer boundary.")
    polygons=[[orient(r)] for r in outers]
    for hole in inners:
        matches=[p for p in polygons if inside(hole[0],p[0])]
        if not matches: raise ValueError("Boundary inner ring has no containing outer.")
        matches[0].append(orient(hole,False))
    # Sanity envelope deliberately broad; not used to generate geometry.
    flat=[p for ring in outers for p in ring]
    if not all(2.0<x<8.0 and 6.5<y<12.0 for x,y in flat):
        raise ValueError("Returned boundary lies outside plausible regional envelope.")
    return feature("MultiPolygon",polygons,props(relation,"Administrative boundary"))


def build(raw):
    elements=list({(e["type"], e["id"]):e for e in raw["elements"]}.values())
    relations=[e for e in elements if e["type"]=="relation" and e.get("tags",{}).get("ISO3166-2")=="NG-KW"]
    if len(relations)!=1: raise ValueError("Expected exactly one OSM NG-KW administrative relation.")
    boundary=boundary_feature(relations[0])
    roads=[]; roundabouts=[]; junctions=[]; towns=[]
    neighbors={}; positions={}; signal_nodes=set()
    for e in elements:
        tags=e.get("tags",{}); highway=tags.get("highway","")
        if e["type"]=="way":
            series=line(e)
            if len(series)<2: continue
            if highway.removesuffix("_link") in ROAD_CLASSES:
                roads.append(feature("LineString",series,props(e,"Major road way")))
                # Count distinct connecting major-road edges using real OSM node IDs.
                nodes=e.get("nodes",[])
                if len(nodes)==len(series):
                    for n,p in zip(nodes,series):
                        positions[n]=p
                    for a,b in zip(nodes,nodes[1:]):
                        if a!=b:
                            neighbors.setdefault(a,set()).add(b)
                            neighbors.setdefault(b,set()).add(a)
            if tags.get("junction")=="roundabout":
                # A mapped way may be just one segment of a roundabout.
                # Display a representative on-way point; count ways, not assumed distinct physical rings.
                rp=props(e,"Mapped roundabout way")
                roundabouts.append(feature("Point",series[len(series)//2],rp))
        elif e["type"]=="node":
            point=coord(e)
            if highway=="mini_roundabout":
                roundabouts.append(feature("Point",point,props(e,"Mini roundabout")))
            if highway=="traffic_signals":
                signal_nodes.add(e["id"])
                junctions.append(feature("Point",point,props(e,"Mapped traffic signal")))
            if tags.get("place") in {"city","town","village"}:
                towns.append(feature("Point",point,props(e,"Settlement")))
    for node, adjacent in neighbors.items():
        if len(adjacent)>=3 and node not in signal_nodes:
            junctions.append(feature("Point",positions[node],{"osm_id":f"node/{node}","kind":"Derived major-road junction","source":"OpenStreetMap","degree":len(adjacent)}))
    if not roads or not towns:
        raise ValueError("Unexpected empty roads or settlements dataset; no cache written.")
    result=dict(zip(KEYS,map(fc,([boundary],roads,roundabouts,junctions,towns))))
    return result


def write_inventory(root:Path, raw:dict, outputs:dict):
    root.mkdir(parents=True,exist_ok=True)
    manifest={"schema":1,"region":"NG-KW","source":"OpenStreetMap","license":"ODbL 1.0",
      "endpoint":SOURCE,"query_sha256":hashlib.sha256(QUERY.encode()).hexdigest(),
      "generated_at":dt.datetime.now(dt.timezone.utc).isoformat(),
      "osm_timestamp":raw.get("osm3s",{}).get("timestamp_osm_base"),
      "counts":{}, "sha256":{},
      "coverage_notes":"Counts are OSM features, not surveyed totals; roundabout ways may describe portions of one physical roundabout. Junctions are mapped signals and degree >=3 nodes in the selected major-road network."}
    with tempfile.TemporaryDirectory(dir=root) as temp:
        t=Path(temp)
        for key,data in outputs.items():
            body=json.dumps(data,separators=(",",":"),ensure_ascii=False).encode("utf-8")
            name=key+".geojson"; (t/name).write_bytes(body)
            manifest["counts"][key]=len(data["features"]);manifest["sha256"][name]=hashlib.sha256(body).hexdigest()
        (t/"manifest.json").write_text(json.dumps(manifest,indent=2),encoding="utf-8")
        for file in sorted(t.glob("*.geojson")): os.replace(file,root/file.name)
        os.replace(t/"manifest.json",root/"manifest.json")
    return manifest


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--output",type=Path,default=Path("frontend/public/spatial-command/data"))
    parser.add_argument("--input",type=Path,help="Use a previously acquired raw Overpass JSON response instead of the network.")
    parser.add_argument("--force",action="store_true",help="Refresh an existing inventory. Do this only occasionally.")
    a=parser.parse_args()
    if (a.output/"manifest.json").exists() and not a.force:
        print("Existing inventory preserved. Use --force only for an intentional refresh.")
        return
    raw=json.loads(a.input.read_text(encoding="utf-8")) if a.input else fetch()
    if raw.get("remark"): raise ValueError("Incomplete response: "+str(raw["remark"]))
    result=build(raw)
    print(json.dumps(write_inventory(a.output,raw,result),indent=2))


if __name__=="__main__": main()
