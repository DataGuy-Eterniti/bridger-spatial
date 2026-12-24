// Run from frontend with the Vite server on 5194. Changes affect only the recording tab.
import {chromium} from 'playwright-core';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
const dir='node_modules/.atlas/';
mkdirSync(dir,{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});
const base='http://127.0.0.1:5194';
try {
const p=await browser.newPage({viewport:{width:1536,height:864},deviceScaleFactor:1.5,reducedMotion:'reduce'});
p.on('pageerror',e=>console.log(e.message));
p.on('console',m=>{if(['warning','error'].includes(m.type())&&count++<14)console.log(m.text().slice(0,250))});
let count=0;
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
async function shot(name){
 await p.waitForTimeout(550);
 await p.waitForFunction(()=>atlas.map.loaded() && atlas.map.areTilesLoaded() && !atlas.map.isMoving(),null,{timeout:90000});
 await p.waitForTimeout(400);
 const info=await p.evaluate(()=>{const m=atlas.map;return [atlas.scene.mode,m.getCenter().toArray(),m.getZoom(),m.getPitch(),m.queryRenderedFeatures({layers:['atlas-building-volume']}).length,document.querySelector('#feature-name').innerText]});
 console.log(name,info);
 if(['network','relief','imagery'].includes(name)&&info[0]!==name)throw Error('Layer unavailable');
 if(name==='network'&&!await p.evaluate(()=>atlas.map.queryRenderedFeatures({layers:['kwara-border']}).length))throw Error('Missing Kwara boundary');
 if(name==='volumes'&&!info[4])throw Error('No rendered building volumes');
 if(name==='relief'&&!await p.evaluate(()=>atlas.map.getTerrain()))throw Error('No elevation source');
 await p.screenshot({path:dir+name+'.png'});
}
async function sequence(id){
 await p.evaluate(()=>{const m=atlas.map;window.dest={zoom:m.getZoom(),bearing:m.getBearing(),pitch:m.getPitch()}});
 for(let i=0;i<=30;i++){
  await p.evaluate(({i,id})=>{
   const u=1-i/30;
   atlas.map.jumpTo({zoom:dest.zoom-u*(id==='ilorin'?1.65:.72),bearing:dest.bearing+u*24,pitch:dest.pitch-u*21});
  },{i,id});
  await p.waitForFunction(()=>atlas.map.loaded()&&atlas.map.areTilesLoaded());
  await p.locator('#map canvas').screenshot({path:dir+id+i+'.jpg',quality:97});
 }
 console.log('Camera sequence',id);
}
const campusOnly=process.argv.includes('--campus');
for(const mode of campusOnly?[]:['network','imagery','relief']){
 await p.evaluate(mode=>{atlas.scene.setMode(mode);document.querySelector('#reset').click()},mode);
 await shot(mode);
}
for(const id of campusOnly?['unilorin']:['ilorin','tanke','unilorin']){
 await p.evaluate(id=>document.getElementById(id).click(),id);
 await shot(id);
 if(id!=='unilorin')await sequence(id);
 if(id==='ilorin'){
 await p.evaluate(()=>{atlas.scene.setBuildings(false);atlas.map.jumpTo({pitch:12,zoom:16.3})});await shot('footprints');
 await p.evaluate(()=>{atlas.scene.setBuildings(true);atlas.map.jumpTo({pitch:58})});await shot('volumes');
 }
}
await p.evaluate(async()=>{
 const m=atlas.map;
 const features=m.queryRenderedFeatures([[280,150],[1100,640]]);
 const feature=features.find(f=>f.sourceLayer==='poi'&&/University of Ilorin/i.test(f.properties.name)&&f.geometry.type==='Point');
 const building=features.find(f=>f.sourceLayer==='building'&&f.geometry.type==='Polygon');
 const {normalizeBase,selectFeature}=await import('./app.js');
 selectFeature(normalizeBase(feature||building));
});
await p.waitForSelector('#inspection-panel',{timeout:4000});
await shot('inspect');
}finally{await browser.close()}

