// Offline composition from Edge captures. Run from frontend after both capture scripts.
import {chromium} from 'playwright-core';
import {mkdirSync,readFileSync} from 'node:fs';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
const dir='node_modules/.atlas/',gallery='../docs/assets/screens/atlas/',out='../results/media/BRIDGER-Atlas-Cinematic.mp4';
for(const path of [gallery,'../results/media'])mkdirSync(path,{recursive:true});
const shots=[
 [0,'network'],[3.5,'network','Kwara State','Nigeria   /   Regional network'],
 [7,'imagery','Satellite view','Sentinel-2   /   Regional imagery'],
 [10,'relief','Elevation relief','Terrain model   /   1.2× vertical scale'],
 [13,'ilorin','Ilorin','City centre   /   Street network'],
 [17,'tanke','Tanke','Neighbourhood   /   Local roads'],
 [20.5,'footprints','Building footprints','Ilorin   /   Mapped outlines'],
 [23,'volumes','Building volumes','Ilorin   /   Provider estimates'],
 [25.5,'unilorin','UNILORIN','University of Ilorin   /   Campus'],
 [28,'inspect','Feature inspector','UNILORIN   /   Map attributes'],
 [31,'flow1','Agency workflow','Synthetic replay   /   Payment verification'],
 [35,'network'],[38.5,'relief']
];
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
for(const id of new Set([...shots.map(s=>s[1]),'flow3','flow5','flow8','flow9','flow10','flow11']))await load(id);
for(const city of ['ilorin','tanke'])for(let j=0;j<=30;j++)await load(city+j,dir+city+j+'.jpg','jpeg');
await page.evaluate(shots=>{
 const g=ctx,lime='#d4f53c',white='#f3f7f3',dark='#061011';
 const clamp=x=>Math.min(1,Math.max(0,x)),ease=x=>clamp(x)**2*(3-2*clamp(x));
 function rect(x,y,w,h,color){g.fillStyle=color;g.fillRect(x,y,w,h)}
 function label(s,x,y,size,color=white,weight=600,spacing=0,align='left'){
  g.font=weight+' '+size+'px "Segoe UI",Arial';g.textAlign=align;g.letterSpacing=spacing+'px';g.fillStyle=color;g.fillText(s,x,y);
 }
 function logo(x,y,w){g.drawImage(images.logo,x,y,w,w*102/352)}
 function scene(i,t){
 const [start,id,title,sub]=shots[i],duration=(shots[i+1]?.[0]??43)-start;
 const d=t-start,u=clamp(d/duration),a=ease(d/.65);
 g.save();rect(0,0,1920,1080,dark);
 const card=!title,flow=id==='flow1',city=['ilorin','tanke'].includes(id);
 let zoom=1.03+.11*u+(card ? .38 : 0),x=960,y=540;
 if(id==='network'&&!card)zoom=1.01+.08*u;
 if(id==='inspect')zoom=1+.018*u;
 if(flow){zoom=.88;x=960;y=560}
 function draw(key,z=zoom){const im=images[key],w=z*1920,h=w*im.height/im.width;g.drawImage(im,x-w/2,y-h/2,w,h)}
 if(city){
 const k=30*ease((d-.12)/1.85),j=Math.floor(k);zoom=1+.08*ease((d-1.8)/2);
 draw(id+j);if(j<30){g.globalAlpha=k-j;draw(id+(j+1));g.globalAlpha=1}
 }else if(flow){
 const steps=[1,3,5,8,9,10,11];draw('flow'+steps[Math.min(6,Math.floor(u*7))]);
 }else draw(id);
 if(card){
 rect(0,0,1920,1080,'rgba(3,12,14,.84)');
 const v=ease((d-.25)/.95);g.globalAlpha=a;
 if(i===11){
 label('SOFTWARE VALIDATION',960,300,27,lime,600,7,'center');
 for(const [cx,num,what] of [[640,281,'Backend tests passed'],[1280,68,'Frontend tests passed']]){
 label(String(num),cx,600+35*(1-v),214,white,650,-8,'center');label(what,cx,685,39,lime,500,0,'center')}
 rect(960,395,2,320*v,'#628073');
 }else{
 const w=570+48*v;
 g.save();g.beginPath();g.rect(960-w/2,296,w*ease(d/.86),205);g.clip();logo(960-w/2,300,w);g.restore();
 g.globalAlpha=ease((d-.55)/.8);
 label('ATLAS',960,623+28*(1-v),134,white,600,30-12*v,'center');
 rect(960-213*v,679,426*v,3,lime);
 label(i?'github.com/DataGuy-Eterniti/bridger-spatial':'Spatial infrastructure intelligence',960,763,39,white,500,1,'center');
 label(i?'PICO SPACE PROGRAM   /   BROWSER PROTOTYPE':'KWARA STATE   /   NIGERIA',960,831,24,lime,600,5,'center');
 }
 }else{
 const shade=g.createLinearGradient(0,0,0,1080);shade.addColorStop(0,'#031011dd');shade.addColorStop(.2,'#03101100');shade.addColorStop(.61,'#03101100');shade.addColorStop(1,'#020909fa');
 if(!flow)rect(0,0,1920,1080,shade);
 logo(82,47,207);label('ATLAS',310,88,26,white,600,5);
 label('KWARA   /   NG     +     '+String(i).padStart(2,'0'),1820,88,22,lime,600,4,'right');
 g.globalAlpha=a;
 if(flow){
 rect(0,0,1920,135,dark);label('Agency workflow',100,86,46,white);
 label('SYNTHETIC REPLAY     /     KW-IRS    +    VIO    +    FRSC',1820,82,23,lime,600,3,'right');
 }else{
 rect(96,805,72*a,5,lime);label(sub.toUpperCase(),96,860+18*(1-a),24,lime,600,4);
 label(title,90,960+30*(1-a),91,white,600,-3);
 }
 }
 g.restore();
 }
 window.frame=n=>{
 let t=n/30,i=shots.findLastIndex(s=>s[0]<=t),d=t-shots[i][0];
 scene(i,t);
 if(i&&d<.47){
 const current=g.getImageData(0,0,1920,1080);
 scene(i-1,t);
 const temp=window.scratch??=document.createElement('canvas');temp.width=1920;temp.height=1080;temp.getContext('2d').putImageData(current,0,0);
 g.globalAlpha=ease(d/.47);g.drawImage(temp,0,0);g.globalAlpha=1;
 }
 if(i!==10)label('© OpenStreetMap contributors  ·  OpenFreeMap  /  Copernicus Sentinel-2  ·  Mapterhorn',1820,1040,19,'#d4dedb',500,0,'right');
 rect(0,1076,1920*t/43,4,lime);
 g.globalAlpha=1-Math.min(ease(t/.4),ease((43-t)/.63));rect(0,0,1920,1080,dark);g.globalAlpha=1;
 return c.toDataURL('image/jpeg',.96).split(',')[1];
 };
},shots);
const ff=spawn('ffmpeg',['-loglevel','error','-y','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','-','-vf','scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p','-c:v','libx264','-threads','4','-preset','veryfast','-crf','16','-colorspace','bt709','-movflags','+faststart',out],{stdio:['pipe','ignore','inherit']});
const done=once(ff,'exit');
try{
 for(let n=0;n<1290;n++){
 const frame=await page.evaluate(n=>window.frame(n),n);
 if(!ff.stdin.write(Buffer.from(frame,'base64')))await once(ff.stdin,'drain');
 if(n%150===0)console.log(n,'frames');
 }
}finally{ff.stdin.end()}
if((await done)[0])throw Error('Encoding failed');
}finally{await browser.close()}
for(const [s,name] of [[5,'01-kwara'],[9,'02-satellite'],[16,'03-ilorin'],[19.7,'04-tanke'],[30,'05-unilorin-inspector'],[34.7,'06-agency-workflow']])
 execFileSync('ffmpeg',['-loglevel','error','-y','-ss',String(s),'-i',out,'-frames:v','1',gallery+name+'.png']);
