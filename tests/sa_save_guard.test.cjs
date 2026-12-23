const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm');
const source=fs.readFileSync(require.resolve('../public/sa_core.js'),'utf8');
const guard=source.slice(source.indexOf('async function submitSaForm('),source.indexOf('async function saveSaFormOnce('));
test('Sticky save uses the existing submission once during validation and permits retry after completion',async()=>{
 const form={dataset:{}},ctx={document:{getElementById:()=>form}};let finish,calls=0;ctx.saveSaFormOnce=()=>{calls++;return new Promise(resolve=>finish=resolve);};vm.createContext(ctx);vm.runInContext(guard,ctx);
 const event={preventDefault(){}};const first=ctx.submitSaForm(event);await ctx.submitSaForm(event);assert.equal(calls,1);assert.equal(form.dataset.saving,'true');finish();await first;assert.equal(form.dataset.saving,undefined);
 const second=ctx.submitSaForm(event);assert.equal(calls,2);finish();await second;
});
test('Failed validation/save releases the submit guard',async()=>{
 const form={dataset:{}},ctx={document:{getElementById:()=>form},saveSaFormOnce:async()=>{throw Error('failed');}};vm.createContext(ctx);vm.runInContext(guard,ctx);await assert.rejects(ctx.submitSaForm({preventDefault(){}}),/failed/);assert.equal(form.dataset.saving,undefined);
});
