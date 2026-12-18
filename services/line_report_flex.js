const Dates=require('../public/date_format');
const {validDay,visibleReportPeople}=require('./sa_activity');
const C={green:'#00320D',ink:'#173522',muted:'#617268',line:'#E1EAE3',soft:'#F2F7F3',red:'#AD3928',paper:'#FFFFFF'};
const fail=message=>Object.assign(Error(message),{status:400});
const count=n=>Number(n||0);
const text=(value,extra={})=>({type:'text',text:String(value),size:'sm',wrap:true,...extra});
const box=(contents,extra={})=>({type:'box',layout:'vertical',contents,...extra});
const rule=()=>({type:'separator',margin:'md',color:C.line});
const caption=label=>text(label,{size:'xs',color:C.muted,margin:'lg',weight:'bold'});
const row=(label,value,extra={})=>box([text(label,{flex:5}),text(value,{flex:2,align:'end',weight:'bold',...extra})],{layout:'horizontal',spacing:'sm',margin:'sm'});
const chunks=(items,size)=>Array.from({length:Math.ceil(items.length/size)},(_,i)=>items.slice(i*size,(i+1)*size));
const LATE=[['overdue_arrival','นัดเข้าอู่','#B45309','#FFF7ED'],['overdue','ซ่อมเสร็จ','#B42318','#FEF3F2'],['overdue_delivery','ส่งมอบ','#6941C6','#F4F0FF']];
function lateBoxes(p,compact=false){return LATE.filter(([key])=>count(p[key])>0).map(([key,label,color,backgroundColor])=>compact?box([text(({overdue_arrival:'เข้า',overdue:'เสร็จ',overdue_delivery:'ส่ง'})[key]+' '+count(p[key]),{size:'xxs',align:'center',weight:'bold',color})],{flex:1,backgroundColor,paddingAll:'6px',cornerRadius:'8px',margin:'sm'}):box([text('เลยกำหนด'+label,{size:'xs',flex:5,color}),text(count(p[key]),{size:'xl',weight:'bold',align:'end',flex:2,color})],{layout:'horizontal',spacing:'sm',backgroundColor,paddingAll:'10px',cornerRadius:'8px',margin:'sm'}));}
function bubble(title,branch,subtitle,contents,footer='หน่วย: คัน'){
 return {type:'bubble',size:'mega',header:box([
  text('RIZENIC · '+(branch==='Rangsit'?'รังสิต':'นวมินทร์'),{size:'xs',color:'#D6E8DA',weight:'bold'}),
  text(title,{size:'xl',color:C.paper,weight:'bold',margin:'md'}),
  text(subtitle,{size:'xs',color:'#D6E8DA',margin:'sm'})
 ],{backgroundColor:C.green,paddingAll:'20px'}),body:box(contents.length?contents:[text('ไม่มีรายการ')],{paddingAll:'20px',backgroundColor:C.paper}),footer:box([text(footer,{size:'xxs',color:C.muted})],{paddingAll:'16px',backgroundColor:C.soft})};
}
function pack(cards,altText){
 const groups=[];let current=[];
 for(const card of cards){
  if(Buffer.byteLength(JSON.stringify(card),'utf8')>30000)throw fail('รายละเอียดในการ์ดยาวเกินไป กรุณาลดช่วงรายงาน');
  const proposed=[...current,card];
  if(current.length&&(proposed.length>12||Buffer.byteLength(JSON.stringify({type:'carousel',contents:proposed}),'utf8')>50000)){groups.push(current);current=[];}
  current.push(card);
 }
 if(current.length)groups.push(current);
 return groups.map((contents,i)=>({type:'flex',altText:Array.from(altText+(groups.length>1?' · ชุด '+(i+1)+'/'+groups.length:'')).slice(0,400).join(''),contents:{type:'carousel',contents}}));
}
function validateSummary(summary){
 if(!summary||typeof summary!=='object'||!['date','start','end'].every(k=>validDay(summary[k]))||summary.start>summary.end)throw fail('วันที่หรือข้อมูลภาพรวมรายงานไม่ถูกต้อง');
 for(const key of ['customers','work','finance']){
  if(!Array.isArray(summary[key])||summary[key].length>100)throw fail('รายการภาพรวมรายงานไม่ถูกต้อง');
  for(const item of summary[key])if(!item||typeof item.label!=='string'||!item.label.trim()||item.label.length>180||!Number.isSafeInteger(item.count)||item.count<0)throw fail('รายการหรือตัวเลขภาพรวมรายงานไม่ถูกต้อง');
 }
 return summary;
}
function overviewCards(summary,branch){
 validateSummary(summary);
 const short=label=>label.replace(/\s*\(ประจำวัน Today\)/,'วันนี้').replace('ติดต่อประจำวัน (Today)','รับลูกค้าวันนี้');
 const daily=item=>/ประจำวัน|Today/.test(item.label);
 const customers=[...summary.customers.filter(daily),...summary.work.filter(daily),...summary.customers.filter(item=>!daily(item))];
 const sections=[['ภาพรวมสาขา',customers,'วันรายงาน '+Dates.date(summary.date)],['สถานะงานซ่อม',summary.work.filter(item=>!daily(item)),'ยอดสถานะตามรายงานเดิม'],['การเงิน / ออกบิล',summary.finance,'ช่วงรายงาน '+Dates.date(summary.start)+'–'+Dates.date(summary.end)]];
 return sections.flatMap(([title,items,sub])=>{
  const pages=chunks(items.filter(item=>item.count>0),14);if(!pages.length)pages.push([]);
  return pages.map((rows,i)=>bubble(title+(pages.length>1?' '+(i+1)+'/'+pages.length:''),branch,sub,rows.map(item=>row(short(item.label),item.count)),title==='สถานะงานซ่อม'?'ยอดสถานะ ไม่ใช่ยอดประจำวัน':'ช่วงรายงาน '+Dates.date(summary.start)+'–'+Dates.date(summary.end)));
 });
}
function performanceRow(label,a,b){return box([text(label,{flex:4,size:'xs'}),text(a,{flex:2,size:'md',weight:'bold',align:'end'}),text(b,{flex:2,size:'md',weight:'bold',align:'end'})],{layout:'horizontal',margin:'md',spacing:'sm'});}
function tableHeader(){return performanceRow('ผลงาน · คัน','วันนี้','เดือนนี้').contents.map(t=>({...t,size:'xxs',color:C.muted,weight:'regular'}));}
function personCards(p,report){
 const order=[1,2,3,4,5,6,7,8,9,23,10,20,21,11];
 const contents=[],states=[...(p.work_statuses||[])].filter(s=>s.count>0).sort((a,b)=>order.indexOf(a.code)-order.indexOf(b.code));
 const metrics=[['รับลูกค้า',p.received],['เสนอประกัน',{today:p.insurance.today,month:null}],['รถเข้าจอด',p.arrival],['ส่งมอบรถ',p.delivery]].filter(([,m])=>m.today||m.month);
 if(metrics.length){contents.push(box(tableHeader(),{layout:'horizontal',spacing:'sm'}));for(const [label,m]of metrics)contents.push(performanceRow(label,count(m.today),m.month===null?'—':count(m.month)));}
 if(p.in_hand)contents.push(box([row('งานในมือ',p.in_hand,{color:C.green,size:'xl'})],{backgroundColor:'#EAF4ED',paddingAll:'12px',cornerRadius:'10px',margin:'lg'}));
 const late=lateBoxes(p);
 if(late.length)contents.push({...caption('⚠ OVERDUE · เลยกำหนด'),color:C.red},...late);
 else contents.push(text('✓ ไร้โอเวอร์ดิว',{size:'xs',color:'#176B39',margin:'md'}));
 const sources=[...(p.sources||[])].sort((a,b)=>(a.name==='ไม่ระบุ')-(b.name==='ไม่ระบุ')||a.name.localeCompare(b.name,'th'));
 for(const [key,label]of [['today','ที่มาลูกค้า · วันนี้'],['month','ที่มาลูกค้า · เดือนนี้']]){
  const sourceRows=sources.filter(s=>s[key]>0);if(sourceRows.length){contents.push(caption(label));for(const group of chunks(sourceRows,12))contents.push(text(group.map(s=>s.name+' '+s[key]).join(' • '),{size:'xs',color:C.muted,margin:'sm'}));}
 }
 const pending=[];
 for(const state of states){
  pending.push(row(state.label,state.count));
  if(state.code===3)pending.push(...approval(p));if(state.code===6)pending.push(...parts(p));
 }
 if(p.pending&&!states.some(s=>s.code===2))pending.unshift(row('รอเสนอ',p.pending));
 if(pending.length)contents.push(caption('งานค้าง ณ ปัจจุบัน'),...pending);
 // Split very detailed source lists without dropping any of their rows.
 const pages=chunks(contents,24);if(!pages.length)pages.push([text('ไม่มีผลงานหรือรายการค้าง')]);
 return pages.map((rows,i)=>bubble(p.sa+(pages.length>1?' · '+(i+1)+'/'+pages.length:''),report.branch,'ประจำวันที่ '+Dates.date(report.date)+'\nเดือนนี้ '+Dates.date(report.month_start)+'–'+Dates.date(report.date),rows,'วันนี้ / สะสมเดือน · งานค้างเป็นยอดปัจจุบัน · คัน'));
}
function subRows(items){const rows=items.filter(([,n])=>n>0).map(([label,n,color])=>{const item=row(label,n,{color:color||C.ink});item.contents[0].size='xs';return item;});return rows.length?[box(rows,{backgroundColor:C.soft,paddingAll:'10px',cornerRadius:'8px',margin:'sm'})]:[];}
function approval(p){const a=p.approval_waiting||{};return subRows([['ภายใน 3 วัน',a.within_three_days,'#176B39'],['เกิน 3 วัน',a.over_three_days,C.red],['ไม่ลงวันที่เสนอ',a.missing_checkin,'#B45309']]);}
function parts(p){const a=p.parts_waiting||{};return subRows([['รออะไหล่',a.waiting,'#B45309'],['อะไหล่ครบแล้ว',a.complete,'#176B39'],['ยังไม่มีรายการสั่ง',a.no_order,C.red]]);}
function saCards(report){
 const people=visibleReportPeople(report);if(!people.length)return [];
 const pages=chunks(people,10);
 const daily=[['received','รับ'],['insurance','เสนอ'],['arrival','เข้า'],['delivery','ส่ง']].filter(([key])=>people.some(p=>count(p[key]?.today)>0));
 const summaries=pages.map((rows,index)=>{
  const label=pages.length>1?'ภาพรวมทีม SA '+(index+1)+'/'+pages.length:'ภาพรวมทีม SA';
  const header=box([text('SA',{flex:3,size:'xxs',color:C.muted}),...daily.map(([,label])=>text(label,{flex:1,align:'end',size:'xxs',color:C.muted}))],{layout:'horizontal',spacing:'xs'});
  const items=rows.map(p=>{
   const line=box([text(p.sa,{flex:3,size:'xs',weight:'bold'}),...daily.map(([key])=>text(count(p[key].today),{flex:1,align:'end',size:'sm',weight:'bold'}))],{layout:'horizontal',spacing:'xs'});
   const details=[];
   if(p.in_hand)details.push(text('งานในมือ '+p.in_hand+' คัน',{size:'xxs',color:C.muted,margin:'xs'}));
   else{const monthly=[['รับ',p.received.month],['เข้า',p.arrival.month],['ส่ง',p.delivery.month]].filter(([,n])=>n>0);if(monthly.length)details.push(text('เดือนนี้ '+monthly.map(([label,n])=>label+' '+n).join(' · '),{size:'xxs',color:C.muted,margin:'xs'}));}
   const alerts=lateBoxes(p,true);if(alerts.length)details.push(box(alerts,{layout:'horizontal',spacing:'xs'}));
   return box([line,...details],{margin:'md'});
  });
  return bubble(label,report.branch,'ผลงานวันนี้ '+Dates.date(report.date),[header,...items],'Overdue: เข้าอู่ / ซ่อมเสร็จ / ส่งมอบ · คัน');
 });
 return [...summaries,...people.flatMap(p=>personCards(p,report))];
}
function buildFlexMessages(summary,report){
 const messages=[...pack(overviewCards(summary,report.branch),'RIZENIC Report · '+Dates.date(summary.date)),...pack(saCards(report),'ผลงาน SA · '+Dates.date(report.date)+' · ปัดดูรายบุคคล')];
 if(messages.length>5)throw fail('รายงานมีรายละเอียดมากเกิน 5 ชุด กรุณาลดช่วงรายงาน');
 return messages;
}
module.exports={buildFlexMessages,overviewCards,saCards,pack,validateSummary};
