const {branchKey}=require('./line_channels');
const {completeStates}=require('../public/part_readiness');
const quoted=completeStates.map(s=>"'"+s.replace(/'/g,"''")+"'").join(',');
const ACTIVE_ORDER="COALESCE(p.order_status,'') !~* '(ยกเลิก|cancel)'";
const COMPLETE_ORDER="COALESCE(p.order_status,'') !~* '(ไม่ครบ|ยังมาไม่ครบ|back[[:space:]]*order)' AND ((COALESCE(p.qty_ordered,0)>0 AND COALESCE(p.qty_received,0)>=p.qty_ordered) OR btrim(COALESCE(p.order_status,'')) IN ("+quoted+"))";
const BRANCH="CASE WHEN j.branch_name ~* '(รังสิต|rangsit|คลองหลวง)' THEN 'rangsit' WHEN j.branch_name ~* '(นวมินทร์|navamin|nawamin|สำนักงานใหญ่)' THEN 'navamin' ELSE lower(j.branch_name) END";
const LINK_ID="COALESCE(NULLIF(p.job_id::text,''),NULLIF(to_jsonb(p)->>'report_id',''))";
const JOB_FIELDS='j.id,j.car_plate,j.arrived_date,j.contact_date,j.customer_name,j.sa_owner,j.car_model,j.vin_no,j.qt_no,j.so_no,j.job_status,j.department_routing,j.branch_name';
const ORDER_FIELDS='p.order_id,'+LINK_ID+' AS job_id,p.car_plate,p.vin_no,p.car_model,p.qt_no,p.so_no,p.epc_no,p.part_no,p.part_main_no,p.part_name,p.part_type,p.qty_ordered,p.qty_received,p.order_status,p.est_arrival_date,p.received_date,p.notes,p.branch_name,p.order_date';

function branchValue(branch){const key=branch==='all'?'all':branchKey(branch);if(!key)throw Object.assign(Error('สาขาไม่ถูกต้อง'),{status:400});return key;}
function orderIds(values){if(!Array.isArray(values)||values.length>100||values.some(id=>!/^\d+$/.test(String(id))||Number(id)<1))throw Object.assign(Error('รหัสใบงานไม่ถูกต้อง'),{status:400});return [...new Set(values.map(String))];}
async function loadOrders(pool,branch,values){
 const key=branchValue(branch),ids=orderIds(values);if(!ids.length)return [];
 return (await pool.query('SELECT '+ORDER_FIELDS+' FROM rizenic_part_orders p JOIN rizenicreport j ON j.id::text='+LINK_ID+" WHERE ($1='all' OR "+BRANCH+'=$1) AND j.id::text=ANY($2::text[]) ORDER BY p.order_id DESC',[key,ids])).rows;
}
async function loadWorkspace(pool,branch){
 const key=branchValue(branch);
 const jobs=(await pool.query('WITH totals AS(SELECT '+LINK_ID+" AS job_id,COUNT(*)::int AS parts_order_count,string_agg(concat_ws(' ',p.part_no,p.part_name,p.epc_no,p.order_status),' ') AS parts_search FROM rizenic_part_orders p GROUP BY "+LINK_ID+') SELECT '+JOB_FIELDS+",COALESCE(t.parts_order_count,0) AS parts_order_count,COALESCE(t.parts_search,'') AS parts_search FROM rizenicreport j LEFT JOIN totals t ON t.job_id=j.id::text WHERE ($1='all' OR "+BRANCH+"=$1) AND (j.department_routing='อะไหล่' OR j.job_status ~ 'สั่งอะไหล่|รอรถเข้าซ่อม|รออะไหล่' OR t.job_id IS NOT NULL) ORDER BY j.id DESC",[key])).rows;
 const ids=jobs.slice(0,50).map(j=>j.id),orders=await loadOrders(pool,key,ids);
 return {jobs,orders,loaded_job_ids:ids};
}
module.exports={ACTIVE_ORDER,COMPLETE_ORDER,LINK_ID,loadWorkspace,loadOrders,orderIds};
