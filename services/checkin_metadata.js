const schemas=new WeakMap();
async function recordedColumn(pool,prefix){
 if(prefix==='insurance_checkin')return 'insurance_checkin_recorded_at';
 let entry=schemas.get(pool);
 if(!entry||entry.expires<=Date.now()){
  entry={expires:Date.now()+300000};
  entry.promise=pool.query("SELECT attname FROM pg_attribute WHERE attrelid='public.rizenicreport'::regclass AND attnum>0 AND NOT attisdropped").then(result=>{
   const columns=new Set(result.rows.map(row=>row.attname));
   if(!columns.has('arrival_checkin_recorded_at')||!columns.has('delivery_checkin_recorded_at'))entry.expires=Date.now()+5000;
   return columns;
  });schemas.set(pool,entry);entry.promise.catch(()=>{if(schemas.get(pool)===entry)schemas.delete(pool);});
 }
 return (await entry.promise).has(prefix+'_recorded_at')?prefix+'_recorded_at':null;
}
module.exports={recordedColumn};
