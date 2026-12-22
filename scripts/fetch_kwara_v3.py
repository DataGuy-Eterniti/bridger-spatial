"""Incremental, bounded geographic import. No dependencies or background requests."""
from __future__ import annotations
import argparse, datetime as dt, hashlib, json, os, sys, tempfile
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen
import fetch_kwara_v2 as core

META = "https://www.geoboundaries.org/api/current/gbOpen/NGA/ADM1/"
OSM = core.SOURCE
MAX = 40 * 1024 * 1024
PREFIX = '[out:json][timeout:90][maxsize:134217728];rel["boundary"="administrative"]["ISO3166-2"="NG-KW"]->.state;'
AREA = '.state map_to_area->.kwara;'
QUERIES = {
    "boundary": PREFIX + ".state out geom;",
    "roundabouts": PREFIX + AREA + '(way["junction"="roundabout"](area.kwara);node["highway"="mini_roundabout"](area.kwara););out geom;',
    "roads": PREFIX + AREA + 'way["highway"~"^(motorway|trunk|primary|secondary|tertiary)(_link)?$"](area.kwara);out geom;',
    "junctions": PREFIX + AREA + 'node["highway"="traffic_signals"](area.kwara);out;',
    "towns": PREFIX + AREA + 'node["place"~"^(city|town|village)$"](area.kwara);out;',
}
KINDS = {"boundary": {"Polygon","MultiPolygon"}, "roads":{"LineString"}, "roundabouts":{"Point"}, "junctions":{"Point"}, "towns":{"Point"}}

def get_json(url, timeout=120):
    if urlsplit(url).scheme != "https": raise ValueError("Only HTTPS sources accepted")
    req = Request(url, headers={"User-Agent":"BRIDGER-Spatial/2.1 (one-time inventory import)", "Accept":"application/json"})
    with urlopen(req, timeout=timeout) as response:
        data=response.read(MAX+1)
        print("HTTP",response.status,"type:",response.headers.get("Content-Type"),"bytes:",len(data),flush=True)
    if len(data)>MAX: raise ValueError("Response exceeds 40 MiB limit")
    try: return json.loads(data.decode("utf-8-sig"))
    except (UnicodeError,json.JSONDecodeError) as exc:
        raise ValueError("Provider did not return valid JSON. No geographic data replaced.") from exc

def osm_features(stage, raw):
    if not isinstance(raw,dict) or not isinstance(raw.get("elements"),list) or raw.get("remark"):
        raise ValueError("Incomplete/invalid Overpass response")
    elements=list({(e["type"],e["id"]):e for e in raw["elements"]}.values())
    out=[]
    if stage=="boundary":
        rels=[e for e in elements if e["type"]=="relation" and e.get("tags",{}).get("ISO3166-2")=="NG-KW"]
        if len(rels)!=1: raise ValueError("Expected one NG-KW boundary relation")
        return core.fc([core.boundary_feature(rels[0])])
    for e in elements:
        tags=e.get("tags",{}); highway=tags.get("highway","")
        if stage=="roads" and e["type"]=="way" and highway.removesuffix("_link") in core.ROAD_CLASSES:
            line=core.line(e)
            if len(line)<2: raise ValueError("Incomplete road geometry")
            out.append(core.feature("LineString",line,core.props(e,"Major road way")))
        elif stage=="roundabouts" and e["type"]=="way" and tags.get("junction")=="roundabout":
            line=core.line(e)
            if len(line)<2: raise ValueError("Incomplete roundabout geometry")
            out.append(core.feature("Point",line[len(line)//2],core.props(e,"Mapped roundabout way")))
        elif stage=="roundabouts" and e["type"]=="node" and highway=="mini_roundabout":
            out.append(core.feature("Point",core.coord(e),core.props(e,"Mini roundabout")))
        elif stage=="junctions" and e["type"]=="node" and highway=="traffic_signals":
            out.append(core.feature("Point",core.coord(e),core.props(e,"Mapped traffic signal")))
        elif stage=="towns" and e["type"]=="node" and tags.get("place") in {"city","town","village"}:
            out.append(core.feature("Point",core.coord(e),core.props(e,"Settlement")))
    if not out: raise ValueError("No matching features returned; refusing to mark layer as imported")
    return core.fc(out)

def geo_boundary(meta, raw):
    if meta.get("boundaryISO")!="NGA" or meta.get("boundaryType")!="ADM1":
        raise ValueError("Unexpected geoBoundaries metadata")
    if not meta.get("boundaryLicense"): raise ValueError("Missing boundary license")
    matches=[f for f in raw.get("features",[]) if str(f.get("properties",{}).get("shapeName","")).strip().casefold() in {"kwara","kwara state"}]
    if len(matches)!=1: raise ValueError("Expected exactly one Kwara state feature")
    geom=matches[0]["geometry"]; typ=geom.get("type")
    if typ not in KINDS["boundary"]: raise ValueError("Invalid boundary geometry")
    polys=geom["coordinates"] if typ=="MultiPolygon" else [geom["coordinates"]]
    for poly in polys:
        if not poly: raise ValueError("Empty polygon")
        for ring in poly:
            if len(ring)<4 or ring[0]!=ring[-1] or any(not (2<float(p[0])<8 and 6.5<float(p[1])<12) for p in ring):
                raise ValueError("Malformed or unexpected Kwara geometry")
    return core.fc([core.feature(typ,geom["coordinates"],{"name":"Kwara","kind":"Administrative boundary (simplified)","source":"geoBoundaries gbOpen","license":meta["boundaryLicense"],"source_id":meta.get("boundaryID","")})])

def now(): return dt.datetime.now(dt.timezone.utc).isoformat()

def publish(root,stage,data,info):
    root.mkdir(parents=True,exist_ok=True)
    target=root/"manifest.json"
    manifest={"schema":2,"region":"NG-KW","layers":{}}
    if target.exists():
        previous=json.loads(target.read_text(encoding="utf-8-sig"))
        if previous.get("region")!="NG-KW": raise ValueError("Existing inventory region differs")
        if previous.get("schema")==2: manifest=previous
        elif previous.get("schema")==1 and previous.get("source")=="OpenStreetMap":
            for key,count in previous.get("counts",{}).items():
                if key not in KINDS: continue
                original=root/(key+".geojson")
                if not original.is_file(): continue
                old=original.read_bytes()
                if hashlib.sha256(old).hexdigest()!=previous.get("sha256",{}).get(original.name): continue
                manifest["layers"][key]={"source":"OpenStreetMap","license":"ODbL 1.0","count":count,"sha256":hashlib.sha256(old).hexdigest(),"file":original.name,"timestamp":previous.get("osm_timestamp")}
        else: raise ValueError("Unknown existing inventory format")
    payload=json.dumps(data,separators=(",",":"),ensure_ascii=False).encode()
    digest=hashlib.sha256(payload).hexdigest()
    # Versioned layer filename keeps currently published manifest usable if interrupted.
    name=stage+"-"+digest[:16]+".geojson"
    manifest["layers"][stage]={**info,"count":len(data["features"]),"sha256":digest,"file":name}
    manifest["generated_at"]=now()
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        p=Path(tmp); (p/name).write_bytes(payload)
        (p/"manifest.json").write_text(json.dumps(manifest,indent=2),encoding="utf-8")
        os.replace(p/name,root/name); os.replace(p/"manifest.json",target)
    print("Imported",stage,len(data["features"]),"features; source:",info["source"],flush=True)

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--stage",choices=tuple(QUERIES),required=True)
    p.add_argument("--provider",choices=("osm","geoboundaries"),default="osm")
    p.add_argument("--input",type=Path,help="Use previously downloaded raw Overpass response")
    p.add_argument("--output",type=Path,default=Path("frontend/public/spatial-command/data"))
    p.add_argument("--force",action="store_true")
    a=p.parse_args()
    if a.provider=="geoboundaries" and (a.stage!="boundary" or a.input): p.error("geoBoundaries is boundary-only and requires its metadata API")
    manifest=a.output/"manifest.json"
    if manifest.exists() and not a.force:
        old=json.loads(manifest.read_text(encoding="utf-8-sig"))
        if a.stage in old.get("layers",{}) or a.stage in old.get("counts",{}):
            print("Existing layer preserved; use --force for intentional refresh."); return
    if a.provider=="geoboundaries":
        print("Fetching geoBoundaries Nigeria ADM1 metadata...",flush=True)
        meta=get_json(META,40)
        url=meta.get("simplifiedGeometryGeoJSON")
        if not isinstance(url,str): raise ValueError("Simplified boundary download unavailable")
        print("Fetching simplified ADM1 geometry...",flush=True)
        data=geo_boundary(meta,get_json(url,75))
        info={"source":"geoBoundaries gbOpen","license":meta["boundaryLicense"],"attribution":meta.get("boundarySource",""),"timestamp":meta.get("boundaryYearRepresented"),"endpoint":META,"download_url":url,"source_id":meta.get("boundaryID"),"retrieved_at":now()}
    else:
        print("Fetching OSM",a.stage,"(one request; no retries)...",flush=True)
        raw=json.loads(a.input.read_text(encoding="utf-8-sig")) if a.input else get_json(OSM+"?"+urlencode({"data":QUERIES[a.stage]}))
        data=osm_features(a.stage,raw)
        info={"source":"OpenStreetMap","license":"ODbL 1.0","endpoint":"local raw Overpass file" if a.input else OSM,"query_sha256":hashlib.sha256(QUERIES[a.stage].encode()).hexdigest(),"timestamp":raw.get("osm3s",{}).get("timestamp_osm_base"),"retrieved_at":now()}
    publish(a.output,a.stage,data,info)

if __name__=="__main__":
    try: main()
    except Exception as error:
        print("IMPORT NOT COMPLETED:",type(error).__name__,str(error),file=sys.stderr)
        print("Existing published layers remain unchanged.",file=sys.stderr)
        sys.exit(1)
