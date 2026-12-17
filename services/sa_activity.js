const Dates=require('../public/date_format');
const Parts=require('../public/part_readiness');
const {ACTIVE_ORDER,COMPLETE_ORDER,LINK_ID}=require('./parts_workspace');
const Visits=require('../public/vehicle_visits');
// First outstanding workflow step wins for multiple Jobs in the same SA's vehicle visit.
const WORK_STATES=[
 [1,'ติดต่อสอบถาม'],[2,'รอเสนอ'],[3,'รอประกันอนุมัติ'],[4,'รอลูกค้าอนุมัติ'],
 [5,'อนุมัติแล้ว'],[6,'สั่งอะไหล่'],[7,'รอนัดซ่อม'],[8,'นัดแล้วรอเข้า'],[9,'จอดรอซ่อม'],
 [23,'รื้อตรวจ'],[10,'กำลังซ่อม'],[20,'ซ่อม TC'],[21,'พักซ่อม'],[11,'รอส่งมอบ']
];
const workOrder=code=>WORK_STATES.findIndex(([n])=>n===code);
const METRICS=['received','insurance','arrival','completed','delivery'];
const DELIVERED=new Set(['12.ส่งมอบ','12.ส่งมอบแล้ว','13.วางบิลประกัน','14.ชำระเงินสด','15.วางบิล Tesla','16.วางบิล EV ME','17.รอออกบิล','19.ออกบิลแล้ว']);
const ARRIVED=new Set(['09.จอดรอเข้าซ่อม','10.กำลังซ่อม','11.รถซ่อมเสร็จรอส่งมอบ',...DELIVERED]);
function validDay(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const d=new Date(value+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;}
function bangkokDay(now=new Date()){return new Date(now.getTime()+7*3600000).toISOString().slice(0,10);}
function dateOnly(value){if(!value)return null;const day=value instanceof Date?value.toISOString().slice(0,10):String(value).slice(0,10);return validDay(day)?day:null;}
function eventDay(value){if(!value)return null;const d=new Date(value);return Number.isFinite(d.getTime())?bangkokDay(d):null;}
const normalize=value=>String(value||'').toUpperCase().replace(/[^\p{L}\p{N}]/gu,'');
const owner=job=>String(job?.sa_owner||'').trim()||'ไม่ระบุ SA';
const waiting=job=>/^0?2\s*\./.test(String(job.job_status||'').trim())||String(job.job_status||'').trim()==='รอเสนอประกัน';
const cancelled=job=>/^18\s*\./.test(String(job.job_status||'').trim());
const groupVehicleVisits=Visits.group;
function personHasData(p){return (p.overdue_arrival||0)>0||(p.overdue_delivery||0)>0||(p.in_hand||0)>0||p.insurance.today>0||['received','arrival','delivery'].some(k=>p[k].today>0||p[k].month>0)||p.overdue>0;}
function buildVehicleReport(jobs,date,branch){
 if(branch==='Navamin')branch='Nawamin';
 const monthStart=date.slice(0,7)+'-01',people=new Map(),pending=[];
 const person=name=>{name=String(name||'').trim()||'ไม่ระบุ SA';if(!people.has(name))people.set(name,{sa:name,...Object.fromEntries(METRICS.map(key=>[key,{today:0,month:0}])),pending:0,in_hand:0,on_time:0,late:0,unknown_target:0,overdue:0,overdue_arrival:0,overdue_delivery:0,work_statuses:[],approval_waiting:{within_three_days:0,over_three_days:0,missing_checkin:0},parts_waiting:{waiting:0,complete:0,no_order:0},sources:[]});return people.get(name);};
 function add(name,kind,day){if(!day||day<monthStart||day>date)return null;const p=person(name);p[kind].month++;if(day===date)p[kind].today++;return p;}
 // Credit the first contact once per service visit; later Jobs do not create another customer receipt.
 for(const visit of groupVehicleVisits(jobs)){
  const contacts=visit.filter(j=>dateOnly(j.contact_date)).sort((a,b)=>dateOnly(a.contact_date).localeCompare(dateOnly(b.contact_date))||Number(a.id)-Number(b.id));
  const first=contacts[0];if(!first)continue;
  const p=add(owner(first),'received',dateOnly(first.contact_date));if(!p)continue;
  const sourceJob=String(first.customer_source||'').trim()?first:contacts.find(j=>dateOnly(j.contact_date)<=date&&String(j.customer_source||'').trim());
  const name=String(sourceJob?.customer_source||'').trim()||'ไม่ระบุ';
  let source=p.sources.find(x=>x.name===name);if(!source){source={name,today:0,month:0};p.sources.push(source);}
  source.month++;if(dateOnly(first.contact_date)===date)source.today++;
 }
 const active=jobs.filter(job=>!cancelled(job));
 for(const job of jobs){
  const finish=dateOnly(job.repair_finish_date),target=dateOnly(job.target_finish_date),completed=add(owner(job),'completed',finish);
  if(completed){if(!target)completed.unknown_target++;else if(finish<=target)completed.on_time++;else completed.late++;}

 }
 for(const group of groupVehicleVisits(active)){
  for(const sa of new Set(Visits.overdueCandidates(group,'arrival',date).map(owner)))person(sa).overdue_arrival++;
  for(const sa of new Set(Visits.overdueCandidates(group,'delivery',date).map(owner)))person(sa).overdue_delivery++;
  const live=group.filter(j=>!Visits.terminal(j));
  if(!live.some(Visits.delivered)){
   const outstanding=live.filter(Visits.active);
   for(const sa of new Set(outstanding.map(owner))){
    const p=person(sa);p.in_hand++;
    const first=outstanding.filter(j=>owner(j)===sa).sort((a,b)=>workOrder(Visits.code(a))-workOrder(Visits.code(b))||Number(a.id)-Number(b.id))[0];
    const code=Visits.code(first),label=WORK_STATES.find(([n])=>n===code)[1];
    let state=p.work_statuses.find(s=>s.code===code);if(!state){state={code,label,count:0};p.work_statuses.push(state);}state.count++;
    if(code===6)p.parts_waiting[Parts.visit(live)]++;
    if(code===3){
     const submitted=live.map(j=>eventDay(j.insurance_checkin_at));
     const start=submitted.every(Boolean)?submitted.sort().at(-1):null;
     const age=start?Math.floor((Date.parse(date+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/86400000):null;
     const bucket=age===null||age<0?'missing_checkin':age>3?'over_three_days':'within_three_days';
     p.approval_waiting[bucket]++;
    }
   }
   const overdue=live.filter(j=>{const target=dateOnly(j.target_finish_date),finish=dateOnly(j.repair_finish_date);return target&&target<date&&(!finish||finish>date);});
   for(const sa of new Set(overdue.map(owner)))person(sa).overdue++;
  }

  const confirmed=group.filter(job=>!!eventDay(job.insurance_checkin_at));
  if(confirmed.length===group.length){
   const latest=[...confirmed].sort((a,b)=>new Date(b.insurance_checkin_recorded_at||b.insurance_checkin_at)-new Date(a.insurance_checkin_recorded_at||a.insurance_checkin_at)||Number(b.id)-Number(a.id))[0];
   const completionDay=confirmed.map(job=>eventDay(job.insurance_checkin_at)).sort().at(-1);
   add(latest.insurance_checkin_sa||owner(latest),'insurance',completionDay);
  }else{
   const awaiting=group.filter(waiting);
   if(awaiting.length){
    const representative=[...awaiting].sort((a,b)=>Number(a.id)-Number(b.id))[0],sa=owner(representative);person(sa).pending++;
    pending.push({sa,plate:representative.car_plate||'',vin:representative.vin_no||'',service_visit_no:representative.service_visit_no||'',claims:[...new Set(group.flatMap(j=>String(j.claim_no||'').split(',').map(x=>x.trim()).filter(Boolean)))].join(', '),job_ids:group.map(j=>j.id),total_jobs:group.length,confirmed_jobs:confirmed.length});
   }
  }
  const event=(kind)=>{
   const checkin=kind==='arrival'?'arrival_checkin_at':'delivery_checkin_at',field=kind==='arrival'?'arrived_date':'delivery_date';
   const qualified=group.filter(j=>!Visits.terminal(j)&&(kind==='arrival'?Visits.arrived(j):Visits.delivered(j)));
   const checked=qualified.filter(j=>eventDay(j[checkin])).sort((a,b)=>eventDay(a[checkin]).localeCompare(eventDay(b[checkin]))||Number(a.id)-Number(b.id));
   const dated=qualified.filter(j=>dateOnly(j[field])).sort((a,b)=>dateOnly(a[field]).localeCompare(dateOnly(b[field]))||Number(a.id)-Number(b.id));
   const chosen=checked[0]||dated[0];if(chosen)add(owner(chosen),kind,checked.length?eventDay(chosen[checkin]):dateOnly(chosen[field]));
  };
  event('arrival');event('delivery');
 }
 const report={date,month_start:monthStart,branch,people:[...people.values()].filter(personHasData).sort((a,b)=>a.sa.localeCompare(b.sa,'th')),pending};
 return {...report,message:formatSAReport(report)};
}
function formatSAReport(report){
 return report.branch==='Nawamin'?formatNawaminReport(report):formatRangsitReport(report);
}
function visibleReportPeople(report){return report.branch==='Nawamin'?report.people.filter(p=>p.work_statuses?.some(state=>[3,6].includes(state.code)&&state.count>0)||p.pending>0||p.insurance.today>0||['received','arrival','delivery'].some(key=>p[key].today>0||p[key].month>0)):report.people.filter(personHasData);}
function approvalWaitLines(p){
 const counts=p.approval_waiting||{};
 return [['within_three_days','ภายใน 3 วัน'],['over_three_days','รออนุมัติเกิน 3 วัน'],['missing_checkin','ยังไม่ระบุวันที่นำเสนอประกัน']]
  .filter(([key])=>counts[key]>0).map(([key,label])=>'  '+label+': '+counts[key]+' คัน');
}
function partsWaitLines(p){return [['waiting','รออะไหล่'],['complete','อะไหล่ครบแล้ว'],['no_order','ยังไม่มีรายการสั่ง']].filter(([key])=>p.parts_waiting?.[key]>0).map(([key,label])=>'  '+label+': '+p.parts_waiting[key]+' คัน');}
function formatNawaminReport(report){
 const instant=new Date(report.date+'T00:00:00+07:00');
 const thaiDate=Dates.date(report.date);
 const month=new Intl.DateTimeFormat('th-TH',{month:'short',timeZone:'Asia/Bangkok'}).format(instant);
 const lines=['📊 ผลงาน SA — นวมินทร์','ประจำวันที่ '+thaiDate,'เดือนนี้: '+Dates.date(report.month_start)+'–'+Dates.date(report.date),'รอเสนอ = ค้างทั้งหมด • หน่วย: คัน',''];
 const period=(label,v)=>label+': วันนี้ '+v.today+' | เดือนนี้ '+v.month+' คัน';
 const visible=report.people.filter(p=>p.work_statuses?.some(state=>[3,6].includes(state.code)&&state.count>0)||p.pending>0||p.insurance.today>0||['received','arrival','delivery'].some(key=>p[key].today>0||p[key].month>0));
 if(!visible.length)lines.push('ไม่มีผลงานหรือรายการค้าง');
 for(const p of visible){
  lines.push('👤 '+p.sa);
  if(p.pending)lines.push('รอเสนอประกัน: '+p.pending+' คัน');
  if(p.insurance.today)lines.push('นำเสนอประกันวันนี้: '+p.insurance.today+' คัน');
  const approval=p.work_statuses?.find(state=>state.code===3);
  if(approval?.count)lines.push('รอประกันอนุมัติ: '+approval.count+' คัน',...approvalWaitLines(p));
  const parts=p.work_statuses?.find(state=>state.code===6);if(parts?.count)lines.push('สั่งอะไหล่: '+parts.count+' คัน',...partsWaitLines(p));
  if(['received','arrival','delivery'].some(key=>p[key].today>0||p[key].month>0))lines.push('');
  if(p.received.today||p.received.month){
   lines.push(period('รับลูกค้า',p.received));
   const sources=[...p.sources].filter(s=>s.month>0).sort((a,b)=>(a.name==='ไม่ระบุ')-(b.name==='ไม่ระบุ')||a.name.localeCompare(b.name,'th'));
   if(sources.length)lines.push('  ที่มาเดือนนี้: '+sources.map(s=>(s.name==='ไม่ระบุ'?'ไม่ระบุ':s.name)+' '+s.month).join(' • '));
  }
  if(p.arrival.today||p.arrival.month)lines.push(period('รถเข้าจอด',p.arrival));
  if(p.delivery.today||p.delivery.month)lines.push(period('ส่งมอบรถ',p.delivery));
  lines.push('');
 }
 return lines.join('\n').trim();
}
function formatRangsitReport(report){
 const instant=new Date(report.date+'T00:00:00+07:00');
 const thaiDate=Dates.date(report.date);
 const month=new Intl.DateTimeFormat('th-TH',{month:'short',timeZone:'Asia/Bangkok'}).format(instant);
 const lines=['📊 ผลงาน SA — '+(report.branch==='Nawamin'?'นวมินทร์':'รังสิต'),'ประจำวันที่ '+thaiDate,'เดือนนี้: '+Dates.date(report.month_start)+'–'+Dates.date(report.date),'งานค้าง = ยอดปัจจุบัน • หน่วย: คัน',''];
 const period=(label,value)=>label+': วันนี้ '+value.today+' | เดือนนี้ '+value.month+' คัน';
 // Bound list rows for a narrow LINE bubble; keep each label/count pair together.
 const listRows=items=>{
  let row='';
  for(const item of items){const next=row?row+' • '+item:item;if(row&&Array.from('  '+next).length>28){lines.push('  '+row);row=item;}else row=next;}
  if(row)lines.push('  '+row);
 };
 const visible=report.people.filter(personHasData);if(!visible.length)lines.push('ไม่มีผลงานหรือรายการค้าง');
 for(const p of visible){
  lines.push('━━━━━━━━━━━━','👤 '+p.sa);
  if(p.in_hand)lines.push('งานในมือ: '+p.in_hand+' คัน');

  if(p.insurance.today)lines.push('นำเสนอประกันวันนี้: '+p.insurance.today+' คัน');
  if(p.received.today||p.received.month||p.arrival.today||p.arrival.month||p.delivery.today||p.delivery.month)lines.push('');
  if(p.received.today||p.received.month){
   lines.push(period('รับลูกค้า',p.received));
   const sources=[...p.sources].sort((a,b)=>(a.name==='ไม่ระบุ')-(b.name==='ไม่ระบุ')||a.name.localeCompare(b.name,'th'));
   const sourceLine=(label,key)=>{const items=sources.filter(s=>s[key]>0).map(s=>(s.name==='ไม่ระบุ'?'ไม่ระบุ':s.name)+' '+s[key]);if(items.length){lines.push('  '+label+':');listRows(items);}};
   sourceLine('ที่มาวันนี้','today');sourceLine('ที่มาเดือนนี้','month');
  }
  if(p.arrival.today||p.arrival.month)lines.push(period('รถเข้าจอด',p.arrival));
  if(p.delivery.today||p.delivery.month)lines.push(period('ส่งมอบรถ',p.delivery));
  const states=[...(p.work_statuses||[])].filter(s=>s.count>0).sort((a,b)=>workOrder(a.code)-workOrder(b.code));
  if(states.length){
   lines.push('','📋 งานค้างตามสถานะ:');
   let items=[];for(const state of states){
    if([3,6].includes(state.code)){listRows(items);items=[];lines.push('  '+state.label+' '+state.count,...(state.code===3?approvalWaitLines(p):partsWaitLines(p)));}
    else items.push(state.label+' '+state.count);
   }listRows(items);
  }
  const late=[['เข้า',p.overdue_arrival],['เสร็จ',p.overdue],['ส่ง',p.overdue_delivery]].filter(([,count])=>count>0).map(([label,count])=>label+' '+count);
  lines.push('');
  if(late.length)lines.push('⚠️ เลยกำหนด: '+late.join(' • ')+' คัน');else lines.push('✅ ไร้โอเวอร์ดิว');
  lines.push('');
 }
 return lines.join('\n').trim();
}
// Narrow server-side projection: no photos, checklist JSON or customer contact details.
const REPORT_SQL=`WITH jobs AS (
 SELECT id,sa_owner,car_plate,vin_no,service_visit_no,claim_no,customer_source,contact_date::date::text AS contact_date,arrived_date::date::text AS arrived_date,insurance_checkin_at,insurance_checkin_recorded_at,insurance_checkin_sa,repair_finish_date::date::text AS repair_finish_date,target_finish_date::date::text AS target_finish_date,delivery_date::date::text AS delivery_date,job_status,is_parked,arrival_checkin_at,delivery_checkin_at,branch_name
 FROM rizenicreport WHERE CASE WHEN branch_name ~* '(รังสิต|rangsit|คลองหลวง)' THEN 'Rangsit' WHEN branch_name ~* '(นวมินทร์|navamin|nawamin)' THEN 'Nawamin' ELSE branch_name END=$2
), order_totals AS (
 SELECT ${LINK_ID} AS job_id,COUNT(*) FILTER(WHERE ${ACTIVE_ORDER})::int AS parts_order_count,
 COUNT(*) FILTER(WHERE ${ACTIVE_ORDER} AND NOT (${COMPLETE_ORDER}))::int AS parts_pending_count
 FROM rizenic_part_orders p JOIN jobs j ON j.id::text=${LINK_ID} GROUP BY ${LINK_ID}
) SELECT jobs.*,COALESCE(o.parts_order_count,0) AS parts_order_count,COALESCE(o.parts_pending_count,0) AS parts_pending_count
 FROM jobs LEFT JOIN order_totals o ON o.job_id=jobs.id::text WHERE $1::date IS NOT NULL`;
async function getSAReport(pool,date,branch){if(branch==='Navamin')branch='Nawamin';const result=await pool.query(REPORT_SQL,[date,branch]);return buildVehicleReport(result.rows,date,branch);}
module.exports={visibleReportPeople,validDay,bangkokDay,buildVehicleReport,groupVehicleVisits,formatSAReport,getSAReport,REPORT_SQL,DELIVERED,ARRIVED};
