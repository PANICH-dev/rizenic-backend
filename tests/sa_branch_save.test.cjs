const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
const Branch=require('../public/branch_identity');
const source=fs.readFileSync(require.resolve('../public/sa_core.js'),'utf8');const start=source.indexOf('function getJobBranchForSave()'),end=source.indexOf('\n}',start)+2;const fn=source.slice(start,end);
function branch(editId,job,sessionBranch){const context={document:{getElementById:()=>({value:editId})},currentEditingJob:job,sessionStorage:{getItem:()=>sessionBranch}};vm.runInNewContext(fn,context);return context.getJobBranchForSave();}
test('Editing another branch retains the job branch for both the quota check and saved payload',()=>{
 assert.equal(branch('10',{branch_name:'Rangsit'},'Nawamin'),'Rangsit');assert.equal(branch('11',{branch_name:'Navamin'},'Rangsit'),'Navamin');
 assert(source.includes('checkQuotaBeforeSubmit(branchName,'));assert(source.includes('formData.branch_name = branchName;'));assert(source.includes('const branchName = getJobBranchForSave();'));
});
test('New jobs use the logged-in branch even if a previous editing snapshot remains in memory',()=>{assert.equal(branch('',{branch_name:'Rangsit'},'Nawamin'),'Nawamin');assert.equal(branch('',null,'Rangsit'),'Rangsit');});
test('Branch aliases match consistently, but unknown branches and blank values do not collapse together',()=>{assert(Branch.same('Navamin','Nawamin'));assert(Branch.same('รังสิต','Rangsit'));assert(!Branch.same('Navamin','Rangsit'));assert(!Branch.same('Other','Nawamin'));assert(!Branch.same('',''));});
