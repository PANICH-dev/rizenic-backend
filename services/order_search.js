const {branchKey,isManager}=require('./line_channels');
const branchSQL=alias=>`CASE WHEN lower(btrim(${alias}.branch_name)) IN ('navamin','nawamin','สำนักงานใหญ่','นวมินทร์') THEN 'navamin' WHEN lower(btrim(${alias}.branch_name)) IN ('rangsit','รังสิต') THEN 'rangsit' ELSE lower(btrim(${alias}.branch_name)) END`;
function scope(employee,alias,args){
 if(isManager(employee))return 'TRUE';
 const branch=branchKey(employee.branch_name)||String(employee.branch_name||'').trim().toLowerCase();
 if(!branch)throw Object.assign(Error('ไม่พบสาขาพนักงาน'),{status:403});
 args.push(branch);return `${branchSQL(alias)}=$${args.length}`;
}
function query(employee,search='',page='1'){
 if(!/^[1-9]\d{0,5}$/.test(String(page)))throw Object.assign(Error('หน้าข้อมูลไม่ถูกต้อง'),{status:400});
 if(typeof search!=='string'||search.length>100)throw Object.assign(Error('ทะเบียนรถไม่ถูกต้อง'),{status:400});
 const plate=search.toUpperCase().replace(/[^A-Z0-9ก-ฮ]/g,'');
 if(plate.length<2)throw Object.assign(Error('กรุณากรอกทะเบียนรถอย่างน้อย 2 ตัวอักษร'),{status:400});
 const args=['%'+plate+'%'];
 const conditions=[`upper(regexp_replace(coalesce(r.car_plate,''),'[^a-zA-Z0-9ก-ฮ]','','g')) LIKE $1`,scope(employee,'r',args)];
 return {args,from:` FROM public.rizenicreport r WHERE ${conditions.join(' AND ')}`,offset:(Number(page)-1)*20};
}
module.exports={branchSQL,scope,query};
