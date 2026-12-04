(() => {
 let timer=null,active=0;
 const dateFormatter=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',calendar:'gregory',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
 function stop(){active++;clearInterval(timer);timer=null;}
 async function open(id){
  stop();const run=active,F=window.JobFollowups,e=F.esc;
  let data;try{data=await F.authorized(()=>F.request('/api/job-followups/'+encodeURIComponent(id)));}catch(error){alert(error.message);return;}
  if(run!==active)return;
  const row=data.case;
  const dialog=F.modal('<h2>'+e(row.title)+'</h2><p>'+e(F.reference(row))+' · '+e(row.car_plate)+' · <span data-chat-state></span></p><p class="followup-muted">ผู้เปิดเรื่อง '+e(row.creator_name||row.created_by)+' ↔ ผู้รับผิดชอบ '+e(row.assignee_name||row.assignee_id)+'</p><p class="followup-description">'+e(row.description)+'</p><p class="followup-muted">กำหนด <span data-chat-due></span> · อัปเดตข้อความทุก 15 วินาทีขณะเปิดห้อง</p><div class="followup-buttons"><button type="button" data-close-case hidden>ปิดเคส</button></div><section data-close-confirm class="followup-review" hidden><strong>ยืนยันปิดเคสนี้ทันที?</strong><p data-close-policy>ไม่ต้องรอผู้รับตอบกลับ</p><div class="followup-buttons"><button type="button" data-cancel-close>กลับไปสนทนา</button><button type="button" data-confirm-close>ยืนยันปิดเคส</button></div></section><p data-retention class="followup-muted"></p><button type="button" data-older '+(!data.hasMore?'hidden':'')+'>ข้อความก่อนหน้า</button><div class="followup-thread followup-chat" aria-label="บทสนทนา"><p data-loading>กำลังโหลดข้อความ…</p></div><button data-new hidden type="button">ข้อความใหม่ ↓</button><p data-closed class="followup-review" hidden>ปิดเคสแล้ว</p><form id="followup-reply"><label>ข้อความ<textarea name="message" maxlength="5000" required placeholder="พิมพ์ข้อความ เช่น รับทราบ จะส่งให้วันที่ 2"></textarea></label><div class="followup-chat-controls"><label>กำหนดดำเนินการ<input type="date" name="due_date"></label><label>ดำเนินการ<select name="action"></select></label></div><p data-error class="followup-error" role="alert"></p><div class="followup-buttons"><button type="button" data-refresh>อัปเดตข้อความ</button><button type="button" data-close>ปิดหน้าต่าง</button><button type="submit">ส่งข้อความ</button></div></form><div data-closed-buttons hidden class="followup-buttons"><button type="button" data-close-closed>ปิดหน้าต่าง</button></div>');
  // modal() stops any old chat, so capture the new generation after opening it.
  const generation=active;
  const thread=dialog.querySelector('.followup-thread'),form=dialog.querySelector('form'),error=dialog.querySelector('[data-error]');
  let latest=data.messages.at(-1)?.id||'',oldest=data.messages[0]?.id||'',busy=false,posting=false,markedVersion=0;
  const seen=new Set();

  const yieldUI=F.yieldUI||(()=>new Promise(resolve=>setTimeout(resolve,0)));
  const date=value=>dateFormatter.format(new Date(value));
  async function append(items,prepend=false){
   const rows=items.filter(m=>!seen.has(String(m.id)));if(!rows.length)return;
   rows.forEach(m=>seen.add(String(m.id)));const chunks=[];for(let i=0;i<rows.length;i+=8)chunks.push(rows.slice(i,i+8));if(prepend)chunks.reverse();
   for(const chunk of chunks){
    await yieldUI();if(generation!==active||!dialog.open)return;
    const html=chunk.map(m=>'<article class="followup-bubble '+(String(m.author_id)===data.employeeId?'mine':'')+'"><small>'+e(m.author_name||m.author_id)+' · '+e(date(m.created_at))+'</small><p>'+e(m.message)+'</p><small>'+e(({created:'เปิดเรื่อง',reply:'ข้อความ',acknowledge:'รับทราบ',submit:'ส่งตรวจรับ',return:'ส่งกลับแก้ไข',close:'ปิดเคส'})[m.action]||m.action)+'</small></article>').join('');thread.insertAdjacentHTML(prepend?'afterbegin':'beforeend',html);
   }
  }

  function controls(next,initial=false){if(!initial&&next.version===row.version)return;const oldDue=String(row.due_date||'').slice(0,10),input=form.elements.due_date;Object.assign(row,next);dialog.querySelector('[data-chat-state]').textContent=F.labels[row.status];dialog.querySelector('[data-chat-due]').textContent=AppDates.date(row.due_date,'ไม่ระบุ');
   if(initial||input.value===oldDue)input.value=String(row.due_date||'').slice(0,10);
   const select=form.elements.action,selected=select.value,choices=[['reply','ส่งข้อความตอบกลับ']];
   if(String(row.assignee_id)===data.employeeId&&['open','in_progress'].includes(row.status))choices.push(['acknowledge','รับทราบ / กำลังดำเนินการ'],['submit','ดำเนินการแล้ว ส่งตรวจรับ']);
   if(data.canReview&&row.status==='review')choices.push(['return','ยังไม่ครบ ส่งกลับแก้ไข']);
   const creator=String(row.created_by)===data.employeeId;
   if(row.status!=='closed'&&(creator||(data.canReview&&row.status==='review')))choices.push(['close','ปิดเคส']);
   dialog.querySelector('[data-close-case]').hidden=!creator||row.status==='closed';
   if(row.status==='closed')dialog.querySelector('[data-close-confirm]').hidden=true;
   dialog.querySelector('[data-retention]').textContent=row.messages_purged_at?'ล้างข้อความแล้วเมื่อ '+AppDates.date(row.messages_purged_at)+' • เก็บข้อมูลสรุปเคสไว้':data.retentionEnabled?'เก็บประวัติข้อความ 3 เดือนหลังปิดเคส':'เก็บประวัติข้อความไว้ • ระบบล้างอัตโนมัติยังไม่เปิดใช้งาน';
   dialog.querySelector('[data-close-policy]').textContent=data.retentionEnabled?'ไม่ต้องรอผู้รับตอบกลับ ข้อความจะเก็บต่ออีก 3 เดือนหลังปิด':'ไม่ต้องรอผู้รับตอบกลับ และยังเก็บประวัติข้อความไว้';
   select.replaceChildren(...choices.map(([value,label])=>new Option(label,value)));if(choices.some(([v])=>v===selected))select.value=selected;
   if(row.status==='closed')clearInterval(timer);form.hidden=row.status==='closed';dialog.querySelector('[data-closed]').hidden=row.status!=='closed';dialog.querySelector('[data-closed-buttons]').hidden=row.status!=='closed';
  }
  async function markRead(){if(row.version<=markedVersion)return;markedVersion=row.version;try{await F.request('/api/job-followups/'+row.id+'/read',{method:'POST',body:JSON.stringify({version:row.version})});window.dispatchEvent(new Event('job-followups-read'));}catch{markedVersion=0;}dialog.querySelector('[data-new]').hidden=true;}
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();dialog.querySelector('[data-close-closed]').onclick=()=>dialog.close();dialog.addEventListener('close',stop,{once:true});
  form.onsubmit=event=>event.preventDefault();const loading=value=>{for(const name of ['message','due_date','action'])form.elements[name].disabled=value;form.querySelector('[type=submit]').disabled=value;dialog.querySelector('[data-close-case]').disabled=value;};loading(true);controls(row,true);
  await append(data.messages);if(generation!==active||!dialog.open)return;
  thread.querySelector('[data-loading]')?.remove();if(data.messagesPurged){const notice=document.createElement('p');notice.className='followup-muted';notice.textContent='ข้อความถูกล้างแล้วตามนโยบายเก็บ 3 เดือนหลังปิดเคส';thread.append(notice);}loading(false);thread.scrollTop=thread.scrollHeight;if(!data.messagesPurged)markRead();F.dismiss([row]).catch(()=>{});
  async function refresh(){if(busy||posting||generation!==active||!dialog.open||document.hidden)return;busy=true;try{
    const nearBottom=thread.scrollHeight-thread.scrollTop-thread.clientHeight<60;
    const next=await F.request('/api/job-followups/'+row.id+(latest?'?after='+encodeURIComponent(latest):''));if(generation!==active)return;
    const priorVersion=row.version;await append(next.messages);if(generation!==active)return;if(next.messages.length)latest=next.messages.at(-1).id;
    controls(next.case);error.textContent='';
    if(nearBottom){thread.scrollTop=thread.scrollHeight;if(!next.hasMore&&(row.version!==priorVersion||next.messages.length))markRead();}else if(row.version!==priorVersion)dialog.querySelector('[data-new]').hidden=false;
    if(row.version!==priorVersion&&!nearBottom)window.dispatchEvent(new Event('job-followups-changed'));
    if(next.hasMore){busy=false;return refresh();}
   }catch(err){error.textContent=err.message;if(err.status===401||err.status===403)stop();}finally{busy=false;}}
  dialog.querySelector('[data-new]').onclick=()=>{thread.scrollTop=thread.scrollHeight;markRead();};
  dialog.querySelector('[data-refresh]').onclick=refresh;
  dialog.querySelector('[data-older]').onclick=async event=>{event.target.disabled=true;try{const more=await F.request('/api/job-followups/'+row.id+'?before='+encodeURIComponent(oldest));const height=thread.scrollHeight;await append(more.messages,true);if(generation!==active)return;if(more.messages.length)oldest=more.messages[0].id;thread.scrollTop+=thread.scrollHeight-height;event.target.hidden=!more.hasMore;}catch(err){error.textContent=err.message;}finally{event.target.disabled=false;}};
  dialog.querySelector('[data-close-case]').onclick=()=>{dialog.querySelector('[data-close-confirm]').hidden=false;dialog.querySelector('[data-confirm-close]').focus();};
  dialog.querySelector('[data-cancel-close]').onclick=()=>{dialog.querySelector('[data-close-confirm]').hidden=true;};
  dialog.querySelector('[data-confirm-close]').onclick=async event=>{
   if(posting||busy||row.status==='closed'||String(row.created_by)!==data.employeeId)return;
   posting=true;event.target.disabled=true;error.textContent='';
   try{const message=form.elements.message.value.trim()||'ผู้เปิดเรื่องยืนยันปิดเคส';await F.authorized(()=>F.request('/api/job-followups/'+row.id+'/actions',{method:'POST',body:JSON.stringify({action:'close',message,version:row.version})}));if(generation!==active)return;posting=false;await refresh();await F.dismiss([row]);}
   catch(err){error.textContent=err.message;}finally{posting=false;event.target.disabled=false;}
  };
  form.onsubmit=async event=>{event.preventDefault();if(posting||busy)return;posting=true;event.submitter.disabled=true;try{const body=Object.fromEntries(new FormData(form));body.version=row.version;await F.authorized(()=>F.request('/api/job-followups/'+row.id+'/actions',{method:'POST',body:JSON.stringify(body)}));if(generation!==active)return;form.elements.message.value='';form.elements.action.value='reply';posting=false;await refresh();await F.dismiss([row]);}catch(err){error.textContent=err.message;}finally{posting=false;event.submitter.disabled=false;}};
  if(row.status!=='closed')timer=setInterval(refresh,15000);
 }
 window.FollowupChat={open,stop};
})();
