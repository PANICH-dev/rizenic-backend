const test=require('node:test'),assert=require('node:assert/strict'),express=require('express');
const service=require('../services/repair_ready'),originalRecord=service.record;
const app=express();app.use(express.json());app.use('/api',require('../routes/repair_ready'));app.put('/api/report/:id/station',(req,res)=>res.json({success:true}));app.put('/api/report/:id/fast-date',(req,res)=>res.status(400).json({error:'Save failed'}));let server,base;
test.before(async()=>{server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port;});test.after(()=>{service.record=originalRecord;server.close();});
const put=(path,body)=>fetch(base+path,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
test('Successful saves return notification metadata; failed writes and old clients do not record readiness',async()=>{
 let calls=0;service.record=async(pool,id)=>{calls++;return{available:true,job_id:id,ready:true,cycle:1};};
 const saved=await put('/api/report/7/station',{station_ready:true,_ready_notice:true});assert.equal(saved.status,200);assert.equal((await saved.json()).ready_notice.cycle,1);
 await put('/api/report/7/station',{station_ready:true});await put('/api/report/7/fast-date',{_ready_notice:true});assert.equal(calls,1);
});
test('Missing notification migration never turns a successfully saved job into a failed save',async()=>{service.record=async()=>{throw Error('Schema missing');};const response=await put('/api/report/7/station',{station_ready:true,_ready_notice:true});const body=await response.json();assert.equal(response.status,200);assert.equal(body.success,true);assert.equal(body.ready_notice.available,false);});
