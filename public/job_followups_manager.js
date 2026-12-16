(() => {
 const $=id=>document.getElementById(id),e=JobFollowups.esc;
 let page=1,sequence=0,overview=null,dirty=false;
 const pending=r=>Number(r.open||0)+Number(r.in_progress||0)+Number(r.review||0);
 const person=(name,id)=>name||(id?'รหัส '+id:'ไม่ระบุ');
 function renderOverview(data){
  const cards=[['active','เรื่องค้างทั้งหมด',pending(data.totals)],['open','รอเริ่มทำ',data.totals.open],['in_progress','กำลังทำ',data.totals.in_progress],['review','รอตรวจรับ',data.totals.review],['closed','ปิดเรื่องแล้ว',data.totals.closed],['overdue','เกินกำหนด',data.totals.overdue]];
  $('manager-totals').innerHTML=cards.map(([key,label,count])=>'<button type="button" class="followup-metric" data-status="'+key+'"><span>'+label+'</span><strong>'+Number(count||0)+'</strong></button>').join('');
  $('manager-totals').querySelectorAll('[data-status]').forEach(button=>button.onclick=()=>{
   $('manager-detail-status').value=button.dataset.status;$('manager-detail-query').value='';$('manager-detail-assignee').value='';page=1;load(false);
  });
  const selected=$('manager-detail-assignee').value,people=new Map(data.owners.map(r=>[String(r.assignee_id),r.name]));
  $('manager-detail-assignee').replaceChildren(new Option('ผู้รับเรื่องทุกคน',''));
  for(const [id,name]of people)$('manager-detail-assignee').add(new Option(person(name,id),id));
  if(people.has(selected))$('manager-detail-assignee').value=selected;
  $('manager-owners').innerHTML=data.owners.length?data.owners.map(r=>{
   const url='job_followups.html?status=all&mine=false&branch='+encodeURIComponent(r.branch)+'&assignee_id='+encodeURIComponent(r.assignee_id);
   return '<tr><td><a href="'+url+'">'+e(r.name)+'</a></td><td>'+e(r.branch==='navamin'?'นวมินทร์':'รังสิต')+'</td>'+[pending(r),r.open,r.in_progress,r.review,r.overdue,r.closed].map(n=>'<td>'+Number(n||0)+'</td>').join('')+'</tr>';
  }).join(''):'<tr><td colspan="8">ไม่มีประเด็นในสาขาที่เลือก</td></tr>';
 }
 function renderCases(data){
  $('manager-case-count').textContent='พบ '+data.total+' เรื่อง · หน้า '+page+'/'+Math.max(1,Math.ceil(data.total/50));
  $('manager-cases').innerHTML=data.rows.length?data.rows.map(r=>{
   const cell=(label,value)=>'<td data-label="'+label+'">'+value+'</td>',closed=r.status==='closed';
   return '<tr>'+cell('ผู้ส่งเรื่อง',e(person(r.creator_name,r.created_by)))+cell('ผู้รับเรื่อง',e(person(r.assignee_name,r.assignee_id)))+
    cell('หัวข้อ / ใบงาน','<strong>'+e(r.title)+'</strong><small>'+e(JobFollowups.reference(r))+' · '+e(r.car_plate)+' · '+e(r.branch==='navamin'?'นวมินทร์':'รังสิต')+'</small><small>ส่ง '+e(AppDates.dateTime(r.created_at))+'</small>')+
    cell('สถานะ','<span class="followup-state" data-state="'+e(r.status)+'">'+e(JobFollowups.labels[r.status])+'</span>')+
    cell('กำหนด','<span class="'+(JobFollowups.overdue(r)?'followup-overdue':'')+'">'+e(AppDates.date(r.due_date))+(JobFollowups.overdue(r)?' · เกินกำหนด':'')+'</span>')+
    cell('ผู้ปิดเรื่อง',closed?e(r.closed_by_name||(r.closed_by?'รหัส '+r.closed_by:'ไม่ระบุผู้ปิด'))+'<small>'+e(AppDates.dateTime(r.closed_at))+'</small>':'—')+
    cell('อ่านเรื่อง','<button type="button" data-case="'+e(r.id)+'">'+(closed?'อ่านเรื่อง':'เปิดสนทนา')+'</button>')+'</tr>';
  }).join(''):'<tr><td colspan="7">ไม่มีเรื่องที่ตรงกับตัวกรอง</td></tr>';
  $('manager-cases').querySelectorAll('[data-case]').forEach(button=>button.onclick=()=>JobFollowups.read(button.dataset.case));
  $('manager-case-prev').disabled=page===1;$('manager-case-next').disabled=page*50>=data.total;
 }
 async function load(refresh=true){
  const request=++sequence;$('manager-error').textContent='';$('manager-case-count').textContent='กำลังโหลด…';
  const branch=$('manager-branch').value,status=$('manager-detail-status').value;
  const params=new URLSearchParams({mine:'false',branch,page:String(page),status:status==='overdue'?'active':status,q:$('manager-detail-query').value,assignee_id:$('manager-detail-assignee').value,overdue:String(status==='overdue')});
  try{
   const [summary,cases]=await JobFollowups.authorized(()=>Promise.all([
    refresh||!overview?JobFollowups.request('/api/job-followups/overview?branch='+encodeURIComponent(branch)):Promise.resolve(overview),
    JobFollowups.request('/api/job-followups?'+params)
   ]));
   if(request!==sequence)return;
   if(page>1&&!cases.rows.length&&cases.total){page=Math.ceil(cases.total/50);return load(refresh);}
   overview=summary;renderOverview(summary);renderCases(cases);
   $('manager-updated').textContent='ทั้งหมด '+Number(summary.totals.total||0)+' เรื่อง · อัปเดต '+AppDates.dateTime(new Date());
  }catch(error){if(request!==sequence)return;$('manager-error').textContent=error.message;$('manager-cases').replaceChildren();$('manager-case-count').textContent='โหลดไม่สำเร็จ';if(refresh){overview=null;$('manager-totals').replaceChildren();$('manager-owners').replaceChildren();$('manager-updated').textContent='โหลดไม่สำเร็จ';}}
 }
 $('manager-filter').onsubmit=event=>{event.preventDefault();page=1;load();};
 $('manager-branch').onchange=()=>{page=1;$('manager-detail-assignee').value='';load();};
 $('manager-detail-filter').onsubmit=event=>{event.preventDefault();page=1;load(false);};
 $('manager-detail-status').onchange=$('manager-detail-assignee').onchange=()=>{page=1;load(false);};
 $('manager-case-prev').onclick=()=>{page=Math.max(1,page-1);load(false);};$('manager-case-next').onclick=()=>{page++;load(false);};
 $('manager-auth').onclick=async()=>{try{await StaffSession.signIn();load();}catch(error){$('manager-error').textContent=error.message;}};
 window.addEventListener('job-followups-changed',()=>{if(document.querySelector('dialog.followup-dialog[open]'))dirty=true;else load();});
 document.addEventListener('close',()=>{if(dirty){dirty=false;load();}},true);
 if(sessionStorage.getItem('isLoggedIn')!=='true'){$('manager-error').textContent='กรุณาเข้าสู่ระบบพนักงานก่อน';return;}
 if(sessionStorage.getItem('employee_session'))load();else $('manager-error').textContent='กรุณากดยืนยันตัวตนพนักงาน';
})();
