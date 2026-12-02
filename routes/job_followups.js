const express=require('express'),pool=require('../config/db');
const {employeeFor}=require('../services/tracking_context');
const {branchKey,isManager}=require('../services/line_channels');
const service=require('../services/job_followups');
const router=express.Router();
const names=`f.*,creator.employee_name AS creator_name,assigned.employee_name AS assignee_name`;
const joins=` FROM public.job_followups f LEFT JOIN public.rizenicemployeemaster creator ON creator.employee_id::text=f.created_by LEFT JOIN public.rizenicemployeemaster assigned ON assigned.employee_id::text=f.assignee_id`;
function error(res,e){res.status(['42P01','42703'].includes(e.code)?503:e.status||500).json({error:['42P01','42703'].includes(e.code)?'กรุณารัน migrations/20261202_job_followups.sql ใน Neon ก่อนใช้งาน':e.status?e.message:'ดำเนินการไม่สำเร็จ กรุณาลองใหม่'});}
function scope(employee,args,alias='f'){
 if(isManager(employee))return 'TRUE';
 args.push(branchKey(employee.branch_name)||'',String(employee.employee_id));
 return `${alias}.branch=$${args.length-1} AND (${alias}.created_by=$${args.length} OR ${alias}.assignee_id=$${args.length})`;
}
router.use('/job-followups',(req,res,next)=>{res.set('Cache-Control','no-store');next();});
router.get('/job-followups/job/:id',async(req,res)=>{try{
 const employee=await employeeFor(pool,req),job=await service.jobFor(pool,employee,req.params.id),employees=await service.employeesFor(pool,employee,job.branch);
 const exact=employees.find(e=>String(e.employee_id)===job.sa_owner_employee_id);
 const matches=employees.filter(e=>e.employee_name.trim().toLowerCase()===String(job.sa_owner||'').trim().toLowerCase());
 res.json({job,employees,defaultAssigneeId:exact?.employee_id||(matches.length===1?matches[0].employee_id:null)});
}catch(e){error(res,e);}});
router.post('/job-followups',async(req,res)=>{try{const employee=await employeeFor(pool,req);res.status(201).json(await service.create(pool,employee,req.body));}catch(e){error(res,e);}});
router.get('/job-followups',async(req,res)=>{try{
 const employee=await employeeFor(pool,req),args=[],conditions=['('+scope(employee,args)+')'];
 if(req.query.mine==='true'){args.push(String(employee.employee_id));conditions.push(`(f.assignee_id=$${args.length} OR f.created_by=$${args.length})`);}
 const state=String(req.query.status||'active');
 if(state==='active')conditions.push("f.status<>'closed'");else if(['open','in_progress','review','closed'].includes(state)){args.push(state);conditions.push(`f.status=$${args.length}`);}else if(state!=='all')throw service.fail('สถานะไม่ถูกต้อง');
 if(req.query.job_id){args.push(service.id(req.query.job_id));conditions.push(`f.job_reference=$${args.length}`);}
 const query=String(req.query.q||'').trim().slice(0,100);if(query){args.push('%'+query.replace(/[\\%_]/g,c=>'\\'+c)+'%');conditions.push(`(f.title ILIKE $${args.length} OR f.car_plate ILIKE $${args.length} OR f.job_reference ILIKE $${args.length})`);}
 if(req.query.overdue==='true')conditions.push("f.status<>'closed' AND f.due_date<(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Bangkok')::date");
 const page=Math.min(100000,Math.max(1,Number.parseInt(req.query.page,10)||1));
 const where=' WHERE '+conditions.join(' AND ');
 const total=Number((await pool.query('SELECT COUNT(*)::int AS total FROM public.job_followups f'+where,args)).rows[0].total);
 const rows=(await pool.query('SELECT '+names+joins+where+` ORDER BY f.updated_at DESC,f.id DESC LIMIT 50 OFFSET $${args.length+1}`,[...args,(page-1)*50])).rows;
 res.json({rows,total,page,pageSize:50,employee:{id:String(employee.employee_id),name:employee.employee_name,manager:isManager(employee)}});
}catch(e){error(res,e);}});
router.get('/job-followups/inbox',async(req,res)=>{try{
 const employee=await employeeFor(pool,req),actor=String(employee.employee_id),branch=branchKey(employee.branch_name)||'';
 // Inbox remains personal even for managers. Never download the complete case list for a popup.
 const where=" WHERE f.status<>'closed' AND (f.assignee_id=$1 OR f.created_by=$1) AND ($3::boolean OR f.branch=$2)";
 const total=Number((await pool.query('SELECT COUNT(*)::int AS total FROM public.job_followups f'+where,[actor,branch,isManager(employee)])).rows[0].total);
 const rows=(await pool.query(`SELECT ${names},COALESCE(r.seen_version,0) AS seen_version,COALESCE(last_message.author_id,'') AS last_author_id`+joins+` LEFT JOIN public.job_followup_reads r ON r.followup_id=f.id AND r.employee_id=$1 LEFT JOIN LATERAL(SELECT author_id FROM public.job_followup_messages WHERE followup_id=f.id ORDER BY id DESC LIMIT 1) last_message ON TRUE`+where+' ORDER BY f.updated_at DESC,f.id DESC LIMIT 20',[actor,branch,isManager(employee)])).rows;
 res.json({rows,total,employeeId:actor});
}catch(e){error(res,e);}});
router.get('/job-followups/:id',async(req,res)=>{try{
 const employee=await employeeFor(pool,req),row=(await pool.query('SELECT '+names+joins+' WHERE f.id=$1',[service.id(req.params.id)])).rows[0];
 if(!row)throw service.fail('ไม่พบเรื่องติดตาม',404);if(!service.canView(employee,row))throw service.fail('ไม่มีสิทธิ์เข้าถึงเรื่องนี้',403);
 const before=req.query.before?service.id(req.query.before):null;
 const messages=(await pool.query('SELECT m.*,e.employee_name AS author_name FROM public.job_followup_messages m LEFT JOIN public.rizenicemployeemaster e ON e.employee_id::text=m.author_id WHERE m.followup_id=$1 AND ($2::bigint IS NULL OR m.id<$2::bigint) ORDER BY m.id DESC LIMIT 51',[row.id,before])).rows;
 const hasMore=messages.length>50;if(hasMore)messages.pop();messages.reverse();
 res.json({case:row,messages,hasMore,employeeId:String(employee.employee_id),canReview:service.canReview(employee,row)});
}catch(e){error(res,e);}});
router.post('/job-followups/:id/read',async(req,res)=>{try{
 const employee=await employeeFor(pool,req),row=(await pool.query('SELECT * FROM public.job_followups WHERE id=$1',[service.id(req.params.id)])).rows[0];
 if(!row)throw service.fail('ไม่พบเรื่องติดตาม',404);if(!service.canView(employee,row))throw service.fail('ไม่มีสิทธิ์เข้าถึงเรื่องนี้',403);
 const version=req.body.version;if(!Number.isSafeInteger(version)||version<1||version>row.version)throw service.fail('เวอร์ชันไม่ถูกต้อง');
 await pool.query('INSERT INTO public.job_followup_reads(followup_id,employee_id,seen_version) VALUES($1,$2,$3) ON CONFLICT(followup_id,employee_id) DO UPDATE SET seen_version=GREATEST(job_followup_reads.seen_version,EXCLUDED.seen_version),read_at=CURRENT_TIMESTAMP',[row.id,String(employee.employee_id),version]);res.json({success:true});
}catch(e){error(res,e);}});
router.post('/job-followups/:id/actions',async(req,res)=>{try{const employee=await employeeFor(pool,req);res.json(await service.change(pool,employee,req.params.id,req.body));}catch(e){error(res,e);}});
module.exports=router;
