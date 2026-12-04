(() => {
 const $=id=>document.getElementById(id);let sequence=0;
 async function load(){const request=++sequence;try{$('manager-error').textContent='';const data=await JobFollowups.authorized(()=>JobFollowups.request('/api/job-followups/overview?branch='+encodeURIComponent($('manager-branch').value)));if(request!==sequence)return;const e=JobFollowups.esc;
  const labels={total:'เรื่องทั้งหมด',open:'เปิดเรื่อง',in_progress:'กำลังดำเนินการ',review:'รอตรวจรับ',overdue:'เกินกำหนด',closed:'ปิดแล้ว'};
  $('manager-totals').innerHTML=Object.entries(labels).map(([key,label])=>'<div class="followup-metric"><span>'+label+'</span><strong>'+Number(data.totals[key]||0)+'</strong></div>').join('');
  $('manager-owners').innerHTML=data.owners.length?data.owners.map(r=>{const url='job_followups.html?status=all&mine=false&branch='+encodeURIComponent(r.branch)+'&assignee_id='+encodeURIComponent(r.assignee_id);return '<tr><td><a href="'+url+'">'+e(r.name)+'</a></td><td>'+e(r.branch==='navamin'?'นวมินทร์':'รังสิต')+'</td><td>'+Number(r.open)+'</td><td>'+Number(r.in_progress)+'</td><td>'+Number(r.review)+'</td><td class="followup-overdue">'+Number(r.overdue)+'</td><td>'+Number(r.closed)+'</td></tr>';}).join(''):'<tr><td colspan="7">ไม่มีประเด็นในสาขาที่เลือก</td></tr>';
  $('manager-updated').textContent='อัปเดต '+new Date().toLocaleString('en-GB',{timeZone:'Asia/Bangkok',calendar:'gregory',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
 }catch(error){if(request!==sequence)return;$('manager-error').textContent=error.message;$('manager-totals').replaceChildren();$('manager-owners').replaceChildren();$('manager-updated').textContent='โหลดไม่สำเร็จ';}}
 $('manager-filter').onsubmit=event=>{event.preventDefault();load();};$('manager-auth').onclick=async()=>{try{await StaffSession.signIn();load();}catch(error){$('manager-error').textContent=error.message;}};
 if(sessionStorage.getItem('isLoggedIn')!=='true'){$('manager-error').textContent='กรุณาเข้าสู่ระบบพนักงานก่อน';return;}if(sessionStorage.getItem('employee_session'))load();else $('manager-error').textContent='กรุณากดยืนยันตัวตนพนักงาน';
})();
