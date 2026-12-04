(() => {
 let job=null,busy=false,sources=[];
 const PREFIX={insurance:'insurance_checkin',arrival:'arrival_checkin',delivery:'delivery_checkin'};
 const LABEL={insurance:'ยืนยันส่งเรื่องขออนุมัติ',arrival:'ยืนยันรถเข้าจอด',delivery:'ยืนยันส่งมอบรถ'};
 const today=()=>new Date(Date.now()+7*3600000).toISOString().slice(0,10);
 function showSource(value=null){
  const select=document.getElementById('customer_source');if(!select)return;
  const selected=value??select.value;select.replaceChildren(new Option('-- เลือกแหล่งที่มา --',''));
  sources.filter(source=>source.is_active).forEach(source=>select.add(new Option(source.name,source.name)));
  if(selected&&![...select.options].some(option=>option.value===selected))select.add(new Option(selected+' (ข้อมูลเดิม)',selected));
  select.value=selected;
 }
 function paint(){
  document.querySelectorAll('.checkin-action').forEach(button=>{
   const kind=button.dataset.kind,prefix=PREFIX[kind],checked=job?.[prefix+'_at'];
   button.disabled=busy||!!checked||!job?.id;button.textContent=busy?'กำลังบันทึก…':checked?(kind==='insurance'?'✓ ส่งเรื่องแล้ว':'✓ เช็กอินแล้ว'):LABEL[kind];
   const container=button.closest('[data-checkin-group]');const status=container?.querySelector('.checkin-status');
   if(kind==='insurance'&&container){
    container.dataset.state=checked?'checked':busy?'busy':job?.id?'ready':'locked';
    const badge=container.querySelector('[data-insurance-state]'),context=container.querySelector('[data-insurance-job]');
    if(badge)badge.textContent=checked?'ส่งเรื่องแล้ว':busy?'กำลังบันทึก…':job?.id?'รอส่งเรื่อง':'บันทึกใบงานก่อน';
    if(context)context.textContent=job?.id?'ใบงาน #'+job.id+' • SA '+(job.sa_owner||'ยังไม่ระบุ'):'บันทึกใบงานเพื่อเริ่มส่งเรื่อง';
   }
   if(status){
    const format=value=>new Date(value).toLocaleString('en-GB',{timeZone:'Asia/Bangkok',calendar:'gregory',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
    const timestamp=job?.[prefix+'_recorded_at'];
    const dateText=checked?(kind==='insurance'?'วันที่ส่งจริง ':kind==='arrival'?'วันที่เข้าจอดจริง ':'วันที่ส่งมอบจริง ')+new Date(checked).toLocaleDateString('en-GB',{timeZone:'Asia/Bangkok',calendar:'gregory',day:'2-digit',month:'2-digit',year:'numeric'})+' | ':'';
    status.textContent=checked?dateText+(timestamp?'เช็กอิน '+format(timestamp):'ไม่พบเวลาเช็กอินเดิม')+' | SA '+(job[prefix+'_sa']||'')+' | ผู้บันทึก '+(job[prefix+'_by']||''):job?.id?'ยังไม่เช็กอิน':'บันทึกใบงานก่อนเช็กอิน';
   }
   if(container){
    let cancel=container.querySelector('.checkin-cancel');
    if(!cancel){cancel=document.createElement('button');cancel.type='button';cancel.className='checkin-cancel rounded border border-rose-300 text-rose-700 text-xs px-2 py-1';cancel.textContent=kind==='insurance'?'ยกเลิกการส่งเรื่อง':'ยกเลิกเช็กอิน';cancel.onclick=()=>cancelCheckin(kind);container.append(cancel);}
    cancel.hidden=!checked;cancel.disabled=busy;
   }
  });
  document.querySelectorAll('.insurance-event-date').forEach(input=>{
   input.max=today();input.disabled=busy||!!job?.insurance_checkin_at;
   if(job?.insurance_checkin_at)input.value=new Date(new Date(job.insurance_checkin_at).getTime()+7*3600000).toISOString().slice(0,10);
   else if(!input.value)input.value=today();
  });
 }
 async function checkin(kind,button){
  if(busy||!PREFIX[kind])return;
  const id=document.getElementById('sa_report_id')?.value;
  if(!id||String(job?.id)!==String(id)){alert('กรุณาบันทึกใบงานก่อนเช็กอิน');return;}
  const owner=document.getElementById('sa_owner_input')?.value.trim();
  const unchanged=window.SAAssignment?.matchesSavedPrimary?window.SAAssignment.matchesSavedPrimary(job):!!owner&&owner===String(job.sa_owner||'').trim();
  if(!unchanged){alert('กรุณาบันทึกการเปลี่ยน SA ก่อนเช็กอิน');return;}
  const actor=sessionStorage.getItem('emp_name');if(!actor){alert('กรุณาเข้าสู่ระบบก่อนเช็กอิน');return;}
  const date=button.closest('[data-checkin-group]')?.querySelector('.insurance-event-date')?.value;
  if(kind==='insurance'&&(!date||date>today())){alert('เลือกวันที่ส่งเรื่องจริง โดยต้องไม่เกินวันนี้');return;}
  busy=true;paint();
  try{
   const response=await fetch('/api/report/'+encodeURIComponent(id)+'/checkin/'+kind,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({actor,date})});
   const result=await response.json();if(!response.ok)throw Error(result.error||'เช็กอินไม่สำเร็จ');
   if(String(document.getElementById('sa_report_id')?.value)===String(id)){job={...job,...result.data};paint();}
  }catch(error){alert(error.message);}finally{busy=false;paint();}
 }
 async function cancelCheckin(kind,options={}){
  if(busy||!PREFIX[kind]||!job?.[PREFIX[kind]+'_at'])return;
  const id=document.getElementById('sa_report_id')?.value,expected=options.expected_at||job[PREFIX[kind]+'_at'],actor=sessionStorage.getItem('emp_name');
  if(!id||String(job.id)!==String(id)||!actor){alert('กรุณาเปิดใบงานและเข้าสู่ระบบก่อนยกเลิก');return;}
  const reason=options.reason??prompt('ระบุเหตุผลที่ยกเลิกเช็กอิน (ระบบจะเก็บประวัติเดิมไว้)');
  if(reason===null)return;if(!reason.trim()||reason.trim().length>500){alert('กรุณาระบุเหตุผลไม่เกิน 500 ตัวอักษร');return;}
  busy=true;paint();
  try{
   const response=await fetch('/api/report/'+encodeURIComponent(id)+'/checkin/'+kind+'/cancel',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({actor,reason:reason.trim(),expected_at:expected})});
   const result=await response.json();if(!response.ok)throw Error(result.error||'ยกเลิกไม่สำเร็จ');
   if(String(document.getElementById('sa_report_id')?.value)===String(id)){job={...job,...result.data};if(kind==='insurance')document.querySelectorAll('.insurance-event-date').forEach(input=>input.value=today());}
   return true;
  }catch(error){alert(error.message);}finally{busy=false;paint();}
 }

 const deliveryCodes=new Set([12,13,14,15,16,17,19]);
 const statusCode=value=>Number(String(value||'').trim().match(/^(\d+)\s*\./)?.[1]||0);
 let reconciliationDialog=null;
 function askCheckin(mode){
  if(reconciliationDialog?.open)return;
  const id=document.getElementById('sa_report_id')?.value;
  if(mode==='insurance'&&job?.insurance_checkin_at)return;
  const missing=['arrival','delivery'].filter(kind=>!job?.[PREFIX[kind]+'_at']);
  if(mode==='delivery'&&(!deliveryCodes.has(statusCode(job?.job_status))||!missing.length))return;
  const saved=id&&String(job?.id)===String(id);
  const dialog=document.createElement('dialog');reconciliationDialog=dialog;dialog.className='sa-checkin-dialog';
  const form=document.createElement('form');dialog.append(form);
  const title=document.createElement('h3');title.textContent=mode==='insurance'?'เช็กอินนำเสนอประกัน':'เติมเช็กอินที่ยังขาด';form.append(title);
  const note=document.createElement('p');note.textContent=!saved?'กรุณาบันทึกใบงานก่อน จากนั้นระบบจะถามเช็กอินอีกครั้ง':mode==='insurance'?'ยืนยันวันที่ส่งเรื่องขออนุมัติจริง นับเป็นยอดเดียวกับเช็กอินเสนอประกัน':'เลือกวันที่เกิดขึ้นจริงเฉพาะรายการที่ขาด ระบบจะไม่เปลี่ยนเช็กอินที่มีแล้ว';form.append(note);
  const inputs={};
  if(saved)for(const kind of mode==='insurance'?['insurance']:missing){
   const label=document.createElement('label');label.textContent=kind==='insurance'?'วันที่นำเสนอประกันจริง':kind==='arrival'?'วันที่รถเข้าจอดจริง':'วันที่ส่งมอบจริง';
   const input=document.createElement('input');input.type='date';input.required=true;input.max=today();input.value='';input.dataset.kind=kind;inputs[kind]=input;label.append(input);form.append(label);
  }
  const error=document.createElement('p');error.setAttribute('role','alert');error.className='sa-checkin-error';form.append(error);
  const actions=document.createElement('div');actions.className='sa-checkin-dialog-actions';form.append(actions);
  const later=document.createElement('button');later.type='button';later.textContent=saved?'ไว้ภายหลัง':'รับทราบ';later.onclick=()=>dialog.close();actions.append(later);
  if(saved){const confirm=document.createElement('button');confirm.type='submit';confirm.textContent='ยืนยันเช็กอิน';actions.append(confirm);
   form.onsubmit=async event=>{event.preventDefault();error.textContent='';
    if(String(document.getElementById('sa_report_id')?.value)!==String(id)){dialog.close();return;}
    if(window.SAAssignment?.matchesSavedPrimary&&!window.SAAssignment.matchesSavedPrimary(job)){error.textContent='กรุณาบันทึกการเปลี่ยน SA ก่อนเช็กอิน';return;}
    confirm.disabled=true;later.disabled=true;
    try{
     if(mode==='insurance'){
      const button=document.querySelector('.checkin-action[data-kind="insurance"]');
      const date=button?.closest('[data-checkin-group]')?.querySelector('.insurance-event-date');
      if(!date)throw Error('ไม่พบช่องเช็กอินเสนอประกัน');date.value=inputs.insurance.value;
      await checkin('insurance',button);if(!job?.insurance_checkin_at)throw Error('ยังไม่ได้บันทึกเช็กอิน กรุณาตรวจสอบแล้วลองใหม่');
     }else{
      if(!window.StaffSession)throw Error('กรุณาโหลดหน้าใหม่เพื่อยืนยันตัวตน');
      if(!sessionStorage.getItem('employee_session'))await StaffSession.signIn();
      const body={};for(const kind of missing)body[kind+'_date']=inputs[kind].value;
      const result=await StaffSession.request('/api/report/'+encodeURIComponent(id)+'/reconcile-delivery-checkins',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      if(String(document.getElementById('sa_report_id')?.value)===String(id)){job={...job,...result.data};paint();}
     }
     dialog.close();
    }catch(e){error.textContent=e.message;}finally{confirm.disabled=false;later.disabled=false;}
   };
  }else form.onsubmit=event=>event.preventDefault();
  dialog.addEventListener('close',()=>{dialog.remove();if(reconciliationDialog===dialog)reconciliationDialog=null;});
  document.body.append(dialog);dialog.showModal();
 }

 let rollbackDecision=null,rollbackPending=null,rollbackDialog=null;
 function chooseRollback(value){
  if(!job?.delivery_checkin_at||deliveryCodes.has(statusCode(value)))return Promise.resolve(true);
  const id=String(job.id),expected=job.delivery_checkin_at;
  if(rollbackDecision?.id===id&&rollbackDecision.target===value&&rollbackDecision.expected_at===expected)return Promise.resolve(true);
  if(rollbackPending)return rollbackPending;
  const dialog=document.createElement('dialog');rollbackDialog=dialog;dialog.className='sa-checkin-dialog';
  const form=document.createElement('form');dialog.append(form);
  const title=document.createElement('h3');title.textContent='เปลี่ยนสถานะหลังส่งมอบ';form.append(title);
  const note=document.createElement('p');note.textContent='ใบงานนี้มีเช็กอินส่งมอบแล้ว หากเก็บไว้ ระบบยังถือว่าส่งมอบจริง ต้องการจัดการอย่างไร? การยกเลิกจะทำหลังบันทึกสถานะสำเร็จ และเก็บประวัติเดิมไว้';form.append(note);
  const label=document.createElement('label');label.textContent='เหตุผล (กรณียกเลิกเช็กอิน)';const reason=document.createElement('textarea');reason.maxLength=500;label.append(reason);form.append(label);
  const error=document.createElement('p');error.className='sa-checkin-error';error.setAttribute('role','alert');form.append(error);
  const actions=document.createElement('div');actions.className='sa-checkin-dialog-actions';form.append(actions);
  let resolveChoice,settled=false;rollbackPending=new Promise(resolve=>resolveChoice=resolve);
  const finish=action=>{
   if(action==='cancel'&&!reason.value.trim()){error.textContent='กรุณาระบุเหตุผลก่อนยกเลิกเช็กอิน';return;}
   if(String(document.getElementById('sa_report_id')?.value)!==id)action='back';
   settled=true;rollbackDecision=action==='back'?null:{id,target:value,action,expected_at:expected,reason:reason.value.trim()};
   if(action==='back'){const select=document.getElementById('job_status');if(select)select.value=job?.job_status||'';if(typeof window.autoMapRouting==='function')window.autoMapRouting();}
   resolveChoice(action!=='back');rollbackPending=null;dialog.close();
  };
  for(const [action,text] of [['back','กลับไปตรวจสอบ'],['keep','เก็บเช็กอินไว้'],['cancel','ยกเลิกหลังบันทึก']]){const button=document.createElement('button');button.type='button';button.textContent=text;button.onclick=()=>finish(action);actions.append(button);}
  form.onsubmit=event=>event.preventDefault();dialog.oncancel=event=>{event.preventDefault();finish('back');};
  dialog.onclose=()=>{if(!settled){rollbackPending=null;resolveChoice(false);}if(rollbackDialog===dialog)rollbackDialog=null;dialog.remove();};document.body.append(dialog);dialog.showModal();return rollbackPending;
 }
 let insuranceChoice=null,insurancePending=null,insuranceDialog=null;
 function insuranceContext(){return JSON.stringify([document.getElementById('sa_report_id')?.value||'',document.getElementById('sa_owner_input')?.value||'']);}
 function requireInsurance(){
  if(job?.insurance_checkin_at)return Promise.resolve(true);
  const context=insuranceContext();
  if(insuranceChoice?.context===context)return Promise.resolve(true);
  if(insurancePending)return insurancePending;
  const dialog=document.createElement('dialog');insuranceDialog=dialog;dialog.className='sa-checkin-dialog';
  const form=document.createElement('form');dialog.append(form);
  const title=document.createElement('h3');title.textContent='เช็กอินนำเสนอประกันก่อนรออนุมัติ';form.append(title);
  const note=document.createElement('p');note.textContent='ต้องระบุวันที่นำเสนอประกันจริง เช็กอินจะถูกบันทึกพร้อมสถานะเมื่อกดบันทึกใบงาน';form.append(note);
  const label=document.createElement('label');label.textContent='วันที่นำเสนอประกันจริง';const date=document.createElement('input');date.type='date';date.required=true;date.max=today();label.append(date);form.append(label);
  const error=document.createElement('p');error.className='sa-checkin-error';error.setAttribute('role','alert');form.append(error);
  const actions=document.createElement('div');actions.className='sa-checkin-dialog-actions';form.append(actions);
  const back=document.createElement('button');back.type='button';back.textContent='ยกเลิกเปลี่ยนสถานะ';actions.append(back);
  const confirm=document.createElement('button');confirm.type='submit';confirm.textContent='ยืนยันวันที่นำเสนอ';actions.append(confirm);
  let resolveChoice,settled=false;insurancePending=new Promise(resolve=>resolveChoice=resolve);
  const finish=ok=>{settled=true;insurancePending=null;resolveChoice(ok);dialog.close();};back.onclick=()=>finish(false);
  dialog.oncancel=event=>{event.preventDefault();finish(false);};
  form.onsubmit=event=>{event.preventDefault();if(!date.value||date.value>today()){error.textContent='เลือกวันที่นำเสนอจริง โดยต้องไม่เกินวันนี้';return;}if(context!==insuranceContext()){error.textContent='ใบงานหรือ SA เปลี่ยน กรุณายกเลิกแล้วเลือกสถานะใหม่';return;}insuranceChoice={context,date:date.value};finish(true);};
  dialog.onclose=()=>{if(!settled){insurancePending=null;resolveChoice(false);}if(insuranceDialog===dialog)insuranceDialog=null;dialog.remove();};document.body.append(dialog);dialog.showModal();return insurancePending;
 }
 async function onStatusChange(value){
  if(deliveryCodes.has(statusCode(value)))rollbackDecision=null;
  if(!await chooseRollback(value))return;
  if(statusCode(value)!==3){insuranceChoice=null;return;}
  if(!await requireInsurance()){const select=document.getElementById('job_status');if(select)select.value=job?.job_status||'';if(typeof window.autoMapRouting==='function')window.autoMapRouting();}
 }
 async function beforeJobSave(data){
  if(!await chooseRollback(data.job_status))return false;
  delete data.insurance_submission;
  if(statusCode(data.job_status)!==3||job?.insurance_checkin_at)return true;
  if(!await requireInsurance())return false;
  try{
   if(!window.StaffSession)throw Error('กรุณาโหลดหน้าใหม่เพื่อยืนยันตัวตน');
   if(!sessionStorage.getItem('employee_session'))await StaffSession.signIn();
   if(insuranceChoice?.context!==insuranceContext())throw Error('ข้อมูลใบงานเปลี่ยน กรุณายืนยันเช็กอินอีกครั้ง');
   data.insurance_submission={date:insuranceChoice.date};return true;
  }catch(error){alert(error.message);return false;}
 }

 async function afterJobSaved(id){
  try{
   const response=await fetch('/api/report/'+encodeURIComponent(id),{cache:'no-store'});const data=await response.json();if(!response.ok)throw Error(data.error||'โหลดข้อมูลเช็กอินไม่สำเร็จ');
   if(String(document.getElementById('sa_report_id')?.value)!==String(id))return;
   job=data;paint();
   const decision=rollbackDecision;rollbackDecision=null;
   if(decision?.action==='cancel'&&decision.id===String(id)&&decision.target===job.job_status){
    if(job.delivery_checkin_at!==decision.expected_at)throw Error('เช็กอินส่งมอบถูกเปลี่ยนแล้ว กรุณาตรวจสอบก่อนยกเลิกอีกครั้ง');
    const cancelled=await cancelCheckin('delivery',decision);
    if(!cancelled)throw Error('เช็กอินส่งมอบยังไม่ได้ยกเลิก กรุณาตรวจสอบแล้วกดยกเลิกอีกครั้ง');
   }
   if(deliveryCodes.has(statusCode(job.job_status)))askCheckin('delivery');
   else if(statusCode(job.job_status)===3&&!job.insurance_checkin_at)await requireInsurance();
  }catch(error){alert('ใบงานบันทึกแล้ว แต่ตรวจเช็กอินไม่สำเร็จ: '+error.message);}
 }
 window.SAActivity={beforeJobSave,onStatusChange,afterJobSaved,checkin,cancelCheckin,paint,setJob(value){insuranceChoice=null;if(insuranceDialog?.open)insuranceDialog.close();if(rollbackDialog?.open)rollbackDialog.close();rollbackDecision=null;if(reconciliationDialog?.open)reconciliationDialog.close();job=value;document.querySelectorAll('.insurance-event-date').forEach(input=>input.value='');showSource(value?.customer_source||'');paint();},getJob(){return job;}};
 document.addEventListener('DOMContentLoaded',async()=>{
  paint();
  try{const response=await fetch('/api/customer-sources',{cache:'no-store'});const result=await response.json();if(!response.ok)throw Error(result.error||'โหลดแหล่งที่มาไม่สำเร็จ');sources=result;showSource(job?.customer_source||'');}
  catch(error){const status=document.getElementById('customer_source_status');if(status)status.textContent=error.message;}
 });
})();
