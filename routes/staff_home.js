const router=require('express').Router(),pool=require('../config/db');
const {employeeFor}=require('../services/tracking_context'),{menus}=require('../services/staff_home');
router.get('/staff-home',async(req,res)=>{res.set('Cache-Control','no-store');try{const e=await employeeFor(pool,req);res.json({employee:{name:e.employee_name,role:e.employee_role,branch:e.branch_name},...menus(e)});}catch(e){res.status(e.status||500).json({error:e.status?e.message:'โหลดเมนูไม่สำเร็จ กรุณาลองใหม่'});}});
module.exports=router;
