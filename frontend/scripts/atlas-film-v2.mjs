// Offline composition from Edge captures. Run from frontend after both capture scripts.
import {chromium} from 'playwright-core';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
const review=process.argv.includes('--review');
const dir='node_modules/.atlas2/',gallery='../docs/assets/screens/atlas-v2/',out='../results/media/BRIDGER-Atlas-Cinematic-v2.mp4';
for(const path of [gallery,'../results/media'])mkdirSync(path,{recursive:true});
const assets=process.env.ATLAS_ASSETS||'../../bridger-atlas-film-v2';
const shots=[
 [0,'network'],[3.1,'network','Kwara, Nigeria'],[5.2,'relief','Terrain and roads'],[8.7,'imagery','Sentinel-2','Regional imagery  /  10 m'],
 [11.9,'ilorin','Ilorin','City centre',36],[19.4,'market','Old Yidi Road','Ilorin  /  Near Ago Market',44],
 [23.4,'blocks','Ilorin','Street-level geography',32],
 [27.5,'tanke','Tanke','Local streets',18],[31.7,'unilorin','UNILORIN','University of Ilorin',20],
 [33.6,'inspect','UNILORIN','Feature inspector'],[35.8,'flow'],[40.2,'end']
];
const output=review?out.replace('.mp4','.review.mp4'):out;
const browser=await chromium.launch({channel:'msedge',args:['--disable-gpu']});
try{
const page=await browser.newPage();
await page.evaluate(()=>{
 window.images={};window.c=document.createElement('canvas');c.width=1920;c.height=1080;
 window.ctx=c.getContext('2d',{alpha:false,willReadFrequently:true});
});
async function load(id,file=dir+id+'.png',type='png'){
 const data='data:image/'+type+';base64,'+readFileSync(file).toString('base64');
 await page.evaluate(async([id,data])=>{const im=new Image();im.src=data;await im.decode();images[id]=im},[id,data]);
}
await load('logo','public/brand/primary-horizontal-lime.svg','svg+xml');
await load('pico',assets+'/brand/pico-space-program.svg','svg+xml');
for(const id of ['network','relief','imagery','inspect'])await load(id,dir+id+'.jpg','jpeg');
for(const j of [1,3,5,8,9,10,11])await load('flow'+j,'node_modules/.atlas/flow'+j+'.png');
await page.evaluate(shots=>{
 const g=ctx,lime='#d4f53c',white='#f3f7f3',dark='#061011';
 const clamp=x=>Math.min(1,Math.max(0,x)),ease=x=>clamp(x)**2*(3-2*clamp(x));
 function rect(x,y,w,h,color){g.fillStyle=color;g.fillRect(x,y,w,h)}
 function label(s,x,y,size,color=white,weight=600,spacing=0,align='left'){
  g.font=weight+' '+size+'px "Segoe UI",Arial';g.textAlign=align;g.letterSpacing=spacing+'px';g.fillStyle=color;g.fillText(s,x,y);
 }
 // Build one high-resolution horizontal mark. Measure the SVG letters only,
 // excluding the taller symbol and the transparent margins of the viewBox.
 const stamp=document.createElement('canvas'),scale=4;
 stamp.width=560*scale;stamp.height=102*scale;
 const ink=stamp.getContext('2d');
 ink.drawImage(images.logo,0,0,352*scale,102*scale);
 const pixels=ink.getImageData(0,0,stamp.width,stamp.height).data;
 let top=stamp.height,bottom=0,right=0;
 for(let y=0;y<stamp.height;y++)for(let x=100*scale;x<352*scale;x++){
  if(pixels[(y*stamp.width+x)*4+3]>127){
   top=Math.min(y,top);bottom=Math.max(y,bottom);right=Math.max(right,x);
  }
 }
 ink.font='600 '+44*scale+'px "Segoe UI",Arial';
 ink.letterSpacing=7*scale+'px';ink.fillStyle=white;
 const metrics=ink.measureText('ATLAS');
 const axis=(top+bottom+1)/2;
 const start=right+32*scale+metrics.actualBoundingBoxLeft;
 ink.fillText('ATLAS',start,axis+(metrics.actualBoundingBoxAscent-metrics.actualBoundingBoxDescent)/2);
 const width=Math.ceil(start+metrics.actualBoundingBoxRight)+2;
 function branding(card,opacity,t){
  if(!opacity)return;
  const ratio=(card?560:193)/(352*scale);
  const x=card?960-width*ratio/2:76,y=(card?354:69)-axis*ratio;
  g.save();g.globalAlpha=opacity;
  if(t<1.3){
   g.beginPath();g.rect(x,y,352*scale*ratio*ease(t/.85),stamp.height*ratio);g.clip();
   g.drawImage(stamp,x,y,stamp.width*ratio,stamp.height*ratio);g.restore();
   g.save();g.globalAlpha=opacity*ease((t-.52)/.77);
   g.beginPath();g.rect(x+352*scale*ratio,y,width*ratio,stamp.height*ratio);g.clip();
  }
  g.drawImage(stamp,x,y,stamp.width*ratio,stamp.height*ratio);g.restore();
 }
 function scene(i,t){
  const [start,id,title,sub,last]=shots[i],d=t-start,u=clamp(d/((shots[i+1]?.[0]??45)-start)),v=ease(d/.65);
  g.save();rect(0,0,1920,1080,dark);
  function draw(key,z=1){const im=images[key],w=1920*z,h=w*im.height/im.width;g.drawImage(im,960-w/2,540-h/2,w,h)}
  if(id==='end'){
   rect(810,476,300,2,lime);
   g.globalAlpha=ease((d-.2)/.52);
   g.drawImage(images.pico,671,551,578,578*430/2297);
   label('PICO Space Program · builder project',960,742,35,white,500,0,'center');
   label('© OpenStreetMap contributors  /  OpenFreeMap     ·     GRID3 via geoBoundaries (CC BY 4.0)',960,923,25,'#cad6d3',400,0,'center');
   label('Copernicus Sentinel-2 imagery and terrain via Mapterhorn  /  mapterhorn.com/attribution',960,965,25,'#cad6d3',400,0,'center');
  }else if(id==='flow'){
   const step=[1,3,5,8,9,10,11][[36.5,37.1,37.6,38.2,38.8,39.4].filter(x=>t>=x).length];
   draw('flow'+step,.87);rect(0,0,1920,118,dark);
   label('Simulated agency workflow',465,83,44);label('KW-IRS    /    VIO    /    FRSC',1800,80,26,lime,600,4,'right');
  }else if(!i){
   draw('network',1.2-.16*ease(u));rect(0,0,1920,1080,'#030c0dd9');
   g.globalAlpha=ease((d-.52)/.77);
   label('KWARA, NIGERIA',960,746,27,lime,600,6,'center');
  }else{
   if(last){
    const k=last*(.48*u+.52*ease(u)),j=Math.floor(k);
    draw(id+j);if(j<last){g.globalAlpha=k-j;draw(id+(j+1));g.globalAlpha=1}
   }else draw(id,id==='inspect'?1:1.015+.088*u);
   const grad=g.createLinearGradient(0,0,0,1080);
   for(const [p,c] of [[0,'#031011db'],[.15,'#03101100'],[.64,'#03101100'],[1,'#020909f5']])grad.addColorStop(p,c);
   rect(0,0,1920,1080,grad);
   if(i>=4)label('Mapped footprints · heights may be estimated',1835,80,24,white,500,0,'right');
   g.globalAlpha=v;rect(83,840,67*v,5,lime);
   if(sub)label(sub.toUpperCase(),83,888,23,lime,600,3);
   label(title,79,977+20*(1-v),78,white,600,-2);
   label(i<4?'GRID3  ·  geoBoundaries  /  © OpenStreetMap contributors  /  OpenFreeMap  /  Mapterhorn  ·  Copernicus Sentinel-2':'© OpenStreetMap contributors  /  OpenFreeMap',1835,1031,20,'#d4dedb',500,0,'right');
  }
  g.restore();
 }
 window.frame=n=>{
 let t=n/30,i=shots.findLastIndex(s=>s[0]<=t),d=t-shots[i][0];
 scene(i,t);
 if(i&&d<.36){
 const current=g.getImageData(0,0,1920,1080);
 scene(i-1,t);
 const temp=window.scratch??=document.createElement('canvas');temp.width=1920;temp.height=1080;temp.getContext('2d').putImageData(current,0,0);
 g.globalAlpha=ease(d/.36);g.drawImage(temp,0,0);g.globalAlpha=1;
 }
 // Apply after camera transforms and dissolves. Only the two title cards
 // use the centered size; all footage shares one fixed safe-area anchor.
 const card=1-ease((t-3.1)/.36)+ease((t-40.2)/.36);
 branding(true,card,t);
 branding(false,1-card,t);
 g.globalAlpha=1-Math.min(ease(t/.38),ease((45-t)/.58));rect(0,0,1920,1080,dark);g.globalAlpha=1;
 return c.toDataURL('image/jpeg',.96).split(',')[1];
 };
},shots);
if(process.argv.includes('--proof')){
 const frame=await page.evaluate(()=>window.frame(1275));
 writeFileSync(dir+'closing-proof.jpg',Buffer.from(frame,'base64'));
 await browser.close();
 process.exit(0);
}
const sound=review?['-i',out,'-map','0:v','-map','1:a','-c:a','copy']:['-i',assets+'/audio/BRIDGER-Atlas-Original-Score.wav','-af','volume=4.8dB,aresample=192000,alimiter=limit=0.82:level=false:latency=true,aresample=48000,afade=t=out:st=41.9:d=3.1','-c:a','aac','-b:a','256k','-ac','2','-ar','48000'];
const ff=spawn('ffmpeg',['-loglevel','error','-y','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','-',...sound,'-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p','-c:v','libx264','-threads','4','-preset','veryfast','-crf','16','-colorspace','bt709','-movflags','+faststart',output],{stdio:['pipe','ignore','inherit']});
const done=once(ff,'exit');
try{
 for(let n=0;n<1350;n++){
 const next=shots.find(([start])=>n===Math.round(start*30));
 if(next?.[4])for(let j=0;j<=next[4];j++)await load(next[1]+j,dir+next[1]+j+'.jpg','jpeg');
 const frame=await page.evaluate(n=>window.frame(n),n);
 if(!ff.stdin.write(Buffer.from(frame,'base64')))await once(ff.stdin,'drain');
 if(n%150===0)console.log(n,'frames');
 }
}finally{ff.stdin.end()}
if((await done)[0])throw Error('Encoding failed');
}finally{await browser.close()}
if(!review)for(const [s,name] of [[17.2,'01-ilorin'],[21.5,'02-old-yidi'],[26.6,'03-orbit'],[29.5,'04-tanke'],[35,'05-unilorin'],[42.5,'06-builder']])
 execFileSync('ffmpeg',['-loglevel','error','-y','-ss',String(s),'-i',out,'-frames:v','1',gallery+name+'.png']);
