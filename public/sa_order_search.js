(() => {
 const $=id=>document.getElementById(id);
 let page=1,sequence=0,dialog;
 const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const request=url=>JobFollowups.authorized(()=>StaffSession.request(url));
 const turn=direction=>{page=Math.max(1,page+direction);load();};
 function closeChooser(){sequence++;dialog?.close();}
 function chooser(){
  if(dialog)return dialog;
  dialog=document.createElement('dialog');dialog.className='rounded-2xl border border-emerald-200 p-5 shadow-2xl';dialog.style.cssText='width:calc(100% - 32px);max-width:900px;max-height:85vh;overflow:auto';
  dialog.setAttribute('aria-labelledby','order-search-modal-title');
  dialog.innerHTML='<div class="flex justify-between items-center gap-3 mb-3"><h2 id="order-search-modal-title" class="font-bold text-lg text-green-900">พบหลายใบงาน กรุณาเลือกใบงานที่ต้องการ</h2><button type="button" data-close class="border rounded-lg px-3 py-2">ปิด</button></div><p data-info class="text-sm text-slate-600 mb-3" aria-live="polite"></p><div data-results class="grid gap-3"></div><div class="flex gap-3 mt-3"><button type="button" data-prev class="border rounded-lg px-3 py-2 disabled:opacity-40">ก่อนหน้า</button><button type="button" data-next class="border rounded-lg px-3 py-2 disabled:opacity-40">ถัดไป</button></div>';
  dialog.querySelector('[data-close]').onclick=closeChooser;dialog.addEventListener('cancel',event=>{event.preventDefault();closeChooser();});
  dialog.querySelector('[data-prev]').onclick=()=>turn(-1);dialog.querySelector('[data-next]').onclick=()=>turn(1);
  document.body.append(dialog);return dialog;
 }
 function render(container,rows){
  container.innerHTML=rows.map(r=>'<article class="border border-slate-200 rounded-xl p-4 bg-white flex flex-wrap items-center justify-between gap-3"><div class="min-w-0"><strong>'+escape(r.customer_name||'ไม่ระบุชื่อลูกค้า')+' · '+escape(r.car_plate)+'</strong><p class="text-sm text-slate-600 break-words">#'+escape(r.id)+' · '+escape(r.car_model)+' · SA '+escape(r.sa_owner)+' · '+escape(r.branch_name)+'</p><p class="text-sm text-slate-600 break-words">QT: '+escape(r.qt_no||'—')+' | SO: '+escape(r.so_no||'—')+' · '+escape(r.job_status)+'</p></div><button type="button" data-order="'+escape(r.id)+'" class="px-4 py-2 rounded-lg bg-green-900 text-white font-bold">เปิดใบงาน / บิล</button></article>').join('');
  container.querySelectorAll('[data-order]').forEach(button=>button.onclick=()=>{if(!confirm('เปิดใบงาน #'+button.dataset.order+'? ข้อมูลที่กำลังกรอกและยังไม่บันทึกจะไม่ถูกเก็บ'))return;sessionStorage.setItem('edit_job_id',button.dataset.order);location.assign('index.html');});
 }
 async function load(){
  const token=++sequence,plate=$('order-search-query').value.trim();$('order-search-results').replaceChildren();
  if(plate.replace(/[^a-zA-Z0-9ก-ฮ]/g,'').length<2){$('order-search-info').textContent='กรุณากรอกทะเบียนรถอย่างน้อย 2 ตัวอักษร';return;}
  $('order-search-info').textContent='กำลังค้นหา…';
  if(dialog?.open){dialog.querySelector('[data-info]').textContent='กำลังค้นหา…';dialog.querySelector('[data-prev]').disabled=dialog.querySelector('[data-next]').disabled=true;dialog.querySelector('[data-results]').replaceChildren();}
  try{
   const data=await request('/api/reports/order-search?'+new URLSearchParams({q:plate,page:String(page)}));if(token!==sequence)return;
   if(page>1&&!data.rows.length&&data.total){page=Math.ceil(data.total/20);return load();}
   const info='ทะเบียน '+plate+' · พบ '+data.total+' ใบงาน · หน้า '+page+'/'+Math.max(1,Math.ceil(data.total/20));$('order-search-info').textContent=info;
   if(data.total>1){const modal=chooser();modal.querySelector('[data-info]').textContent=info;render(modal.querySelector('[data-results]'),data.rows);modal.querySelector('[data-prev]').disabled=page===1;modal.querySelector('[data-next]').disabled=page*20>=data.total;if(!modal.open)modal.showModal();}
   else{if(dialog?.open)dialog.close();if(data.rows.length)render($('order-search-results'),data.rows);else $('order-search-results').textContent='ไม่พบใบงานตามทะเบียนที่ค้นหา';}
  }catch(error){if(token!==sequence)return;$('order-search-info').textContent=error.message;if(dialog?.open)dialog.querySelector('[data-info]').textContent=error.message;}
 }
 $('order-search-form').onsubmit=event=>{event.preventDefault();if(dialog?.open)closeChooser();page=1;load();};
 $('order-search-query').addEventListener('input',()=>{sequence++;$('order-search-results').replaceChildren();$('order-search-info').textContent='กดค้นหาเพื่อแสดงใบงานตามทะเบียน';});
})();
