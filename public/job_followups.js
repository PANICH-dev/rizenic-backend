(() => {
 const labels={open:'เปิดเรื่อง',in_progress:'กำลังดำเนินการ',review:'รอตรวจรับ',closed:'ปิดเรื่อง'};
 const actions={created:'เปิดเรื่อง',reply:'ตอบกลับ',acknowledge:'รับทราบ',submit:'ส่งตรวจรับ',return:'ส่งกลับแก้ไข',close:'ปิดเคส'};
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const date=value=>value?new Date(value).toLocaleString('en-GB',{timeZone:'Asia/Bangkok',calendar:'gregory',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}):'—';
 const day=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const overdue=row=>row.status!=='closed'&&row.due_date&&String(row.due_date).slice(0,10)<day();
 let dialog,requesting=false;
 const stylesheet=document.createElement('link');stylesheet.rel='stylesheet';stylesheet.href='job_followups.css?v=20261204.3';document.head.append(stylesheet);
 const staffReady=window.StaffSession?Promise.resolve():new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='staff_session.js?v=20261126.1';script.onload=resolve;script.onerror=()=>reject(Error('โหลดระบบยืนยันตัวตนไม่สำเร็จ'));document.head.append(script);});
 const yieldUI=()=>new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
 async function request(url,options={}){await staffReady;return StaffSession.request(url,options);}
 async function authorized(task){await staffReady;try{return await task();}catch(e){if(e.status!==401)throw e;await StaffSession.signIn();return task();}}
 function modal(html){window.FollowupChat?.stop();if(!dialog){dialog=document.createElement('dialog');dialog.className='followup-dialog';document.body.append(dialog);}dialog.oncancel=null;dialog.innerHTML=html;if(!dialog.open)dialog.showModal();return dialog;}
 function message(error){const el=dialog?.querySelector('[data-error]');if(el)el.textContent=error.message;}
 function closeButton(){dialog.querySelector('[data-close]').onclick=()=>dialog.close();}
 const reference=row=>row.job_reference==='INTERNAL'?'สนทนาภายใน':'ใบงาน #'+row.job_reference;
 async function create(jobId=null){
  try{const internal=jobId===null;const branch=sessionStorage.getItem('emp_branch')||'';const data=await authorized(()=>request(internal?'/api/job-followups/internal/recipients?branch='+encodeURIComponent(branch):'/api/job-followups/job/'+encodeURIComponent(jobId)));
   modal('<h2>'+(internal?'เริ่มสนทนาภายใน':'แจ้งประเด็น / ขอให้ติดตาม')+'</h2><p>'+(internal?'เห็นเฉพาะผู้เปิดเรื่องและผู้รับเท่านั้น โดยไม่ต้องมีใบงาน':'ใบงาน #'+esc(data.job.id)+' · '+esc(data.job.car_plate))+'</p><form id="followup-create">'+(internal&&data.manager?'<label>สาขา<select name="branch"><option value="navamin">นวมินทร์</option><option value="rangsit">รังสิต</option></select></label>':'')+'<label>หัวข้อ<input name="title" required maxlength="200"></label><label>รายละเอียด<textarea name="description" required maxlength="5000" placeholder="เช่น ขาดเอกสาร 1… 2…"></textarea></label><label>ผู้รับผิดชอบ<select name="assignee_id" required><option value="">เลือกพนักงาน</option>'+data.employees.map(e=>'<option value="'+esc(e.employee_id)+'" '+(String(e.employee_id)===String(data.defaultAssigneeId)?'selected':'')+'>'+esc(e.employee_name+(e.employee_role?' · '+e.employee_role:''))+'</option>').join('')+'</select></label><label>กำหนดดำเนินการ (ไม่บังคับ)<input type="date" name="due_date"></label><p data-error class="followup-error" role="alert"></p><div class="followup-buttons"><button type="button" data-close>ยกเลิก</button><button type="submit">เปิดเรื่อง</button></div></form>');closeButton();
   const branchSelect=dialog.querySelector('[name=branch]');
   if(branchSelect){branchSelect.value=data.branch;branchSelect.onchange=async()=>{const form=dialog.querySelector('form'),submit=form.querySelector('[type=submit]');submit.disabled=true;try{const choices=await authorized(()=>request('/api/job-followups/internal/recipients?branch='+encodeURIComponent(branchSelect.value)));const select=form.elements.assignee_id;select.replaceChildren(new Option('เลือกพนักงาน',''));choices.employees.forEach(e=>select.add(new Option(e.employee_name+(e.employee_role?' · '+e.employee_role:''),e.employee_id)));data.branch=choices.branch;}catch(error){branchSelect.value=data.branch;message(error);}finally{submit.disabled=false;}};}
   dialog.querySelector('form').onsubmit=async event=>{event.preventDefault();const button=event.submitter;button.disabled=true;try{const body=Object.fromEntries(new FormData(event.target));if(internal){body.kind='internal';body.branch=event.target.elements.branch?.value||data.branch;}else body.job_id=String(data.job.id);const row=await authorized(()=>request('/api/job-followups',{method:'POST',body:JSON.stringify(body)}));await read(row.id);window.dispatchEvent(new Event('job-followups-changed'));}catch(e){message(e);}finally{button.disabled=false;}};
  }catch(e){alert(e.message);}
 }
 function dismissKey(){return 'job-followup-dismissed';}
 async function loginMarker(){const value=sessionStorage.getItem('employee_session')||'';const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return [...new Uint8Array(bytes)].slice(0,8).map(x=>x.toString(16).padStart(2,'0')).join('');}
 async function dismissed(){const marker=await loginMarker();let saved;try{saved=JSON.parse(sessionStorage.getItem(dismissKey())||'{}');}catch{saved={};}return saved.marker===marker&&saved.day===day()?saved:{marker,day:day(),versions:{}};}
 async function dismiss(rows){const saved=await dismissed();rows.forEach(r=>saved.versions[String(r.id)]=r.version);sessionStorage.setItem(dismissKey(),JSON.stringify(saved));}
 async function inbox(){
  if(requesting||sessionStorage.getItem('isLoggedIn')!=='true'||!sessionStorage.getItem('employee_session'))return;
  requesting=true;try{const data=await request('/api/job-followups/inbox');const badge=document.getElementById('followup-launch');if(badge)badge.textContent='ติดตามประเด็น'+(data.total?' ('+data.total+')':'');
   const saved=await dismissed(),rows=data.rows.filter(r=>saved.versions[String(r.id)]!==r.version&&(String(r.assignee_id)===data.employeeId||r.last_author_id!==data.employeeId||r.status==='review'));
   if(!rows.length||location.pathname.endsWith('/job_followups.html')||dialog?.open||document.querySelector('dialog[open]'))return;
   modal('<h2>มีเรื่องที่ต้องติดตาม</h2><p class="followup-muted">ปิดหน้าต่างนี้ได้ เรื่องยังค้างจนกว่าผู้แจ้งหรือ Manager/BA จะตรวจรับปิดเรื่อง</p>'+rows.slice(0,5).map(r=>'<a class="followup-inbox-item" href="job_followups.html?case='+encodeURIComponent(r.id)+'"><strong>'+esc(r.title)+'</strong><br><small>'+esc(reference(r))+' · '+esc(r.car_plate)+' · '+esc(labels[r.status])+(overdue(r)?' · เกินกำหนด':'')+'</small></a>').join('')+'<div class="followup-buttons"><a href="job_followups.html">ดูเรื่องทั้งหมด ('+data.total+')</a><button type="button" data-close>ปิดแจ้งเตือน</button></div>');
   const mark=()=>{dismiss(rows).catch(()=>{});};dialog.querySelector('[data-close]').onclick=()=>{mark();dialog.close();};dialog.oncancel=mark;
  }catch(e){const badge=document.getElementById('followup-launch');if(badge){badge.title=e.message;if(e.status===503)badge.textContent='ติดตามประเด็น · รอตั้งค่า';}}finally{requesting=false;}
 }
 let chatReady;
 async function read(id){
  try{if(!chatReady)chatReady=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='job_followups_chat.js?v=20261204.4';script.onload=resolve;script.onerror=()=>{chatReady=null;reject(Error('โหลดหน้าสนทนาไม่สำเร็จ'));};document.head.append(script);});await chatReady;await FollowupChat.open(id);}catch(error){alert(error.message);}
 }
 async function openJob(jobId){
  if(!/^[1-9]\d*$/.test(String(jobId||''))){alert('กรุณาบันทึกใบงานก่อนเปิดห้องสนทนา');return;}
  try{const [context,list]=await authorized(()=>Promise.all([request('/api/job-followups/job/'+encodeURIComponent(jobId)),request('/api/job-followups?status=all&job_id='+encodeURIComponent(jobId))]));
   modal('<h2>สนทนา / ติดตามใบงาน #'+esc(jobId)+'</h2><p>'+esc(context.job.car_plate)+' · '+list.total+' ประเด็น</p><p class="followup-muted">SA และช่างเปิดประเด็นใหม่หากันได้ ข้อมูลที่กรอกในใบงานยังคงเดิม</p><div class="followup-buttons"><button type="button" data-create>เปิดประเด็นใหม่ / เริ่มสนทนา</button><button type="button" data-close>ปิดหน้าต่าง</button></div><div>'+list.rows.map(r=>'<button type="button" data-room="'+esc(r.id)+'" class="followup-inbox-item" style="width:100%;text-align:left;margin-top:8px"><strong>'+esc(r.title)+'</strong><br>'+esc(labels[r.status])+' · '+esc(r.assignee_name||r.assignee_id)+(Number(r.unread_count)>0?' · '+Number(r.unread_count)+' ข้อความใหม่':'')+'</button>').join('')+'</div><p><a href="job_followups.html?job_id='+encodeURIComponent(jobId)+'">เปิดหน้ารายการประเด็นทั้งหมดของใบงาน</a></p>');closeButton();dialog.querySelector('[data-create]').onclick=()=>create(jobId);dialog.querySelectorAll('[data-room]').forEach(button=>button.onclick=()=>read(button.dataset.room));
  }catch(error){alert(error.message);}
 }
 function init(){if(sessionStorage.getItem('isLoggedIn')!=='true')return;const badge=document.createElement('a');badge.id='followup-launch';badge.className='followup-launch';badge.href='job_followups.html';badge.textContent='ติดตามประเด็น';document.body.append(badge);const chat=document.createElement('button');chat.type='button';chat.textContent='＋ สนทนาภายใน';chat.className='followup-launch';chat.style.bottom='76px';chat.onclick=()=>create();document.body.append(chat);inbox();}
 window.JobFollowups={yieldUI,reference,create,read,openJob,request,authorized,labels,esc,overdue,modal,dismiss};
 window.addEventListener('employee-session-ready',inbox);window.addEventListener('job-followups-changed',inbox);window.addEventListener('job-followups-read',inbox);document.addEventListener('visibilitychange',()=>{if(!document.hidden)inbox();});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
