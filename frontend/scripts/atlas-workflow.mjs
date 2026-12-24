import {chromium} from 'playwright-core';
import {mkdirSync} from 'node:fs';
const dir='node_modules/.atlas/';
mkdirSync(dir,{recursive:true});
const browser=await chromium.launch({channel:'msedge'});
try{
const p=await browser.newPage({viewport:{width:1280,height:1000},deviceScaleFactor:2});
await p.addInitScript(()=>localStorage.setItem('bridger.theme','dark'));
await p.route('**/api/**',r=>r.fulfill({status:401,body:'{}'}));
await p.route('**/spatial-command/index.html',r=>r.abort());
await p.goto('http://127.0.0.1:5194/spatial');
await p.getByText('Agency workflow replay',{exact:true}).click();
await p.locator('.spatial-scene canvas').waitFor();
await p.addStyleTag({content:'header[role=banner]{display:none!important}'});
await p.locator('.spatial-nodes button').last().click();
for(let i=1;i<=11;i++){
 await p.getByText('Next step',{exact:true}).click();
 if([1,3,5,8,9,10,11].includes(i)){
 await p.waitForTimeout(130);
 await p.locator('.spatial-layout').screenshot({path:dir+'flow'+i+'.png'});
 }
}
}finally{await browser.close()}
