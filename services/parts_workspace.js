const {branchKey}=require('./line_channels');
const {completeStates}=require('../public/part_readiness');
const quoted=completeStates.map(s=>"'"+s.replace(/'/g,"''")+"'").join(',');
const ACTIVE_ORDER="COALESCE(p.order_status,'') !~* '(ยกเลิก|cancel)'";
const COMPLETE_ORDER="COALESCE(p.order_status,'') !~* '(ไม่ครบ|ยังมาไม่ครบ|back[[:space:]]*order)' AND ((COALESCE(p.qty_ordered,0)>0 AND COALESCE(p.qty_received,0)>=p.qty_ordered) OR btrim(COALESCE(p.order_status,'')) IN ("+quoted+"))";
const BRANCH="CASE WHEN j.branch_name ~* '(รังสิต|rangsit|คลองหลวง)' THEN 'rangsit' WHEN j.branch_name ~* '(นวมินทร์|navamin|nawamin|สำนักงานใหญ่)' THEN 'navamin' ELSE lower(j.branch_name) END";
const LINK_ID="COALESCE(NULLIF(p.job_id::text,''),NULLIF(to_jsonb(p)->>'report_id',''))";
const JOB_FIELDS='j.id,j.car_plate,j.arrived_date,j.contact_date,j.customer_name,j.sa_owner,j.car_model,j.vin_no,j.qt_no,j.so_no,j.job_status,j.department_routing,j.branch_name';
const ORDER_FIELDS='p.order_id,'+LINK_ID+' AS job_id,p.car_plate,p.vin_no,p.car_model,p.qt_no,p.so_no,p.epc_no,p.part_no,p.part_main_no,p.part_name,p.part_type,p.qty_ordered,p.qty_received,p.order_status,p.est_arrival_date,p.received_date,p.notes,p.branch_name,p.order_date';
async function loadWorkspace(pool,branch){
 const key=branch==='all'?'all':branchKey(branch);if(!key)throw Object.assign(Error('สาขาไม่ถูกต้อง'),{status:400});
 const jobs=(await pool.query("SELECT "+JOB_FIELDS+" FROM rizenicreport j WHERE ($1='all' OR "+BRANCH+"=$1) AND (j.department_routing='อะไหล่' OR j.job_status ~ 'สั่งอะไหล่|รอรถเข้าซ่อม|รออะไหล่' OR j.id::text IN(SELECT "+LINK_ID+" FROM rizenic_part_orders p)) ORDER BY j.id DESC",[key])).rows;
 const ids=jobs.map(j=>j.id);
 const orders=ids.length?(await pool.query('SELECT '+ORDER_FIELDS+' FROM rizenic_part_orders p WHERE '+LINK_ID+'=ANY($1::text[]) ORDER BY p.order_id DESC',[ids])).rows:[];
 return {jobs,orders};
}
module.exports={ACTIVE_ORDER,COMPLETE_ORDER,LINK_ID,loadWorkspace};
