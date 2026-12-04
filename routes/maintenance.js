const express=require('express'),crypto=require('crypto'),pool=require('../config/db');
const {purgeClosedChats}=require('../services/chat_retention');const router=express.Router();
function authorized(header){const secret=process.env.CRON_SECRET;if(!secret)return false;const expected=Buffer.from('Bearer '+secret),actual=Buffer.from(header||'');return actual.length===expected.length&&crypto.timingSafeEqual(actual,expected);}
router.get('/internal/cron/chat-retention',async(req,res)=>{
 res.set('Cache-Control','no-store');
 if(!authorized(req.get('Authorization')))return res.status(401).json({error:'Unauthorized'});
 if(process.env.VERCEL_ENV!=='production')return res.status(403).json({error:'ใช้ได้เฉพาะ Production'});
 try{let cases=0,messages=0,hasMore=false;for(let batch=0;batch<4;batch++){const result=await purgeClosedChats(pool);cases+=result.cases;messages+=result.messages;hasMore=result.hasMore;if(!hasMore)break;}
  res.json({success:true,purgedCases:cases,deletedMessages:messages,hasMore});
 }catch(error){if(['42703','42P01'].includes(error.code))return res.status(503).json({error:'กรุณารัน migrations/20261204_chat_retention.sql ก่อนเปิดการล้างข้อความอัตโนมัติ'});res.status(500).json({error:'ล้างข้อความไม่สำเร็จ ข้อมูลในชุดที่ไม่สำเร็จจะไม่ถูกเปลี่ยน'});}
});module.exports=router;
