(() => {
 'use strict';
 document.querySelectorAll('[data-close-dialog]').forEach(b=>b.addEventListener('click',()=>b.closest('dialog').close()));
 document.querySelector('[data-open-cancellation]')?.addEventListener('click',()=>document.getElementById('sales-cancellation-dialog').showModal());
 document.querySelectorAll('[data-reverse-expense]').forEach(button=>button.addEventListener('click',()=>{const dialog=document.getElementById('labour-expense-reversal');dialog.querySelector('[name="reverses_expense_id"]').value=button.dataset.reverseExpense;dialog.showModal();}));
 const root=document.getElementById('pos');if(!root)return;
 const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),money=v=>'₹'+Number(v||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}),quantity=(value,precision=6)=>{let [whole,fraction='']=String(value??'0').split('.');if(!/^\d+$/.test(whole))return '0';precision=Math.max(0,Math.min(6,Number(precision)||0));if(fraction.length>precision&&!/[1-9]/.test(fraction.slice(precision)))fraction=fraction.slice(0,precision);fraction=fraction.replace(/0+$/,'');return whole.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(fraction?'.'+fraction:'');},stockState=p=>{const q=Number(p.quantity||0),minimum=Number(p.reorder_level||0);return q<=0?['Out of Stock','out']:minimum>0&&q<=minimum?['Low Stock','low']:['In Stock','in'];};
 const endpoint=path=>{const u=new URL(root.dataset.endpoint,location.href);u.searchParams.set('route',path);return u;};
 const storageKey=`spare-pos-${root.dataset.shop}-${root.dataset.user}`;
 let cart=[],custom=[],labour=[],customer=null,key=root.dataset.key,quote=null,displayQuote=null,quoteSeq=0,quoteTimer,quoteAbort,searchSeq=0,searchTimer,searchAbort,customerSeq=0,customerTimer,pending=false,pendingAdd=false,collectedTouched=false,collectedDrivesDiscount=false,payments=[],toastTimer;
 const error=(id,message)=>{$(id).textContent=message||'';$(id).hidden=!message;};
 async function request(path,payload,signal){const options={headers:{Accept:'application/json'},signal};let u=endpoint(path);if(payload!==undefined){options.method='POST';options.body=new URLSearchParams({csrf:root.dataset.csrf,payload:JSON.stringify(payload)});}const r=await fetch(u,options);let result;try{result=await r.json();}catch{throw new Error('Session expired or server unavailable. Keep this bill and sign in again.');}if(!r.ok)throw new Error(result.error||'Request failed.');return result;}
 function save(){try{sessionStorage.setItem(storageKey,JSON.stringify({cart,custom,labour,customer,key,bill:$('pos-bill-discount').value,collected:$('pos-amount-collected').value,collected_touched:collectedTouched,collected_drives_discount:collectedDrivesDiscount,bike_model_id:$('pos-bike-model').value,bike_variant_id:$('pos-bike-variant').value}));}catch{}}
 function payload(items=cart,targetAmount=false){const data={custom,items:items.map(p=>({product_id:String(p.id),quantity:String(p.qty),discount:String(p.discount)})),customer_id:customer?String(customer.id):'',labour:labour.map(l=>({description:l.description,amount:l.amount,discount:l.discount})),bill_discount:$('pos-bill-discount').value||'0',bike_model_id:$('pos-bike-model').value,bike_variant_id:$('pos-bike-variant').value};if(targetAmount&&$('pos-amount-collected').value!=='')data.target_payable=$('pos-amount-collected').value;return data;}
 const bikeMasters=JSON.parse($('pos-bike-masters')?.textContent||'{"models":[],"variants":[]}'),bikeModels=bikeMasters.models,bikeVariants=bikeMasters.variants;
 function updateBikes(modelId='',variantId=''){const maker=$('pos-bike-maker').value,model=$('pos-bike-model'),variant=$('pos-bike-variant');model.innerHTML='<option value="">Select model</option>'+bikeModels.filter(x=>String(x.manufacturer_id)===maker).map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('');model.disabled=!maker;model.value=modelId;variant.innerHTML='<option value="">Any variant</option>'+bikeVariants.filter(x=>String(x.model_id)===model.value).map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('');variant.disabled=!model.value;variant.value=variantId;save();}
 $('pos-bike-maker').addEventListener('change',()=>updateBikes());$('pos-bike-model').addEventListener('change',()=>updateBikes($('pos-bike-model').value));$('pos-bike-variant').addEventListener('change',save);
 function customerLabel(){$('pos-customer-name').textContent=customer?`${customer.name}${customer.phone?' · '+customer.phone:''}`:'Walk-in';}
 const customForm=$('pos-custom-form'),customDialog=$('pos-custom-dialog');
 let editingCustom=null;
 function previewCustom(){
  const fields=customForm.elements;
  const values=[fields.quantity,fields.unit_cost,fields.price];
  if(values.some(input=>!input.value || !input.validity.valid)){
   $('pos-custom-preview').textContent='';
   return;
  }
  // Use integer millionths of a unit and paise to match the invoice half-up rounding.
  const units=BigInt(Math.round(Number(fields.quantity.value)*1e6));
  const lineAmount=input=>Number((units*BigInt(Math.round(Number(input.value)*100))+500000n)/1000000n)/100;
  const cp=lineAmount(fields.unit_cost),sp=lineAmount(fields.price);
  $('pos-custom-preview').textContent=`Total CP ${money(cp)} · Total SP ${money(sp)} · Gross profit ${money(sp-cp)} · Margin ${sp?((sp-cp)/sp*100).toFixed(2)+'%':'—'}`;
 }
 function openCustom(index){
  editingCustom=index;
  customForm.reset();
  if(index!==null) for(const [key,value] of Object.entries(custom[index])) {
   const input=customForm.elements.namedItem(key);
   if(input) input.value=value;
  }
  previewCustom();customDialog.showModal();
 }
 $('pos-add-custom')?.addEventListener('click',()=>openCustom(null));
 customForm.addEventListener('input',previewCustom);
 customForm.addEventListener('submit',event=>{
  event.preventDefault();
  const entry=Object.fromEntries(new FormData(customForm));
  if(editingCustom===null)custom.push(entry);else custom[editingCustom]=entry;
  customDialog.close();renderCart();queueQuote();
 });
 $('pos-custom-items').addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(!button)return;
  const index=Number(button.closest('article').dataset.index);
  if(button.hasAttribute('data-edit-custom'))openCustom(index);
  else {custom.splice(index,1);renderCart();queueQuote();}
 });
 function renderCart(){
  $('pos-custom-items').innerHTML=custom.map((item,index)=>`<article class="pos-cart-line" data-index="${index}"><h3>${esc(item.name)}</h3><small>Custom item · ${quantity(item.quantity)} ${esc(item.unit)} × ${money(item.price)}</small><div class="product-actions"><button type="button" class="button button-small" data-edit-custom>Edit</button><button type="button" class="button button-small">Remove</button></div></article>`).join('');
  $('pos-item-count').textContent=`${cart.length+custom.length+labour.length} item${cart.length+custom.length+labour.length===1?'':'s'}`;
  $('pos-cart-items').innerHTML=cart.length?cart.map(p=>`<article class="pos-cart-line" data-id="${esc(p.id)}"><h3>${esc(p.name)}</h3><small data-product-meta>${esc(p.sku)}${p.brand_name?' · '+esc(p.brand_name):''}</small><small class="pos-cart-price">Selling price / unit <strong>${money(p.selling_price)}</strong> · Available ${quantity(p.quantity,p.unit_decimal_places)}${p.unit_name?' '+esc(p.unit_name):''}</small><div class="pos-line-fields"><label>Quantity<div class="pos-quantity"><button type="button" class="button" data-qty="-1" aria-label="Decrease ${esc(p.name)} quantity">−</button><input type="number" data-field="qty" aria-label="${esc(p.name)} quantity" value="${esc(quantity(p.qty,p.unit_decimal_places))}" min="0.000001" max="${esc(p.quantity??0)}" step="0.000001"></div></label><label>Discount (₹)<input type="number" data-field="discount" aria-label="${esc(p.name)} discount" value="${esc(p.discount)}" min="0" step="0.01" ${root.dataset.discount==='1'?'':'disabled'}></label><div><small>Tax rate</small><strong data-product-tax>${p.tax_rate===null?'Not configured':esc(p.tax_rate)+'%'}</strong></div></div><div class="pos-line-total"><span data-line-total>Calculating…</span><button class="button button-small" type="button" data-remove>Remove</button></div></article>`).join(''):custom.length?'':`<p class="empty-state">${labour.length?'No products on this bill.':'Add a product or labour charge to start this bill.'}</p>`;
 }
 function renderLabour(){
  $('pos-labour-items').innerHTML=labour.map((l,i)=>`<article class="pos-service-line" data-labour-index="${i}"><span class="subtle-text">Labour / Service</span><div class="product-fields"><label>Description *<input data-labour-field="description" maxlength="190" value="${esc(l.description)}" placeholder="e.g. Brake fitting" required></label><label>Charge (₹) *<input data-labour-field="amount" type="number" min="0.01" step="0.01" value="${esc(l.amount)}" required></label><label>Discount (₹)<input data-labour-field="discount" type="number" min="0" step="0.01" value="${esc(l.discount)}" ${root.dataset.discount==='1'?'':'disabled'}></label><div><small>Tax rate</small><strong data-service-tax>—</strong></div></div><div class="pos-line-total"><span data-service-total>Calculating…</span><button type="button" class="button button-small" data-remove-labour>Remove labour</button></div></article>`).join('');
 }
 $('pos-add-labour').addEventListener('click',()=>{labour.push({description:'',amount:'',discount:'0'});renderLabour();renderCart();queueQuote();$('pos-labour-items').lastElementChild.querySelector('input').focus();});
 $('pos-labour-items').addEventListener('input',e=>{const row=e.target.closest('[data-labour-index]');if(!row || !e.target.dataset.labourField)return;labour[+row.dataset.labourIndex][e.target.dataset.labourField]=e.target.value;queueQuote();});
 $('pos-labour-items').addEventListener('click',e=>{const row=e.target.closest('[data-labour-index]');if(row && e.target.closest('[data-remove-labour]')){labour.splice(+row.dataset.labourIndex,1);renderLabour();renderCart();queueQuote();}});
 function updateBalance(){const payable=Math.round(Number(displayQuote?.total||0)*100),collected=Math.round(Number($('pos-amount-collected').value||0)*100),due=Math.max(0,payable-collected),change=Math.max(0,collected-payable),label=change?'Change':'Balance due',amount=change||due;$('pos-balance-summary').innerHTML=`<dt>${label}</dt><dd>${money(amount/100)}</dd>`;}
 function applyQuote(data){
  quote=data;displayQuote=data;if(collectedDrivesDiscount)$('pos-bill-discount').value=data.bill_discount||'0.00';if(!collectedTouched)$('pos-amount-collected').value=data.total||'0.00';
  const lines=data.lines||[],products=lines.filter(line=>line.line_type!=='service'),services=lines.filter(line=>line.line_type==='service'),productSubtotal=products.reduce((sum,line)=>sum+Number(line.gross||0),0),labourTotal=services.reduce((sum,line)=>sum+Number(line.gross||0),0),lineDiscount=lines.reduce((sum,line)=>sum+Number(line.discount||0),0),taxTotal=['cgst','sgst','igst'].reduce((sum,key)=>sum+Number(data[key]||0),0),beforeBillDiscount=Number(data.total_before_bill_discount??(Number(data.total||0)+Number(data.bill_discount||0)));
  $('pos-totals').innerHTML=`<dt>Subtotal</dt><dd>${money(productSubtotal)}</dd><dt>Labour charges</dt><dd>${money(labourTotal)}</dd>${lineDiscount?`<dt>Item discounts</dt><dd>−${money(lineDiscount)}</dd>`:''}<dt>Tax</dt><dd>${money(taxTotal)}</dd><dt>Bill total before discount</dt><dd>${money(beforeBillDiscount)}</dd><dt class="pos-payable-label">Final payable amount</dt><dd class="pos-payable-value">${money(data.total)}</dd>`;
  $('pos-bill-discount').max=lines.reduce((sum,line)=>sum+Number(line.net||0),0).toFixed(2);quote.lines.forEach(l=>{if(l.line_type==='service'){const row=$('pos-labour-items').querySelector(`[data-labour-index="${l.service_index}"]`);if(row){row.querySelector('[data-service-total]').textContent='Line total '+money(l.total);row.querySelector('[data-service-tax]').textContent=l.tax_rate+'%';}return;}const node=$('pos-cart-items').querySelector(`[data-id="${l.product_id}"]`),p=cart.find(p=>String(p.id)===String(l.product_id));if(p){Object.assign(p,{name:l.name,sku:l.sku,selling_price:l.price,quantity:l.available,tax_rate:l.tax_rate});}if(node){node.querySelector('h3').textContent=l.name;node.querySelector('[data-product-meta]').textContent=`${l.sku}${p?.brand_name?' · '+esc(p.brand_name):''}`;node.querySelector('.pos-cart-price').innerHTML=`Selling price / unit <strong>${money(l.price)}</strong> · Available ${quantity(l.available,p?.unit_decimal_places)}${p?.unit_name?' '+esc(p.unit_name):''}`;node.querySelector('[data-product-tax]').textContent=l.tax_rate===null?'Not configured':l.tax_rate+'%';node.querySelector('[data-field="qty"]').max=l.available;node.querySelector('[data-line-total]').textContent='Line total '+money(l.total);}});updateBalance();save();$('pos-quote-status').textContent='Totals checked with current stock and prices.';$('pos-checkout').disabled=false;
 }
 function queueQuote(){
  quote=null;const seq=++quoteSeq,quotePayload=payload(cart,collectedDrivesDiscount);clearTimeout(quoteTimer);quoteAbort?.abort();$('pos-checkout').disabled=true;save();error('pos-error','');
  if(!cart.length && !labour.length && !custom.length){displayQuote=null;$('pos-totals').innerHTML='<dt>Subtotal</dt><dd>₹0.00</dd><dt>Labour charges</dt><dd>₹0.00</dd><dt>Bill total before discount</dt><dd>₹0.00</dd><dt class="pos-payable-label">Final payable amount</dt><dd class="pos-payable-value">₹0.00</dd>';$('pos-quote-status').textContent='';updateBalance();return;}
  $('pos-quote-status').textContent='Updating totals…';quoteTimer=setTimeout(async()=>{quoteAbort=new AbortController();try{const result=await request('/pos/quote',quotePayload,quoteAbort.signal);if(seq!==quoteSeq)return;applyQuote(result.quote);
  }catch(e){if(e.name==='AbortError'||seq!==quoteSeq)return;$('pos-quote-status').textContent='';error('pos-error',e.message);}},0);
 }
 function showAddedToast(name){const toast=$('pos-toast');toast.textContent=name?name+' added to bill':'Added to bill';toast.hidden=false;toast.classList.remove('is-visible');requestAnimationFrame(()=>toast.classList.add('is-visible'));clearTimeout(toastTimer);toastTimer=setTimeout(()=>{toast.classList.remove('is-visible');setTimeout(()=>{if(!toast.classList.contains('is-visible'))toast.hidden=true;},180);},2000);}
 function resetSearchAfterAdd(){++searchSeq;clearTimeout(searchTimer);searchAbort?.abort();searchAbort=null;$('pos-search').value='';$('pos-results').replaceChildren();$('pos-search-status').textContent='Type to find products.';$('pos-search').blur();}
 async function add(p,button){if(pendingAdd)return;const found=cart.find(x=>String(x.id)===String(p.id)),next=found?Number(found.qty)+1:1;if(next>Number(p.quantity||0)){error('pos-error','Insufficient stock for '+p.name+'.');return;}pendingAdd=true;const wasCheckoutDisabled=$('pos-checkout').disabled,buttonText=button?.textContent,lockedControls=[...document.querySelector('.pos-cart').querySelectorAll('button:not(#pos-checkout),input,select')],disabledStates=lockedControls.map(control=>control.disabled);if(button){button.disabled=true;button.textContent='Adding…';} $('pos-checkout').disabled=true;lockedControls.forEach(control=>control.disabled=true);$('pos-quote-status').textContent='Checking stock and price…';error('pos-error','');const candidate=cart.map(item=>({...item})),existing=candidate.find(x=>String(x.id)===String(p.id));if(existing)existing.qty=String(next);else candidate.push({...p,qty:'1',discount:'0'});
  try{const result=await request('/pos/quote',payload(candidate,collectedDrivesDiscount));const data=result?.quote;if(!data||!Array.isArray(data.lines)||!data.lines.some(line=>line.line_type!=='service'&&String(line.product_id)===String(p.id)))throw new Error('The server could not confirm this product for the bill.');cart=candidate;renderCart();applyQuote(data);resetSearchAfterAdd();showAddedToast(p.name);}
  catch(e){$('pos-quote-status').textContent=quote?'Totals checked with current stock and prices.':'';error('pos-error',e.message);$('pos-checkout').disabled=wasCheckoutDisabled;}
  finally{pendingAdd=false;lockedControls.forEach((control,index)=>{if(control.isConnected)control.disabled=disabledStates[index];});if(button?.isConnected){button.disabled=false;button.textContent=buttonText||'Add';}}
 }
 $('pos-cart-items').addEventListener('input',e=>{const row=e.target.closest('[data-id]');if(!row||!e.target.dataset.field)return;const p=cart.find(p=>String(p.id)===row.dataset.id);p[e.target.dataset.field]=e.target.value;queueQuote();});
 $('pos-cart-items').addEventListener('click',e=>{const row=e.target.closest('[data-id]');if(!row)return;const p=cart.find(p=>String(p.id)===row.dataset.id);if(e.target.closest('[data-remove]'))cart=cart.filter(x=>x!==p);else if(e.target.closest('[data-qty]')){const next=Number(p.qty)+Number(e.target.closest('[data-qty]').dataset.qty);if(next<=0||next>Number(p.quantity)){error('pos-error','Quantity must be positive and within available stock.');return;}p.qty=String(next);}else return;renderCart();queueQuote();});
 $('pos-bill-discount').addEventListener('input',()=>{collectedDrivesDiscount=false;const value=Number($('pos-bill-discount').value);if(value<0)$('pos-bill-discount').value='0';const max=Number($('pos-bill-discount').max||0);if(max>0&&Number($('pos-bill-discount').value)>max)$('pos-bill-discount').value=max.toFixed(2);queueQuote();});
 $('pos-amount-collected').addEventListener('input',()=>{collectedTouched=true;const value=$('pos-amount-collected').value;if(value===''){collectedDrivesDiscount=false;updateBalance();save();return;}if(Number(value)<0)$('pos-amount-collected').value='0';collectedDrivesDiscount=true;queueQuote();});
 $('pos-clear').addEventListener('click',()=>{if((!cart.length&&!labour.length&&!custom.length)||confirm('Clear all items from this bill?')){cart=[];custom=[];labour=[];renderLabour();customer=null;collectedTouched=false;collectedDrivesDiscount=false;key=crypto.getRandomValues(new Uint8Array(20)).reduce((s,n)=>s+n.toString(16).padStart(2,'0'),'');$('pos-bill-discount').value='0.00';$('pos-amount-collected').value='0.00';customerLabel();renderCart();queueQuote();}});
 function renderProductResults(products) {
  const results = $('pos-results');
  results.replaceChildren();
  for (const p of products) {
   const row = document.createElement('article');
   const [availability, status] = stockState(p);
   const bikes = String(p.bikes || '').split(',').map(value => value.trim()).filter(Boolean);
   const visible = bikes.slice(0, 3);
   const remaining = bikes.length - visible.length;
   row.className = 'pos-result';
   row.innerHTML = `<div class="pos-result-content"><div class="pos-result-heading"><strong>${esc(p.name)}</strong><span class="pos-stock-status is-${status}">${availability}</span></div><div class="pos-result-meta"><span>SKU ${esc(p.sku)}</span><span>${esc(p.brand_name||'No brand')}</span></div><div class="pos-result-facts"><div class="pos-result-price"><small>Selling price / unit</small><strong>${money(p.selling_price)}</strong></div><div class="pos-result-stock"><small>Available stock</small><strong>${quantity(p.quantity,p.unit_decimal_places)}${p.unit_name?' '+esc(p.unit_name):''}</strong></div></div>${visible.length?`<div class="pos-result-bikes" aria-label="Compatible bikes">${visible.map(bike=>`<span class="pos-bike-tag">${esc(bike)}</span>`).join('')}${remaining?`<span class="pos-bike-tag pos-bike-more">+${remaining} more</span>`:''}</div>`:''}</div><button type="button" class="button button-small pos-result-add" ${status==='out'?'disabled':''}>Add</button>`;
   row.querySelector('button').addEventListener('click', event => add(p, event.currentTarget));
   results.append(row);
  }
 }
 function searchProducts(byBarcode = false) {
  const seq = ++searchSeq;
  clearTimeout(searchTimer);
  searchAbort?.abort();
  const query = $('pos-search').value.trim();
  const status = $('pos-search-status');
  if (!query || byBarcode) $('pos-results').replaceChildren();
  if (!query) {
   status.textContent = 'Type to find products.';
   return;
  }
  status.textContent = byBarcode ? 'Looking up barcode…' : 'Searching…';
  async function load() {
   searchAbort = new AbortController();
   try {
    const url = endpoint('/pos/search');
    url.searchParams.set(byBarcode ? 'barcode' : 'q', query);
    const response = await fetch(url, {headers: {Accept:'application/json'}, signal: searchAbort.signal});
    if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('Product search failed.');
    const data = await response.json();
    if (seq !== searchSeq) return;
    if (!response.ok) throw new Error(data.error || 'Product search failed.');
    renderProductResults(data.products);
    if (byBarcode) {
     status.textContent = data.products.length ? 'Barcode matched.' : 'No data available.';
    } else {
     const count = data.products.length;
     status.textContent = count ? `${count} matches${count === 20 ? ' · refine search for more' : ''}` : 'No products match this search.';
    }
   } catch (error) {
    if (error.name !== 'AbortError' && seq === searchSeq) status.textContent = error.message;
   }
  }
  if (byBarcode) load();
  else searchTimer = setTimeout(load, 275);
 }
 $('pos-search').addEventListener('input', () => searchProducts());
 $('pos-search').addEventListener('barcode-scanned', () => searchProducts(true));
 $('pos-search').addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();$('pos-results').querySelector('button:not(:disabled)')?.focus();}});
 $('pos-results').addEventListener('keydown',e=>{const buttons=[...$('pos-results').querySelectorAll('button:not(:disabled)')],i=buttons.indexOf(document.activeElement);if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();buttons[Math.max(0,Math.min(buttons.length-1,i+(e.key==='ArrowDown'?1:-1)))]?.focus();}});
 async function findCustomers(){const seq=++customerSeq;const u=endpoint('/pos/customers');u.searchParams.set('q',$('pos-customer-search').value);try{const r=await fetch(u,{headers:{Accept:'application/json'}}),data=await r.json();if(seq!==customerSeq)return;if(!r.ok)throw new Error(data.error||'Customer search failed.');$('pos-customer-results').replaceChildren();for(const c of data.customers){const b=document.createElement('button');b.type='button';b.className='button';b.textContent=c.name+(c.phone?' · '+c.phone:'');b.addEventListener('click',()=>{customer=c;customerLabel();$('pos-customer-dialog').close();queueQuote();});$('pos-customer-results').append(b);}if(!data.customers.length)$('pos-customer-results').textContent='No customers found.';}catch(e){$('pos-customer-results').textContent=e.message;}}
 $('pos-select-customer').addEventListener('click',()=>{$('pos-customer-dialog').showModal();$('pos-customer-search').focus();findCustomers();});
 $('pos-customer-search').addEventListener('input',()=>{++customerSeq;clearTimeout(customerTimer);customerTimer=setTimeout(findCustomers,275);});
 $('pos-clear-customer').addEventListener('click',()=>{customer=null;customerLabel();queueQuote();});
 $('pos-customer-form').addEventListener('submit',async e=>{e.preventDefault();const f=e.target,b=f.querySelector('button');b.disabled=true;try{const r=await request('/pos/customer',Object.fromEntries(new FormData(f)));customer=r.customer;customerLabel();f.reset();f.querySelector('[data-customer-error]').hidden=true;$('pos-customer-dialog').close();queueQuote();}catch(err){const n=f.querySelector('[data-customer-error]');n.textContent=err.message;n.hidden=false;}finally{b.disabled=false;}});
 function renderPayments(){
  $('pos-payment-rows').innerHTML=payments.map((p,i)=>`<div class="pos-payment-row" data-payment="${i}"><label>Method<select data-payment-field="method">${['cash','upi','card','bank'].map(m=>`<option value="${m}" ${p.method===m?'selected':''}>${({cash:'Cash',upi:'UPI',card:'Card',bank:'Bank transfer'})[m]}</option>`).join('')}</select></label><label>Amount received (₹)<input type="number" data-payment-field="amount" value="${esc(p.amount)}" min="0.01" step="0.01" required></label><label class="payment-reference">Reference ${p.method==='cash'?'(optional)':'*'}<input data-payment-field="reference" value="${esc(p.reference)}" maxlength="100"></label><button class="button button-small" type="button" data-remove-payment>Remove payment</button></div>`).join('');paymentTotals();
 }
 function paymentTotals(){const cents=v=>Math.round(Number(v||0)*100);const received=payments.reduce((s,p)=>s+cents(p.amount),0),total=cents(quote?.total),change=Math.max(0,received-total),due=Math.max(0,total-received);$('pos-payment-totals').innerHTML=`<dt>Invoice total</dt><dd>${money(total/100)}</dd><dt>Amount received</dt><dd>${money(received/100)}</dd><dt>Balance due</dt><dd>${money(due/100)}</dd><dt>Cash change</dt><dd>${money(change/100)}</dd>`;$('pos-confirm').checked=false;}
 $('pos-payment-rows').addEventListener('input',e=>{const row=e.target.closest('[data-payment]');if(!row||!e.target.dataset.paymentField)return;payments[+row.dataset.payment][e.target.dataset.paymentField]=e.target.value;paymentTotals();});
 $('pos-payment-rows').addEventListener('change',e=>{if(e.target.dataset.paymentField==='method')renderPayments();});
 $('pos-payment-rows').addEventListener('click',e=>{if(e.target.closest('[data-remove-payment]')){payments.splice(+e.target.closest('[data-payment]').dataset.payment,1);renderPayments();}});
 $('pos-add-payment').addEventListener('click',()=>{if(payments.length<10){payments.push({method:'cash',amount:'',reference:''});renderPayments();}});
 $('pos-checkout').addEventListener('click',()=>{if(!quote)return;error('pos-payment-error','');const collected=$('pos-amount-collected').value;payments=Number(collected)>0?[{method:'cash',amount:collected,reference:''}]:[];renderPayments();$('pos-payment-summary').textContent=`${cart.length} products · ${custom.length} custom items · ${labour.length} labour entries · ${customer?.name||'Walk-in'} · ${quote.document_type}`;$('pos-confirm').checked=false;$('pos-payment-dialog').showModal();});
 $('pos-payment-dialog').addEventListener('cancel',e=>{if(pending)e.preventDefault();});
 $('pos-complete').addEventListener('click',async()=>{
  if(pending||!quote)return;if(!$('pos-confirm').checked){error('pos-payment-error','Confirm this bill and the payments received.');return;}
  const received=payments.reduce((sum,p)=>sum+Math.round(Number(p.amount||0)*100),0);if(received<Math.round(Number(quote.total)*100)){error('pos-payment-error','Collect the full invoice amount before completing the sale.');return;}
  if(payments.some(p=>!(Number(p.amount)>0)||(p.method!=='cash'&&!p.reference.trim()))){error('pos-payment-error','Enter positive payment amounts and references for non-cash payments.');return;}
  pending=true;$('pos-payment-dialog').querySelectorAll('button').forEach(b=>b.disabled=true);error('pos-payment-error','');
  try{const r=await request('/pos/complete',{...payload(),payments,request_key:key,quote_hash:quote.quote_hash,confirmed:'1'});sessionStorage.removeItem(storageKey);location.assign(r.url);}catch(e){error('pos-payment-error',e.message);if(e.message.includes('changed')){$('pos-payment-dialog').close();queueQuote();error('pos-error',e.message);}}finally{pending=false;$('pos-payment-dialog').querySelectorAll('button').forEach(b=>b.disabled=false);}
 });
 try{const d=JSON.parse(sessionStorage.getItem(storageKey)||'null');if(d&&Array.isArray(d.cart)){cart=d.cart;custom=Array.isArray(d.custom)?d.custom:[];labour=Array.isArray(d.labour)?d.labour:[];customer=d.customer;key=d.key||key;collectedTouched=!!d.collected_touched;collectedDrivesDiscount=!!d.collected_drives_discount;$('pos-bill-discount').value=d.bill||'0.00';$('pos-amount-collected').value=d.collected||'0.00';updateBikes(d.bike_model_id||'',d.bike_variant_id||'');}}catch{}
 customerLabel();renderCart();renderLabour();queueQuote();
})();
