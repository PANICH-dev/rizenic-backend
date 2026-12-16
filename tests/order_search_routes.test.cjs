const test=require('node:test'),assert=require('node:assert/strict'),express=require('express');
const {hash}=require('../services/tracking_sessions');const token='s'.repeat(43),calls=[];
const employee={employee_id:'7',employee_role:'SA',branch_name:'Nawamin',employee_name:'Staff'};
const pool={query:async(sql,args=[])=>{
 calls.push({sql,args});
 if(sql.includes('tracking_employee_sessions'))return {rows:args[0]===hash(token)?[employee]:[]};
 if(sql.includes('SELECT e.employee_id FROM'))return {rows:args[0]==='54'?[{employee_id:'54'}]:[]};
 if(sql.includes('SELECT e.employee_id,e.employee_name'))return {rows:[{employee_id:'54',employee_name:'Bina',branch_name:'Nawamin'}]};
 if(sql.includes('COUNT(*)'))return {rows:[{total:21}]};
 if(sql.includes('SELECT r.id'))return {rows:[{id:123,customer_name:'Fixture customer',car_plate:'TEST',sa_owner:'Bina'}]};
 throw Error('Unexpected query');
}};
const db=require.resolve('../config/db');require.cache[db]={id:db,filename:db,loaded:true,exports:pool};
const app=express();app.use('/api',require('../routes/order_search'));let server,base;
test.before(async()=>{server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port;});test.after(()=>server.close());const headers={Authorization:'Bearer '+token};
test('Customer order search requires authentication and rejects SA outside available master',async()=>{
 assert.equal((await fetch(base+'/api/reports/order-search/sa')).status,401);
 assert.equal((await fetch(base+'/api/reports/order-search?sa=55',{headers})).status,403);
 assert.equal((await fetch(base+'/api/reports/order-search?sa=54&page=-1',{headers})).status,400);
});
test('SA options are active SA master data in the employee branch; customer results are bounded to 20',async()=>{
 calls.length=0;const people=await fetch(base+'/api/reports/order-search/sa',{headers});assert.equal(people.status,200);assert.equal((await people.json())[0].employee_name,'Bina');
 const master=calls.find(c=>c.sql.includes('SELECT e.employee_id,e.employee_name'));assert.match(master.sql,/is_active=true/);assert.deepEqual(master.args,['navamin']);
 const response=await fetch(base+'/api/reports/order-search?sa=54&page=2&q=TEST',{headers});assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');const data=await response.json();assert.equal(data.total,21);assert.equal(data.pageSize,20);
 const query=calls.find(c=>c.sql.includes('SELECT r.id'));assert.match(query.sql,/LIMIT 20 OFFSET \$4/);assert.deepEqual(query.args,['54','navamin','%TEST%',20]);assert(!query.sql.includes('SELECT *'));
});
