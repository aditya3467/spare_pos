import fs from 'node:fs';
import {spawn} from 'node:child_process';
const login=JSON.parse(process.env.STAFF_HTTP_LOGIN),base='http://127.0.0.1:8103/index.php';
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--no-first-run','--no-default-browser-check','--disable-gpu','--disable-background-networking','--remote-debugging-port=9238','--user-data-dir=/private/tmp/staff-browser-'+Date.now(),'about:blank'],{stdio:'ignore'});
let socket,checks=0;const errors=[];let id=0;const pending=new Map();
function check(v,message){if(!v)throw new Error(message);checks++;}
function send(method,params={}){return new Promise((resolve,reject)=>{const key=++id;const timer=setTimeout(()=>{pending.delete(key);reject(new Error('CDP timeout: '+method));},15000);pending.set(key,{resolve:v=>{clearTimeout(timer);resolve(v);},reject:e=>{clearTimeout(timer);reject(e);}});socket.send(JSON.stringify({id:key,method,params}));});}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression:'{'+expression+'\n}',returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));return r.result.value;}
async function until(expression){for(let i=0;i<120;i++){try{if(await evaluate(expression))return;}catch{}await new Promise(r=>setTimeout(r,60));}throw new Error('Timed out: '+expression);}
async function go(route,params={}){const url=new URL(base);url.searchParams.set('route',route);for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);await send('Page.navigate',{url:String(url)});await until(`document.readyState==='complete' && new URL(location.href).searchParams.get('route')===${JSON.stringify(route)}`);}
async function shot(name){const r=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync('/private/tmp/'+name,Buffer.from(r.data,'base64'));}
try{
 let targets;for(let i=0;i<100;i++){try{targets=await(await fetch('http://127.0.0.1:9238/json/list')).json();if(targets.length)break;}catch{}await new Promise(r=>setTimeout(r,70));}if(!targets)throw new Error('Chrome did not start');
 socket=new WebSocket(targets.find(x=>x.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{socket.onopen=r;socket.onerror=j;});socket.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(new Error(JSON.stringify(m.error))):p.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);};
 await send('Page.enable');await send('Runtime.enable');await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await go('/login');await until(`document.getElementById('email')!==null`);
 await evaluate(`document.getElementById('email').value=${JSON.stringify(login.email)};document.getElementById('password').value=${JSON.stringify(login.password)};document.querySelector('.login-card form').requestSubmit()`);await until(`document.querySelector('.metrics-grid')!==null`);



 await go('/staff');await until(`document.querySelector('[data-staff-open="create"]')!==null`);
 const before=await evaluate(`document.querySelectorAll('[data-staff-card]').length`);
 await evaluate(`document.querySelector('[data-staff-open="create"]').click()`);check(await evaluate(`document.getElementById('staff-create-dialog').open`),'Add staff opens popup');
 await evaluate(`document.querySelector('#staff-create-dialog [name=password]').value='Discarded-password-123';document.querySelector('#staff-create-dialog [data-staff-close]').click()`);await until(`!document.getElementById('staff-create-dialog').open && document.querySelector('#staff-create-dialog [name=password]').value===''`);check(await evaluate(`document.querySelectorAll('[data-staff-card]').length===${before}`),'Cancel clears credential fields and creates nothing');
 await evaluate(`document.querySelector('[data-staff-open="create"]').click();const f=document.querySelector('#staff-create-dialog form');f.elements.name.value='Browser Staff';f.elements.email.value='browser@staff.test';f.elements.password.value='Browser-password-123';f.elements.password_confirmation.value='Mismatch-password-123';f.requestSubmit()`);await until(`!document.querySelector('#staff-create-dialog .staff-form-error').hidden`);check(await evaluate(`document.getElementById('staff-create-dialog').open && document.querySelector('#staff-create-dialog .staff-form-error').textContent.includes('confirmation')`),'Validation error stays in popup');
 await evaluate(`const f=document.querySelector('#staff-create-dialog form');f.elements.password_confirmation.value='Browser-password-123';f.requestSubmit()`);await until(`document.querySelector('[data-staff-email="browser@staff.test"]')!==null`);check(await evaluate(`document.querySelectorAll('[data-staff-card]').length===${before+1} && document.querySelector('.notice').textContent.includes('Staff account created')`),'Create staff and show success');
 const staffId=await evaluate(`document.querySelector('[data-staff-email="browser@staff.test"]').dataset.staffId`);
 await evaluate(`document.querySelector('[data-staff-card="${staffId}"] [data-staff-open="edit"]').click()`);check(await evaluate(`document.querySelector('#staff-edit-dialog [name=email]').value==='browser@staff.test'`),'Edit prefilled from selected staff');await evaluate(`const f=document.querySelector('#staff-edit-dialog form');f.elements.name.value='Browser Staff & Son';f.requestSubmit()`);await until(`document.querySelector('[data-staff-card="${staffId}"] h2')?.textContent==='Browser Staff & Son'`);check(true,'Edit saves staff details');
 await evaluate(`const f=document.querySelector('[data-staff-card="${staffId}"]');f.querySelector('[value="reports.view"]').checked=true;f.requestSubmit()`);await until(`document.querySelector('[data-staff-card="${staffId}"] [role=status]')?.textContent==='Staff permissions updated.'`);check(true,'Existing permission save still works');
 await evaluate(`document.querySelector('[data-staff-card="${staffId}"] [data-staff-open="reset"]').click();const f=document.querySelector('#staff-reset-dialog form');f.elements.password.value='Browser-reset-password-123';f.elements.password_confirmation.value='Browser-reset-password-123';f.elements.confirmed.checked=true;f.requestSubmit()`);await until(`document.querySelector('.notice')?.textContent.includes('Password reset.')`);check(await evaluate(`document.querySelector('[data-staff-card="${staffId}"] [value="reports.view"]').checked`),'Password reset preserves permissions');
 await evaluate(`document.querySelector('[data-staff-card="${staffId}"] [data-staff-open="status"]').click()`);check(await evaluate(`document.querySelector('#staff-status-dialog h2').textContent==='Deactivate staff' && document.querySelector('#staff-status-dialog [name=active]').value==='0'`),'Deactivate confirmation has correct target');await evaluate(`document.querySelector('#staff-status-dialog [data-staff-close]').click()`);check(await evaluate(`document.querySelector('[data-staff-card="${staffId}"] header .label-chip').textContent==='Active'`),'Cancelled deactivation preserves active state');
 await evaluate(`document.querySelector('[data-staff-card="${staffId}"] [data-staff-open="status"]').click();const f=document.querySelector('#staff-status-dialog form');f.elements.confirmed.checked=true;f.requestSubmit()`);await until(`document.querySelector('[data-staff-card="${staffId}"] header .label-chip')?.textContent==='Inactive'`);check(true,'Deactivate saves');
 await evaluate(`document.querySelector('[data-staff-card="${staffId}"] [data-staff-open="status"]').click()`);check(await evaluate(`document.querySelector('#staff-status-dialog h2').textContent==='Activate staff' && !document.querySelector('#staff-status-dialog [name=confirmed]').checked`),'Activation uses fresh explicit confirmation');await evaluate(`const f=document.querySelector('#staff-status-dialog form');f.elements.confirmed.checked=true;f.requestSubmit()`);await until(`document.querySelector('[data-staff-card="${staffId}"] header .label-chip')?.textContent==='Active'`);check(true,'Activate saves');
 await shot('staff-management-desktop.png');
 for(const width of [360,390,430]){await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true});await new Promise(r=>setTimeout(r,300));check(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),'Staff list fits '+width);await evaluate(`document.querySelector('[data-staff-open="create"]').click()`);check(await evaluate(`document.getElementById('staff-create-dialog').getBoundingClientRect().width<=innerWidth && document.documentElement.scrollWidth<=innerWidth`),'Add popup fits '+width);if(width===390)await shot('staff-create-mobile.png');await evaluate(`document.querySelector('#staff-create-dialog [data-staff-close]').click()`);}
 await evaluate(`document.querySelector('[data-auth-logout]').requestSubmit()`);
 await until(`document.getElementById('email')!==null`);
 await evaluate(`document.getElementById('email').value=${JSON.stringify(login.admin_email)};document.getElementById('password').value=${JSON.stringify(login.password)};document.querySelector('.login-card form').requestSubmit()`);
 await until(`document.querySelector('.platform-stats')!==null`);
 for(const width of [1440,360,390,430]){
  await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:width<800});
  check(await evaluate(`document.documentElement.scrollWidth<=innerWidth && document.querySelector('.platform-bar')!==null`),'Platform overview fits '+width);
 }
 await evaluate(`document.querySelector('.platform-heading a').click()`);
 await until(`document.querySelector('#create-shop')!==null && !document.querySelector('[id^="shop-"]')`);
 check(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),'Platform shop management fits mobile');
 await evaluate(`const form=document.querySelector('#create-shop form');
  form.elements.shop_name.value='Browser SaaS shop';
  form.elements.owner_name.value='Browser SaaS owner';
  form.elements.email.value='browser-owner@staff.test';
  form.elements.password.value='Browser-owner-password-123';
  for(const box of form.querySelectorAll('[type=checkbox]')) box.checked=box.value==='product_import';
  form.requestSubmit()`);
 await until(`document.querySelector('.platform-notice')?.textContent.includes('Shop and owner account created.')`);
 check(await evaluate(`Array.from(document.querySelectorAll('[id^="shop-"]')).some(panel=>
  panel.querySelector('h2').textContent==='Browser SaaS shop'
  && Array.from(panel.querySelectorAll('input:checked')).map(box=>box.value).join(',')==='product_import')`),'Create shop form saves the selected features');
 check(errors.length===0,'No browser exceptions');console.log(`PASS: ${checks} staff browser checks.`);
}finally{if(socket?.readyState===1){try{await Promise.race([send('Browser.close'),new Promise(r=>setTimeout(r,1000))]);}catch{}socket.close();}chrome.kill();}
