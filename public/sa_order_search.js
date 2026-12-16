(() => {
 const $=id=>document.getElementById(id),panel=$('sa-order-search');
 let page=1,sequence=0,peopleLoaded=false;
 const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const request=url=>JobFollowups.authorized(()=>StaffSession.request(url));
 async function people(){
  if(peopleLoaded)return;
  try{const rows=await request('/api/reports/order-search/sa');$('order-search-sa').replaceChildren(new Option('เลือก SA ผู้ดูแล',''));for(const r of rows)$('order-search-sa').add(new Option(r.employee_name+' · '+r.branch_name,String(r.employee_id)));peopleLoaded=true;$('order-search-info').textContent=rows.length?'เลือก SA เพื่อแสดงรายชื่อลูกค้า':'ไม่พบ SA ที่เปิดใช้งานในสาขานี้';}
  catch(error){$('order-search-info').textContent=error.message;}
 }
 async function load(){
  const token=++sequence,sa=$('order-search-sa').value;$('order-search-results').replaceChildren();$('order-search-prev').disabled=$('order-search-next').disabled=true;
  if(!sa){$('order-search-info').textContent='เลือก SA ก่อนค้นหา';return;}
  $('order-search-info').textContent='กำลังค้นหา…';
  try{const data=await request('/api/reports/order-search?'+new URLSearchParams({sa,q:$('order-search-query').value,page:String(page)}));if(token!==sequence)return;
   $('order-search-info').textContent='พบ '+data.total+' ใบงาน · หน้า '+page+'/'+Math.max(1,Math.ceil(data.total/20));
   $('order-search-results').innerHTML=data.rows.length?data.rows.map(r=>'<article class="border border-slate-200 rounded-xl p-4 bg-white flex flex-wrap items-center justify-between gap-3"><div class="min-w-0"><strong>'+escape(r.customer_name||'ไม่ระบุชื่อลูกค้า')+' · '+escape(r.car_plate)+'</strong><p class="text-sm text-slate-600 break-words">#'+escape(r.id)+' · '+escape(r.car_model)+' · SA '+escape(r.sa_owner)+' · '+escape(r.branch_name)+'</p><p class="text-sm text-slate-600 break-words">QT: '+escape(r.qt_no||'—')+' | SO: '+escape(r.so_no||'—')+' · '+escape(r.job_status)+'</p></div><button type="button" data-order="'+escape(r.id)+'" class="px-4 py-2 rounded-lg bg-green-900 text-white font-bold">เปิดใบงาน / บิล</button></article>').join(''):'<p>ไม่พบใบงานที่ตรงกับตัวกรอง</p>';
   $('order-search-results').querySelectorAll('[data-order]').forEach(button=>button.onclick=()=>{if(!confirm('เปิดใบงาน #'+button.dataset.order+'? ข้อมูลที่กำลังกรอกและยังไม่บันทึกจะไม่ถูกเก็บ'))return;sessionStorage.setItem('edit_job_id',button.dataset.order);location.assign('index.html');});
   $('order-search-prev').disabled=page===1;$('order-search-next').disabled=page*20>=data.total;
  }catch(error){if(token===sequence)$('order-search-info').textContent=error.message;}
 }
 panel.addEventListener('toggle',()=>{if(panel.open)people();});
 $('order-search-sa').onchange=()=>{page=1;load();};
 $('order-search-form').onsubmit=event=>{event.preventDefault();page=1;if(!peopleLoaded)people();else load();};
 $('order-search-prev').onclick=()=>{page=Math.max(1,page-1);load();};$('order-search-next').onclick=()=>{page++;load();};
 window.addEventListener('employee-session-ready',()=>{peopleLoaded=false;sequence++;$('order-search-results').replaceChildren();if(panel.open)people();});
})();
