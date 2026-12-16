const test=require('node:test'),assert=require('node:assert/strict');
const {query,scope}=require('../services/order_search');
test('Plate search normalizes registration punctuation and scopes staff to canonical branch without filtering SA',()=>{
 const built=query({employee_role:'SA',branch_name:'Nawamin'},'4ขด-5468','2');
 assert.deepEqual(built.args,['%4ขด5468%','navamin']);assert.equal(built.offset,20);
 assert.match(built.from,/regexp_replace/);assert.match(built.from,/r.car_plate/);assert(!built.from.includes('sa_owner'));assert(!built.from.includes('JOIN'));
});
test('Manager searches both branches; blank and wildcard-only searches cannot fetch all jobs',()=>{
 assert.deepEqual(query({employee_role:'BA'},'TEST').args,['%TEST%']);
 for(const value of ['', ' ', '%_', 'a', [],null])assert.throws(()=>query({employee_role:'Manager'},value));
 assert.throws(()=>query({employee_role:'SA',branch_name:'Nawamin'},'TEST','1.5'));
 assert.throws(()=>scope({employee_role:'SA'},'r',[]));
});
