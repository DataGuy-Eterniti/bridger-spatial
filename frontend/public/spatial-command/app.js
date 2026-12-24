/* Original BRIDGER Atlas controller; scene modes independent of geographic inventory. */
import {AtlasScene, MODE_NOTES} from "./atlas-scene.mjs";
"use strict";
const maplibregl = window.maplibregl;
const $ = id => document.getElementById(id);
const SOURCES = {
  boundary: { label: "Kwara administrative boundary", layerIds:["kwara-fill","kwara-border"] },
  roads: { label: "Major roads / highways", layerIds:["roads-halo","roads-line"] },
  roundabouts: { label:"Roundabouts", layerIds:["round-halo","round-point"] },
  junctions: { label:"Junctions / signals", layerIds:["junction-point"] },
  towns: { label:"Settlements", layerIds:["settlement-point","settlement-label"] },
  buildings: { label:"3D buildings", layerIds:["atlas-building-volume"] }
};
const state = { map:null, boundary:null, manifest:null, index:[], available:new Set(), terrain:false, ready:false, lastError:0, viewportIndex:[], scene:null, view:null, selected:null, orbitTimer:null, importedKeys:[], visibleEnabled:new Map() };
const status = message => $("map-status-text").textContent = message;
let warningTimer;
const problem = (message, transient=false) => { const el=$("map-error"); el.textContent=message; el.hidden=false;clearTimeout(warningTimer);if(transient)warningTimer=setTimeout(()=>el.hidden=true,9000); };
const reduceMotion=()=>window.matchMedia?.("(prefers-reduced-motion: reduce)").matches||false;
function panel(which,on){
 const stage=$("stage"),k=which==="left"?"left":"right",el=$(k==="left"?"inventory-panel":"inspection-panel");
 stage.dataset[k]=String(on);el.hidden=!on;
 $(k==="left"?"layers-panel":"inspect-panel").setAttribute("aria-expanded",String(on));
 $("fullscreen").textContent=stage.dataset.left==="false"&&stage.dataset.right==="false"?"Show panels":"Map only";
}
function padding(){
 const w=$("stage").clientWidth;
 if(w<700)return {top:36,bottom:132,left:24,right:24};
 return {top:40,bottom:140,left:$("stage").dataset.left==="true"?Math.min(310,w*.29):36,right:$("stage").dataset.right==="true"?Math.min(326,w*.29):36};
}
function stopOrbit(){
 if(state.orbitTimer!==null){clearInterval(state.orbitTimer);state.orbitTimer=null;}
 $("orbit").setAttribute("aria-pressed","false");$("orbit").textContent="Orbit";
}
function go(options){if(!state.ready)return;stopOrbit();state.map.flyTo({...options,padding:padding(),duration:reduceMotion()?0:950});}

const escName = feature => String(feature.properties?.name || feature.properties?.ref || "Unnamed mapped feature");
const empty = () => ({ type:"FeatureCollection", features:[] });
function centerOf(feature) {
  const g=feature.geometry; if(!g) return null;
  if(g.type==="Point") return g.coordinates;
  if(g.type==="LineString") return g.coordinates[Math.floor(g.coordinates.length/2)];
  if(g.type==="MultiLineString" && g.coordinates[0]?.length) return g.coordinates[0][Math.floor(g.coordinates[0].length/2)];
  if(g.type==="Polygon"||g.type==="MultiPolygon"){
    const ring=g.type==="Polygon"?g.coordinates[0]:g.coordinates[0]?.[0];
    if(!ring?.length)return null;
    const pts=ring.filter(p=>Number.isFinite(p[0])&&Number.isFinite(p[1]));
    if(!pts.length)return null;return pts.reduce((a,p)=>[a[0]+p[0]/pts.length,a[1]+p[1]/pts.length],[0,0]);
  }
  return null;
}
function fitBoundary() {
  if(!state.map) return;stopOrbit();
  if(state.boundary) {
    const points=state.boundary.features.flatMap(f=>f.geometry.type==="MultiPolygon"?f.geometry.coordinates.flat(2):f.geometry.type==="Polygon"?f.geometry.coordinates.flat():[]);
    const bounds=new maplibregl.LngLatBounds();
    for(const p of points) if(Number.isFinite(p[0])&&Number.isFinite(p[1])) bounds.extend(p);
    if(!bounds.isEmpty()){state.map.fitBounds(bounds,{padding:padding(),duration:reduceMotion()?0:900,pitch:state.view?.mode==="network"?0:46,bearing:-15,maxZoom:10});return;}
  }
  // Approximate initial viewing area only, not a boundary.
  go({center:[4.73,8.82],zoom:7.3,bearing:-15,pitch:state.view?.mode==="network"?0:46});
}
function selectFeature(feature, fly=false) {
  const props=feature.properties||{}; const pt=centerOf(feature);state.selected=feature;panel("right",true);
 if(feature.geometry)state.map.getSource("atlas-selection")?.setData({type:"FeatureCollection",features:[{type:"Feature",geometry:feature.geometry,properties:{}}]});
 $("focus").disabled=!pt;$("clear-selection").disabled=false;
  $("feature-name").textContent=escName(feature);
  const dl=document.createElement("dl");
  const fields=[
    ["Type",props.kind||props.highway||props.class||"Mapped feature"],
    ["Reference",props.ref||"Not provided"],
    ["Road / amenity class",props.class||props.highway||"Not provided"],
    ["Surface",props.surface||"Not provided"],
    ["One way",props.oneway===1||props.oneway==="1"?"Yes":props.oneway===0||props.oneway==="0"?"No":"Not provided"],
    ["Render height",Number.isFinite(Number(props.render_height))&&props.render_height!=null?Number(props.render_height).toFixed(1)+" m (provider estimate)":"Not provided"],
    ["OSM ID",props.osm_id||"Not provided"],
    ["Position",pt?Number(pt[1]).toFixed(5)+", "+Number(pt[0]).toFixed(5):"See map geometry"],
    ["Traffic","Unavailable — no live feed"],
    ["Source",props.source||"OpenStreetMap / OpenFreeMap"]
  ];
  for(const [k,v] of fields){
    if(v==="Not provided")continue;
    const dt=document.createElement("dt"),dd=document.createElement("dd");dt.textContent=k;dd.textContent=String(v);dl.append(dt,dd);
  }
  $("feature-detail").replaceChildren(dl);
  if(fly&&pt) go({center:pt,zoom:Math.max(state.map.getZoom(),14),pitch:state.view?.mode==="network"?35:52});
}
function addSource(map,name,data) {
  if(map.getSource(name)) map.getSource(name).setData(data); else map.addSource(name,{type:"geojson",data});
}
function addLayer(map,layer) {
  if(!map.getLayer(layer.id)) map.addLayer(layer);
}
function installInventoryLayers(map, inventory) {
  for(const name of ["boundary","roads","roundabouts","junctions","towns"]) addSource(map,"inventory-"+name,inventory[name]||empty());
  const roadColor=["match",["get","highway"],"motorway","#dcf780","trunk","#c4e977","primary","#9de3a8","secondary","#65cbbd","#52a8a5"];
  addLayer(map,{id:"kwara-fill",source:"inventory-boundary",type:"fill",paint:{"fill-color":"#a7c965","fill-opacity":0.035}});
  addLayer(map,{id:"kwara-border",source:"inventory-boundary",type:"line",paint:{"line-color":"#d4f53c","line-width":2,"line-opacity":0.92}});
  addLayer(map,{id:"roads-halo",source:"inventory-roads",type:"line",minzoom:7,paint:{"line-color":roadColor,"line-width":["interpolate",["linear"],["zoom"],7,2,11,7,15,11],"line-opacity":0.20,"line-blur":3}});
  addLayer(map,{id:"roads-line",source:"inventory-roads",type:"line",minzoom:7,paint:{"line-color":roadColor,"line-width":["interpolate",["linear"],["zoom"],7,0.6,11,1.5,15,3],"line-opacity":0.92}});
  addLayer(map,{id:"round-halo",source:"inventory-roundabouts",type:"circle",minzoom:8,paint:{"circle-radius":10,"circle-color":"#9af988","circle-opacity":0.17,"circle-blur":0.65}});
  addLayer(map,{id:"round-point",source:"inventory-roundabouts",type:"circle",minzoom:8,paint:{"circle-radius":["interpolate",["linear"],["zoom"],8,3,16,6],"circle-color":"#a4fa87","circle-stroke-width":1,"circle-stroke-color":"#123432"}});
  addLayer(map,{id:"junction-point",source:"inventory-junctions",type:"circle",minzoom:12,paint:{"circle-radius":3.5,"circle-color":"#f3cb77","circle-opacity":0.9,"circle-stroke-color":"#4c3722","circle-stroke-width":1}});
  addLayer(map,{id:"settlement-point",source:"inventory-towns",type:"circle",minzoom:7,paint:{"circle-radius":3,"circle-color":"#b5efff","circle-opacity":0.8}});
  // Use the base style's glyphs; if unavailable, the point layer still works.
  if(map.getStyle().glyphs) addLayer(map,{id:"settlement-label",source:"inventory-towns",type:"symbol",minzoom:9,layout:{"text-field":["get","name"],"text-size":11,"text-offset":[0,1.2],"text-anchor":"top"},paint:{"text-color":"#d9f1f6","text-halo-color":"#10232a","text-halo-width":1}});
  addSource(map,"atlas-selection",empty());
  addLayer(map,{id:"atlas-selected-line",source:"atlas-selection",type:"line",filter:["==",["geometry-type"],"LineString"],paint:{"line-color":"#e4fa86","line-width":5,"line-opacity":.9}});
  addLayer(map,{id:"atlas-selected-polygon",source:"atlas-selection",type:"fill",filter:["==",["geometry-type"],"Polygon"],paint:{"fill-color":"#d4f53c","fill-opacity":0.30,"fill-outline-color":"#ecffc7"}});
  addLayer(map,{id:"atlas-selected-point",source:"atlas-selection",type:"circle",filter:["==",["geometry-type"],"Point"],paint:{"circle-radius":10,"circle-color":"#d4f53c","circle-opacity":.24,"circle-stroke-width":2,"circle-stroke-color":"#d4f53c"}});
  const clickLayers=["round-point","junction-point","settlement-point","roads-line"].filter(id=>map.getLayer(id));
  map.on("click",e=>{
    const hit=[[e.point.x-5,e.point.y-5],[e.point.x+5,e.point.y+5]];
    const features=map.queryRenderedFeatures(hit,{layers:clickLayers});
    if(features.length) selectFeature(features[0]);
    else {
      // Inspect actual base-map roads when the supplemental inventory is unavailable.
      const layers=baseSearchLayers(map,true);
      if(layers.length){const found=map.queryRenderedFeatures(hit,{layers});
        if(found.length){const chosen=found.find(f=>["transportation","transportation_name","poi","place"].includes(f.sourceLayer))||found[0];selectFeature(normalizeBase(chosen));}}
    }
  });
  for(const layer of clickLayers){map.on("mouseenter",layer,()=>map.getCanvas().style.cursor="pointer");map.on("mouseleave",layer,()=>map.getCanvas().style.cursor="");}
}
function makeToggle({key,label,sub,color,checked,enabled,change}){
 const row=document.createElement("label");row.className="layer-row";
 const swatch=document.createElement("span");swatch.className="swatch";swatch.style.background=color;
 const text=document.createElement("span");text.className="layer-label";text.textContent=label;
 const detail=document.createElement("small");detail.textContent=sub;text.append(detail);
 const cb=document.createElement("input");cb.type="checkbox";cb.className="layer-toggle";cb.checked=checked;cb.disabled=!enabled;cb.setAttribute("aria-label",label);
 cb.addEventListener("change",()=>change(cb.checked));row.append(swatch,text,cb);$("layer-controls").append(row);
}
function renderLayerControls(){
 if(!state.scene||!state.ready)return;
 $("layer-controls").replaceChildren();
 const v=state.view||{};
 makeToggle({key:"base-roads",label:"Base road network",sub:"Live-loaded map tiles, not inventory",color:"#81dbaf",checked:v.roads,enabled:state.scene.baseRoads.length>0,change:on=>{state.scene.setRoads(on);rebuildViewport();}});
 for(const key of ["boundary","roads","roundabouts","junctions","towns"]){
  const meta=SOURCES[key],has=state.available.has(key);
  makeToggle({key,label:key==="roads"?"Imported major roads":meta.label,sub:has?"Local geographic inventory":"Not imported",color:{boundary:"#d4f53c",roads:"#59d8d4",roundabouts:"#a7ee88",junctions:"#f3cb77",towns:"#d1e6bb"}[key],
   checked:has&&state.visibleEnabled.get(key)!==false,enabled:has,change:on=>{state.visibleEnabled.set(key,on);for(const id of meta.layerIds)if(state.map.getLayer(id))state.map.setLayoutProperty(id,"visibility",on?"visible":"none");}});
 }
 makeToggle({key:"terrain",label:"Elevation relief",sub:v.failed?.has("atlas-dem")?"Source unavailable":"Mapterhorn global DEM",color:"#83a080",checked:v.terrain,enabled:!v.failed?.has("atlas-dem"),change:on=>state.scene.setTerrain(on)});
 makeToggle({key:"buildings",label:"3D building volumes",sub:"Provider heights · zoom 14.5+",color:"#a6d4bd",checked:v.buildings,enabled:v.buildingAvailable,change:on=>state.scene.setBuildings(on)});
}
function baseSearchLayers(map, includeBuildings=false) {
  return (map.getStyle().layers||[]).filter(l=>(["transportation","transportation_name","place","poi"].includes(l["source-layer"]) || includeBuildings&&l["source-layer"]==="building") && ["line","symbol","circle","fill","fill-extrusion"].includes(l.type)).map(l=>l.id);
}
function normalizeBase(f) {
  const p=f.properties||{};
  const layer=f.sourceLayer||f.layer?.["source-layer"];
  return {type:"Feature",geometry:f.geometry,properties:{name:p.name||p["name:en"]||p.ref||(layer==="building"?"Mapped building":null),ref:p.ref,kind:layer==="place"?"Visible settlement":layer==="building"?"Building footprint":layer==="poi"?"Mapped amenity":"Visible map road / feature",class:p.class||p.subclass,surface:p.surface,oneway:p.oneway,render_height:p.render_height,source:"OpenFreeMap / OpenStreetMap (visible tile)"}};
}
function rebuildViewport(){
  if(!state.ready||!state.map.queryRenderedFeatures)return;
  try {
    const layers=baseSearchLayers(state.map);
    const data=layers.length?state.map.queryRenderedFeatures(undefined,{layers}):[];
    const seen=new Set();state.viewportIndex=[];
    updateStreetCounts(state.map);
    for(const raw of data){
      const f=normalizeBase(raw),pt=centerOf(f);
      if(!pt||!f.properties.name||f.properties.kind==="Building footprint")continue;
      const key=f.properties.kind+"|"+f.properties.name;
      if(seen.has(key))continue;seen.add(key);state.viewportIndex.push(f);
      if(state.viewportIndex.length>=1000)break;
    }
    $("search").disabled=false;
    $("search-scope").textContent=state.index.length?"Imported inventory plus visible map names.":"Visible map names only. Zoom or pan to search another area.";
    $("viewport-status").textContent=state.viewportIndex.length.toLocaleString()+" distinct named features in the visible map (up to 1,000). Not a statewide count.";
    if($("search").value.trim())searchInventory();
  }catch(error){console.warn("Visible map search unavailable",error);}
}
// These are counts of visible tile fragments; repeated geometries from
// tiles or multiple styles are not distinct physical objects.
function updateStreetCounts(map){
 const detailed=map.getZoom()>=14;
 $("street-zoom").textContent=state.view?.mode!=="street"?"Use Street detail":detailed?"Visible only":"Zoom 14+";
 const metrics=[["street-road-count","atlas-street-roads"],["street-building-count","atlas-street-footprints"],["street-poi-count","atlas-street-amenities"]];
 for(const [element,layer] of metrics){
   if(!detailed||(element!=="street-road-count"&&map.getZoom()<15)||(element==="street-road-count"&&!state.view?.roads)||!map.getLayer(layer)||state.view?.mode!=="street"){$(element).textContent="—";continue;}
   try{const rows=map.queryRenderedFeatures(undefined,{layers:[layer]});$(element).textContent=rows.length.toLocaleString();}
   catch(_){$(element).textContent="—";}
 }
}
function searchInventory() {
  const query=$("search").value.trim().toLowerCase(); const out=$("search-results");out.replaceChildren();
  if(query.length<2)return;
  const seen=new Set();const matches=[...state.index,...state.viewportIndex].filter(f=>[escName(f),f.properties?.kind,f.properties?.ref,f.properties?.osm_id].filter(Boolean).join(" ").toLowerCase().includes(query)).filter(f=>{const k=escName(f)+"|"+(f.properties?.kind||"");if(seen.has(k))return false;seen.add(k);return true;}).slice(0,25);
  if(!matches.length){out.textContent="No matches in imported inventory or current visible map. Try another zoom or area.";return;}
  for(const feature of matches){const btn=document.createElement("button");btn.type="button";btn.className="result";btn.textContent=escName(feature);const detail=document.createElement("small");detail.textContent=feature.properties?.kind||"OSM feature";btn.append(detail);btn.addEventListener("click",()=>selectFeature(feature,true));out.append(btn);}
}
async function readJSON(name){
  const response=await fetch("./data/"+name,{cache:"no-cache"});
  if(!response.ok) throw Error(name+" HTTP "+response.status);
  const payload=await response.json();return payload;
}
async function loadInventory(){
  const loaded={};state.index=[];state.boundary=null;state.manifest=null;
  const keys=["boundary","roads","roundabouts","junctions","towns"];
  for(const key of keys){state.available.delete(key);if(key!=="boundary")$("count-"+key).textContent="—";}
  $("boundary-credit").hidden=true;
  try{
    const manifest=await readJSON("manifest.json");
    if(manifest.region!=="NG-KW"||![1,2].includes(manifest.schema)||manifest.schema===1&&manifest.source!=="OpenStreetMap")throw Error("Unrecognized inventory manifest");
    // A legacy manifest remains all-or-nothing. A staged manifest admits verified independent layers.
    const entries=manifest.schema===1?Object.fromEntries(keys.map(k=>[k,{file:k+".geojson",count:manifest.counts?.[k],source:"OpenStreetMap",license:"ODbL 1.0",timestamp:manifest.osm_timestamp}])):manifest.layers||{};
    for(const key of keys){
      const item=entries[key];if(!item)continue;
      try {
        if(!["OpenStreetMap","geoBoundaries gbOpen"].includes(item.source)||!item.license||(!/^([a-z]+)(-[0-9a-f]{16})?\.geojson$/.test(item.file))||!item.file.startsWith(key))throw Error("Invalid layer metadata");
        const file=await readJSON(item.file);
        if(file.type!=="FeatureCollection"||!Array.isArray(file.features)||file.features.length!==item.count)throw Error("Count mismatch");
        loaded[key]=file;
      }catch(e){if(manifest.schema===1)throw e; console.warn("Skipped invalid layer",key,e);}
    }
    state.manifest=manifest;state.boundary=loaded.boundary||null;
    for(const [k,fc] of Object.entries(loaded)){
      state.available.add(k);
      if(k!=="boundary"){$("count-"+k).textContent=fc.features.length.toLocaleString();state.index.push(...fc.features);}
    }
    const imported=Object.keys(loaded);state.importedKeys=imported;
    $("inventory-status").textContent=imported.length?imported.length+" / 5 loaded":"No layers loaded";
    $("provenance").textContent=imported.length?imported.map(k=>k+": "+entries[k].source+" ("+entries[k].license+")"+(entries[k].attribution?" · "+entries[k].attribution:"")+(entries[k].timestamp?" · "+entries[k].timestamp:"")).join(" | "):"OpenFreeMap / OpenStreetMap base map.";
    $("boundary-credit").hidden=!loaded.boundary||entries.boundary.source!=="geoBoundaries gbOpen";
    rebuildViewport();return loaded;
  }catch(e){
    $("inventory-status").textContent="Tiles only";
    $("provenance").textContent="OpenFreeMap / OpenStreetMap base map. Run staged inventory import; no synthetic substitute.";
    console.warn("Inventory unavailable",e);return {};
  }
}
function updateCamera(){
 if(!state.ready)return;
 const m=state.map,c=m.getCenter();
 $("coords").textContent=c.lat.toFixed(4)+"° N  "+c.lng.toFixed(4)+"° E";
 $("zoom-readout").textContent="Zoom "+m.getZoom().toFixed(1);
 $("bearing-readout").textContent="Bearing "+Math.round((m.getBearing()+360)%360)+"°";
 $("pitch-readout").textContent="Pitch "+Math.round(m.getPitch())+"°";
 let altitude=null;
 try{if(state.view?.terrain)altitude=m.queryTerrainElevation?.(c);}catch(_){}
 $("elevation-readout").textContent=Number.isFinite(altitude)?"DEM "+Math.round(altitude)+" m":"DEM —";
}
function showScene(v){
 state.view=v;
 document.querySelectorAll("[data-mode]").forEach(el=>el.setAttribute("aria-pressed",String(el.dataset.mode===v.mode)));
 $("mode-note").textContent=MODE_NOTES[v.mode]+(v.mode==="imagery"&&!v.terrain?" · flat terrain":"");
 status(v.mode==="network"?"Vector map":v.mode==="relief"?"Elevation relief":v.mode==="street"?"Street detail · static map":"Satellite imagery");
 renderLayerControls();updateCamera();
}
function setView(mode){
 if(!state.ready)return;stopOrbit();
 state.scene.setMode(mode);
 state.map.easeTo({pitch:mode==="network"?0:mode==="street"?48:50,bearing:mode==="network"?0:-18,duration:reduceMotion()?0:650});
}
function toggleOrbit(){
 if(!state.ready)return;
 if(state.orbitTimer!==null){stopOrbit();state.map.stop();return;}
 if(reduceMotion()){problem("Orbit is disabled because reduced motion is enabled.",true);return;}
 state.map.stop();$("orbit").setAttribute("aria-pressed","true");$("orbit").textContent="Stop orbit";
 const tick=()=>{if(document.hidden){stopOrbit();return;}state.map.rotateTo(state.map.getBearing()+9,{duration:1700,easing:t=>t});};
 tick();state.orbitTimer=setInterval(tick,1800);
}
function setup(){
 const mapButtons=document.querySelectorAll(".map-tools button");
 mapButtons.forEach(button=>button.disabled=true);
 if(!window.maplibregl){status("Renderer unavailable");problem("MapLibre could not load. Check your internet connection and WebGL support.");return;}
 try{
  const map=new maplibregl.Map({container:"map",style:"https://tiles.openfreemap.org/styles/dark",center:[4.73,8.82],zoom:7.3,pitch:40,bearing:-15,maxPitch:65,minZoom:5,maxZoom:19,renderWorldCopies:false,canvasContextAttributes:{antialias:false,powerPreference:"low-power"},attributionControl:true});
  state.map=map;map.addControl(new maplibregl.NavigationControl({visualizePitch:true}),"top-right");map.addControl(new maplibregl.ScaleControl({unit:"metric"}),"bottom-right");
  if(window.matchMedia?.("(max-width: 760px)").matches)panel("left",false);
  $("layers-panel").onclick=()=>panel("left",$("stage").dataset.left!=="true");
  $("inspect-panel").onclick=()=>panel("right",$("stage").dataset.right!=="true");
  $("close-left").onclick=()=>panel("left",false);$("close-right").onclick=()=>panel("right",false);
  $("fullscreen").onclick=()=>{const hidden=$("stage").dataset.left==="false"&&$("stage").dataset.right==="false";panel("left",hidden);panel("right",false);};
  $("focus").disabled=true;$("clear-selection").disabled=true;
  $("focus").onclick=()=>{const pt=state.selected&&centerOf(state.selected);if(pt)go({center:pt,zoom:Math.max(map.getZoom(),14.5),pitch:50});};
  $("clear-selection").onclick=()=>{state.selected=null;map.getSource("atlas-selection")?.setData(empty());$("feature-name").textContent="No feature selected";$("feature-detail").textContent="Select a mapped road, building, public amenity, settlement or imported feature.";$("focus").disabled=true;$("clear-selection").disabled=true;};
  document.querySelectorAll("[data-mode]").forEach(button=>button.onclick=()=>setView(button.dataset.mode));
  map.on("error",e=>{console.warn("Tile error",e.error);if(state.scene?.handleError(e.sourceId))return;const now=Date.now();if(now-state.lastError>8000){state.lastError=now;status("Some map tiles unavailable");}});
  map.on("load",async()=>{
   $("map-error").hidden=true;
   state.scene=new AtlasScene(map,{onChange:showScene,onWarning:message=>problem(message,true)});state.scene.initialize();
   const inventory=await loadInventory();installInventoryLayers(map,inventory);
   state.ready=true;
   // Default relief is a deliberate visual upgrade; network can be restored with one click or on tile failure.
   state.scene.setMode("relief");fitBoundary();rebuildViewport();
   $("search").disabled=false;
   mapButtons.forEach(button=>button.disabled=false);
  });
  map.on("moveend",()=>{rebuildViewport();updateCamera();});map.on("idle",()=>{rebuildViewport();updateCamera();});
  map.on("move",updateCamera);map.on("dragstart",stopOrbit);map.on("rotatestart",e=>{if(e.originalEvent)stopOrbit();});
  map.on("mousedown",stopOrbit);map.on("touchstart",stopOrbit);map.on("wheel",stopOrbit);
  $("reset").onclick=fitBoundary;
  $("flat").onclick=()=>{stopOrbit();map.easeTo({pitch:0,bearing:0,duration:reduceMotion()?0:450});};
  $("tilt").onclick=()=>{if(!state.ready)return;stopOrbit();state.scene.setBuildings(true);map.easeTo({pitch:57,bearing:-22,duration:reduceMotion()?0:600});};
  $("ilorin").onclick=()=>{if(!state.ready)return;const city=state.index.find(f=>String(f.properties?.name||"").trim().toLowerCase()==="ilorin"&&f.geometry?.type==="Point");state.scene.setMode("street");go({center:city?centerOf(city):[4.55,8.49],zoom:15.3,pitch:57,bearing:-22});};
  // Public area overview presets (not private locations or live observation).
  // Jalala/Tanke bounds: DOI 10.20428/jst.v30i8.3048; campus centre approximation:
  // UNILORIN official 2025 physical infrastructure report.
  const streetPreset=center=>{if(!state.ready)return;state.scene.setMode("street");go({center,zoom:16.6,pitch:52,bearing:-17});};
  $("tanke").onclick=()=>streetPreset([4.63075,8.4744]);
  // Mapped Old Yidi Road frontage near Ago Market (OpenFreeMap POI).
  $("market").onclick=()=>{
    if(!state.ready)return;
    state.scene.setMode("street");
    go({center:[4.54744935,8.49494282],zoom:17.35,pitch:58,bearing:22});
  };
  $("unilorin").onclick=()=>streetPreset([4.674608,8.48743]);
  // Dense cluster identified offline in the local OSM footprint inventory.
  $("blocks").onclick=()=>{
    if(!state.ready)return;
    state.scene.setMode("street");
    go({center:[4.5462616,8.4934874],zoom:17.85,pitch:61,bearing:-33});
  };
  $("orbit").onclick=toggleOrbit;$("search").addEventListener("input",searchInventory);
  document.addEventListener("visibilitychange",()=>{if(document.hidden){stopOrbit();map.stop();}});
  const clock=()=>{$("local-clock").textContent=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Lagos",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(new Date())+" WAT";};
  clock();setInterval(clock,1000);
  window.setTimeout(()=>{if(!state.ready)problem("Map did not initialize. Check network connectivity and WebGL support.");},16000);
 }catch(error){status("WebGL initialization failed");problem("Map renderer unavailable. The original BRIDGER workflow is still accessible.");console.error(error);}
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setup); else setup();
export {state,setup,loadInventory,searchInventory,selectFeature,fitBoundary,toggleOrbit,stopOrbit};
