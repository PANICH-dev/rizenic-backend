(() => {
 let page=1,sequence=0;
 const $=id=>document.getElementById(id);
 async function load(){const request=++sequence;try{
  $('followup-error').textContent='';$('followup-summary').textContent='กำลังโหลด…';
  const params=new URLSearchParams({page:String(page),status:$('followup-status').value,q:$('followup-query').value,mine:String($('followup-mine').checked),overdue:String($('followup-overdue').checked)});
  const data=await JobFollowups.authorized(()=>JobFollowups.request('/api/job-followups?'+params));if(request!==sequence)return;
  if(page>1&&!data.rows.length&&data.total){page=Math.ceil(data.total/50);return load();}
  $('followup-summary').textContent='พบ '+data.total+' เรื่อง · หน้า '+page+'/'+Math.max(1,Math.ceil(data.total/50));
  const e=JobFollowups.esc;
  $('followup-list').innerHTML=data.rows.length?data.rows.map(r=>'<article class="followup-card"><div><h2>'+e(r.title)+'</h2><span class="followup-state">'+e(JobFollowups.labels[r.status])+'</span> <span class="followup-muted">#'+e(r.job_reference)+' · '+e(r.car_plate)+' · '+e(r.branch==='navamin'?'นวมินทร์':'รังสิต')+'</span><p class="followup-muted">ผู้แจ้ง '+e(r.creator_name||r.created_by)+' → ผู้รับผิดชอบ '+e(r.assignee_name||r.assignee_id)+'</p><span class="'+(JobFollowups.overdue(r)?'followup-overdue':'followup-muted')+'">กำหนด '+e(String(r.due_date||'ไม่ระบุ').slice(0,10))+(JobFollowups.overdue(r)?' · เกินกำหนด':'')+'</span></div><div><button type="button" data-case="'+e(r.id)+'">เปิดเรื่อง / ตอบกลับ</button></div></article>').join(''):'<p>ไม่มีเรื่องที่ตรงกับตัวกรอง</p>';
  $('followup-list').querySelectorAll('[data-case]').forEach(button=>button.onclick=()=>JobFollowups.read(button.dataset.case));
  $('followup-prev').disabled=page===1;$('followup-next').disabled=page*50>=data.total;
 }catch(e){if(request!==sequence)return;$('followup-error').textContent=e.message;$('followup-summary').textContent='โหลดไม่สำเร็จ กรุณาลองใหม่';$('followup-list').replaceChildren();}}
 $('followup-filters').onsubmit=event=>{event.preventDefault();page=1;load();};
 $('followup-prev').onclick=()=>{page=Math.max(1,page-1);load();};$('followup-next').onclick=()=>{page++;load();};
 $('followup-auth').onclick=async()=>{try{await StaffSession.signIn();load();}catch(e){$('followup-error').textContent=e.message;}};
 window.addEventListener('job-followups-changed',load);
 if(sessionStorage.getItem('isLoggedIn')!=='true'){$('followup-error').textContent='กรุณาเข้าสู่ระบบพนักงานที่หน้าใบงานก่อน';return;}
 if(sessionStorage.getItem('employee_session'))load();else $('followup-error').textContent='กดยืนยันตัวตนพนักงานเพื่อใช้งาน ข้อมูลเดิมในหน้าใบงานจะไม่ถูกลบ';
 const caseId=new URLSearchParams(location.search).get('case');if(caseId&&/^[1-9]\d*$/.test(caseId))JobFollowups.read(caseId);
})();
