const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../public/dashboard.js'),'utf8');
const build=source.slice(source.indexOf('function buildDashboardLineReport('),source.indexOf('async function sendReportToLine('));
test('Dashboard cards reuse the exact legacy filter counts and selected branch/date range',()=>{
 const jobs=[{branch_name:'Nawamin',customer_type:'ทั่วไป',contact_date:'2026-12-16',job_status:'กำลังซ่อม'},{branch_name:'Nawamin',customer_type:'บริษัท',contact_date:'2026-12-15',job_status:'กำลังซ่อม'},{branch_name:'Rangsit',customer_type:'ทั่วไป',contact_date:'2026-12-16',job_status:'กำลังซ่อม'}];
 const context={allJobs:jobs,renderDailyReport:()=>true,isSameBranch:(a,b)=>a===b,isDateInRange:(d,a,b)=>d>=a&&d<=b,getFirstDayOfMonth:()=>'',getLastDayOfMonth:()=>'',document:{getElementById:id=>({value:{report_start_date:'2026-12-01',report_end_date:'2026-12-31',sa_report_date:'2026-12-16'}[id]})},window:{currentReportDef:{customers:[{label:'Today',filter:j=>j.contact_date==='2026-12-16'},{label:'รวมช่วงเวลา',filter:()=>true}],workStatus:[{label:'กำลังซ่อม',filter:j=>j.job_status==='กำลังซ่อม'}],finance:[{label:'รอออกบิล',filter:()=>false}]}},Date};
 vm.runInNewContext(build,context);const payload=context.buildDashboardLineReport('Nawamin');assert.equal(payload.report_format,'flex');assert.equal(payload.report_date,'2026-12-16');
 const summary=payload.report_summary;assert.equal(summary.start,'2026-12-01');assert.equal(summary.end,'2026-12-31');assert.equal(summary.customers[0].count,1);assert.equal(summary.customers[1].count,2);assert.equal(summary.work[0].count,2);assert.equal(summary.finance.length,0);
 for(const item of [...summary.customers,...summary.work])assert(payload.message.includes(item.label+': '+item.count));
});
test('Dashboard does not construct a send payload when report loading/validation has failed',()=>{
 const context={renderDailyReport:()=>false};vm.runInNewContext(build,context);assert.equal(context.buildDashboardLineReport('Nawamin'),null);
});
