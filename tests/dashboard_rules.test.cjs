const test=require('node:test'),assert=require('node:assert/strict'),R=require('../public/dashboard_rules'),V=require('../public/vehicle_visits');
const job=(id,patch={})=>({id,branch_name:'Nawamin',car_plate:'TEST',service_visit_no:'SV1',arrived_date:'2026-11-01',job_status:'10.กำลังซ่อม',...patch});
test('Delivery uses check-in date in Bangkok and counts a service visit once across jobs',()=>{
 const jobs=[job(1,{delivery_checkin_at:'2026-11-30T18:00:00Z',delivery_date:'2026-11-05'}),job(2,{job_status:'13.วางบิลประกัน',delivery_date:'2026-11-06'})];
 assert.equal(R.events(jobs,'delivery','2026-11-01','2026-11-30').length,0);
 const december=R.events(jobs,'delivery','2026-12-01','2026-12-01');assert.equal(december.length,1);assert.equal(december[0].dashboard_event_date,'2026-12-01');
 assert.equal(R.events([job(3,{delivery_date:'2026-11-10'})],'delivery','2026-11-01','2026-11-30').length,0);
 assert.equal(R.events([job(4,{job_status:'18.ลูกค้ายกเลิก',delivery_checkin_at:'2026-11-10T01:00:00Z'})],'delivery','2026-11-01','2026-11-30').length,0);
});
test('Same registration in separate visits and branches remains separate',()=>{
 const jobs=[job(1,{job_status:'12.ส่งมอบ',delivery_date:'2026-11-10'}),job(2,{service_visit_no:'SV2',job_status:'12.ส่งมอบ',delivery_date:'2026-11-20'}),job(3,{branch_name:'Rangsit',job_status:'12.ส่งมอบ',delivery_date:'2026-11-10'})];assert.equal(R.events(jobs,'delivery','2026-11-01','2026-11-30').length,3);
});
test('Parked list respects exact negative flag and excludes delivered/cancelled visit siblings',()=>{
 assert.equal(R.parkedRows([job(1,{is_parked:'ไม่จอดซ่อม'})]).length,0);assert.equal(R.parkedRows([job(1,{is_parked:'จอด'})]).length,1);
 assert.equal(R.parkedRows([job(1,{is_parked:'จอดซ่อม'}),job(2,{delivery_checkin_at:'2026-11-02T00:00:00Z'})]).length,0);
 assert.equal(R.parkedRows([job(1,{is_parked:'จอดซ่อม',job_status:'18.ลูกค้ายกเลิก'})]).length,0);
 assert.equal(R.parkedDays(job(1,{arrival_checkin_at:'2026-11-05T03:00:00Z'}),'2026-11-07'),2);assert.equal(R.parkedDays(job(1,{arrived_date:'2026-12-01'}),'2026-11-07'),null);
});
test('Station rows include parked repair types and pause, never let secondary work override the main station',()=>{
 assert.equal(R.station(job(1,{station_qc:true,station_mag:true,station_film:true})),'QC');assert.equal(R.station(job(1,{job_status:'21.พักซ่อม',station_ready:true})),'พักซ่อม');assert.equal(R.done({job_status:'21.พักซ่อม'}),false);
 const rows=R.stationRows([job(1,{job_status:'21.พักซ่อม'}),job(2,{service_visit_no:'SV2',job_status:'11.รถซ่อมเสร็จรอส่งมอบ'}),job(3,{service_visit_no:'SV3',job_status:'20.จอดซ่อม TC'})]);assert.equal(rows.length,3);
 assert.equal(R.stationRows([job(1),job(2,{job_status:'12.ส่งมอบ'})]).length,0);
});
test('Part readiness never mistakes partial for complete, supports quantities and normalized Back Order',()=>{
 assert.equal(R.partState({order_status:'อะไหล่ยังมาไม่ครบ',qty_ordered:5,qty_received:2}),'รออะไหล่');assert.equal(R.partState({order_status:'back order'}),'Back Order');assert.equal(R.partState({order_status:'รออะไหล่',qty_ordered:5,qty_received:5}),'ครบแล้ว');assert.equal(R.partsStatus({items:[]}),'ยังไม่มีรายการสั่ง');
});
test('Parts stay in their service visit; ambiguous legacy registration cannot leak to another visit',()=>{
 const jobs=[job(1,{job_status:'06.สั่งอะไหล่'}),job(2,{service_visit_no:'SV2',job_status:'06.สั่งอะไหล่'})];
 const orders=[{order_id:1,job_id:1,order_status:'รออะไหล่'},{order_id:2,car_plate:'TEST',order_status:'รออะไหล่'},{order_id:3,job_id:2,order_status:'ยกเลิก'}];
 const groups=R.partsGroups(jobs,orders);assert.equal(groups.length,2);assert.deepEqual(groups.map(g=>g.items.map(p=>p.order_id)),[[1],[]]);
});
test('Delivered sibling removes an old ordering job from active parts tracking',()=>{
 assert.equal(R.partsGroups([job(1,{job_status:'06.สั่งอะไหล่'}),job(2,{job_status:'12.ส่งมอบ'})],[{job_id:1,order_status:'รออะไหล่'}]).length,0);
});
test('Quota honors zero, branch aliases and fallback per field; financial zero is not overwritten',()=>{
 const rows=[{branch_name:'Navamin',quota_type:'default',quota_main_parts:20,quota_sub_parts:10},{branch_name:'Nawamin',quota_type:'special',quota_date:'2026-11-05',quota_main_parts:0,quota_sub_parts:null}];
 assert.equal(R.quota(rows,'นวมินทร์','2026-11-05','quota_main_parts'),0);assert.equal(R.quota(rows,'Nawamin','2026-11-05','quota_sub_parts'),10);assert.equal(R.quota(rows,'Rangsit','2026-11-05','quota_sub_parts'),0);assert.equal(R.money({cost_labor:0,labor_total:500},'cost_labor','labor_total'),0);
});
test('Dashboard event totals match SA report for the same service visits',()=>{
 const {buildVehicleReport}=require('../services/sa_activity');
 const jobs=[job(1,{sa_owner:'A',delivery_checkin_at:'2026-11-20T01:00:00Z',delivery_date:'2026-11-10'}),job(2,{sa_owner:'A',job_status:'13.วางบิลประกัน',delivery_date:'2026-11-10'})];
 // Read the exported aggregation API instead of duplicating its event logic.
 const report=buildVehicleReport(jobs,'2026-11-20','Nawamin');assert.equal(report.people.reduce((n,p)=>n+p.delivery.today,0),R.events(jobs,'delivery','2026-11-20','2026-11-20').length);
});

