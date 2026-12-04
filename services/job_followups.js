const {branchKey,isManager}=require('./line_channels');
const fail=(message,status=400)=>Object.assign(Error(message),{status});
const identity=e=>String(e.employee_id);
const sameBranch=(e,branch)=>branchKey(e.branch_name)===branch;
const internal=row=>row.job_reference==='INTERNAL';
const participant=(e,row)=>[String(row.created_by),String(row.assignee_id)].includes(identity(e));
function canView(e,row){return internal(row)?participant(e,row):isManager(e)||(sameBranch(e,row.branch)&&participant(e,row));}
function canReview(e,row){return internal(row)?String(row.created_by)===identity(e):isManager(e)||(sameBranch(e,row.branch)&&String(row.created_by)===identity(e));}
function text(value,max,label){if(typeof value!=='string'||!value.trim()||value.trim().length>max)throw fail(label+'ไม่ถูกต้อง');return value.trim();}
function id(value){if(!/^[1-9]\d*$/.test(String(value||'')))throw fail('รหัสไม่ถูกต้อง');return String(value);}
function due(value){if(value==null||value==='')return null;if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value+'T00:00:00Z'))||new Date(value+'T00:00:00Z').toISOString().slice(0,10)!==value)throw fail('วันที่ไม่ถูกต้อง');return value;}
function actionStatus(employee,row,action){
 if(!canView(employee,row))throw fail('ไม่มีสิทธิ์เข้าถึงเรื่องนี้',403);
 if(row.status==='closed')throw fail('เรื่องนี้ปิดแล้ว ไม่สามารถแก้ไขได้',409);
 if(action==='reply')return row.status;
 if(['acknowledge','submit'].includes(action)){
  if(identity(employee)!==String(row.assignee_id))throw fail('เฉพาะผู้รับผิดชอบเรื่องเท่านั้น',403);
  if(action==='acknowledge'&&!['open','in_progress'].includes(row.status))throw fail('เรื่องนี้อยู่ระหว่างตรวจรับแล้ว',409);
  if(action==='submit'&&!['open','in_progress'].includes(row.status))throw fail('เรื่องนี้ส่งตรวจแล้ว',409);
  return action==='submit'?'review':'in_progress';
 }
 if(['return','close'].includes(action)){
  if(!canReview(employee,row))throw fail('เฉพาะผู้แจ้งหรือ Manager/BA เท่านั้นที่ตรวจรับได้',403);
  if(action==='close'&&String(row.created_by)===identity(employee))return 'closed';
  if(row.status!=='review')throw fail('ต้องส่งตรวจรับก่อนส่งกลับเรื่อง หรือให้ผู้เปิดเรื่องปิดเคส',409);
  return action==='close'?'closed':'in_progress';
 }
 throw fail('คำสั่งไม่ถูกต้อง');
}
async function transaction(pool,callback){const c=await pool.connect();try{await c.query('BEGIN');const value=await callback(c);await c.query('COMMIT');return value;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
async function employeesFor(pool,employee,branch){
 if(!isManager(employee)&&!sameBranch(employee,branch))throw fail('ใช้งานได้เฉพาะสาขาที่รับผิดชอบ',403);
 const rows=(await pool.query('SELECT employee_id::text AS employee_id,employee_name,employee_role,branch_name FROM public.rizenicemployeemaster WHERE is_active=true ORDER BY employee_name')).rows;
 return rows.filter(e=>branchKey(e.branch_name)===branch);
}
async function jobFor(pool,employee,jobId){
 const row=(await pool.query('SELECT id::text AS id,car_plate,branch_name,sa_owner,sa_owner_employee_id::text AS sa_owner_employee_id FROM public.rizenicreport WHERE id=$1',[id(jobId)])).rows[0];
 if(!row)throw fail('ไม่พบใบงาน',404);
 const branch=branchKey(row.branch_name);if(!branch)throw fail('ไม่รู้จักสาขาของใบงาน');
 if(!isManager(employee)&&!sameBranch(employee,branch))throw fail('ใช้งานได้เฉพาะสาขาที่รับผิดชอบ',403);
 return{...row,branch};
}
async function create(pool,employee,body={}){
 const title=text(body.title,200,'หัวข้อ'),description=text(body.description,5000,'รายละเอียด'),date=due(body.due_date);
 return transaction(pool,async c=>{
  const internal=body.kind==='internal';
  if(internal&&body.job_id!=null&&body.job_id!=='')throw fail('สนทนาภายในไม่ต้องระบุใบงาน');
  const branch=internal?branchKey(body.branch||employee.branch_name):null;if(internal&&!branch)throw fail('สาขาไม่ถูกต้อง');
  const job=internal?{id:null,reference:'INTERNAL',car_plate:'',branch}:await jobFor(c,employee,body.job_id),choices=await employeesFor(c,employee,job.branch);
  const assigned=choices.find(e=>String(e.employee_id)===String(body.assignee_id));if(!assigned)throw fail('กรุณาเลือกผู้รับผิดชอบที่ยังใช้งานอยู่ในสาขานี้');
  const row=(await c.query(`INSERT INTO public.job_followups(job_id,job_reference,car_plate,branch,title,description,created_by,assignee_id,due_date) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,[job.id,job.reference||job.id,job.car_plate||'',job.branch,title,description,identity(employee),String(assigned.employee_id),date])).rows[0];
  await c.query("INSERT INTO public.job_followup_messages(followup_id,author_id,message,action) VALUES($1,$2,$3,'created')",[row.id,identity(employee),description]);
  return row;
 });
}
async function change(pool,employee,followupId,body={}){
 return transaction(pool,async c=>{
  const row=(await c.query('SELECT * FROM public.job_followups WHERE id=$1 FOR UPDATE',[id(followupId)])).rows[0];if(!row)throw fail('ไม่พบเรื่องติดตาม',404);
  if(!canView(employee,row))throw fail('ไม่มีสิทธิ์เข้าถึงเรื่องนี้',403);
  if(!Number.isSafeInteger(body.version)||body.version!==row.version)throw fail('เรื่องมีการอัปเดต กรุณาเปิดอ่านใหม่ก่อนดำเนินการ',409);
  const status=actionStatus(employee,row,body.action),message=text(body.message,5000,'ข้อความ');
  const date=Object.hasOwn(body,'due_date')?due(body.due_date):row.due_date;
  if(Object.hasOwn(body,'due_date')&&identity(employee)!==String(row.assignee_id)&&!canReview(employee,row))throw fail('ไม่มีสิทธิ์เปลี่ยนกำหนดการ',403);
  const result=(await c.query(`UPDATE public.job_followups SET status=$2,due_date=$3,version=version+1,updated_at=CURRENT_TIMESTAMP,closed_at=CASE WHEN $2='closed' THEN CURRENT_TIMESTAMP ELSE NULL END,closed_by=CASE WHEN $2='closed' THEN $4 ELSE NULL END WHERE id=$1 RETURNING *`,[row.id,status,date,identity(employee)])).rows[0];
  await c.query('INSERT INTO public.job_followup_messages(followup_id,author_id,message,action) VALUES($1,$2,$3,$4)',[row.id,identity(employee),message,body.action]);return result;
 });
}
module.exports={fail,identity,internal,participant,canView,canReview,id,due,text,actionStatus,transaction,employeesFor,jobFor,create,change};
