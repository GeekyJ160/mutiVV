const {chromium}=require('playwright');
const fs=require('fs'),path=require('path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:390,height:780}});
 const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>window.MultiverseConsole={deviceSummary:()=>JSON.stringify({route:'Wi-Fi',status:'Android reports validated',battery:73}),exportReport:(name,content)=>window.exported={name,content}});
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin!=='https://multiverse.local'||!u.pathname.startsWith('/console/')){external.push(u.href);return route.abort();}
  const p=path.resolve('dist',u.pathname.slice('/console/'.length));
  if(!p.startsWith(path.resolve('dist')+path.sep))return route.abort();
  const type=p.endsWith('.js')?'application/javascript':p.endsWith('.css')?'text/css':'text/html';
  return route.fulfill({path:p,contentType:type,headers:{'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'none'; base-uri 'none'; frame-src 'none'; form-action 'none'",'X-Content-Type-Options':'nosniff'}});
 });
 await page.goto('https://multiverse.local/console/index.html');
 await page.getByText('SIMULATION LAB · fictional', {exact:false}).waitFor();
 assert.match(await page.getByLabel('Observed device connection').innerText(),/Wi-Fi.*73%/);
 const nav=page.getByRole('navigation',{name:'Network layers mobile'});
 await nav.getByRole('button',{name:'eSIM',exact:true}).click();
 await page.getByText('Demo Roaming Budget Guard').waitFor();
 await nav.getByRole('button',{name:'Satellite',exact:true}).click();
 await nav.getByRole('button',{name:'Mesh',exact:true}).click();
 await nav.getByRole('button',{name:'Network AI',exact:true}).click();
 await page.getByRole('button',{name:'Analyze with Network AI'}).click();
 await page.getByText(/Simulated corridor/).first().waitFor();
 await page.getByRole('button',{name:'Export JSON'}).click();
 const ex=await page.evaluate(()=>window.exported);assert.match(ex.name,/^SIMULATION-/);assert.match(ex.content,/SIMULATION ONLY/);
 await nav.getByRole('button',{name:'Smart Connect',exact:true}).click();
 await page.getByRole('tab',{name:'Hysteresis & Predictive'}).click();
 await page.getByText('Predictive Roaming & eSIM Pre-Authentication').waitFor();
 await page.getByRole('tab',{name:/Fleet Units/}).click();
 await page.getByText('Fleet online').waitFor();
 await page.getByRole('main').getByRole('button',{name:'Drive Mode',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Simulated Drive Mode'});
 await dialog.getByRole('button',{name:'Test Alert'}).click();
 await dialog.getByText(/Simulation: /).waitFor();
 await dialog.getByRole('button',{name:'Exit Drive Mode'}).click();
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 await page.screenshot({path:'/tmp/multiverse-unified-lab.png',fullPage:false});
 console.log('PASS: mobile console under APK-style CSP, simulated network layers, observed bridge mock, offline diagnosis, export provenance, tuning, fleet, drive test alert, no outside requests or JavaScript errors.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
