// Independent map presentation controller, intentionally not tied to the inventory loader.
// Only tile-backed real geometry is shown; no invented buildings or traffic.
import {AMENITY_GROUPS,DEFAULT_HEIGHT,ROAD_GROUPS,STREET_MODES,amenityFilter,roadFilter} from "./atlas-core.mjs";
const roadColors=fallback=>["match",["get","class"],...ROAD_GROUPS.slice(0,3).flatMap(g=>[g.classes,g.map]),fallback];
const amenityColors=["match",["get","subclass"],...AMENITY_GROUPS.flatMap(g=>[g.classes,g.color]),["match",["get","class"],...AMENITY_GROUPS.flatMap(g=>[g.classes,g.color]),"#d4f53c"]];
const VOLUME_FILTER=["all",["has","render_height"],[">",["to-number",["get","render_height"],0],0],["!=",["get","hide_3d"],true]];
export const DEM = {type:"raster-dem",url:"https://tiles.mapterhorn.com/tilejson.json",tileSize:512,encoding:"terrarium",maxzoom:12,attribution:'<a href="https://mapterhorn.com/attribution/">Mapterhorn terrain / source credits</a>'};
export const IMAGERY = {type:"raster",tiles:["https://tiles.mapterhorn.com/imagery/{z}/{x}/{y}.webp"],tileSize:512,maxzoom:13,attribution:'<a href="https://mapterhorn.com/attribution/">Copernicus Sentinel-2 / Mapterhorn</a>'};
export const TERRAIN_SCALE=1.2;
export const MODE_NOTES={
 network:"OpenStreetMap vector network · mapped geometry, not live movement",
 relief:"Mapterhorn DEM relief · elevation model, not surveyed road heights",
 imagery:"Copernicus Sentinel-2 imagery · 10 m global source, not live or street-level",
 city:"Sentinel-2 ground (10 m), mapped roads and footprints · heights may be estimated",
 street:"Mapped footprints · heights may be estimated"
};
const visible=(map,id,on)=>{if(map.getLayer(id))map.setLayoutProperty(id,"visibility",on?"visible":"none");};
export class AtlasScene{
 constructor(map,{onChange=()=>{},onWarning=()=>{}}={}){
  this.map=map;this.onChange=onChange;this.onWarning=onWarning;this.mode="network";this.terrain=false;this.buildings=false;this.buildingAvailable=false;
  this.symbols=[];
  this.baseRoads=[];this.streetLayers=[];this.streetAvailable=false;this.baseFills=[];this.baseBuildingFills=[];this.fills=new Map();this.failed=new Set();this.roads=true;
  this.roadLayers=[];this.zoomRanges=new Map();
 }
 initialize(){
  const m=this.map, layers=[...(m.getStyle().layers||[])];
  this.symbols=layers.filter(l=>l.type==="symbol"&&l.layout?.visibility!=="none").map(l=>l.id);
  this.baseRoads=layers.filter(l=>l["source-layer"]==="transportation"&&l.type==="line").map(l=>l.id);
  this.baseFills=layers.filter(l=>l.type==="fill"&&l["source-layer"]!=="building").map(l=>l.id);
  this.baseBuildingFills=layers.filter(l=>l.type==="fill"&&l["source-layer"]==="building").map(l=>l.id);
  this.fills=new Map(layers.map(l=>[l.id,l.layout?.visibility||"visible"]));
  this.zoomRanges=new Map(layers.map(l=>[l.id,[l.minzoom??0,l.maxzoom??24]]));
  for(const l of layers){
   try{
    if(l.type==="background")m.setPaintProperty(l.id,"background-color","#0a1719");
    if(l.type==="fill"&&["water","landcover","landuse","park"].includes(l["source-layer"]))m.setPaintProperty(l.id,"fill-color",l["source-layer"]==="water"?"#134650":l["source-layer"]==="landcover"?"#16332f":"#12282a");
    if(this.baseRoads.includes(l.id)){
      m.setPaintProperty(l.id,"line-color",roadColors("#35595c"));
      // Preserve the provider's map-width scaling; only brighten the visual hierarchy.
    }
   }catch(_){}
  }
  // The detailed overlays use the same vector source, so they remain available
  // without any new remote provider or statewide Overpass extraction.
  this.installStreetLayers(layers);
  // Draw a restrained halo from the actual vector transportation source even
  // when the independently imported statewide road inventory is unavailable.
  const transport=layers.find(l=>l["source-layer"]==="transportation"&&l.type==="line");
  if(transport){try{
    m.addLayer({id:"atlas-network-halo",source:transport.source,"source-layer":"transportation",type:"line",minzoom:6,filter:["in",["get","class"],["literal",["motorway","trunk","primary","secondary","tertiary"]]],paint:{"line-color":"#7fd6c4","line-width":["interpolate",["linear"],["zoom"],6,2,12,6,16,10],"line-blur":2.5,"line-opacity":0.16}},transport.id);
    this.baseRoads.push("atlas-network-halo");
  }catch(e){console.warn("Road halo unavailable",e);}}
  const buildingSource=layers.find(l=>l["source-layer"]==="building")?.source;
  try{
   if(!buildingSource&&!m.getSource("atlas-buildings"))m.addSource("atlas-buildings",{type:"vector",url:"https://tiles.openfreemap.org/planet"});
   const firstLabel=layers.find(l=>l.type==="symbol")?.id;
   m.addLayer({id:"atlas-building-volume",type:"fill-extrusion",source:buildingSource||"atlas-buildings","source-layer":"building",minzoom:14,filter:VOLUME_FILTER,layout:{visibility:"none"},paint:{"fill-extrusion-color":["interpolate",["linear"],["to-number",["get","render_height"],0],0,"#6f8f90",5,"#84a3a2",12,"#b9d0cb",45,"#f4fbf6"],"fill-extrusion-height":["to-number",["get","render_height"],0],"fill-extrusion-base":["max",0,["to-number",["get","render_min_height"],0]],"fill-extrusion-opacity":1,"fill-extrusion-vertical-gradient":true}},firstLabel);
   // Draw after the provider's dark fills, then place street text above roofs.
   for(const id of [...this.streetLayers,"atlas-building-volume","atlas-street-names","atlas-street-amenities","atlas-street-amenity-label"]){
    if(m.getLayer(id))m.moveLayer(id);
   }
   this.buildingAvailable=true;
   m.setLight?.({anchor:"viewport",color:"#f2fffb",intensity:.42,position:[1.2,215,38]});
  }catch(e){console.warn("Building extrusion unavailable",e);}
  // Every line or name layer that carries a road class, with its provider filter, for the class filter.
  this.roadLayers=(m.getStyle().layers||[]).filter(l=>l.type==="line"&&l["source-layer"]==="transportation"||l["source-layer"]==="transportation_name").map(l=>[l.id,l.filter]);
  this.emit();
 }
 installStreetLayers(layers){
  const m=this.map;
  const transport=layers.find(l=>l["source-layer"]==="transportation"&&l.type==="line");
  const building=layers.find(l=>l["source-layer"]==="building");
  const poi=layers.find(l=>l["source-layer"]==="poi");
  const named=layers.find(l=>l["source-layer"]==="transportation_name");
  const source=transport?.source||building?.source||poi?.source;
  if(!source)return;
  const firstLabel=layers.find(l=>l.type==="symbol")?.id;
  const add=(layer,before)=>{
   try{m.addLayer({...layer,layout:{...(layer.layout||{}),visibility:"none"}},before);this.streetLayers.push(layer.id);}
   catch(e){console.warn("Street layer unavailable",layer.id,e);}
  };
  const roadFilter=["in",["get","class"],["literal",["motorway","trunk","primary","secondary","tertiary","minor","service","path","track"]]];
  // A separate street base leaves the regional palette intact on return.
  add({id:"atlas-street-base",type:"background",minzoom:14,paint:{"background-color":"#0f1d20"}},firstLabel);
  for(const [key,color] of Object.entries({landuse:"#14272b",landcover:"#17382f",park:"#1c4637",water:"#14525f"})){
   add({id:"atlas-street-"+key,type:"fill",source,"source-layer":key,minzoom:14,paint:{"fill-color":color,"fill-opacity":.88}},firstLabel);
  }
  const width=["match",["get","class"],["primary","trunk","motorway"],11,["secondary","tertiary"],8,"minor",5,"service",3,1.5];
  // City view only: a soft halo, so main roads read as light over the darkened imagery.
  add({id:"atlas-city-road-glow",type:"line",source,"source-layer":"transportation",minzoom:11,filter:["in",["get","class"],["literal",["motorway","trunk","primary","secondary","tertiary"]]],layout:{"line-join":"round","line-cap":"round"},paint:{"line-color":roadColors("#45d3ce"),"line-width":["interpolate",["linear"],["zoom"],11,5,14,14,17,34],"line-blur":["interpolate",["linear"],["zoom"],11,4,14,11,17,26],"line-opacity":.5}},firstLabel);
  for(const casing of [true,false]){
   const size=["+",width,casing?2:0];
   add({id:casing?"atlas-street-road-casing":"atlas-street-roads",type:"line",source,"source-layer":"transportation",minzoom:14,filter:roadFilter,
    layout:{"line-join":"round","line-cap":"round"},paint:{
     "line-color":casing?"#060f11":roadColors(["match",["get","class"],"minor","#55706f","#3f5859"]),
     "line-width":["interpolate",["exponential",2],["zoom"],14,["*",size,.22],17,size,19,["*",size,4]]
    }},firstLabel);
  }
  add({id:"atlas-street-footprints",type:"fill",source:building?.source||source,"source-layer":"building",minzoom:14,paint:{"fill-color":"#6f8f8f","fill-opacity":.9,"fill-outline-color":"#1b3033"}},firstLabel);
  // Dedicated named road label layer and public amenity markers. Source tags only.
  if(m.getStyle().glyphs){
   add({id:"atlas-street-names",type:"symbol",source:named?.source||source,"source-layer":"transportation_name",minzoom:15.5,filter:["any",["has","name"],["has","ref"]],layout:{"symbol-placement":"line","text-field":["coalesce",["get","name"],["get","ref"],""],"text-font":["Noto Sans Regular"],"text-size":["interpolate",["linear"],["zoom"],15,12,18,18],"symbol-spacing":340,"text-max-angle":35,"text-padding":4},paint:{"text-color":"#eef3ee","text-halo-color":"#0a1719","text-halo-width":1.8}});
   const publicFilter=amenityFilter(new Set(AMENITY_GROUPS.map(g=>g.id)));
   add({id:"atlas-street-amenities",type:"circle",source:poi?.source||source,"source-layer":"poi",minzoom:14,filter:publicFilter,paint:{"circle-radius":4.5,"circle-color":amenityColors,"circle-stroke-width":1.5,"circle-stroke-color":"#07130f"}},firstLabel);
   add({id:"atlas-street-amenity-label",type:"symbol",source:poi?.source||source,"source-layer":"poi",minzoom:15.7,filter:publicFilter,layout:{"text-field":["get","name"],"text-offset":[0,1],"text-font":["Noto Sans Regular"],"text-size":["interpolate",["linear"],["zoom"],15,12,18,16],"text-anchor":"top","text-max-width":14},paint:{"text-color":"#e5f4ca","text-halo-color":"#0b231d","text-halo-width":2}});
  }
  this.streetAvailable=this.streetLayers.includes("atlas-street-roads");
 }
 showStreet(on){
  // Street names replace the provider labels from zoom 14; below that the regional labels stay.
  for(const id of this.symbols){
   const [min,max]=this.zoomRanges.get(id)||[0,24];
   if(min>=14)visible(this.map,id,!on);else this.map.setLayerZoomRange(id,min,on?Math.min(14,max):max);
  }
  const city=this.mode==="city",ground=/^atlas-street-(base|landuse|landcover|park|water)$/;
  for(const id of this.streetLayers)visible(this.map,id,Boolean(on&&!(city?ground.test(id):id.startsWith("atlas-city"))&&(!(id.includes("road")||id==="atlas-street-names")||this.roads)));
 }
 firstOverlay(){
  return (this.map.getStyle().layers||[]).find(l=>l.type==="line"||l.type==="symbol"||l.type==="fill-extrusion")?.id;
 }
 prepareDEM(){
  const m=this.map;
  if(this.failed.has("atlas-dem"))throw Error("Terrain source failed");
  if(!m.getSource("atlas-dem"))m.addSource("atlas-dem",DEM);
  if(!m.getLayer("atlas-hillshade"))m.addLayer({id:"atlas-hillshade",source:"atlas-dem",type:"hillshade",layout:{visibility:"none"},paint:{"hillshade-shadow-color":"#051813","hillshade-highlight-color":"#98b28c","hillshade-accent-color":"#142921","hillshade-exaggeration":0.45}},this.firstOverlay());
 }
 prepareImagery(){
  const m=this.map;
  if(this.failed.has("atlas-imagery"))throw Error("Imagery source failed");
  if(!m.getSource("atlas-imagery"))m.addSource("atlas-imagery",IMAGERY);
  if(!m.getLayer("atlas-satellite"))m.addLayer({id:"atlas-satellite",source:"atlas-imagery",type:"raster",layout:{visibility:"none"},paint:{"raster-opacity":0.9,"raster-brightness-max":0.82,"raster-saturation":-0.13}},this.firstOverlay());
 }
 setRoads(on){this.roads=Boolean(on);for(const id of this.baseRoads)visible(this.map,id,on);this.showStreet(STREET_MODES.includes(this.mode));this.emit();}
 setRoadGroups(ids){for(const [id,original] of this.roadLayers)if(this.map.getLayer(id))this.map.setFilter(id,roadFilter(original,ids));}
 setAmenityGroups(ids){for(const id of ["atlas-street-amenities","atlas-street-amenity-label"])if(this.map.getLayer(id))this.map.setFilter(id,amenityFilter(ids));}
 // Show only volumes whose height differs from the value repeated across nearly all footprints.
 setVariedHeights(on){if(this.map.getLayer("atlas-building-volume"))this.map.setFilter("atlas-building-volume",on?[...VOLUME_FILTER,["!=",["to-number",["get","render_height"],0],DEFAULT_HEIGHT]]:VOLUME_FILTER);}
 // Darker volumes over imagery, so roads and labels stay the brightest thing in the city view.
 tintVolumes(city){
  const [low,usual,mid]=city?["#4f6d74","#5f8088","#a9c4c0"]:["#6f8f90","#84a3a2","#b9d0cb"];
  if(this.map.getLayer("atlas-building-volume"))this.map.setPaintProperty("atlas-building-volume","fill-extrusion-color",["interpolate",["linear"],["to-number",["get","render_height"],0],0,low,5,usual,12,mid,45,"#f4fbf6"]);
 }
 // Building detail replaces these volumes inside a pilot area; flattened, they stay as plain footprints.
 setFlat(on){
  if(!this.map.getLayer("atlas-building-volume"))return;
  this.map.setPaintProperty("atlas-building-volume","fill-extrusion-height",on?0:["to-number",["get","render_height"],0]);
  this.map.setPaintProperty("atlas-building-volume","fill-extrusion-base",on?0:["max",0,["to-number",["get","render_min_height"],0]]);
 }
 // Focus mode: neighbours recede so the selected building stands out.
 setDim(on){
  if(!on)this.tintVolumes(this.mode==="city");
  else if(this.map.getLayer("atlas-building-volume"))this.map.setPaintProperty("atlas-building-volume","fill-extrusion-color","#2b3f43");
 }
 setBuildings(on){
  this.buildings=Boolean(on&&this.buildingAvailable);
  visible(this.map,"atlas-building-volume",this.buildings);
  this.emit();return this.buildings;
 }
 setTerrain(on){
  const m=this.map;
  try{
   if(on){this.prepareDEM();m.setTerrain({source:"atlas-dem",exaggeration:TERRAIN_SCALE});visible(m,"atlas-hillshade",true);}
   else{m.setTerrain(null);visible(m,"atlas-hillshade",false);}
   this.terrain=Boolean(on);this.emit();return true;
  }catch(error){this.terrain=false;try{m.setTerrain(null);visible(m,"atlas-hillshade",false);}catch(_){}this.emit();this.onWarning("Elevation source unavailable. Flat map remains active.");return false;}
 }
 setMode(mode){
  if(!Object.hasOwn(MODE_NOTES,mode))return;
  const city=mode==="city";
  if(mode==="imagery"||city){
   try{
    this.prepareImagery();
    // Restore vector fill state when leaving imagery; retain roads and labels above raster.
    for(const id of this.baseFills)visible(this.map,id,false);
    for(const id of this.baseBuildingFills)visible(this.map,id,false);
    visible(this.map,"atlas-satellite",true);
    for(const [key,value] of Object.entries(city?{"raster-brightness-max":.5,"raster-saturation":-.3,"raster-contrast":.12}:{"raster-brightness-max":.82,"raster-saturation":-.13,"raster-contrast":0}))this.map.setPaintProperty("atlas-satellite",key,value);
    // Terrain and thousands of extrusions together are too heavy for integrated graphics.
    this.mode=mode;this.tintVolumes(city);this.setBuildings(city);this.showStreet(city);this.setTerrain(!city);
   }catch(error){this.onWarning("Satellite imagery unavailable. Showing the vector map.");this.setMode(city?"street":"network");return;}
  }else{
   visible(this.map,"atlas-satellite",false);
   for(const id of [...this.baseFills,...this.baseBuildingFills])visible(this.map,id,this.fills.get(id)!=="none");
   this.mode=mode;this.showStreet(mode==="street");this.setTerrain(mode==="relief");
   this.tintVolumes(false);
   if(mode==="street")this.setBuildings(true);
   else this.setBuildings(false);
   if(mode==="relief"&&!this.terrain)this.mode="network";
  }
  this.emit();
 }
 handleError(source){
  // Fail once for a source in this session; don't continually switch or retry.
  if(!["atlas-imagery","atlas-dem"].includes(source)||this.failed.has(source))return false;
  this.failed.add(source);
  if(source==="atlas-imagery"&&this.mode==="city"){this.setMode("street");this.onWarning("Satellite tiles failed; showing Street detail.");}
  if(source==="atlas-imagery"&&this.mode==="imagery"){this.setMode("network");this.onWarning("Satellite tiles failed; returned to network view.");}
  if(source==="atlas-dem"&&this.terrain){const wasRelief=this.mode==="relief";this.setTerrain(false);if(wasRelief)this.setMode("network");this.onWarning("Terrain tiles failed; flat map remains usable.");}
  return true;
 }
 emit(){this.onChange({mode:this.mode,terrain:this.terrain,buildings:this.buildings,buildingAvailable:this.buildingAvailable,streetAvailable:this.streetAvailable,roads:this.roads,failed:new Set(this.failed)});}
}
