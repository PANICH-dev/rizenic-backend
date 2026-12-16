(() => {
 let page=1,sequence=0,managerReady=false;
 const $=id=>document.getElementById(id),url=new URLSearchParams(location.search),jobId=/^[1-9]\d*$/.test(url.get('job_id')||'')?url.get('job_id'):'';
 let scopeChosen=['true','false'].includes(url.get('mine'))||!!jobId;
 if(['true','false'].includes(url.get('mine')))$('followup-mine').checked=url.get('mine')==='true';
 else if(jobId)$('followup-mine').checked=false;
 if(['active','open','in_progress','review','closed','all'].includes(url.get('status')))$('followup-status').value=url.get('status');
 if(['navamin','rangsit'].includes(url.get('branch')))$('followup-branch').value=url.get('branch');
 if(url.get('assignee_id'))$('followup-assignee').add(new Option('ผู้รับผิดชอบ #'+url.get('assignee_id'),url.get('assignee_id'),true,true));
 async function load(){const request=++sequence;try{
  $('followup-error').textContent='';$('followup-summary').textContent='กำลังโหลด…';
  const params=new URLSearchParams({page:String(page),status:$('followup-status').value,q:$('followup-query').value,overdue:String($('followup-overdue').checked),branch:$('followup-branch').value});
  // Let the authenticated API scope the first request; do not trust a cached role.
  if(scopeChosen)params.set('mine',String($('followup-mine').checked));
  if(jobId)params.set('job_id',jobId);if($('followup-assignee').value)params.set('assignee_id',$('followup-assignee').value);
  const data=await JobFollowups.authorized(()=>JobFollowups.request('/api/job-followups?'+params));if(request!==sequence)return;
  if(!scopeChosen)$('followup-mine').checked=!data.employee.manager;
  if(page>1&&!data.rows.length&&data.total){page=Math.ceil(data.total/50);return load();}
  $('followup-manager-tools').hidden=!data.employee.manager;
  if(data.employee.manager&&!managerReady){const overview=await JobFollowups.request('/api/job-followups/overview');if(request!==sequence)return;const selected=$('followup-assignee').value;const people=new Map(overview.owners.map(o=>[String(o.assignee_id),o.name]));$('followup-assignee').replaceChildren(new Option('ทุกคน',''));for(const [id,name]of people)$('followup-assignee').add(new Option(name,id));if(selected&&!people.has(selected))$('followup-assignee').add(new Option('ผู้รับผิดชอบ #'+selected,selected));$('followup-assignee').value=selected;managerReady=true;}
  $('followup-summary').textContent='พบ '+data.total+' เรื่อง · หน้า '+page+'/'+Math.max(1,Math.ceil(data.total/50))+' · '+($('followup-mine').checked?'เรื่องของฉัน':data.employee.manager?'ประเด็นของทุกคน':'เรื่องที่ฉันมีสิทธิ์ดู');
  const e=JobFollowups.esc;
  $('followup-list').innerHTML=data.rows.length?data.rows.map(r=>'<article class="followup-card"><div><h2>'+e(r.title)+'</h2><span class="followup-state">'+e(JobFollowups.labels[r.status])+'</span> '+(r.messages_purged_at?'<span class="followup-muted">ล้างข้อความแล้ว</span>':'')+' '+(Number(r.unread_count)>0?'<span class="followup-unread">'+Number(r.unread_count)+' ข้อความใหม่</span>':'')+' <span class="followup-muted">'+e(JobFollowups.reference(r))+' · '+e(r.car_plate)+' · '+e(r.branch==='navamin'?'นวมินทร์':'รังสิต')+'</span><p class="followup-muted">ผู้เปิดเรื่อง '+e(r.creator_name||r.created_by)+' ↔ ผู้รับผิดชอบ '+e(r.assignee_name||r.assignee_id)+'</p><span class="'+(JobFollowups.overdue(r)?'followup-overdue':'followup-muted')+'">กำหนด '+e(AppDates.date(r.due_date,'ไม่ระบุ'))+(JobFollowups.overdue(r)?' · เกินกำหนด':'')+'</span></div><div><button type="button" data-case="'+e(r.id)+'">เปิดห้องสนทนา</button></div></article>').join(''):'<p>ไม่มีเรื่องที่ตรงกับตัวกรอง</p>';
  $('followup-list').querySelectorAll('[data-case]').forEach(button=>button.onclick=()=>JobFollowups.read(button.dataset.case));
  $('followup-prev').disabled=page===1;$('followup-next').disabled=page*50>=data.total;
 }catch(e){if(request!==sequence)return;$('followup-error').textContent=e.message;$('followup-summary').textContent='โหลดไม่สำเร็จ กรุณาลองใหม่';$('followup-list').replaceChildren();}}
 $('followup-filters').onsubmit=event=>{event.preventDefault();page=1;load();};
 $('followup-branch').onchange=$('followup-assignee').onchange=()=>{page=1;load();};
 $('followup-mine').onchange=()=>{scopeChosen=true;page=1;load();};
 $('followup-prev').onclick=()=>{page=Math.max(1,page-1);load();};$('followup-next').onclick=()=>{page++;load();};
 $('followup-auth').onclick=async()=>{try{await StaffSession.signIn();load();}catch(e){$('followup-error').textContent=e.message;}};
 let listDirty=false;const refreshList=()=>{if(document.querySelector('dialog.followup-dialog[open]')){listDirty=true;return;}listDirty=false;load();};
 window.addEventListener('job-followups-changed',refreshList);window.addEventListener('job-followups-read',refreshList);document.addEventListener('close',()=>{if(listDirty)setTimeout(refreshList,0);},true);
 if(sessionStorage.getItem('isLoggedIn')!=='true'){$('followup-error').textContent='กรุณาเข้าสู่ระบบพนักงานที่หน้าใบงานก่อน';return;}
 if(jobId){$('followup-job-tools').hidden=false;$('followup-job-title').textContent='ห้องสนทนาใบงาน #'+jobId;$('followup-new-case').onclick=()=>JobFollowups.create(jobId);}
 if(sessionStorage.getItem('employee_session'))load();else $('followup-error').textContent='กดยืนยันตัวตนพนักงานเพื่อใช้งาน ข้อมูลเดิมในหน้าใบงานจะไม่ถูกลบ';
 const caseId=url.get('case');if(caseId&&/^[1-9]\d*$/.test(caseId))JobFollowups.read(caseId);
})();
