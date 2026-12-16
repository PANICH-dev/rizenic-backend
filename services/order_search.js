const {branchKey,isManager}=require('./line_channels');
const branchSQL=alias=>`CASE WHEN lower(btrim(${alias}.branch_name)) IN ('navamin','nawamin','สำนักงานใหญ่','นวมินทร์') THEN 'navamin' WHEN lower(btrim(${alias}.branch_name)) IN ('rangsit','รังสิต') THEN 'rangsit' ELSE lower(btrim(${alias}.branch_name)) END`;
function scope(employee,alias,args){
 if(isManager(employee))return 'TRUE';
 const branch=branchKey(employee.branch_name)||String(employee.branch_name||'').trim().toLowerCase();
 if(!branch)throw Object.assign(Error('ไม่พบสาขาพนักงาน'),{status:403});
 args.push(branch);return `${branchSQL(alias)}=$${args.length}`;
}
function query(employee,sa,search='',page='1'){
 if(!/^[1-9]\d*$/.test(String(sa)))throw Object.assign(Error('กรุณาเลือก SA'),{status:400});
 if(!/^[1-9]\d{0,5}$/.test(String(page)))throw Object.assign(Error('หน้าข้อมูลไม่ถูกต้อง'),{status:400});
 if(typeof search!=='string'||search.length>100)throw Object.assign(Error('คำค้นยาวเกินไป'),{status:400});
 const args=[String(sa)],conditions=[`(r.sa_owner_employee_id::text=$1 OR (r.sa_owner_employee_id IS NULL AND lower(btrim(r.sa_owner))=lower(btrim(e.employee_name))))`,`${branchSQL('r')}=${branchSQL('e')}`,scope(employee,'r',args)];
 if(search.trim()){args.push('%'+search.trim().replace(/[\\%_]/g,c=>'\\'+c)+'%');const p='$'+args.length;conditions.push(`(r.customer_name ILIKE ${p} OR r.car_plate ILIKE ${p} OR r.qt_no ILIKE ${p} OR r.so_no ILIKE ${p} OR r.id::text ILIKE ${p})`);}
 const from=` FROM public.rizenicreport r JOIN public.rizenicemployeemaster e ON e.employee_id::text=$1 WHERE ${conditions.join(' AND ')}`;
 return {args,from,offset:(Number(page)-1)*20};
}
module.exports={branchSQL,scope,query};
