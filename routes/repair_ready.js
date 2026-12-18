const router=require('express').Router(),pool=require('../config/db'),service=require('../services/repair_ready');
const {employeeFor}=require('../services/tracking_context');
router.use((req,res,next)=>{
 const match=req.path.match(/^\/report\/([1-9]\d*)(?:\/(?:station|fast-date))?$/);
 if(req.method!=='PUT'||!match||req.body?._ready_notice!==true)return next();
 const original=res.json.bind(res);res.json=body=>{
  if(res.statusCode>=400||!body?.success)return original(body);
  res.json=original;
  service.record(pool,match[1],req.get('Authorization')).then(meta=>original({...body,ready_notice:meta})).catch(()=>original({...body,ready_notice:{available:false,job_id:match[1],error:'บันทึกสำเร็จ แต่ประวัติแจ้ง SA ยังไม่พร้อม กรุณาตรวจ SQL ตั้งค่าระบบ'}}));
  return res;
 };next();
});
const error=(res,e)=>{const migration=['42P01','42703'].includes(e.code);return res.status(migration?503:e.status||500).json({error:migration?'กรุณารัน SQL 20261218_repair_ready_notifications.sql รวมคอลัมน์ message_payload และ first_attempt_at':e.status?e.message:'โหลดข้อมูลแจ้ง SA ไม่สำเร็จ กรุณาลองใหม่'});};
router.get('/report/:id/ready-notice',async(req,res)=>{res.set('Cache-Control','no-store');try{res.json(await service.preview(pool,await employeeFor(pool,req),req.params.id));}catch(e){error(res,e);}});
router.post('/report/:id/ready-notice',async(req,res)=>{res.set('Cache-Control','no-store');try{res.json(await service.send(pool,await employeeFor(pool,req),req.params.id,req.body.cycle));}catch(e){error(res,e);}});
module.exports=router;
