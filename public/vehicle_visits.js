(function(root,factory){const rules=factory();if(typeof module==='object'&&module.exports)module.exports=rules;else root.VehicleVisits=rules;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 const normalize=value=>String(value||'').toUpperCase().replace(/[^\p{L}\p{N}]/gu,'');
 const code=j=>Number(String(j.job_status||'').trim().match(/^(\d+)\s*\./)?.[1]||0);
 const validDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
 function day(value){if(!value)return null;const s=value instanceof Date?value.toISOString().slice(0,10):String(value).slice(0,10);return validDay(s)?s:null;}
 function eventDay(value){if(!value)return null;const t=new Date(value);return Number.isFinite(t.getTime())?new Date(t.getTime()+7*3600000).toISOString().slice(0,10):null;}
 const terminal=j=>[18,22].includes(code(j));
 const delivered=j=>[12,13,14,15,16,17,19].includes(code(j))||!!eventDay(j.delivery_checkin_at);
 const arrived=j=>delivered(j)||[9,10,11,20,23].includes(code(j))||['จอดซ่อม','จอด'].includes(String(j.is_parked||'').trim())||!!eventDay(j.arrival_checkin_at);
 const active=j=>!terminal(j)&&!delivered(j)&&((code(j)>=1&&code(j)<=11)||[20,21,23].includes(code(j)));
 const branch=j=>{const s=String(j.branch_name||'').trim().toLowerCase();return /rangsit|รังสิต|คลองหลวง/.test(s)?'rangsit':/navamin|นวมินทร์|nawamin/.test(s)?'navamin':s;};
 function group(jobs){
  const aliases=new Map(),visits=new Map(),vinOf=j=>{const vin=normalize(j.vin_no);return /^[A-HJ-NPR-Z0-9]{17}$/.test(vin)?vin:'';};
  for(const j of jobs){const vin=vinOf(j),plate=normalize(j.car_plate),key=JSON.stringify([branch(j),plate]);if(vin&&plate){if(!aliases.has(key))aliases.set(key,new Set());aliases.get(key).add(vin);}}
  const vehicle=j=>{const plate=normalize(j.car_plate),vins=aliases.get(JSON.stringify([branch(j),plate]));return vinOf(j)||(vins?.size===1?[...vins][0]:plate)||'JOB:'+j.id;};
  const known=new Map();for(const j of jobs){const visit=normalize(j.service_visit_no),date=day(j.arrived_date);if(visit&&date){const key=JSON.stringify([branch(j),vehicle(j),date]);if(!known.has(key))known.set(key,new Set());known.get(key).add(visit);}}
  for(const j of jobs){const date=day(j.arrived_date),matches=known.get(JSON.stringify([branch(j),vehicle(j),date])),visit=normalize(j.service_visit_no)||(matches?.size===1?[...matches][0]:'');const round=visit?'VISIT:'+visit:date?'ARRIVAL:'+date:day(j.contact_date)?'CONTACT:'+day(j.contact_date):'JOB:'+j.id;const key=JSON.stringify([branch(j),vehicle(j),round]);if(!visits.has(key))visits.set(key,[]);visits.get(key).push(j);}
  return [...visits.values()];
 }
 function overdueCandidates(visit,kind,asOf){
  const live=visit.filter(j=>!terminal(j));if(!live.length||live.some(delivered))return [];
  if(kind==='arrival'&&live.some(arrived))return [];
  const field=kind==='arrival'?'arrived_date':'delivery_date';
  return live.filter(j=>active(j)&&day(j[field])&&day(j[field])<asOf);
 }
 function overdue(jobs,selected,kind,asOf,visits=group(jobs)){
  const ids=new Set(selected.map(j=>String(j.id))),result=[],field=kind==='arrival'?'arrived_date':'delivery_date';
  for(const visit of visits){
   const pending=overdueCandidates(visit,kind,asOf).filter(j=>ids.has(String(j.id))).sort((a,b)=>day(a[field]).localeCompare(day(b[field]))||Number(a.id)-Number(b.id));
   if(pending.length)result.push(pending[0]);
  }
  return result;
 }

 return {group,day,eventDay,validDay,code,terminal,delivered,arrived,active,overdue,overdueCandidates};
});
