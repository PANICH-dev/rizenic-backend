const test=require('node:test'),assert=require('node:assert/strict'),express=require('express');
const {hash}=require('../services/tracking_sessions');const token='s'.repeat(43),calls=[];
const employee={employee_id:'7',employee_role:'SA',branch_name:'Nawamin',employee_name:'Staff'};
const pool={query:async(sql,args=[])=>{
 calls.push({sql,args});
 if(sql.includes('tracking_employee_sessions'))return {rows:args[0]===hash(token)?[employee]:[]};
 if(sql.includes('COUNT(*)'))return {rows:[{total:21}]};
 if(sql.includes('SELECT r.id'))return {rows:[{id:123,customer_name:'Fixture customer',car_plate:'TEST',sa_owner:'Bina'}]};
 throw Error('Unexpected query');
}};
const db=require.resolve('../config/db');require.cache[db]={id:db,filename:db,loaded:true,exports:pool};
const app=express();app.use('/api',require('../routes/order_search'));let server,base;
test.before(async()=>{server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port;});test.after(()=>server.close());const headers={Authorization:'Bearer '+token};
test('Plate search requires authentication and rejects blank/invalid requests before reading jobs',async()=>{
 assert.equal((await fetch(base+'/api/reports/order-search?q=TEST')).status,401);
 calls.length=0;
 for(const query of ['','?q=%25_','?q=TEST&page=-1'])assert.equal((await fetch(base+'/api/reports/order-search'+query,{headers})).status,400);
 assert(!calls.some(c=>c.sql.includes('FROM public.rizenicreport')));
});
test('Customer results are bounded to 20 and branch scoped even without an SA choice',async()=>{
 calls.length=0;const response=await fetch(base+'/api/reports/order-search?page=2&q=TEST',{headers});assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');const data=await response.json();assert.equal(data.total,21);assert.equal(data.pageSize,20);
 const query=calls.find(c=>c.sql.includes('SELECT r.id'));assert.match(query.sql,/LIMIT 20 OFFSET \$3/);assert.deepEqual(query.args,['%TEST%','navamin',20]);assert(!query.sql.includes('SELECT *'));assert(!query.sql.includes('JOIN'));
});
