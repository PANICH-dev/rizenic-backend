const test=require('node:test'),assert=require('node:assert/strict');
const {query,scope}=require('../services/order_search');
test('Order search scopes ordinary staff to canonical branch and matches saved SA identity before legacy names',()=>{
 const built=query({employee_role:'SA',branch_name:'Nawamin'},'54','QT%_','2');
 assert.deepEqual(built.args,['54','navamin','%QT\\%\\_%']);assert.equal(built.offset,20);
 assert.match(built.from,/r.sa_owner_employee_id IS NULL/);assert.match(built.from,/r.sa_owner_employee_id::text=\$1/);
 assert.match(built.from,/lower\(btrim\(r.branch_name\)\)/);assert.match(built.from,/r.customer_name ILIKE \$3/);
});
test('Manager can search both branches without removing the SA filter; malformed pagination and IDs are rejected',()=>{
 const built=query({employee_role:'Manager'},'54','',1);assert.deepEqual(built.args,['54']);assert.match(built.from,/e.employee_id::text=\$1/);
 for(const value of ['0','-1','2 OR true',[],null])assert.throws(()=>query({employee_role:'BA'},value));
 assert.throws(()=>query({employee_role:'SA',branch_name:'Nawamin'},'54','x','1.5'));
 assert.throws(()=>scope({employee_role:'SA'},'r',[]));
});
