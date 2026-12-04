(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PartReadiness=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 const completeStates=['เข้าครบ','อะไหล่มาครบแล้ว','อะไหล่ครบแล้ว','อะไหล่ครบ','มีสต๊อก','มีสต็อก','ครบแล้ว'];
 const cancelled=p=>/ยกเลิก|cancel/i.test(String(p.order_status||''));
 function complete(p){const s=String(p.order_status||'').trim();if(cancelled(p)||/ไม่ครบ|ยังมาไม่ครบ|back\s*order/i.test(s))return false;return (Number(p.qty_ordered)>0&&Number(p.qty_received)>=Number(p.qty_ordered))||completeStates.includes(s);}
 function index(parts){const map=new Map();for(const p of parts){const key=p.job_id!=null&&String(p.job_id)!==''?p.job_id:p.report_id;const keys=key!=null&&String(key)!==''?[String(key)]:[];for(const key of keys){if(!map.has(key))map.set(key,[]);map.get(key).push(p);}}return map;}
 function summarize(parts){const active=parts.filter(p=>!cancelled(p));return{total:active.length,pending:active.filter(p=>!complete(p)).length};}
 function visit(jobs){const total=jobs.reduce((n,j)=>n+Number(j.parts_order_count||0),0);if(!total)return 'no_order';return jobs.some(j=>Number(j.parts_pending_count||0)>0)?'waiting':'complete';}
 return {completeStates,cancelled,complete,index,summarize,visit};
});
