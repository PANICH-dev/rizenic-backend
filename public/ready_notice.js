(() => {
 const originalFetch=window.fetch.bind(window),queue=[],queued=new Set();let active=false,dialog;
 const request=(url,options)=>JobFollowups.authorized(()=>JobFollowups.request(url,options));
 function banner(message){let el=document.getElementById('ready-notice-status');if(!el){el=document.createElement('div');el.id='ready-notice-status';el.setAttribute('role','status');el.style.cssText='position:fixed;bottom:18px;left:18px;right:18px;max-width:620px;background:#fff6e5;color:#694600;border:1px solid #e3c78e;border-radius:12px;padding:14px;z-index:2000;font:13px Tahoma,sans-serif';document.body.append(el);}el.textContent=message;setTimeout(()=>el.remove(),8500);}
 async function open(id,automatic=false){
  if(!/^[1-9]\d*$/.test(String(id||''))){banner('กรุณาบันทึกใบงานก่อนแจ้ง SA');return;}
  if(active){if(!queued.has(String(id))){queued.add(String(id));queue.push([String(id),automatic]);}return;}
  active=true;
  try{
   const data=await request('/api/report/'+id+'/ready-notice');
   const key='ready_notice_prompted_'+id+'_'+data.cycle;
   if(automatic&&(!data.ready||data.notice?.send_status==='sent'||sessionStorage.getItem(key)==='1')){active=false;next();return;}
   dialog=document.createElement('dialog');dialog.style.cssText='box-sizing:border-box;width:calc(100% - 28px);max-width:650px;max-height:88vh;overflow:auto;border:1px solid #d0e1d5;border-radius:18px;padding:24px;color:#173522;background:#fff;font:14px Prompt,Tahoma,sans-serif';
   dialog.setAttribute('aria-labelledby','ready-notice-title');
   dialog.innerHTML='<h2 id="ready-notice-title" style="font-size:21px;margin:0 0 12px">รถซ่อมเสร็จแล้ว แจ้ง SA ผ่านกลุ่ม LINE หรือไม่?</h2><p data-details style="line-height:1.8"></p><p data-state role="status" style="color:#49604e;line-height:1.7"></p><div data-preview hidden></div><p data-error role="alert" style="color:#a53220"></p><div style="display:flex;flex-wrap:wrap;justify-content:flex-end;gap:10px;margin-top:18px"><button type="button" data-preview-toggle>ดูตัวอย่างการ์ด</button><button type="button" data-close>ยังไม่ส่ง</button><button type="button" data-send style="background:#00320d;color:#fff">ส่งแจ้งเตือน</button></div>';
   dialog.querySelectorAll('button').forEach(button=>button.style.cssText+=';font:inherit;padding:10px 14px;min-height:44px;border:1px solid #cbdccd;border-radius:9px;cursor:pointer');
   dialog.querySelector('[data-details]').textContent='ทะเบียน '+(data.plate||'—')+' · SA '+(data.sa||'ไม่ระบุ')+' · กลุ่มสาขา'+(data.branch==='navamin'?'นวมินทร์':data.branch==='rangsit'?'รังสิต':'ไม่ระบุ');
   dialog.querySelector('[data-send]').parentElement.style.cssText+=';position:sticky;bottom:-24px;background:#fff;padding:12px 0';
   const sent=data.notice?.send_status==='sent',send=dialog.querySelector('[data-send]'),preview=dialog.querySelector('[data-preview]'),toggle=dialog.querySelector('[data-preview-toggle]');let posting=false;
   dialog.querySelector('[data-state]').textContent=!data.ready?'สถานีและสถานะปัจจุบันยังไม่ยืนยันว่ารถซ่อมเสร็จ':sent?'แจ้งแล้วเมื่อ '+AppDates.dateTime(data.notice.sent_at)+' โดย '+(data.notice.sent_name||'ไม่ระบุ'):'ส่งเมื่อคุณกดยืนยัน ข้อมูลใบงานบันทึกเรียบร้อยแล้ว';
   send.disabled=!data.ready||sent;toggle.disabled=!data.ready;
   if(sent)send.textContent='แจ้งแล้ว';
   toggle.onclick=()=>{preview.hidden=!preview.hidden;if(!preview.hidden){LineFlexPreview.render(preview,[data.message]);toggle.textContent='ซ่อนตัวอย่าง';}else toggle.textContent='ดูตัวอย่างการ์ด';};
   dialog.querySelector('[data-close]').onclick=()=>{if(!posting)dialog.close();};dialog.oncancel=event=>{if(posting)event.preventDefault();};
   send.onclick=async()=>{if(posting||send.disabled)return;posting=true;send.disabled=true;dialog.querySelector('[data-error]').textContent='';send.textContent='กำลังส่ง…';
    try{const result=await request('/api/report/'+id+'/ready-notice',{method:'POST',body:JSON.stringify({cycle:data.cycle})});sessionStorage.setItem(key,'1');dialog.querySelector('[data-state]').textContent=result.already_sent?'ใบงานรอบนี้แจ้งแล้ว ระบบไม่ได้ส่งซ้ำ':'ส่งแจ้งเตือนเข้ากลุ่มสาขาเรียบร้อย';send.textContent='แจ้งแล้ว';dialog.querySelector('[data-close]').textContent='ปิดหน้าต่าง';}
    catch(error){dialog.querySelector('[data-error]').textContent=error.message;send.textContent='ลองส่งอีกครั้ง';send.disabled=false;}finally{posting=false;}
   };
   dialog.addEventListener('close',()=>{dialog.remove();active=false;next();},{once:true});document.body.append(dialog);dialog.showModal();if(automatic)sessionStorage.setItem(key,'1');
  }catch(error){active=false;banner(error.message);next();}
 }
 function next(){const item=queue.shift();if(item){queued.delete(item[0]);setTimeout(()=>open(...item),0);}}
 window.fetch=function(input,options={}){
  let changed=false,id,body;try{const url=new URL(typeof input==='string'?input:input.url,location.href),match=url.pathname.match(/^\/api\/report\/([1-9]\d*)(?:\/(?:station|fast-date))?$/);if(url.origin===location.origin&&match&&String(options.method||'GET').toUpperCase()==='PUT'&&typeof options.body==='string'){
   body=JSON.parse(options.body);changed=['job_status','station_ready','station_pak'].some(key=>Object.hasOwn(body,key))||body.field==='job_status';
   if(changed){id=match[1];const headers=new Headers(options.headers||{}),token=sessionStorage.getItem('employee_session');if(token)headers.set('Authorization','Bearer '+token);options={...options,headers,body:JSON.stringify({...body,_ready_notice:true})};}
  }}catch{}
  return originalFetch(input,options).then(response=>{
   if(changed&&response.ok)response.clone().json().then(result=>{if(!result.success)return;const meta=result.ready_notice;if(meta?.available&&meta.ready&&!meta.sent)setTimeout(()=>open(id,true),80);else if(meta&&!meta.available&&(body.station_ready===true||/^\s*11\./.test(body.job_status||body.value||'')))banner(meta.error);}).catch(()=>{});
   return response;
  });
 };
 window.ReadyNotice={open};
})();
