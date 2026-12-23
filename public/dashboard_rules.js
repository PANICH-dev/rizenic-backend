(function(root,factory){const server=typeof module==='object'&&module.exports;const rules=factory(server?require('./vehicle_visits'):root.VehicleVisits,server?require('./part_readiness'):root.PartReadiness);if(server)module.exports=rules;else root.DashboardRules=rules;})(typeof globalThis!=='undefined'?globalThis:this,function(V,P){
 const text=v=>String(v??'').trim(),day=V.day;
 const today=()=>V.eventDay(new Date());
 const range=(value,start,end)=>{const date=day(value);return !!date&&(!start||date>=start)&&(!end||date<=end);};
 const live=j=>!V.terminal(j);
 function unique(jobs,predicate=()=>true){return V.group(jobs).flatMap(group=>{const matches=group.filter(predicate).sort((a,b)=>Number(a.id||0)-Number(b.id||0));return matches.length?[matches[0]]:[];});}
 function contacts(jobs,start,end){return V.group(jobs).flatMap(group=>{const first=group.filter(j=>V.code(j)!==18&&day(j.contact_date)).sort((a,b)=>day(a.contact_date).localeCompare(day(b.contact_date))||Number(a.id)-Number(b.id))[0];return first&&range(first.contact_date,start,end)?[first]:[];});}
 function statusRows(jobs){return V.group(jobs).map(group=>{const delivered=group.filter(j=>live(j)&&V.delivered(j));if(delivered.length)return delivered.sort((a,b)=>V.code(b)-V.code(a)||Number(a.id)-Number(b.id))[0];const active=group.filter(V.active),steps=[1,2,3,4,5,6,7,8,9,23,10,20,21,11];const order=j=>{const index=steps.indexOf(V.code(j));return index<0?99:index;};return (active.length?active:group).slice().sort((a,b)=>order(a)-order(b)||Number(a.id)-Number(b.id))[0];});}
 function events(jobs,kind,start,end){
  const checkin=kind==='arrival'?'arrival_checkin_at':'delivery_checkin_at',field=kind==='arrival'?'arrived_date':'delivery_date',qualifies=kind==='arrival'?V.arrived:V.delivered;
  return V.group(jobs).flatMap(group=>{
   const qualified=group.filter(j=>live(j)&&qualifies(j));
   const checked=qualified.filter(j=>V.eventDay(j[checkin])).sort((a,b)=>V.eventDay(a[checkin]).localeCompare(V.eventDay(b[checkin]))||Number(a.id||0)-Number(b.id||0));
   const dated=qualified.filter(j=>day(j[field])).sort((a,b)=>day(a[field]).localeCompare(day(b[field]))||Number(a.id||0)-Number(b.id||0));
   const chosen=checked[0]||dated[0];if(!chosen)return [];
   const date=checked.length?V.eventDay(chosen[checkin]):day(chosen[field]);
   return range(date,start,end)?[{...chosen,dashboard_event_date:date}]:[];
  });
 }
 function parked(j){if(!live(j)||V.delivered(j))return false;const flag=text(j.is_parked);if(['ไม่จอดซ่อม','ไม่จอด'].includes(flag))return false;return ['จอดซ่อม','จอด'].includes(flag)||!!V.eventDay(j.arrival_checkin_at)||[9,10,11,20,23].includes(V.code(j));}
 function parkedRows(jobs){return V.group(jobs).flatMap(group=>group.some(j=>live(j)&&V.delivered(j))?[]:unique(group,parked));}
 function parkedDays(j,asOf=today()){const date=V.eventDay(j.arrival_checkin_at)||day(j.arrived_date);return !date||date>asOf?null:Math.round((Date.parse(asOf+'T00:00:00Z')-Date.parse(date+'T00:00:00Z'))/86400000);}
 const done=j=>!V.terminal(j)&&(V.code(j)===11||V.delivered(j));
 function overdue(j,kind,asOf=today()){if(!live(j)||V.delivered(j))return false;if(kind==='arrival')return !!day(j.arrived_date)&&day(j.arrived_date)<asOf&&!V.arrived(j);if(kind==='delivery')return !!day(j.delivery_date)&&day(j.delivery_date)<asOf;if(kind==='repair')return !done(j)&&!!day(j.target_finish_date)&&day(j.target_finish_date)<asOf&&!(day(j.repair_finish_date)&&day(j.repair_finish_date)<=asOf);return false;}
 const stationNames=['ส่งจ๊อบ','เคาะ','โป๊ว','เตรียมพื้น','พ่นสี','ประกอบ','ขัดสี','กระจก','QC','รอส่งมอบ','พักซ่อม'];
 function station(j){if(V.code(j)===21||truth(j.station_pak))return 'พักซ่อม';if(V.code(j)===11||truth(j.station_ready))return 'รอส่งมอบ';for(const [field,name]of [['station_qc','QC'],['station_kraj','กระจก'],['station_kat','ขัดสี'],['station_prak','ประกอบ'],['station_pon','พ่นสี'],['station_puan','เตรียมพื้น'],['station_pou','โป๊ว'],['station_kho','เคาะ']])if(truth(j[field]))return name;return 'ส่งจ๊อบ';}
 const truth=v=>v===true||v===1||['TRUE','1'].includes(text(v).toUpperCase());
 function stationRows(jobs){return V.group(jobs).flatMap(group=>{if(group.some(j=>live(j)&&V.delivered(j)))return [];const candidates=group.filter(j=>live(j)&&([9,10,11,20,21,23].includes(V.code(j))||parked(j)));return candidates.length?[candidates.sort((a,b)=>{const rank=j=>station(j)==='พักซ่อม'?99:stationNames.indexOf(station(j));return rank(b)-rank(a)||Number(a.id||0)-Number(b.id||0);})[0]]:[];});}
 function partState(p){const status=text(p.order_status).toLowerCase();if(P.cancelled(p))return 'ยกเลิก';if(P.complete(p))return 'ครบแล้ว';if(/ไม่ครบ/.test(status))return 'รออะไหล่';if(/back\s*order/.test(status))return 'Back Order';if(/รอสั่ง/.test(status))return 'รอสั่งซื้อ';if(/รอ|สั่ง/.test(status)||Number(p.qty_received)>0)return 'รออะไหล่';return 'รออัปเดต';}
 function partsGroups(jobs,orders){
  const groups=V.group(jobs),byId=new Map(),byPlate=new Map(),normalize=v=>text(v).toUpperCase().replace(/\s+/g,'');
  const records=groups.map(group=>{if(group.some(j=>live(j)&&V.delivered(j)))return null;const ordering=group.filter(j=>V.code(j)===6&&live(j)&&!V.delivered(j));if(!ordering.length)return null;const job=ordering[0];return {plate:job.car_plate||'ไม่ระบุ',vin:job.vin_no||'',saName:job.sa_owner||'ไม่ระบุ SA',jobId:job.id,isParked:parked(job)?'จอดซ่อม':'ไม่จอดซ่อม',job,items:[]};});
  groups.forEach((group,i)=>group.forEach(j=>{byId.set(String(j.id),i);const key=normalize(j.car_plate);if(key){if(!byPlate.has(key))byPlate.set(key,new Set());byPlate.get(key).add(i);}}));
  for(const order of orders){if(partState(order)==='ยกเลิก')continue;const id=text(order.job_id||order.report_id);let i=id?byId.get(id):undefined;if(!id){const choices=[...(byPlate.get(normalize(order.car_plate))||[])].filter(n=>!text(order.branch_name)||V.group([{...groups[n][0],id:1},{...groups[n][0],id:2,branch_name:order.branch_name}]).length===1);if(choices.length===1)i=choices[0];}if(i!==undefined&&records[i])records[i].items.push(order);}
  return records.filter(Boolean);
 }
 const partsStatus=g=>!g.items.length?'ยังไม่มีรายการสั่ง':g.items.every(p=>partState(p)==='ครบแล้ว')?'ครบแล้ว':'รออะไหล่';
 function partsBucket(g){if(!g.items.length)return 'ยังไม่มีรายการสั่ง';const states=g.items.map(partState);return states.includes('รอสั่งซื้อ')?'รอสั่งซื้อ':states.includes('Back Order')?'Back Order':states.every(s=>s==='ครบแล้ว')?'ครบแล้ว':states.includes('รออัปเดต')?'รออัปเดต':'รออะไหล่';}
 function quota(rows,branch,date,field){const same=q=>!q.branch_name||canonical(q.branch_name)===canonical(branch),eligible=rows.filter(same),special=eligible.find(q=>['special','วันพิเศษ'].includes(text(q.quota_type).toLowerCase())&&day(q.quota_date)===date),base=eligible.find(q=>['default','ประจำวัน',''].includes(text(q.quota_type).toLowerCase()));for(const q of [special,base])if(q&&q[field]!==null&&q[field]!==undefined&&q[field]!=='')return Math.max(0,parseInt(q[field],10)||0);return 0;}
 function canonical(value){const name=text(value).toLowerCase();return /navamin|nawamin|นวมินทร์|สำนักงานใหญ่/.test(name)?'navamin':/rangsit|รังสิต|คลองหลวง/.test(name)?'rangsit':name;}
 const money=(j,field,legacy)=>j[field]!==null&&j[field]!==undefined&&j[field]!==''?Number(j[field])||0:Number(j[legacy])||0;
 return {today,day,range,unique,contacts,statusRows,events,parked,parkedRows,parkedDays,done,overdue,station,stationNames,stationRows,truth,partState,partsGroups,partsStatus,partsBucket,quota,canonical,money,active:V.active,terminal:V.terminal,delivered:V.delivered,arrived:V.arrived};
});
