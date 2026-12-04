const {recordedColumn}=require('./checkin_metadata');
const {validDay,bangkokDay}=require('./sa_activity');
const Visits=require('../public/vehicle_visits');
const {branchKey,isManager}=require('./line_channels');
const fail=(message,status=400)=>Object.assign(Error(message),{status});
const DELIVERY_CODES=new Set([12,13,14,15,16,17,19]);
async function reconcileDelivery(pool,employee,id,body={},now=new Date()){
 if(!/^[1-9]\d*$/.test(String(id)))throw fail('เลขใบงานไม่ถูกต้อง');
 const arrivalRecorded=await recordedColumn(pool,'arrival_checkin'),deliveryRecorded=await recordedColumn(pool,'delivery_checkin');
 const c=await pool.connect();try{
  await c.query('BEGIN');
  const row=(await c.query('SELECT id,branch_name,job_status,sa_owner,arrival_checkin_at,arrival_checkin_sa,arrival_checkin_by,delivery_checkin_at,delivery_checkin_sa,delivery_checkin_by FROM public.rizenicreport WHERE id=$1 FOR UPDATE',[id])).rows[0];
  if(!row)throw fail('ไม่พบใบงาน',404);
  const branch=branchKey(row.branch_name);if(!isManager(employee)&&(!branch||branch!==branchKey(employee.branch_name)))throw fail('ใช้งานได้เฉพาะสาขาที่รับผิดชอบ',403);
  if(!DELIVERY_CODES.has(Visits.code(row)))throw fail('กรุณาบันทึกสถานะส่งมอบหรือวางบิลก่อนยืนยันเช็กอิน',409);
  if(!String(row.sa_owner||'').trim())throw fail('กรุณาบันทึก SA ผู้รับผิดชอบก่อน',409);
  const today=bangkokDay(now),dates={};
  for(const kind of ['arrival','delivery']){
   if(row[kind+'_checkin_at'])dates[kind]=Visits.eventDay(row[kind+'_checkin_at']);
   else{const day=body[kind+'_date'];if(!validDay(day)||day>today)throw fail('กรุณาเลือกวันที่'+(kind==='arrival'?'รถเข้าจอด':'ส่งมอบ')+'จริง และต้องไม่เกินวันนี้');dates[kind]=day;}
  }
  if(dates.arrival>dates.delivery)throw fail('วันที่รถเข้าจอดต้องไม่หลังวันที่ส่งมอบ');
  if(row.arrival_checkin_at&&row.delivery_checkin_at){await c.query('COMMIT');return{success:true,already_checked_in:true,data:row};}
  if(!arrivalRecorded||!deliveryRecorded)throw fail('กรุณารัน SQL 20261204_checkin_recorded_at.sql ก่อนเติมเช็กอินย้อนหลัง',503);
  const time=day=>day===today?now.toISOString():day+'T00:00:00+07:00';
  const saved=(await c.query(`UPDATE public.rizenicreport SET
   arrival_checkin_recorded_at=CASE WHEN arrival_checkin_at IS NULL THEN CURRENT_TIMESTAMP ELSE arrival_checkin_recorded_at END,
   delivery_checkin_recorded_at=CASE WHEN delivery_checkin_at IS NULL THEN CURRENT_TIMESTAMP ELSE delivery_checkin_recorded_at END,
   arrival_checkin_sa=CASE WHEN arrival_checkin_at IS NULL THEN sa_owner ELSE arrival_checkin_sa END,
   arrival_checkin_by=CASE WHEN arrival_checkin_at IS NULL THEN $4 ELSE arrival_checkin_by END,
   arrival_checkin_at=COALESCE(arrival_checkin_at,$2::timestamptz),
   delivery_checkin_sa=CASE WHEN delivery_checkin_at IS NULL THEN sa_owner ELSE delivery_checkin_sa END,
   delivery_checkin_by=CASE WHEN delivery_checkin_at IS NULL THEN $4 ELSE delivery_checkin_by END,
   delivery_checkin_at=COALESCE(delivery_checkin_at,$3::timestamptz)
   WHERE id=$1 RETURNING id,arrival_checkin_recorded_at,delivery_checkin_recorded_at,arrival_checkin_at,arrival_checkin_sa,arrival_checkin_by,delivery_checkin_at,delivery_checkin_sa,delivery_checkin_by`,[id,time(dates.arrival),time(dates.delivery),employee.employee_name])).rows[0];
  await c.query('COMMIT');return{success:true,already_checked_in:false,data:saved};
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
module.exports={reconcileDelivery,DELIVERY_CODES};
