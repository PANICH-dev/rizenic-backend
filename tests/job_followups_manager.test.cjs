const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../public/job_followups_manager.js'),'utf8');
async function setup(){
 const nodes=new Map(),calls=[];
 const $=id=>{if(!nodes.has(id))nodes.set(id,{value:'',innerHTML:'',textContent:'',replaceChildren(){this.innerHTML='';this.value='';},add(){},querySelectorAll:()=>[]});return nodes.get(id);};
 $('manager-branch').value='all';$('manager-detail-status').value='all';
 const row={id:1,title:'Need documents <script>',status:'closed',created_by:'1',creator_name:'Sender',assignee_id:'2',assignee_name:'Recipient',closed_by:'9',closed_by_name:'Actual closer',branch:'navamin'};
 const summary={totals:{total:13,open:0,in_progress:0,review:0,closed:13,overdue:0},owners:[{assignee_id:'2',name:'Recipient',branch:'navamin',closed:13}]};
 vm.runInNewContext(source,{URLSearchParams,Date,Option:function(t,v){this.value=v;},document:{getElementById:$,querySelector:()=>null,addEventListener(){}},window:{addEventListener(){}},sessionStorage:{getItem:()=> 'true'},StaffSession:{},AppDates:{date:()=> '—',dateTime:()=> '16/12/2026'},JobFollowups:{esc:v=>String(v??'').replaceAll('<','&lt;'),labels:{closed:'ปิดเรื่องแล้ว'},reference:()=> '#1',overdue:()=>false,authorized:task=>task(),request:async url=>{calls.push(url);return url.includes('/overview')?summary:{rows:[row],total:1};}}});
 await new Promise(setImmediate);return {$,calls,row,summary};
}
test('Manager sees sender, recipient and actual closer separately, with all statuses selected initially',async()=>{
 const {$,calls}=await setup();const html=$('manager-cases').innerHTML;
 assert.match(html,/ผู้ส่งเรื่อง.*Sender/);assert.match(html,/ผู้รับเรื่อง.*Recipient/);assert.match(html,/ผู้ปิดเรื่อง.*Actual closer/);
 assert(!html.includes('<script>'));assert.match($('manager-totals').innerHTML,/เรื่องค้างทั้งหมด<\/span><strong>0/);assert.match($('manager-totals').innerHTML,/ปิดเรื่องแล้ว<\/span><strong>13/);
 assert.equal(new URL(calls[1],'http://test').searchParams.get('status'),'all');
});
test('Missing closure audit never attributes closure to recipient; filters and paging remain server-side',async()=>{
 const {$,calls,row}=await setup();delete row.closed_by;delete row.closed_by_name;
 $('manager-detail-status').value='overdue';await $('manager-detail-status').onchange();await new Promise(setImmediate);
 assert.match($('manager-cases').innerHTML,/ไม่ระบุผู้ปิด/);const url=new URL(calls.at(-1),'http://test');assert.equal(url.searchParams.get('status'),'active');assert.equal(url.searchParams.get('overdue'),'true');
 assert.equal(calls.filter(u=>u.includes('/overview')).length,1);
});
