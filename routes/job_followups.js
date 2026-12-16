const express=require('express'),pool=require('../config/db');
const {employeeFor}=require('../services/tracking_context');
const {branchKey,isManager}=require('../services/line_channels');
const service=require('../services/job_followups');
const router=express.Router();
const names=`f.*,creator.employee_name AS creator_name,assigned.employee_name AS assignee_name,closer.employee_name AS closed_by_name`;
const joins=` FROM public.job_followups f LEFT JOIN public.rizenicemployeemaster creator ON creator.employee_id::text=f.created_by LEFT JOIN public.rizenicemployeemaster assigned ON assigned.employee_id::text=f.assignee_id LEFT JOIN public.rizenicemployeemaster closer ON closer.employee_id::text=f.closed_by`;
function error(res,e){res.status(['42P01','42703'].includes(e.code)?503:e.status||500).json({error:['42P01','42703'].includes(e.code)?'กรุณารัน migrations/20261202_job_followups.sql ใน Neon ก่อนใช้งาน':e.status?e.message:'ดำเนินการไม่สำเร็จ กรุณาลองใหม่'});}
function scope(employee,args,alias='f'){
 args.push(String(employee.employee_id));const actor='$'+args.length,participants='('+alias+'.created_by='+actor+' OR '+alias+'.assignee_id='+actor+')';
 if(isManager(employee))return '('+alias+".job_reference IS DISTINCT FROM 'INTERNAL' OR "+participants+')';
 args.push(branchKey(employee.branch_name)||'');return participants+' AND ('+alias+".job_reference='INTERNAL' OR "+alias+'.branch=$'+args.length+')';
}
router.use('/job-followups',(req,res,next)=>{res.set('Cache-Control','no-store');next();});
router.get('/job-followups/internal/recipients',async(req,res)=>{try{
 const employee=await employeeFor(pool,req),branch=branchKey(req.query.branch||employee.branch_name);if(!branch)throw service.fail('สาขาไม่ถูกต้อง');
 const employees=await service.employeesFor(pool,employee,branch);res.json({branch,employees,defaultAssigneeId:null,manager:isManager(employee)});
}catch(e){error(res,e);}});
router.get('/job-followups/job/:id',async(req,res)=>{try{
 const employee=await employeeFor(pool,req),job=await service.jobFor(pool,employee,req.params.id),employees=await service.employeesFor(pool,employee,job.branch);
 const exact=employees.find(e=>String(e.employee_id)===job.sa_owner_employee_id);
 const matches=employees.filter(e=>e.employee_name.trim().toLowerCase()===String(job.sa_owner||'').trim().toLowerCase());
 const suggested=exact?.employee_id||(matches.length===1?matches[0].employee_id:null);
 res.json({job,employees,defaultAssigneeId:String(suggested)===String(employee.employee_id)?null:suggested});
}catch(e){error(res,e);}});
router.post('/job-followups',async(req,res)=>{try{const employee=await employeeFor(pool,req);res.status(201).json(await service.create(pool,employee,req.body));}catch(e){error(res,e);}});
router.get('/job-followups',async(req,res)=>{try{
 const employee=await employeeFor(pool,req),args=[],conditions=['('+scope(employee,args)+')'];
 if(req.query.mine==='true'){args.push(String(employee.employee_id));conditions.push(`(f.assignee_id=$${args.length} OR f.created_by=$${args.length})`);}
 if(req.query.branch&&req.query.branch!=='all'){if(!['navamin','rangsit'].includes(req.query.branch))throw service.fail('สาขาไม่ถูกต้อง');args.push(req.query.branch);conditions.push(`f.branch=$${args.length}`);}
 if(req.query.assignee_id){args.push(service.id(req.query.assignee_id));conditions.push(`f.assignee_id=$${args.length}`);}
 const state=String(req.query.status||'active');
 if(state==='active')conditions.push("f.status<>'closed'");else if(['open','in_progress','review','closed'].includes(state)){args.push(state);conditions.push(`f.status=$${args.length}`);}else if(state!=='all')throw service.fail('สถานะไม่ถูกต้อง');
 if(req.query.job_id){args.push(service.id(req.query.job_id));conditions.push(`f.job_reference=$${args.length}`);}
 const query=String(req.query.q||'').trim().slice(0,100);if(query){args.push('%'+query.replace(/[\\%_]/g,c=>'\\'+c)+'%');conditions.push(`(f.title ILIKE $${args.length} OR f.car_plate ILIKE $${args.length} OR f.job_reference ILIKE $${args.length})`);}
 if(req.query.overdue==='true')conditions.push("f.status<>'closed' AND f.due_date<(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok')::date");
 const page=Math.min(100000,Math.max(1,Number.parseInt(req.query.page,10)||1));
 const where=' WHERE '+conditions.join(' AND ');
 const total=Number((await pool.query('SELECT COUNT(*)::int AS total FROM public.job_followups f'+where,args)).rows[0].total);
 const actorIndex=args.length+1;
 const rows=(await pool.query('SELECT '+names+`,GREATEST(f.version-COALESCE(reads.seen_version,0),0) AS unread_count`+joins+` LEFT JOIN public.job_followup_reads reads ON reads.followup_id=f.id AND reads.employee_id=$${actorIndex}`+where+` ORDER BY f.updated_at DESC,f.id DESC LIMIT 50 OFFSET $${actorIndex+1}`,[...args,String(employee.employee_id),(page-1)*50])).rows;
 res.json({rows:rows.map(row=>row.messages_purged_at?{...row,unread_count:0}:row),total,page,pageSize:50,employee:{id:String(employee.employee_id),name:employee.employee_name,manager:isManager(employee)}});
}catch(e){error(res,e);}});
router.get('/job-followups/inbox',async(req,res)=>{try{
 const employee=await employeeFor(pool,req),actor=String(employee.employee_id),branch=branchKey(employee.branch_name)||'';
 // Inbox remains personal even for managers. Never download the complete case list for a popup.
 const where=" WHERE f.status<>'closed' AND (f.assignee_id=$1 OR f.created_by=$1) AND (f.job_reference='INTERNAL' OR $3::boolean OR f.branch=$2)";
 const total=Number((await pool.query('SELECT COUNT(*)::int AS total FROM public.job_followups f'+where,[actor,branch,isManager(employee)])).rows[0].total);
 const rows=(await pool.query(`SELECT ${names},COALESCE(r.seen_version,0) AS seen_version,COALESCE(last_message.author_id,'') AS last_author_id`+joins+` LEFT JOIN public.job_followup_reads r ON r.followup_id=f.id AND r.employee_id=$1 LEFT JOIN LATERAL(SELECT author_id FROM public.job_followup_messages WHERE followup_id=f.id ORDER BY id DESC LIMIT 1) last_message ON TRUE`+where+' ORDER BY f.updated_at DESC,f.id DESC LIMIT 20',[actor,branch,isManager(employee)])).rows;
 res.json({rows,total,employeeId:actor});
}catch(e){error(res,e);}});
router.get('/job-followups/overview',async(req,res)=>{try{
 const employee=await employeeFor(pool,req);if(!isManager(employee))throw service.fail('เฉพาะ Manager/BA/Admin เท่านั้น',403);
 const args=[],conditions=['('+scope(employee,args)+')'];
 if(req.query.branch&&req.query.branch!=='all'){if(!['navamin','rangsit'].includes(req.query.branch))throw service.fail('สาขาไม่ถูกต้อง');args.push(req.query.branch);conditions.push(`f.branch=$${args.length}`);}
 const where=conditions.length?' WHERE '+conditions.join(' AND '):'';
 const counts=`COUNT(*)::int AS total,COUNT(*) FILTER(WHERE f.status='open')::int AS open,COUNT(*) FILTER(WHERE f.status='in_progress')::int AS in_progress,COUNT(*) FILTER(WHERE f.status='review')::int AS review,COUNT(*) FILTER(WHERE f.status='closed')::int AS closed,COUNT(*) FILTER(WHERE f.status<>'closed' AND f.due_date<(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok')::date)::int AS overdue`;
 const totals=(await pool.query('SELECT '+counts+' FROM public.job_followups f'+where,args)).rows[0];
 const owners=(await pool.query('SELECT f.assignee_id,COALESCE(e.employee_name,f.assignee_id) AS name,f.branch,'+counts+' FROM public.job_followups f LEFT JOIN public.rizenicemployeemaster e ON e.employee_id::text=f.assignee_id'+where+' GROUP BY f.assignee_id,e.employee_name,f.branch ORDER BY overdue DESC,open DESC,name',args)).rows;
 res.json({totals,owners});
}catch(e){error(res,e);}});
router.get('/job-followups/:id',async(req,res)=>{try{
 const employee=await employeeFor(pool,req),row=(await pool.query('SELECT '+names+joins+' WHERE f.id=$1',[service.id(req.params.id)])).rows[0];
 if(!row)throw service.fail('ไม่พบเรื่องติดตาม',404);if(!service.canView(employee,row))throw service.fail('ไม่มีสิทธิ์เข้าถึงเรื่องนี้',403);
 const before=req.query.before?service.id(req.query.before):null;
 const after=req.query.after?service.id(req.query.after):null;
 if(before&&after)throw service.fail('เลือกโหลดข้อความก่อนหน้าหรือข้อความใหม่อย่างใดอย่างหนึ่ง');
 const messages=row.messages_purged_at?[]:(await pool.query('SELECT m.*,e.employee_name AS author_name FROM public.job_followup_messages m LEFT JOIN public.rizenicemployeemaster e ON e.employee_id::text=m.author_id WHERE m.followup_id=$1 AND ($2::bigint IS NULL OR m.id'+(after?'>':'<')+'$2::bigint) ORDER BY m.id '+(after?'ASC':'DESC')+' LIMIT 51',[row.id,after||before])).rows;
 const hasMore=messages.length>50;if(hasMore)messages.pop();if(!after)messages.reverse();
 const retentionEnabled=process.env.VERCEL_ENV==='production'&&!!process.env.CRON_SECRET&&Object.hasOwn(row,'messages_purged_at')&&Object.hasOwn(row,'messages_purged_count');
 res.json({case:row,messages,hasMore,retentionEnabled,messagesPurged:!!row.messages_purged_at,employeeId:String(employee.employee_id),canReview:service.canReview(employee,row)});
}catch(e){error(res,e);}});
router.post('/job-followups/:id/read',async(req,res)=>{try{
 const employee=await employeeFor(pool,req),row=(await pool.query('SELECT * FROM public.job_followups WHERE id=$1',[service.id(req.params.id)])).rows[0];
 if(!row)throw service.fail('ไม่พบเรื่องติดตาม',404);if(!service.canView(employee,row))throw service.fail('ไม่มีสิทธิ์เข้าถึงเรื่องนี้',403);
 const version=req.body.version;if(!Number.isSafeInteger(version)||version<1||version>row.version)throw service.fail('เวอร์ชันไม่ถูกต้อง');
 await pool.query('INSERT INTO public.job_followup_reads(followup_id,employee_id,seen_version) VALUES($1,$2,$3) ON CONFLICT(followup_id,employee_id) DO UPDATE SET seen_version=GREATEST(job_followup_reads.seen_version,EXCLUDED.seen_version),read_at=CURRENT_TIMESTAMP',[row.id,String(employee.employee_id),version]);res.json({success:true});
}catch(e){error(res,e);}});
router.post('/job-followups/:id/actions',async(req,res)=>{try{const employee=await employeeFor(pool,req);res.json(await service.change(pool,employee,req.params.id,req.body));}catch(e){error(res,e);}});
module.exports=router;
