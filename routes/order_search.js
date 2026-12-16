const router=require('express').Router(),pool=require('../config/db');
const {employeeFor}=require('../services/tracking_context');
const {scope,query}=require('../services/order_search');
const eligible=`e.is_active=true AND upper(e.employee_role) ~ '(^|[^A-Z0-9])SA([^A-Z0-9]|$)'`;
const failure=(res,error)=>res.status(error.status||500).json({error:error.status?error.message:'ค้นหาใบงานไม่สำเร็จ กรุณาลองใหม่'});
router.get('/reports/order-search/sa',async(req,res)=>{
 res.set('Cache-Control','no-store');
 try{const employee=await employeeFor(pool,req),args=[],where=scope(employee,'e',args);const result=await pool.query(`SELECT e.employee_id,e.employee_name,e.branch_name FROM public.rizenicemployeemaster e WHERE ${eligible} AND ${where} ORDER BY e.employee_name,e.employee_id`,args);res.json(result.rows);}catch(error){failure(res,error);}
});
router.get('/reports/order-search',async(req,res)=>{
 res.set('Cache-Control','no-store');
 try{
  const employee=await employeeFor(pool,req),built=query(employee,req.query.sa,req.query.q||'',req.query.page||'1');
  const allowed=[String(req.query.sa)],where=scope(employee,'e',allowed);
  const sa=(await pool.query(`SELECT e.employee_id FROM public.rizenicemployeemaster e WHERE e.employee_id::text=$1 AND ${eligible} AND ${where}`,allowed)).rows[0];
  if(!sa)return res.status(403).json({error:'ไม่พบ SA ที่สามารถเลือกได้ในสาขานี้'});
  const total=Number((await pool.query('SELECT COUNT(*)::int AS total'+built.from,built.args)).rows[0].total);
  const args=[...built.args,built.offset];
  const result=await pool.query('SELECT r.id,r.customer_name,r.car_plate,r.car_model,r.sa_owner,r.branch_name,r.qt_no,r.so_no,r.job_status'+built.from+' ORDER BY r.id DESC LIMIT 20 OFFSET $'+args.length,args);
  res.json({rows:result.rows,total,page:Number(req.query.page||1),pageSize:20});
 }catch(error){failure(res,error);}
});
module.exports=router;
