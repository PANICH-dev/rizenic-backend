const test=require('node:test'),assert=require('node:assert/strict');
const S=require('../services/repair_ready');
const staff={employee_id:'1',employee_name:'Technician',employee_role:'ช่าง',branch_name:'Nawamin'};
function fixture(){
 const f={job:{id:7,branch_name:'Nawamin',job_status:'10.กำลังซ่อม',station_ready:true,station_pak:false,car_plate:'TEST',car_model:'Model 3',sa_owner:'SA Test',sa_collaborator_employee_ids:['2']},state:null,notice:null};let tail=Promise.resolve();
 const result=rows=>({rows});
 async function query(sql,a=[]){
  if(sql.includes('to_regclass'))return result([{state:'job_ready_state',notices:'job_ready_notifications'}]);
  if(sql.startsWith('SELECT')&&sql.includes('FROM public.rizenicreport'))return result([f.job]);
  if(sql.includes('INSERT INTO public.job_ready_state')){f.state||={job_id:7,is_ready:false,cycle:0};return result([]);}
  if(sql.startsWith('SELECT * FROM public.job_ready_state'))return result([{...f.state}]);
  if(sql.startsWith('UPDATE public.job_ready_state')){Object.assign(f.state,{is_ready:a[1],cycle:f.state.cycle+(a[1]?1:0),ready_at:a[1]?a[2]:f.state.ready_at,updated_by:a[3],updated_name:a[4]});return result([{...f.state}]);}
  if(sql.includes('SELECT employee_name'))return result([{employee_name:'Joint SA'}]);
  if(sql.startsWith('INSERT INTO public.job_ready_notifications')){f.notice||={job_id:a[0],cycle:a[1],branch:a[2],retry_key:a[3],send_status:'pending'};return result([]);}
  if(sql.startsWith('SELECT')&&sql.includes('public.job_ready_notifications'))return result(f.notice&&Number(f.notice.cycle)===Number(a[1])?[{...f.notice}]:[]);
  if(sql.includes("send_status='sending'")){Object.assign(f.notice,{send_status:'sending',lease_at:new Date().toISOString(),sent_by:a[2],sent_name:a[3],message_payload:JSON.parse(a[4]),first_attempt_at:f.notice.first_attempt_at||new Date().toISOString()});return result([]);}
  if(sql.includes("send_status='sent'")){Object.assign(f.notice,{send_status:'sent',sent_at:new Date().toISOString(),request_id:a[3]});return result([]);}
  if(sql.includes("send_status='failed'")){if(f.notice.send_status!=='sent')f.notice.send_status='failed';return result([]);}
  throw Error('Unexpected SQL in ready fixture');
 }
 const pool={query,connect:async()=>{let unlock;return{query:async(sql,a)=>{if(sql==='BEGIN'){const previous=tail;tail=new Promise(resolve=>unlock=resolve);await previous;return result([]);}if(sql==='COMMIT'||sql==='ROLLBACK'){unlock?.();unlock=null;return result([]);}return query(sql,a);},release(){unlock?.();}};}};return{f,pool};
}
test('Only ready station or ERP 11 qualifies; wheel/film and delivered/cancelled/paused jobs do not',()=>{
 assert(S.ready({station_ready:true,job_status:'10.กำลังซ่อม'}));assert(S.ready({job_status:'11.รถซ่อมเสร็จรอส่งมอบ'}));
 assert(!S.ready({station_mag:true,station_film:true,job_status:'10.กำลังซ่อม'}));
 for(const code of [12,13,14,15,16,17,18,19,21,22])assert(!S.ready({station_ready:true,job_status:code+'.State'}));
 assert(!S.ready({station_ready:true,station_pak:true}));
});
test('Station and ERP updates share one cycle, and a new cycle requires leaving readiness first',async()=>{
 const {f,pool}=fixture(),c=await pool.connect();await c.query('BEGIN');let state=await S.observe(c,f.job,staff,true);assert.equal(state.cycle,1);assert.equal(state.updated_name,'Technician');f.job.job_status='11.รถซ่อมเสร็จรอส่งมอบ';state=await S.observe(c,f.job,staff,true);assert.equal(state.cycle,1);f.job.station_ready=false;state=await S.observe(c,f.job);assert.equal(state.is_ready,true);f.job.job_status='10.กำลังซ่อม';assert.equal((await S.observe(c,f.job)).is_ready,false);f.job.station_ready=true;assert.equal((await S.observe(c,f.job,staff,true)).cycle,2);await c.query('COMMIT');c.release();
});
test('Preview uses the job branch and real employee permissions; it never sends or invents an old completion time',async()=>{
 const {f,pool}=fixture();f.job.branch_name='Rangsit';await assert.rejects(()=>S.preview(pool,staff,7),e=>e.status===403);
 const p=await S.preview(pool,{...staff,employee_role:'Manager'},7);assert.equal(p.branch,'rangsit');assert.equal(p.cycle,1);assert.equal(f.state.ready_at,null);const json=JSON.stringify(p.message);assert(json.includes('รังสิต'));assert(json.includes('Joint SA'));assert(json.includes('job_id=7'));assert(!f.notice);
});
test('Concurrent sends claim once; another confirmation returns already-sent without a second push',async()=>{
 const {pool}=fixture();await S.preview(pool,staff,7);let calls=0;
 const transport=async(branch,messages,key)=>{calls++;assert.equal(branch,'navamin');assert.equal(messages[0].type,'flex');assert.match(key,/^[a-f\d-]{36}$/);await new Promise(r=>setTimeout(r,20));return{requestId:'mock-request'};};
 const outcomes=await Promise.allSettled([S.send(pool,staff,7,1,transport),S.send(pool,staff,7,1,transport)]);assert.equal(calls,1);assert(outcomes.some(r=>r.status==='rejected'&&r.reason.status===409));assert.equal((await S.send(pool,staff,7,1,transport)).already_sent,true);assert.equal(calls,1);
});
test('Failed push retains its retry key; retry can succeed and does not change repair or delivery state',async()=>{
 const {pool,f}=fixture();await S.preview(pool,staff,7);let key;
 await assert.rejects(()=>S.send(pool,staff,7,1,async(b,m,k)=>{key=k;throw Error('Network');}),e=>e.status===502);assert.equal(f.notice.send_status,'failed');
 const savedPayload=JSON.stringify(f.notice.message_payload);f.job.car_plate='CHANGED';await S.send(pool,{...staff,employee_name:'Another sender'},7,1,async(b,m,k)=>{assert.equal(k,key);assert.equal(JSON.stringify(m[0]),savedPayload);return{requestId:'accepted-retry'};});assert.equal(f.notice.send_status,'sent');assert.equal(f.job.job_status,'10.กำลังซ่อม');assert.equal(f.job.delivery_checkin_at,undefined);
});
test('Stale cycles, wrong branches and preview deployments cannot send',async()=>{
 const {pool}=fixture();await S.preview(pool,staff,7);const transport=()=>{throw Error('Must not send');};await assert.rejects(()=>S.send(pool,staff,7,2,transport),e=>e.status===409);await assert.rejects(()=>S.send(pool,{...staff,branch_name:'Rangsit'},7,1,transport),e=>e.status===403);
 const previous=process.env.VERCEL_ENV;process.env.VERCEL_ENV='preview';try{await assert.rejects(()=>S.send(pool,staff,7,1,transport),e=>e.status===409);}finally{if(previous===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=previous;}
});

test('Uncertain attempts older than the safe retry window require review instead of risking a duplicate',async()=>{const {pool,f}=fixture();await S.preview(pool,staff,7);await assert.rejects(()=>S.send(pool,staff,7,1,async()=>{throw Error('Network');}));f.notice.first_attempt_at=new Date(Date.now()-24*3600000).toISOString();let called=false;await assert.rejects(()=>S.send(pool,staff,7,1,async()=>{called=true;}),e=>e.status===409);assert.equal(called,false);});
