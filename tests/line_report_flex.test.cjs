const test=require('node:test'),assert=require('node:assert/strict');
const {buildFlexMessages,pack,validateSummary}=require('../services/line_report_flex');
const {buildVehicleReport}=require('../services/sa_activity');
const summary={date:'2026-12-16',start:'2026-12-01',end:'2026-12-31',customers:[{label:'ติดต่อประจำวัน (Today)',count:5},{label:'ติดต่อรวมช่วงเวลาที่เลือก',count:96},{label:'ลูกค้าทั่วไป',count:91}],work:[{label:'รถเข้าจอด (ประจำวัน Today)',count:6},{label:'กำลังซ่อม',count:54},{label:'ส่งมอบ',count:874}],finance:[{label:'รอออกบิล (สะสมรวม)',count:64},{label:'สรุปออกบิลรวม (ตามช่วงเวลา)',count:72}]};
const base={id:1,sa_owner:'Top',branch_name:'Nawamin',car_plate:'TEST1',contact_date:'2026-12-16',insurance_checkin_at:'2026-12-12T04:00:00Z',job_status:'03.รอประกันอนุมัติ',customer_source:'Online',arrived_date:'2026-12-16',arrival_checkin_at:'2026-12-16T04:00:00Z'};
const texts=node=>{if(!node||typeof node!=='object')return [];return [...(node.type==='text'?[node.text]:[]),...Object.values(node).flatMap(value=>Array.isArray(value)?value.flatMap(texts):value&&typeof value==='object'?texts(value):[])];};
test('Two card sets retain overview numbers, SA daily/monthly values and approval ageing for either branch',()=>{
 for(const branch of ['Nawamin','Rangsit']){
  const report=buildVehicleReport([{...base,branch_name:branch}],'2026-12-16',branch),messages=buildFlexMessages(summary,report);
  assert.equal(messages.length,2);assert(messages.every(m=>m.type==='flex'));const first=messages[0].contents.contents;assert.equal(first.length,3);
  assert(texts(first[0]).includes('96'));assert(texts(first[1]).includes('874'));assert(texts(first[2]).includes('72'));
  const cards=messages[1].contents.contents;assert.equal(cards.length,2);assert(texts(cards[0]).includes('ภาพรวมทีม SA'));assert(texts(cards[1]).includes('Top'));assert(texts(cards[1]).includes('เกิน 3 วัน'));assert(texts(cards[1]).some(t=>t.includes('Online')));
  assert.equal(report.people[0].arrival.today,1);assert.equal(report.people[0].approval_waiting.over_three_days,1);
 }
});
test('Overview table and individual cards omit wholly empty SA while retaining pending-only staff',()=>{
 const report=buildVehicleReport([{...base,sa_owner:'Pending',contact_date:null,insurance_checkin_at:null,arrival_checkin_at:null,job_status:'02.รอเสนอประกัน'},{...base,id:2,car_plate:'EMPTY',sa_owner:'Empty',job_status:'12.ส่งมอบ',contact_date:null,insurance_checkin_at:null,arrival_checkin_at:null,arrived_date:null}],'2026-12-16','Nawamin');
 const output=buildFlexMessages(summary,report),all=texts(output);assert(all.includes('Pending'));assert(!all.includes('Empty'));assert(all.includes('รอเสนอ'));
});
test('More than 12 cards and Thai byte budgets split into bounded carousels without dropping cards',()=>{
 const cards=Array.from({length:27},(_,i)=>({type:'bubble',size:'mega',body:{type:'box',layout:'vertical',contents:[{type:'text',text:'ท'.repeat(3000)+i,wrap:true}]}}));
 const groups=pack(cards,'รายงาน');assert.equal(groups.flatMap(m=>m.contents.contents).length,27);
 for(const group of groups){assert(group.contents.contents.length<=12);assert(Buffer.byteLength(JSON.stringify(group.contents),'utf8')<=50000);for(const card of group.contents.contents)assert(Buffer.byteLength(JSON.stringify(card),'utf8')<=30000);}
 assert.throws(()=>pack([{type:'bubble',body:{type:'text',text:'ท'.repeat(11000)}}],'รายงาน'),/ยาวเกินไป/);
});
test('Invalid overview dates or counts fail before sending; many SA keep every name in card chunks',()=>{
 assert.throws(()=>validateSummary({...summary,start:'2026-02-30'}));assert.throws(()=>validateSummary({...summary,work:[{label:'Test',count:-1}]}));
 const jobs=Array.from({length:20},(_,i)=>({...base,id:i+1,car_plate:'TEST'+i,sa_owner:'SA '+i}));const report=buildVehicleReport(jobs,'2026-12-16','Nawamin');const messages=buildFlexMessages(summary,report),all=texts(messages);
 for(let i=0;i<20;i++)assert(all.includes('SA '+i));assert(messages.length<=5);assert(messages.slice(1).every(m=>m.contents.contents.length<=12));
});
module.exports={summary,texts};
test('Both branches render identical full SA bodies, with distinct overdue colors before pending details',()=>{
 const jobs=[{...base,arrival_checkin_at:null,insurance_checkin_at:null,arrived_date:'2026-12-10',target_finish_date:'2026-12-11',delivery_date:'2026-12-12',job_status:'08.นัดหมายแล้วรอเข้าซ่อม'}];
 const north=buildFlexMessages(summary,buildVehicleReport(jobs,'2026-12-16','Nawamin')),south=buildFlexMessages(summary,buildVehicleReport(jobs,'2026-12-16','Rangsit'));
 assert.deepEqual(north[1].contents.contents.map(c=>c.body),south[1].contents.contents.map(c=>c.body));
 const body=JSON.stringify(north[1].contents.contents[1].body);for(const color of ['#B45309','#B42318','#6941C6'])assert(body.includes(color));assert(body.indexOf('OVERDUE')<body.indexOf('งานค้าง ณ ปัจจุบัน'));assert(body.includes('นัดแล้วรอเข้า'));assert(body.includes('งานในมือ'));
});
test('Entirely zero sales staff do not appear in either overview or detail; monthly-only and pending-only staff remain',()=>{
 const blank={sa:'ฝ่ายขายเก่า',received:{today:0,month:0},insurance:{today:0,month:0},arrival:{today:0,month:0},delivery:{today:0,month:0},in_hand:0,pending:0,overdue:0,overdue_arrival:0,overdue_delivery:0,work_statuses:[],sources:[]};
 for(const branch of ['Nawamin','Rangsit']){
  const report={branch,date:'2026-12-16',month_start:'2026-12-01',people:[blank,{...blank,sa:'Monthly',received:{today:0,month:2}},{...blank,sa:'Pending',in_hand:1,work_statuses:[{code:7,label:'รอนัดซ่อม',count:1}]}]};
  const all=texts(buildFlexMessages(summary,report));assert(!all.includes('ฝ่ายขายเก่า'));assert(all.includes('Monthly'));assert(all.includes('Pending'));
  assert.equal(buildFlexMessages(summary,{...report,people:[blank]}).length,1);
 }
});
