// Run from frontend with the Vite server on 5194. Changes affect only the recording tab.
import {chromium} from 'playwright-core';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const dir='node_modules/.atlas2/';
mkdirSync(dir,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
const base='http://127.0.0.1:5194';
try {
const p=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1.5,reducedMotion:'reduce'});
p.on('pageerror',e=>console.log(e.message));
p.on('console',m=>{if(['warning','error'].includes(m.type())&&count++<14)console.log(m.text().slice(0,250))});
let count=0;
const failures=[];
p.on('response',r=>{if(r.status()>=400&&/\.(pbf|webp)/.test(r.url())&&!r.url().includes('/fonts/'))failures.push(r.url())});
p.on('requestfailed',r=>{if(count++<8)console.log(r.url(),r.failure())});
await p.route('**/bootstrap.mjs',r=>r.fulfill({contentType:'text/javascript',body:"window.maplibregl=await import('/local-gl/maplibre-gl.mjs');await import('./app.js')"}));
await p.route(/(local-gl|unpkg.com.*dist)\/maplibre-gl[\w.-]+(?:\?.*)?$/,r=>r.fulfill({path:resolve('node_modules/maplibre-gl/dist',new URL(r.request().url()).pathname.split('/').pop()),contentType:r.request().url().endsWith('css')?'text/css':'text/javascript',headers:{'access-control-allow-origin':'*'}}));
// Expose the app's own tile normalizer only in this tab to disambiguate overlapping roads and POIs.
await p.route('**/spatial-command/app.js',async r=>{
 const response=await r.fetch();
 await r.fulfill({response,body:await response.text()+'\nexport {normalizeBase};'});
});
await p.goto(base+'/spatial-command/index.html');
await p.waitForFunction(()=>!!window.maplibregl);
await p.evaluate(async()=>{window.atlas=(await import('./app.js')).state});
console.log('Atlas',await p.evaluate(()=>[!!atlas.map,document.querySelector('#map-status-text').innerText]));
await p.waitForFunction(()=>atlas.scene && atlas.view && document.querySelector('#layer-controls').children.length,null,{timeout:90000});
await p.click('#close-left'); await p.evaluate(()=>atlas.scene.setMode('relief')); // the page itself now opens in City 3D
await p.addStyleTag({content:'.top,.camera-deck,.maplibregl-control-container,#stage>section,#stage>footer,#stage>nav,#map-error{display:none!important} #stage{position:fixed!important;inset:0!important;height:100vh!important} #inspection-panel{top:80px;right:80px;transform:scale(1.22);transform-origin:top right}'});
await p.evaluate(()=>atlas.map.resize());

async function settle(){
 await p.waitForTimeout(250);
 await p.waitForFunction(()=>atlas.map.loaded()&&atlas.map.areTilesLoaded()&&!atlas.map.isMoving(),null,{timeout:90000});
 await p.waitForTimeout(160);
}
if(process.argv.includes('--survey'))for(const id of ['ilorin','tanke','unilorin']){
 await p.evaluate(id=>document.getElementById(id).click(),id);
 for(const z of [15,16,17,18,19]){
 await p.evaluate(z=>{atlas.map.jumpTo({zoom:z,pitch:48})},z);await settle();
 console.log(id,z,JSON.stringify(await p.evaluate(()=>{
 const m=atlas.map,fs=m.queryRenderedFeatures(),layers=['transportation','transportation_name','poi','building','landcover','landuse','park','water'];
 const names=fs.filter(f=>f.properties.name&&['poi','transportation_name'].includes(f.sourceLayer));
 return {counts:layers.map(l=>fs.filter(f=>f.sourceLayer===l).length),vol:fs.filter(f=>f.layer.id==='atlas-building-volume').length,roads:[...new Set(fs.filter(f=>f.sourceLayer==='transportation').map(f=>f.properties.class))],height:fs.find(f=>f.sourceLayer==='building')?.properties,labels:[...new Set(names.map(f=>f.properties.name))].slice(0,7),location:names.filter(f=>f.geometry.type==='Point').slice(0,3).map(f=>[f.properties.name,f.geometry.coordinates]),font:m.getStyle().layers.find(l=>l.layout?.['text-font'])?.layout['text-font']}
 })));
 }
}
if(!process.argv.includes('--survey')){
 await p.addStyleTag({content:'#map-legend,footer,.inspect-actions,.inspect-actions~*,#close-right{display:none!important} #inspection-panel{top:108px;right:56px;bottom:auto;height:auto;width:280px;transform:scale(1.14)}'});
 const log=[];
 async function grab(name){
  await settle();
  const info=await p.evaluate(()=>{
   const m=atlas.map,fs=m.queryRenderedFeatures(),select=id=>fs.filter(f=>f.layer.id===id);
   return {mode:atlas.scene.mode,terrain:!!m.getTerrain(),center:m.getCenter().toArray(),zoom:m.getZoom(),pitch:m.getPitch(),bearing:m.getBearing(),
    boundary:select('kwara-border').length,roads:select('atlas-street-roads').length,labels:select('atlas-street-names').map(f=>f.properties.name),
    volumes:select('atlas-building-volume').reduce((n,f)=>n+(f.geometry.type==='MultiPolygon'?f.geometry.coordinates.length:1),0)};
  });
  if(failures.length||(!info.boundary&&name==='network')||(name==='relief'&&!info.terrain)||(name==='imagery'&&info.mode!=='imagery')||
   (info.mode==='street'&&(!info.roads||(!name.startsWith('tanke')&&!info.volumes))))throw Error(JSON.stringify({name,info,failures}));
  const data=await p.screenshot({type:'jpeg',quality:98});
  if(data.length<50000)throw Error('Sparse frame '+name);
  writeFileSync(dir+name+'.jpg',data);log.push({name,...info});
  if(!/\d$/.test(name)||name.endsWith('0'))console.log(name,info.roads,info.volumes,info.labels.slice(0,3));
 }
 const only=process.argv[2];
 if(!only||only==='region')for(const mode of ['network','relief','imagery']){
  await p.evaluate(mode=>{atlas.scene.setMode(mode);document.getElementById('reset').click()},mode);await grab(mode);
 }
 for(const [id,z0,z1,pitch,bearing,frames] of [['ilorin',15.3,16.9,54,-22,36],['market',17.15,17.8,60,22,44],['blocks',17.45,17.85,61,-33,32],['tanke',15.85,16.24,52,-17,18],['unilorin',16.35,17,55,-17,20]]){
  if(only&&only!==id)continue;
  await p.evaluate(id=>document.getElementById(id).click(),id);await settle();
  for(let j=0;j<=frames;j++){
   await p.evaluate(({u,z0,z1,pitch,bearing,id})=>{
    const m=atlas.map;
    m.jumpTo({zoom:z0+u*(z1-z0),pitch:pitch-(1-u)*(id==='ilorin'?25:6),bearing:bearing+(1-u)*(id==='market'?-30:11)});
   },{u:j/frames,z0,z1,pitch,bearing,id});
   await grab(id+j);
  }
  if(id==='unilorin'){
   await p.evaluate(async()=>{
    const {normalizeBase,selectFeature}=await import('./app.js');
    const f=atlas.map.queryRenderedFeatures().find(f=>f.sourceLayer==='poi'&&/University of Ilorin/i.test(f.properties.name));
    if(!f)throw Error('Missing campus POI');
    selectFeature(normalizeBase(f));
   });
   await grab('inspect');
  }
 }
 writeFileSync(dir+(only||'all')+'.json',JSON.stringify(log,null,2));
}
}finally{await browser.close()}
