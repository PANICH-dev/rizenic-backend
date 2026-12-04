const {validDay,bangkokDay}=require('./sa_activity');
const {branchKey,isManager}=require('./line_channels');
const required=status=>/^0?3\s*\./.test(String(status||'').trim());
const fail=(message,status=400)=>Object.assign(Error(message),{status});
// Called within the status-write transaction; lock also serializes cancellation/check-in requests.
async function ensureInsuranceSubmission(client,id,status,submission,employee,now=new Date()){
 if(!required(status))return;
 const row=id?(await client.query('SELECT id,insurance_checkin_at,sa_owner,branch_name FROM rizenicreport WHERE id=$1 FOR UPDATE',[id])).rows[0]:null;
 if(id&&!row)throw fail('ไม่พบใบงาน',404);
 if(row?.insurance_checkin_at)return;
 if(!submission)throw fail('กรุณาเปิดฟอร์มใบงานและยืนยันเช็กอินนำเสนอประกันก่อนเปลี่ยนเป็นรอประกันอนุมัติ');
 if(!employee)throw fail('กรุณายืนยันตัวตนพนักงานก่อนเช็กอิน',401);
 if(!isManager(employee)&&(!branchKey(row?.branch_name)||branchKey(employee.branch_name)!==branchKey(row?.branch_name)))throw fail('เช็กอินได้เฉพาะสาขาที่รับผิดชอบ',403);
 if(!validDay(submission.date)||submission.date>bangkokDay(now))throw fail('เลือกวันที่นำเสนอประกันจริง และต้องไม่เกินวันนี้');
 if(!row?.sa_owner?.trim())throw fail('กรุณาเลือก SA หลักก่อนเช็กอิน');
 const date=submission.date===bangkokDay(now)?now.toISOString():submission.date+'T00:00:00+07:00';
 await client.query('UPDATE rizenicreport SET insurance_checkin_at=$1,insurance_checkin_sa=sa_owner,insurance_checkin_by=$2,insurance_checkin_recorded_at=CURRENT_TIMESTAMP WHERE id=$3 AND insurance_checkin_at IS NULL',[date,employee.employee_name,id]);
}
module.exports={required,ensureInsuranceSubmission};
