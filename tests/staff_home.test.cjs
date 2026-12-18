const test=require('node:test'),assert=require('node:assert/strict'),{menus}=require('../services/staff_home');
test('Home menu follows employee page permissions, with admin configuration hidden from ordinary staff',()=>{
 const sa=menus({employee_role:'SA',accessible_pages:'index,jobs'});assert.deepEqual(sa.main.map(x=>x.id),['index','jobs','followups']);assert.equal(sa.settings.length,0);
 const manager=menus({employee_role:'Manager',accessible_pages:'dashboard,repair,parts'});assert(!manager.main.some(m=>m.id==='finance'));assert.equal(manager.settings.length,0);
 const admin=menus({employee_role:'Admin',accessible_pages:''});assert(admin.main.some(m=>m.id==='finance'));assert(admin.settings.some(m=>m.id==='admin'));
});
test('Menu links stay within known pages and cannot be supplied by employee metadata',()=>{const result=menus({employee_role:'SA',accessible_pages:'https://evil.test,admin<script>,repair'});assert.deepEqual(result.main.map(m=>m.href),['repair.html','job_followups.html']);assert.equal(result.settings.length,0);});
