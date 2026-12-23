const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),DashboardRules=require('../public/dashboard_rules');
test('Collapsed parts table refreshes its visible summary without building hidden rows',()=>{
 const nodes={content_po:{classList:{contains:()=>true}},po_sa_filter:{value:'ALL'},dash_po_ready:{innerText:''},dash_po_waiting:{innerText:''}};
 const jobs=[{id:1,job_status:'06.สั่งอะไหล่',car_plate:'TEST',branch_name:'Nawamin'}],ctx={window:{},DashboardRules,getSafeJobsData:()=>jobs,document:{getElementById:id=>nodes[id]||null,addEventListener(){}},filteredPartOrders:[{job_id:1,order_status:'อะไหล่ยังมาไม่ครบ',qty_ordered:2,qty_received:1}]};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync(require.resolve('../public/dashboard_po.js'),'utf8'),ctx);ctx.renderPartsTracking();assert.equal(nodes.dash_po_waiting.innerText,1);assert.equal(nodes.dash_po_ready.innerText,0);
 ctx.filteredPartOrders=[{job_id:1,order_status:'อะไหล่มาครบแล้ว',qty_ordered:2,qty_received:2}];ctx.renderPartsTracking();assert.equal(nodes.dash_po_waiting.innerText,0);assert.equal(nodes.dash_po_ready.innerText,1);
});
