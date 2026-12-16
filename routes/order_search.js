const router=require('express').Router(),pool=require('../config/db');
const {employeeFor}=require('../services/tracking_context');
const {query}=require('../services/order_search');
router.get('/reports/order-search',async(req,res)=>{
 res.set('Cache-Control','no-store');
 try{
  const employee=await employeeFor(pool,req),built=query(employee,req.query.q||'',req.query.page||'1');
  const total=Number((await pool.query('SELECT COUNT(*)::int AS total'+built.from,built.args)).rows[0].total);
  const args=[...built.args,built.offset];
  const result=await pool.query('SELECT r.id,r.customer_name,r.car_plate,r.car_model,r.sa_owner,r.branch_name,r.qt_no,r.so_no,r.job_status'+built.from+' ORDER BY r.id DESC LIMIT 20 OFFSET $'+args.length,args);
  res.json({rows:result.rows,total,page:Number(req.query.page||1),pageSize:20});
 }catch(error){res.status(error.status||500).json({error:error.status?error.message:'ค้นหาใบงานไม่สำเร็จ กรุณาลองใหม่'});}
});
module.exports=router;
