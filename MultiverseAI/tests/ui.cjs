const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:['--no-sandbox']});
 const file=pathToFileURL(path.resolve(__dirname,'../app/src/main/assets/index.html')).href;
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(file);
 assert.match(await page.locator('#headline').innerText(),/Browser reports/);
 assert.equal(await page.locator('#probe').isDisabled(),true);
 await page.getByRole('button',{name:'Continuity',exact:true}).click();
 await page.locator('#draft').fill('Check in after reconnecting.');
 await page.locator('#saveDraft').click();
 assert.match(await page.locator('#draftResult').innerText(),/Not sent/);
 page.once('dialog',d=>d.accept());
 await page.locator('#deleteDraft').click();
 assert.equal(await page.locator('#shareDraft').isDisabled(),true);
 await page.getByRole('button',{name:'Diagnostics',exact:true}).click();
 await page.locator('#historyToggle').check();
 assert.match(await page.locator('#historyList').innerText(),/Browser/);
 await page.locator('#historyToggle').uncheck();
 assert.match(await page.locator('#historyList').innerText(),/History is off/);
 await page.getByRole('button',{name:'Mesh',exact:true}).click();
 assert.match(await page.locator('#meshStatus').innerText(),/Native Android required/);
 assert.equal(await page.locator('#meshHost').isDisabled(),true);
 await page.getByRole('button',{name:'Network',exact:true}).click();
 assert.equal(await page.locator('.layer').count(),5);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 const native=await browser.newPage({viewport:{width:390,height:844}});
 native.on('pageerror',e=>errors.push(e.message));
 await native.addInitScript(()=>{window.MultiverseNative={
 snapshot:()=>JSON.stringify({native:true,networks:[{id:'1',name:'Wi-Fi',active:true,validated:true,captive:false,metered:false,down:8000},{id:'2',name:'Cellular',active:false,validated:true,captive:false,metered:true,down:100000},{id:'3',name:'Wi-Fi',active:false,validated:false,captive:true,metered:false,down:999999}]}),
 meshSnapshot:()=>JSON.stringify(window.meshState||{supported:true,permission:true,enabled:true,status:'Idle',busy:false,connected:false,invite:'',peer:'',devices:[{id:'peer-1',name:'Paired phone'}],messages:[]}),
 meshHost(){window.meshState={supported:true,permission:true,enabled:true,busy:true,connected:false,status:'Waiting',invite:'0123456789abcdef0123456789abcdef',devices:[],messages:[]};return ''},
 meshStop(){window.meshState=null},
 meshConnect(){window.meshState={supported:true,permission:true,enabled:true,busy:true,connected:true,status:'Encrypted session connected',peer:'Paired phone',devices:[],messages:[]};return ''},
 meshSend(text){window.meshState.messages.push({direction:'Sent',text,state:'Awaiting peer acknowledgment'});return ''},
 meshClear(){window.meshState.messages=[]},
 settings(){window.settingsOpened=true},loadDraft:()=>'',saveDraft:()=>true,shareDraft(){window.shared=true},probe(id){window.nativeProbeResult({ok:true,status:200,ms:123,id})}}});
 await native.goto(file);
 assert.match(await native.locator('#headline').innerText(),/Connected and validated/);
 assert.match(await native.locator('#recTitle').innerText(),/Wi-Fi/);
 await native.locator('#profile').selectOption('speed');
 assert.match(await native.locator('#recTitle').innerText(),/Cellular/);
 await native.locator('#profile').selectOption('data');
 assert.match(await native.locator('#recTitle').innerText(),/Wi-Fi/);
 await native.getByRole('button',{name:'Diagnostics',exact:true}).click();
 assert.equal(await native.locator('#probeSelect option').count(),1);
 await native.locator('#probe').click();
 assert.match(await native.locator('#probeResult').innerText(),/123 ms/);
 await native.getByRole('button',{name:'Continuity',exact:true}).click();
 await native.locator('#draft').fill('Pending check-in');
 await native.locator('#saveDraft').click();
 assert.match(await native.locator('#draftResult').innerText(),/Not sent/);
 await native.locator('#shareDraft').click();
 assert.match(await native.locator('#draftResult').innerText(),/Delivery not confirmed/);
 assert.equal(await native.evaluate(()=>window.shared),true);
 await native.getByRole('button',{name:'Mesh',exact:true}).click();
 await native.locator('#meshHost').click();assert.equal(await native.locator('#meshInvite').inputValue(),'0123456789abcdef0123456789abcdef');
 await native.locator('#meshStop').click();await native.locator('#meshToken').fill('0123456789abcdef0123456789abcdef');await native.locator('#meshConnect').click();
 assert.match(await native.locator('#meshStatus').innerText(),/Encrypted session connected/);
 await native.locator('#meshText').fill('Mesh check');await native.locator('#meshSend').click();assert.match(await native.locator('#meshMessages').innerText(),/Awaiting peer acknowledgment/);
 await native.locator('#meshStop').click();assert.equal(await native.locator('#meshSend').isDisabled(),true);await native.screenshot({path:'/tmp/multiverse-mesh-mobile.png',fullPage:true});
 await native.getByRole('button',{name:'Overview',exact:true}).click();
 await native.screenshot({path:'/tmp/multiverse-mobile.png',fullPage:true});
 assert.deepEqual(errors,[]);
 await browser.close();console.log('PASS: browser limitations, mobile navigation, opt-in history, draft save/delete/share status, mocked Android network ranking, captive portal exclusion, probe dispatch, mocked Mesh hosting/joining/sending/disconnect, no JS errors.');
})().catch(e=>{console.error(e);process.exit(1)});
