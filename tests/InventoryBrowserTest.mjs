import fs from 'node:fs';
import {spawn} from 'node:child_process';
const login=JSON.parse(process.env.INVENTORY_HTTP_LOGIN),base='http://127.0.0.1:8099/index.php';
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--no-first-run','--no-default-browser-check','--disable-gpu','--disable-background-networking','--remote-debugging-port=9230','--user-data-dir=/private/tmp/inventory-browser-'+Date.now(),'about:blank'],{stdio:'ignore'});
let socket,checks=0;const errors=[];let id=0;const pending=new Map();
function check(v,message){if(!v)throw new Error(message);checks++;}
function send(method,params={}){return new Promise((resolve,reject)=>{const key=++id;pending.set(key,{resolve,reject});socket.send(JSON.stringify({id:key,method,params}));});}
async function evaluate(expression){const r=await send('Runtime.evaluate',{expression:'{'+expression+'\n}',returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw new Error(JSON.stringify(r.exceptionDetails));return r.result.value;}
async function until(expression){for(let i=0;i<120;i++){try{if(await evaluate(expression))return;}catch{}await new Promise(r=>setTimeout(r,60));}throw new Error('Timed out: '+expression);}
async function go(route,params={}){const url=new URL(base);url.searchParams.set('route',route);for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);await send('Page.navigate',{url:String(url)});await until(`document.readyState==='complete' && new URL(location.href).searchParams.get('route')===${JSON.stringify(route)}`);}
async function shot(name){const r=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync('/private/tmp/'+name,Buffer.from(r.data,'base64'));}
try{
 let targets;for(let i=0;i<100;i++){try{targets=await(await fetch('http://127.0.0.1:9230/json/list')).json();if(targets.length)break;}catch{}await new Promise(r=>setTimeout(r,70));}if(!targets)throw new Error('Chrome did not start');
 socket=new WebSocket(targets.find(x=>x.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{socket.onopen=r;socket.onerror=j;});socket.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(new Error(JSON.stringify(m.error))):p.resolve(m.result);}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);};
 await send('Page.enable');await send('Runtime.enable');await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await go('/login');await until(`document.getElementById('email')!==null`);
 await evaluate(`document.getElementById('email').value=${JSON.stringify(login.email)};document.getElementById('password').value=${JSON.stringify(login.password)};document.querySelector('.login-card form').requestSubmit()`);await until(`document.querySelector('.metrics-grid')!==null`);
 await go('/inventory');check(await evaluate(`document.querySelectorAll('.inventory-metrics .metric-card').length===5 && getComputedStyle(document.querySelector('.inventory-table')).display==='table'`),'Inventory metrics and desktop table');await shot('inventory-desktop.png');
 await go('/inventory/in');await until(`document.getElementById('inventory-operation')!==null`);await evaluate(`const q=document.getElementById('inventory-product-search');q.value='INV-OEM';q.dispatchEvent(new Event('input',{bubbles:true}))`);await until(`document.querySelector('[data-product-id="${login.product_id}"]')!==null`);await evaluate(`document.querySelector('[data-product-id="${login.product_id}"]').click()`);
 check(await evaluate(`document.getElementById('inventory-operation').elements.product_id.value===${JSON.stringify(String(login.product_id))}`),'Search selects exact SKU');
 await evaluate(`const f=document.getElementById('inventory-operation');f.elements.quantity.value='2';f.elements.reason.value='Browser stock receipt';f.requestSubmit()`);check(await evaluate(`document.getElementById('inventory-confirm-dialog').open`),'Stock In requires confirmation');await evaluate(`document.querySelector('[data-inventory-cancel]').click()`);check(await evaluate(`!document.getElementById('inventory-confirm-dialog').open && document.getElementById('inventory-operation').elements.quantity.value==='2'`),'Cancelled operation keeps form and posts nothing');
 await evaluate(`document.getElementById('inventory-operation').requestSubmit();document.querySelector('[data-inventory-confirm]').click()`);await until(`document.querySelector('.product-facts')!==null`);check(await evaluate(`document.body.textContent.includes('Browser stock receipt') && document.body.textContent.includes('Posted timestamp')`),'Stock In posts traceable movement');
 await go('/inventory/out',{product_id:login.product_id});await until(`document.getElementById('inventory-operation')!==null`);await evaluate(`const f=document.getElementById('inventory-operation');f.elements.quantity.value='999999';f.elements.reason.value='Damaged goods';f.requestSubmit()`);check(await evaluate(`document.getElementById('inventory-operation-error').textContent.includes('exceeds') && !document.getElementById('inventory-confirm-dialog').open`),'Oversized removal rejected before confirmation');
 await evaluate(`const f=document.getElementById('inventory-operation');f.elements.quantity.value='1';f.requestSubmit();document.querySelector('[data-inventory-confirm]').click()`);await until(`document.querySelector('.product-facts')!==null`);check(await evaluate(`document.body.textContent.includes('Damaged goods')`),'Stock Out posts successfully');
 await go('/inventory/adjust',{product_id:login.product_id});await until(`document.getElementById('inventory-operation')!==null`);await evaluate(`const f=document.getElementById('inventory-operation');f.elements.physical_quantity.value=String(Number(f.elements.expected_quantity.value)-1);f.elements.physical_quantity.dispatchEvent(new Event('input',{bubbles:true}));f.elements.reason.value='Browser count correction'`);check(await evaluate(`document.getElementById('inventory-difference').textContent.includes('Decrease -1')`),'Adjustment difference shown correctly');await evaluate(`document.getElementById('inventory-operation').requestSubmit();document.querySelector('[data-inventory-confirm]').click()`);await until(`document.querySelector('.product-facts')!==null`);check(await evaluate(`document.querySelector('h1').textContent.includes('Adjustment Decrease')`),'Adjustment creates decrease movement');
 await evaluate(`document.querySelector('a[href*="kind=reverse"]').click()`);await until(`document.readyState==='complete' && document.getElementById('inventory-operation')!==null`);await evaluate(`const f=document.getElementById('inventory-operation');f.elements.reason.value='Browser reversal audit';f.requestSubmit();document.querySelector('[data-inventory-confirm]').click()`);await until(`document.querySelector('.product-facts')!==null || document.querySelector('.alert')!==null`);check(await evaluate(`!document.querySelector('.alert')`),await evaluate(`document.querySelector('.alert')?.textContent || 'Reversal posted'`));check(await evaluate(`document.querySelector('h1').textContent.includes('Reversal') && document.body.textContent.includes('Reverses movement')`),'Reversal keeps original audit link');
 for(const width of [360,390,430]){await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:true});for(const route of ['/inventory','/inventory/movements','/inventory/in']){await go(route);await new Promise(r=>setTimeout(r,60));check(await evaluate(`document.documentElement.scrollWidth<=innerWidth`),`${route} fits ${width}px`);} }
 await go('/inventory/in');
 // Independent barcode module patterns rendered into a real media stream.
 const fakeCamera = `window.barcodeSample = (sample) => {
  const canvas=document.createElement('canvas');canvas.width=680;canvas.height=220;
  const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,680,220);
  const left=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
  const flip=bits=>bits.replace(/[01]/g,x=>x==='0'?'1':'0');
  const group=(digits,parity)=>Array.from(digits,(d,i)=>parity[i]==='G'?[...flip(left[d])].reverse().join(''):left[d]).join('');
  const retail=(first,second,parity)=>'101'+group(first,parity)+'01010'+Array.from(second,d=>flip(left[d])).join('')+'101';
  const samples={
   'EAN-8':retail('0123','4565','LLLL'),
   'EAN-13':retail('006381','333931','LGLLGG'),
   'UPC-A':retail('036000','291452','LLLLLL'),
   'UPC-E':'101'+group('425261','GLGGLL')+'010101',
   'Code 128':['211214','213113','313121','122132','123122','123122','123221','213212','2331112']
      .map(symbol=>Array.from(symbol,(width,index)=>(index%2?'0':'1').repeat(Number(width))).join('')).join('')
  };
  const bits=samples[sample]||'';
  const leftMargin=Math.floor((canvas.width-bits.length*5)/2);
  ctx.fillStyle='black';
  for(let i=0;i<bits.length;i++)if(bits[i]==='1')ctx.fillRect(leftMargin+i*5,20,5,180);
  return canvas;
 };
 window.fakeBarcodeCamera = (sample) => async () => {
  const canvas=window.barcodeSample(sample);
  const stream=canvas.captureStream(10);window.testCameraTrack=stream.getVideoTracks()[0];
  return stream;
 };`;
 const pickPhoto = (sample, rotated = false) => `(async () => {
  const input = document.getElementById('barcode-photo');
  input.click = () => { window.photoPickerOpened = true; };
  document.querySelector('[data-photo-barcode]').click();
  let canvas = window.barcodeSample(${JSON.stringify(sample)});
  if (${rotated}) {
   const portrait = document.createElement('canvas');
   portrait.width = canvas.height;
   portrait.height = canvas.width;
   const ctx = portrait.getContext('2d');
   ctx.translate(portrait.width, 0);
   ctx.rotate(Math.PI / 2);
   ctx.drawImage(canvas, 0, 0);
   canvas = portrait;
  }
  const blob = await new Promise(resolve => canvas.toBlob(resolve));
  const files = new DataTransfer();
  files.items.add(new File([blob], 'barcode.png', {type:'image/png'}));
  input.files = files.files;
  input.dispatchEvent(new Event('change', {bubbles:true}));
 })()`;
 await evaluate(fakeCamera+`navigator.mediaDevices.getUserMedia=window.fakeBarcodeCamera('EAN-8');document.querySelector('[data-scan-barcode]').click()`);
 await until(`document.getElementById('stock-barcode-status').textContent==='Barcode matched.'`);
 check(await evaluate(`document.getElementById('inventory-operation').elements.product_id.value==='${login.product_id}' && window.testCameraTrack.readyState==='ended'`),'Camera frame selects stock SKU and releases camera');
 const stockBefore=await evaluate(`document.getElementById('inventory-operation').elements.expected_quantity.value`);
 await evaluate(`const form=document.getElementById('inventory-operation');form.elements.quantity.value='3';form.elements.unit_cost.value='42.50';form.elements.reason.value='Scanned barcode receipt';form.requestSubmit()`);
 check(await evaluate(`document.getElementById('inventory-confirm-dialog').open`),'Scanned receipt still requires confirmation');
 await evaluate(`document.querySelector('[data-inventory-confirm]').click()`);
 await until(`document.querySelector('.product-facts')!==null`);
 check(await evaluate(`document.body.textContent.includes('Scanned barcode receipt') && Array.from(document.querySelectorAll('dt')).find(term=>term.textContent==='Resulting stock').nextElementSibling.textContent===String(Number(${JSON.stringify(stockBefore)})+3)`),'Scanned receipt posts the matching SKU and exact balance');
 await go('/inventory/in');
 await evaluate(fakeCamera+`window.scanPermissionPending=new Promise(resolve=>{window.finishPermission=resolve});navigator.mediaDevices.getUserMedia=()=>window.scanPermissionPending;document.querySelector('[data-scan-barcode]').click();document.querySelector('[data-barcode-close]').click();window.fakeBarcodeCamera('EAN-8')().then(window.finishPermission)`);
 await until(`window.testCameraTrack?.readyState==='ended'`);
 check(await evaluate(`!document.getElementById('barcode-scanner').open && document.getElementById('stock-barcode').value===''`),'Camera granted after cancellation stops without selecting anything');
 await evaluate(`navigator.mediaDevices.getUserMedia=async()=> {
  const stream=await window.fakeBarcodeCamera(false)();
  const track=stream.getVideoTracks()[0];
  track.getCapabilities=()=>({focusMode:['continuous','single-shot']});
  track.getConstraints=()=>({width:{ideal:680}});
  track.applyConstraints=async constraints=>{window.focusRequest=constraints;};
  return stream;
 };navigator.mediaDevices.getSupportedConstraints=()=>({pointsOfInterest:true});
 document.querySelector('[data-scan-barcode]').click()`);
 await until(`!document.querySelector('[data-barcode-preview]').hidden`);
 await evaluate(`const preview=document.querySelector('[data-barcode-preview]');const bounds=preview.querySelector('video').getBoundingClientRect();
 preview.dispatchEvent(new MouseEvent('click',{detail:1,clientX:Math.round(bounds.left+bounds.width/4),clientY:Math.round(bounds.top+bounds.height*3/4)}))`);
 await until(`window.focusRequest && !document.querySelector('.barcode-focus-marker').hidden`);
 check(await evaluate(`const focus=window.focusRequest.advanced[0];window.focusRequest.width.ideal===680 && focus.focusMode==='single-shot' && Math.abs(focus.pointsOfInterest[0].x-.25)<.02 && Math.abs(focus.pointsOfInterest[0].y-.75)<.02`),'Tap coordinates request single-shot focus and retain camera constraints');
 await evaluate(`navigator.mediaDevices.getSupportedConstraints=()=>({});document.querySelector('[data-barcode-preview]').click()`);
 await until(`window.focusRequest.advanced[0].focusMode==='single-shot' && !window.focusRequest.advanced[0].pointsOfInterest`);
 check(await evaluate(`document.querySelector('[data-barcode-message]').textContent==='Autofocus requested.'`),'Focus-mode-only camera refocuses without a target coordinate');
 await evaluate(`window.testCameraTrack.getCapabilities=()=>({});document.querySelector('[data-barcode-preview]').click()`);
 check(await evaluate(`document.querySelector('[data-barcode-message]').textContent.includes('unavailable') && window.testCameraTrack.readyState==='live'`),'Unsupported focus keeps scanning active');
 await evaluate(`window.testCameraTrack.getCapabilities=()=>({focusMode:['continuous']});window.testCameraTrack.applyConstraints=async()=>{throw new DOMException('Unavailable','OverconstrainedError')};document.querySelector('[data-barcode-preview]').click()`);
 await until(`document.querySelector('[data-barcode-message]').textContent.includes('could not refocus')`);
 check(await evaluate(`window.testCameraTrack.readyState==='live'`),'Rejected focus leaves camera open');
 await evaluate(`document.querySelector('[data-barcode-close]').click()`);
 check(await evaluate(`window.testCameraTrack.readyState==='ended'`),'Closing releases live camera');
 await evaluate(`navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Denied','NotAllowedError')};document.querySelector('[data-scan-barcode]').click()`);
 await until(`document.querySelector('[data-barcode-message]').textContent.includes('denied')`);
 await evaluate(`document.querySelector('[data-barcode-close]').click();navigator.mediaDevices.getUserMedia=window.fakeBarcodeCamera('Code 128');document.querySelector('[data-scan-barcode]').click()`);
 await until(`!document.getElementById('stock-barcode-add').hidden`);
 await evaluate(`document.getElementById('stock-barcode-add').click()`);
 await until(`document.readyState==='complete' && document.getElementById('product-barcode')?.value==='SP-001'`);
 check(await evaluate(`!document.querySelector('[name="part_number"], [name="aliases"], [data-add-specification]') && !!document.querySelector('[data-scan-barcode]')`),'Add Product keeps barcode scanning and omits the removed fields');
 check(await evaluate(`document.querySelector('input[name="id"]')?.value!=='${login.product_id}'`),'Unknown barcode opens unsaved Add Product form');
 await evaluate(fakeCamera+`navigator.mediaDevices.getUserMedia=window.fakeBarcodeCamera('EAN-8');document.querySelector('[data-scan-barcode]').click()`);
 await until(`document.getElementById('barcode-conflict').open`);
 check(await evaluate(`window.testCameraTrack.readyState==='ended' && document.getElementById('product-barcode').value==='SP-001'
  && document.getElementById('barcode-conflict-message').textContent.includes('Edited inventory pad')
  && new URL(document.getElementById('barcode-conflict-link').href).searchParams.get('id')==='${login.product_id}'`),'Duplicate scan offers the existing product and preserves the draft barcode');
 await evaluate(`document.querySelector('#barcode-conflict button').click();navigator.mediaDevices.getUserMedia=window.fakeBarcodeCamera('EAN-8');document.querySelector('[data-scan-barcode]').click()`);
 await until(`document.getElementById('barcode-conflict').open`);
 await evaluate(`document.getElementById('barcode-conflict-link').click()`);
 await until(`document.querySelector('#product-form [name=id]')?.value==='${login.product_id}'`);
 check(await evaluate(`document.getElementById('product-barcode').value==='01234565'`),'Edit product opens the matched record');
 await go('/products/form',{barcode:'SP-001'});
 await evaluate(fakeCamera);
 for(const [format,value] of [['EAN-13','4006381333931'],['UPC-A','036000291452'],['UPC-E','04252614'],['Code 128','SP-001']]){
  await evaluate(`document.getElementById('product-barcode').value='';navigator.mediaDevices.getUserMedia=window.fakeBarcodeCamera(${JSON.stringify(format)});document.querySelector('[data-scan-barcode]').click()`);
  try {
   await until(`document.getElementById('product-barcode').value===${JSON.stringify(value)} && !document.getElementById('barcode-scanner').open`);
  } catch (error) {
   const state=await evaluate(`({value:document.getElementById('product-barcode').value, open:document.getElementById('barcode-scanner').open, message:document.querySelector('[data-barcode-message]').textContent, camera:window.testCameraTrack?.readyState})`);
   throw new Error(format+' expected '+value+' but got '+JSON.stringify(state),{cause:error});
  }
  check(await evaluate(`window.testCameraTrack.readyState==='ended'`),format+' decodes exactly and stops the camera');
 }
 await evaluate(`navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('Unavailable','NotFoundError')};document.querySelector('[data-scan-barcode]').click()`);
 await until(`document.querySelector('[data-barcode-message]').textContent.includes('No live camera')`);
 await evaluate(`document.querySelector('[data-barcode-close]').click()`);
 check(await evaluate(`document.getElementById('product-barcode').value==='SP-001' && document.getElementById('product-barcode').readOnly`),'Existing scan displays in a read-only barcode field after camera failure');
 check(await evaluate(`const button = document.querySelector('[data-photo-barcode]');
 button.closest('#barcode-scanner') && button.getClientRects().length===0`),'Phone camera option is only available inside the scanner');
 await evaluate(`document.querySelector('[data-scan-barcode]').click()`);
 await evaluate(pickPhoto(false));
 await until(`document.querySelector('[data-barcode-message]').textContent.includes('Could not read a barcode')`);
 check(await evaluate(`window.photoPickerOpened && document.getElementById('barcode-photo').getAttribute('capture')==='environment' && document.getElementById('product-barcode').value==='SP-001'`),'Phone camera button requests a rear-camera photo and preserves the value on failure');
 await evaluate(`document.querySelector('[data-barcode-close]').click();
 navigator.mediaDevices.getUserMedia=window.fakeBarcodeCamera(false);document.querySelector('[data-scan-barcode]').click()`);
 await until(`!document.querySelector('[data-barcode-preview]').hidden`);
 await evaluate(`window.previousTrack=window.testCameraTrack;document.querySelector('[data-photo-barcode]').click()`);
 check(await evaluate(`window.previousTrack.readyState==='ended' && document.querySelector('[data-barcode-preview]').hidden`),'Opening the phone picker releases the live camera');
 await evaluate(`document.getElementById('barcode-photo').dispatchEvent(new Event('cancel'))`);
 await until(`!document.querySelector('[data-barcode-preview]').hidden`);
 check(await evaluate(`document.getElementById('barcode-scanner').open && window.testCameraTrack!==window.previousTrack && document.getElementById('product-barcode').value==='SP-001'`),'Cancelling the phone picker resumes live scanning and preserves the field');
 await evaluate(pickPhoto('UPC-E'));
 await until(`document.getElementById('product-barcode').value==='04252614' && !document.getElementById('barcode-scanner').open`);
 check(await evaluate(`document.getElementById('barcode-photo').files.length===0`),'UPC-E photo fills Add Product and releases the file');
 await go('/products/form',{id:login.product_id});
 check(await evaluate(`document.getElementById('product-barcode').value==='01234565'`),'Edit Product shows stored barcode');
 await evaluate(fakeCamera + `navigator.mediaDevices.getUserMedia=window.fakeBarcodeCamera(false);document.querySelector('[data-scan-barcode]').click();` + pickPhoto('Code 128', true));
 await until(`document.getElementById('product-barcode').value==='SP-001' && !document.getElementById('barcode-scanner').open`);
 check(true,'Edit Product decodes a rotated Code 128 photo');
 await evaluate(fakeCamera+`document.getElementById('product-barcode').value='';navigator.mediaDevices.getUserMedia=window.fakeBarcodeCamera('EAN-8');document.querySelector('[data-scan-barcode]').click()`);
 await until(`document.getElementById('product-barcode').value==='01234565' && !document.getElementById('barcode-scanner').open`);
 check(await evaluate(`window.testCameraTrack.readyState==='ended'`),'Edit Product camera scan fills barcode and stops');
 await evaluate(fakeCamera+`navigator.mediaDevices.getUserMedia=window.fakeBarcodeCamera(false);document.querySelector('[data-scan-barcode]').click()`);
 await until(`!document.querySelector('[data-barcode-preview]').hidden`);
 await evaluate(`window.dispatchEvent(new PageTransitionEvent('pagehide'))`);
 check(await evaluate(`window.testCameraTrack.readyState==='ended' && !document.getElementById('barcode-scanner').open`),'Leaving Edit Product releases the camera');
 await go('/inventory/in');
 await evaluate(fakeCamera + `navigator.mediaDevices.getUserMedia=window.fakeBarcodeCamera(false);document.querySelector('[data-scan-barcode]').click();` + pickPhoto('EAN-8'));
 await until(`document.getElementById('stock-barcode-status').textContent==='Barcode matched.'`);
 check(await evaluate(`document.getElementById('inventory-operation').elements.product_id.value==='${login.product_id}' && !document.getElementById('barcode-scanner').open`),'Barcode photo selects the exact Stock In product');
 await shot('inventory-form-mobile.png');await go('/inventory/movements');check(await evaluate(`getComputedStyle(document.querySelector('.inventory-table tbody tr')).display==='grid'`),'Mobile history uses cards');await shot('inventory-history-mobile.png');
 check(errors.length===0,'No browser exceptions');console.log(`PASS: ${checks} inventory browser checks.`);
}finally{if(socket?.readyState===1){try{await send('Browser.close');}catch{}socket.close();}chrome.kill();}
