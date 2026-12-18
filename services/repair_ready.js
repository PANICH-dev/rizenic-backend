const {randomUUID}=require('crypto');
const {branchKey,isManager}=require('./line_channels');
const {authenticateEmployee}=require('./tracking_sessions');
const {pushGroup}=require('./line_group');
const Dates=require('../public/date_format');
const fail=(message,status=400)=>Object.assign(Error(message),{status});
const truth=value=>value===true||/^(true|1)$/i.test(String(value));
function ready(row){const code=Number(String(row.job_status||'').match(/^\s*(\d+)/)?.[1]);return !new Set([12,13,14,15,16,17,18,19,21,22]).has(code)&&!truth(row.station_pak)&&(truth(row.station_ready)||code===11);}
async function schema(client){const r=(await client.query("SELECT to_regclass('public.job_ready_state') AS state,to_regclass('public.job_ready_notifications') AS notices")).rows[0];if(!r?.state||!r?.notices)throw fail('กรุณารัน migrations/20261218_repair_ready_notifications.sql ใน Neon ก่อนแจ้ง SA',503);}
async function observe(client,row,actor=null,recorded=false){
 await client.query('INSERT INTO public.job_ready_state(job_id) VALUES($1) ON CONFLICT DO NOTHING',[row.id]);
 let state=(await client.query('SELECT * FROM public.job_ready_state WHERE job_id=$1 FOR UPDATE',[row.id])).rows[0];
 const next=ready(row);
 if(next!==state.is_ready)state=(await client.query(`UPDATE public.job_ready_state SET is_ready=$2,cycle=cycle+CASE WHEN $2 THEN 1 ELSE 0 END,ready_at=CASE WHEN $2 THEN $3::timestamptz ELSE ready_at END,updated_by=$4,updated_name=$5,updated_at=CURRENT_TIMESTAMP WHERE job_id=$1 RETURNING *`,[row.id,next,recorded&&next?new Date().toISOString():null,actor?.employee_id||null,actor?.employee_name||null])).rows[0];
 return state;
}
async function record(pool,id,authorization){
 await schema(pool);const actor=await authenticateEmployee(pool,authorization),client=await pool.connect();
 try{await client.query('BEGIN');const row=(await client.query('SELECT id,job_status,station_ready,station_pak FROM public.rizenicreport WHERE id=$1 FOR UPDATE',[id])).rows[0];if(!row)throw fail('ไม่พบใบงาน',404);const state=await observe(client,row,actor,true);const notice=(await client.query('SELECT send_status FROM public.job_ready_notifications WHERE job_id=$1 AND cycle=$2',[id,state.cycle])).rows[0];await client.query('COMMIT');return{available:true,job_id:String(id),ready:state.is_ready,cycle:Number(state.cycle),sent:notice?.send_status==='sent'};}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
function allowed(employee,row){if(!isManager(employee)&&(!branchKey(row.branch_name)||branchKey(row.branch_name)!==branchKey(employee.branch_name)))throw fail('แจ้งได้เฉพาะใบงานในสาขาที่รับผิดชอบ',403);}
function card(row,state,employee){
 const t=(value,extra={})=>({type:'text',text:String(value||'—'),wrap:true,size:'sm',...extra});
 const line=(label,value)=>({type:'box',layout:'horizontal',spacing:'sm',margin:'sm',contents:[t(label,{flex:2,color:'#617268',size:'xs'}),t(value,{flex:4})]});
 const branch=branchKey(row.branch_name),origin=process.env.TRACKING_PUBLIC_ORIGIN||'https://rizenic-backend.vercel.app';
 const link=new URL('/index.html',origin);link.searchParams.set('job_id',row.id);
 if(link.protocol!=='https:')throw fail('กรุณาตั้ง URL ระบบเป็น HTTPS',503);
 return{type:'flex',altText:'รถซ่อมเสร็จรอส่งมอบ · '+row.car_plate+' · SA '+(row.sa_owner||'ไม่ระบุ'),contents:{type:'bubble',size:'mega',header:{type:'box',layout:'vertical',backgroundColor:'#00320D',paddingAll:'20px',contents:[t('RIZENIC · '+(branch==='navamin'?'นวมินทร์':'รังสิต'),{color:'#D6E8DA',size:'xs'}),t('✓ รถซ่อมเสร็จ',{color:'#FFFFFF',size:'xl',weight:'bold',margin:'md'}),t('รอนัดส่งมอบให้ลูกค้า',{color:'#FFFFFF',margin:'sm'})]},body:{type:'box',layout:'vertical',paddingAll:'20px',contents:[t(row.car_plate,{size:'xl',weight:'bold',color:'#00320D'}),t([row.car_brand,row.car_model,row.car_color].filter(Boolean).join(' · '),{margin:'sm'}),line('ใบงาน','#'+row.id),line('QT',row.qt_no),line('SO',row.so_no),line('SA หลัก',row.sa_owner),line('ร่วมดูแล',row.collaborators),{type:'separator',margin:'lg'},line('อัปเดต',state.ready_at?Dates.dateTime(state.ready_at):'ไม่พบเวลาบันทึกเดิม'),line('ผู้บันทึก',state.updated_name||'ไม่ระบุ'),line('ผู้แจ้ง',employee.employee_name)]},footer:{type:'box',layout:'vertical',paddingAll:'16px',contents:[{type:'button',style:'primary',color:'#00320D',action:{type:'uri',label:'เปิดใบงาน · เข้าสู่ระบบ',uri:link.href}},t('ซ่อมเสร็จ ยังไม่ใช่การยืนยันส่งมอบ',{size:'xxs',color:'#617268',margin:'sm'})]}}};
}
async function context(client,employee,id){
 if(!/^[1-9]\d*$/.test(String(id)))throw fail('เลขใบงานไม่ถูกต้อง');
 const row=(await client.query(`SELECT id,branch_name,job_status,station_ready,station_pak,car_plate,car_brand,car_model,car_color,qt_no,so_no,sa_owner,sa_collaborator_employee_ids FROM public.rizenicreport WHERE id=$1 FOR UPDATE`,[id])).rows[0];if(!row)throw fail('ไม่พบใบงาน',404);allowed(employee,row);
 const ids=row.sa_collaborator_employee_ids||[];
 row.collaborators=ids.length?(await client.query('SELECT employee_name FROM public.rizenicemployeemaster WHERE employee_id::text=ANY($1::text[]) ORDER BY employee_name',[ids.map(String)])).rows.map(e=>e.employee_name).join(', '):'';
 const state=await observe(client,row);return{row,state};
}
async function preview(pool,employee,id){await schema(pool);const c=await pool.connect();try{await c.query('BEGIN');const {row,state}=await context(c,employee,id);const notice=(await c.query('SELECT send_status,sent_at,sent_name,message_payload FROM public.job_ready_notifications WHERE job_id=$1 AND cycle=$2',[id,state.cycle])).rows[0];await c.query('COMMIT');return{job_id:String(id),cycle:Number(state.cycle),ready:state.is_ready,branch:branchKey(row.branch_name),sa:row.sa_owner,plate:row.car_plate,notice:notice||null,message:notice?.message_payload||card(row,state,employee)};}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
async function send(pool,employee,id,cycle,transport=pushGroup){
 if(process.env.VERCEL_ENV==='preview')throw fail('เวอร์ชันทดสอบดูการ์ดได้ แต่ยังไม่ส่ง LINE จริง',409);
 if(!Number.isSafeInteger(cycle)||cycle<1)throw fail('ข้อมูลรอบแจ้งเตือนไม่ถูกต้อง');await schema(pool);
 const c=await pool.connect();let branch,key,message;
 try{await c.query('BEGIN');const {row,state}=await context(c,employee,id);if(!state.is_ready||Number(state.cycle)!==cycle)throw fail('สถานะรถเปลี่ยนแล้ว กรุณาเปิดข้อมูลใหม่',409);
  branch=branchKey(row.branch_name);if(!branch)throw fail('ไม่พบสาขาปลายทางของใบงาน',409);
  await c.query('INSERT INTO public.job_ready_notifications(job_id,cycle,branch,retry_key) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[id,cycle,branch,randomUUID()]);
  const notice=(await c.query('SELECT * FROM public.job_ready_notifications WHERE job_id=$1 AND cycle=$2 FOR UPDATE',[id,cycle])).rows[0];
  if(notice.send_status==='sent'){await c.query('COMMIT');return{success:true,already_sent:true,sent_at:notice.sent_at};}
  if(notice.send_status==='sending'&&Date.now()-new Date(notice.lease_at).getTime()<60000)throw fail('กำลังส่งแจ้งเตือน กรุณารอสักครู่',409);
  if(notice.first_attempt_at&&Date.now()-new Date(notice.first_attempt_at).getTime()>23*3600000)throw fail('รายการส่งเดิมเกินช่วงลองใหม่อย่างปลอดภัย กรุณาตรวจประวัติ LINE ก่อน',409);
  if(notice.branch!==branch)throw fail('สาขาใบงานถูกเปลี่ยนหลังเริ่มแจ้ง กรุณาตรวจประวัติก่อนส่งอีกครั้ง',409);
  key=notice.retry_key;message=notice.message_payload||card(row,state,employee);
  await c.query("UPDATE public.job_ready_notifications SET send_status='sending',lease_at=CURRENT_TIMESTAMP,sent_by=COALESCE(sent_by,$3),sent_name=COALESCE(sent_name,$4),message_payload=$5::jsonb,first_attempt_at=COALESCE(first_attempt_at,CURRENT_TIMESTAMP),last_error=NULL WHERE job_id=$1 AND cycle=$2",[id,cycle,employee.employee_id,employee.employee_name,JSON.stringify(message)]);await c.query('COMMIT');
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 try{const result=await transport(branch,[message],key);await pool.query("UPDATE public.job_ready_notifications SET send_status='sent',sent_at=CURRENT_TIMESTAMP,request_id=$4,last_error=NULL WHERE job_id=$1 AND cycle=$2 AND retry_key=$3",[id,cycle,key,result.requestId]);return{success:true,already_sent:false,branch};}
 catch(e){await pool.query("UPDATE public.job_ready_notifications SET send_status='failed',last_error=$4 WHERE job_id=$1 AND cycle=$2 AND retry_key=$3 AND send_status<>'sent'",[id,cycle,key,'ส่ง LINE ไม่สำเร็จ กรุณาลองใหม่']);throw fail('ส่ง LINE ไม่สำเร็จ ข้อมูลใบงานยังบันทึกแล้ว สามารถลองส่งใหม่ได้',502);}
}
module.exports={ready,observe,record,preview,send,card,allowed};
