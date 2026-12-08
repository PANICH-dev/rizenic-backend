const {test}=require('node:test');const assert=require('node:assert/strict');
const {buildVehicleReport}=require('../services/sa_activity');
const base={branch_name:'Nawamin',sa_owner:'Game',job_status:'03.รอประกันอนุมัติ',car_plate:'TEST',vin_no:'LRW3F7FS6PC123456'};
function run(jobs,branch='Rangsit'){return buildVehicleReport(jobs,'2026-12-04',branch);}
test('Approval age uses actual Thai event day, not recorded time; day three is within limit',()=>{
 const r=run([{...base,id:1,service_visit_no:'SV1',insurance_checkin_at:'2026-11-30T17:00:00Z',insurance_checkin_recorded_at:'2026-12-04T05:00:00Z'},{...base,id:2,service_visit_no:'SV2',insurance_checkin_at:'2026-11-30T05:00:00Z'}]);
 assert.deepEqual(r.people[0].approval_waiting,{within_three_days:1,over_three_days:1,missing_checkin:0});
 assert.match(r.message,/ภายใน 3 วัน: 1 คัน/);assert.match(r.message,/เกิน 3 วัน: 1 คัน/);
});
test('Missing submission stays unknown rather than being counted as within three days',()=>{for(const branch of ['Nawamin','Rangsit']){
 const r=run([{...base,id:1,service_visit_no:'SV1'}],branch);assert.equal(r.people[0].approval_waiting.missing_checkin,1);assert.equal(r.people[0].approval_waiting.within_three_days,0);assert.match(r.message,/ยังไม่ระบุวันที่นำเสนอประกัน: 1 คัน/);assert(!r.message.includes('ภายใน 3 วัน:'));
}});
test('Multiple Jobs in one visit wait for all submission confirmations and count once',()=>{
 const rows=[{...base,id:1,service_visit_no:'SV1',insurance_checkin_at:'2026-11-20T05:00:00Z'},{...base,id:2,service_visit_no:'SV1'}];
 assert.equal(run(rows).people[0].approval_waiting.missing_checkin,1);
 rows[1].insurance_checkin_at='2026-12-04T05:00:00Z';const p=run(rows).people[0];assert.equal(p.insurance.today,1);assert.equal(p.approval_waiting.within_three_days,1);assert.equal(p.work_statuses.find(s=>s.code===3).count,1);
});
test('Separate service rounds of the same car remain distinct and delivered work has no waiting age',()=>{
 const r=run([{...base,id:1,service_visit_no:'OLD',job_status:'13.วางบิลประกัน',delivery_checkin_at:'2026-12-02T05:00:00Z'},{...base,id:2,service_visit_no:'NEW',insurance_checkin_at:'2026-12-04T05:00:00Z'}]);const p=r.people[0];assert.equal(p.in_hand,1);assert.equal(p.delivery.month,1);assert.equal(p.approval_waiting.within_three_days,1);
});
