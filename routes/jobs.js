const {ensureInsuranceSubmission,required:requiresInsurance}=require('../services/insurance_submission');
const {employeeFor}=require('../services/tracking_context');
const {tableColumns,inProcessCondition}=require('../services/job_table_query');
const {resolveAssignment,saveAssignment}=require('../services/sa_assignment');
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
router.use(require('./order_search'));
const {withBooking,quotaTransaction,loadBooking,validateQuota,quotaError}=require('../services/quota');
const { google } = require('googleapis');

// ==========================================
// 📁 ตั้งค่า Google Drive API & Helper Function (OAuth 2.0)
// ==========================================

// ดึง OAuth Client instance ที่เก็บบันทึก Refresh Token ใน DB
async function getOAuth2DriveClient() {
    const configRes = await pool.query('SELECT refresh_token FROM drive_config WHERE is_active = true AND refresh_token IS NOT NULL LIMIT 1');
    if (configRes.rows.length === 0) {
        throw new Error('ยังไม่ได้กดเชื่อมต่อ Google Drive (OAuth) ในหน้า Admin ครับ');
    }

    const refreshToken = configRes.rows[0].refresh_token;
    const oauth2Client = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        process.env.GOOGLE_REDIRECT_URI
    );

    oauth2Client.setCredentials({ refresh_token: refreshToken });
    return google.drive({ version: 'v3', auth: oauth2Client });
}

async function createFolderInDrive(folderName, parentFolderId) {
    const drive = await getOAuth2DriveClient();
    const fileMetadata = {
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
        parents: parentFolderId ? [parentFolderId] : []
    };
    try {
        const file = await drive.files.create({
            resource: fileMetadata,
            fields: 'id, webViewLink'
        });
        return file.data;
    } catch (err) {
        console.error('Drive API Error:', err.message);
        throw err;
    }
}

router.get('/quotas', async (req, res) => { try { res.json((await pool.query('SELECT * FROM rizenic_quotas ORDER BY quota_type ASC, quota_date DESC NULLS LAST, id DESC')).rows); } catch (e) { res.status(500).json({ error: e.message }); } });
router.post('/quotas', async (req, res) => { try { const d = req.body; const result = await quotaTransaction(pool,client=>client.query(`INSERT INTO rizenic_quotas (quota_type, quota_date, branch_name, quota_arrived, quota_target, quota_delivery, quota_main_parts, quota_sub_parts) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *;`, [d.quota_type || 'default', d.quota_type === 'special' ? d.quota_date : null, d.branch_name, parseInt(d.quota_arrived) || 0, parseInt(d.quota_target) || 0, parseInt(d.quota_delivery) || 0, parseInt(d.quota_main_parts) || 0, parseInt(d.quota_sub_parts) || 0])); res.status(201).json({ success: true, data: result.rows[0] }); } catch (e) { res.status(500).json({ error: e.message }); } });
router.put('/quotas/:id', async (req, res) => { try { const d = req.body; await quotaTransaction(pool,client=>client.query(`UPDATE rizenic_quotas SET quota_type=$1, quota_date=$2, branch_name=$3, quota_arrived=$4, quota_target=$5, quota_delivery=$6, quota_main_parts=$7, quota_sub_parts=$8 WHERE id=$9;`, [d.quota_type || 'default', d.quota_type === 'special' ? d.quota_date : null, d.branch_name, parseInt(d.quota_arrived) || 0, parseInt(d.quota_target) || 0, parseInt(d.quota_delivery) || 0, parseInt(d.quota_main_parts) || 0, parseInt(d.quota_sub_parts) || 0, req.params.id])); res.json({ success: true }); } catch (e) { res.status(500).json({ error: e.message }); } });
router.delete('/quotas/:id', async (req, res) => { try { await quotaTransaction(pool,client=>client.query('DELETE FROM rizenic_quotas WHERE id = $1', [req.params.id])); res.json({ success: true }); } catch (e) { res.status(500).json({ error: e.message }); } });

const BOARD_FIELDS = [
  'id', 'branch_name', 'department_routing', 'job_status', 'sa_owner', 'sa_owner_employee_id', 'sa_collaborator_employee_ids',
  'customer_name', 'phone_number', 'car_plate', 'car_brand', 'car_model', 'vin_no',
  'damage_level', 'arrived_date', 'contact_date', 'target_finish_date',
  'repair_finish_date', 'delivery_date', 'repair_notes',
  'station_ready', 'station_pak', 'station_film', 'station_kraj', 'station_mag',
  'station_qc', 'station_kat', 'station_prak', 'station_pon', 'station_puan',
  'station_pou', 'station_kho'
].join(', ');

const TABLE_FIELDS=Array.from(new Set((BOARD_FIELDS+',customer_type,payment_type,main_part_name,main_part_qty,sub_part_name,sub_part_qty,cost_labor,cost_part,cost_external,notes,qt_no,so_no,bl_no,ivn_no,billing_date,epc_no,part_status,order_part_date,est_part_date,ordered_part_names,is_parked,car_color,appointment_date').split(',').map(s=>s.trim()))).join(',');

router.post('/quota-check',async(req,res)=>{
 try{const {id,...proposed}=req.body;
  const result=await quotaTransaction(pool,async client=>{const previous=id?await loadBooking(client,id):null;await validateQuota(client,previous,proposed,id||null);return true;});
  res.json({success:result});
 }catch(error){res.status(error.status||500).json({error:error.status?error.message:'ตรวจโควต้าไม่สำเร็จ กรุณาลองใหม่'});}
});

router.get('/reports/search', async (req, res) => {
  const plate = typeof req.query.plate === 'string' ? req.query.plate.trim() : '';
  if (!plate) return res.status(400).json({ error: 'กรุณาระบุทะเบียนรถ' });
  const rawLimit = req.query.limit ?? '20';
  if (typeof rawLimit !== 'string' || !/^[1-9]\d*$/.test(rawLimit)) {
    return res.status(400).json({ error: 'limit ต้องเป็นจำนวนเต็มบวก' });
  }
  const limit = Math.min(Number(rawLimit), 100);
  const pattern = plate.replace(/[\\%_]/g, char => '\\' + char);
  try {
    const { rows } = await pool.query(
      'SELECT id, car_plate, customer_name, phone_number, car_brand, car_model, vin_no, customer_type FROM rizenicreport WHERE BTRIM(car_plate) ILIKE $1 ORDER BY id DESC LIMIT $2',
      [pattern, limit]
    );
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/reports', async (req, res) => {
  try {
    const { start, end, branch, department, active_only, fields, include_repair_statuses, in_process } = req.query;
    let conditions = []; let params = [];
    if (branch && String(branch).toLowerCase() !== 'all') { params.push(branch); conditions.push(`branch_name = $${params.length}`); }
    if (start && end) {
      params.push(start, end);
      conditions.push(`((arrived_date >= $${params.length-1} AND arrived_date <= $${params.length}) OR (contact_date >= $${params.length-1} AND contact_date <= $${params.length}) OR (job_status NOT IN ('12.ส่งมอบ', '12.ส่งมอบแล้ว', '22.ปิดงาน', '18.ลูกค้ายกเลิก')))`);
    }
    if (typeof department === 'string' && department && department.toLowerCase() !== 'all') {
      params.push(department);
      let condition = 'department_routing = $' + params.length;
      // The station board also shows these jobs before their department is updated.
      if (fields === 'board' && department === 'ซ่อม' && include_repair_statuses === 'true') {
        params.push(['09.จอดรอเข้าซ่อม', '10.กำลังซ่อม', '11.รถซ่อมเสร็จรอส่งมอบ']);
        condition = '(' + condition + ' OR job_status = ANY($' + params.length + '))';
      }
      conditions.push(condition);
    }
    if (active_only === 'true') {
      params.push(['12.ส่งมอบ', '12.ส่งมอบแล้ว', '18.ลูกค้ายกเลิก', '22.ปิดงาน']);
      conditions.push('(job_status IS NULL OR job_status <> ALL($' + params.length + '))');
    }
    const tableKeys=(TABLE_FIELDS+',part_received_all_date,labor_total,part_total,outsource_total,actual_finish_date,model_year,service_visit_no,claim_no,customer_source,arrival_checkin_at,delivery_checkin_at,insurance_checkin_at').split(',').map(k=>k.trim());
    const projection=fields==='table'?await tableColumns(pool,tableKeys):null;
    if(fields==='table'&&in_process==='true')conditions.push('('+inProcessCondition(params,projection.available.has('billing_date'))+')');
    const columns = projection?projection.columns:fields === 'board' ? BOARD_FIELDS : fields === 'quota' ? 'id,branch_name,arrived_date,target_finish_date,delivery_date,main_part_qty,sub_part_qty' : '*';
    const result = await pool.query(`SELECT ${columns} FROM rizenicreport ${conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : ''} ORDER BY id DESC`, params);

    res.json(fields==='table'?result.rows.map(row=>Object.fromEntries(tableKeys.filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]]))):result.rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.delete('/report/:id', async (req, res) => { try { const result = await pool.query('DELETE FROM rizenicreport WHERE id = $1', [req.params.id]); if (result.rowCount > 0) res.json({ success: true }); else res.status(404).json({ error: 'ไม่พบใบงาน' }); } catch (err) { res.status(500).json({ error: err.message }); } });
router.get('/report/:id', async (req, res) => { try { const result = await pool.query('SELECT * FROM rizenicreport WHERE id = $1', [req.params.id]); if(result.rows.length > 0) res.json(result.rows[0]); else res.status(404).json({ error: 'ไม่พบข้อมูล' }); } catch (e) { res.status(500).json({ error: e.message }); } });


async function validateCustomerSource(d, reportId) {
 if(d.service_visit_no!=null&&(typeof d.service_visit_no!=='string'||d.service_visit_no.length>100))return 'Service Visit # ต้องเป็นข้อความไม่เกิน 100 ตัวอักษร';
 if(d.customer_source==null||d.customer_source==='')return null;
 if(typeof d.customer_source!=='string'||d.customer_source.length>100)return 'แหล่งที่มาลูกค้าไม่ถูกต้อง';
 const active=await pool.query('SELECT id FROM customer_sources WHERE name=$1 AND is_active=true',[d.customer_source]);
 if(active.rows.length)return null;
 if(reportId){const previous=await pool.query('SELECT customer_source FROM rizenicreport WHERE id=$1',[reportId]);if(previous.rows[0]?.customer_source===d.customer_source)return null;}
 return 'กรุณาเลือกแหล่งที่มาลูกค้าที่เปิดใช้งาน';
}

router.post('/report', async (req,res)=>{
 try{
  const d=req.body;const checkinEmployee=requiresInsurance(d.job_status)&&d.insurance_submission?await employeeFor(pool,req):null;const sourceError=await validateCustomerSource(d);if(sourceError)return res.status(400).json({error:sourceError});
  const result=await withBooking(pool,null,d,async(client,next)=>{
   Object.assign(d,next);
   const assignment=await resolveAssignment(client,d);
   if(d.car_plate&&d.contact_date){const duplicate=await client.query('SELECT id FROM rizenicreport WHERE car_plate=$1 AND DATE(contact_date)=DATE($2) LIMIT 1',[d.car_plate,d.contact_date]);if(duplicate.rows.length)throw quotaError('ซ้ำ! ใบงานรถคันนี้สร้างแล้ว');}
   const inserted=await client.query(`INSERT INTO rizenicreport (sa_owner, branch_name, customer_name, phone_number, customer_type, car_brand, car_model, vin_no, qt_no, so_no, bl_no, payment_type, damage_level, main_part_name, main_part_qty, sub_part_name, sub_part_qty, cost_labor, cost_part, cost_external, notes, job_status, target_finish_date, actual_finish_date, delivery_date, contact_date, arrived_date, car_plate, epc_no, part_status, order_part_date, est_part_date, ordered_part_names, department_routing, is_parked, car_color, service_visit_no, customer_source, claim_no) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32, $33, $34, $35, $36, $37, $38, $39) RETURNING id;`, [d.sa_owner || null, d.branch_name || 'สำนักงานใหญ่', d.customer_name || null, d.phone_number || null, d.customer_type || null, d.car_brand || null, d.car_model || null, d.vin_no || null, d.qt_no || null, d.so_no || null, d.bl_no || null, d.payment_type || null, d.damage_level || 'เบา', d.main_part_name || null, d.main_part_qty || 0, d.sub_part_name || null, d.sub_part_qty || 0, d.cost_labor || 0, d.cost_part || 0, d.cost_external || 0, d.notes || null, d.job_status || null, d.target_finish_date || null, d.actual_finish_date || null, d.delivery_date || null, d.contact_date || null, d.arrived_date || null, d.car_plate || null, d.epc_no || null, d.part_status || null, d.order_part_date || null, d.est_part_date || null, d.ordered_part_names || null, d.department_routing || 'รอดำเนินการ', d.is_parked || 'ไม่จอดซ่อม', d.car_color || null, d.service_visit_no || null, d.customer_source || null, d.claim_no || null]);
   await saveAssignment(client,inserted.rows[0].id,assignment);await ensureInsuranceSubmission(client,inserted.rows[0].id,d.job_status,d.insurance_submission,checkinEmployee);return inserted;
  });
  res.status(201).json({success:true,insertedId:result.rows[0].id});
 }catch(error){res.status(error.status||500).json({error:error.message});}
});

router.put('/report/:id',async(req,res)=>{
 try{
  const d=req.body;const checkinEmployee=requiresInsurance(d.job_status)&&d.insurance_submission?await employeeFor(pool,req):null;const sourceError=await validateCustomerSource(d,req.params.id);if(sourceError)return res.status(400).json({error:sourceError});
  await withBooking(pool,req.params.id,d,async(client,next)=>{Object.assign(d,next);const assignment=await resolveAssignment(client,d);await client.query(`UPDATE rizenicreport SET sa_owner=$1, branch_name=$2, customer_name=$3, phone_number=$4, customer_type=$5, car_brand=$6, car_model=$7, vin_no=$8, qt_no=$9, so_no=$10, bl_no=$11, payment_type=$12, damage_level=$13, main_part_name=$14, main_part_qty=$15, sub_part_name=$16, sub_part_qty=$17, cost_labor=$18, cost_part=$19, cost_external=$20, notes=$21, job_status=$22, target_finish_date=$23, actual_finish_date=$24, delivery_date=$25, contact_date=$26, arrived_date=$27, car_plate=$28, station_kho=$29, station_pou=$30, station_puan=$31, station_pon=$32, station_prak=$33, station_kat=$34, station_qc=$35, station_mag=$36, station_kraj=$37, station_film=$38, station_pak=$39, station_ready=$40, repair_notes=$41, repair_finish_date=$42, epc_no=$43, part_status=$44, order_part_date=$45, est_part_date=$46, ordered_part_names=$47, department_routing=$48, is_parked=$49, claim_no=$50, car_color=COALESCE($51,car_color),service_visit_no=COALESCE($52,service_visit_no),customer_source=COALESCE($53,customer_source) WHERE id=$54;`, [d.sa_owner || null, d.branch_name || 'สำนักงานใหญ่', d.customer_name || null, d.phone_number || null, d.customer_type || null, d.car_brand || null, d.car_model || null, d.vin_no || null, d.qt_no || null, d.so_no || null, d.bl_no || null, d.payment_type || null, d.damage_level || 'เบา', d.main_part_name || null, d.main_part_qty || 0, d.sub_part_name || null, d.sub_part_qty || 0, d.cost_labor || 0, d.cost_part || 0, d.cost_external || 0, d.notes || null, d.job_status || null, d.target_finish_date || null, d.actual_finish_date || null, d.delivery_date || null, d.contact_date || null, d.arrived_date || null, d.car_plate || null, d.station_kho || false, d.station_pou || false, d.station_puan || false, d.station_pon || false, d.station_prak || false, d.station_kat || false, d.station_qc || false, d.station_mag || false, d.station_kraj || false, d.station_film || false, d.station_pak || false, d.station_ready || false, d.repair_notes || null, d.repair_finish_date || null, d.epc_no || null, d.part_status || null, d.order_part_date || null, d.est_part_date || null, d.ordered_part_names || null, d.department_routing || 'รอดำเนินการ', d.is_parked || 'ไม่จอดซ่อม', d.claim_no || null, d.car_color ?? null, d.service_visit_no ?? null, d.customer_source ?? null, req.params.id]);await saveAssignment(client,req.params.id,assignment);await ensureInsuranceSubmission(client,req.params.id,d.job_status,d.insurance_submission,checkinEmployee);});
  res.json({success:true});
 }catch(error){res.status(error.status||500).json({error:error.message});}
});

router.put('/report/:id/station',async(req,res)=>{
 try{
 const allowed=['station_kho','station_pou','station_puan','station_pon','station_prak','station_kat','station_qc','station_mag','station_kraj','station_film','station_pak','station_ready','repair_notes','repair_finish_date','job_status','department_routing','target_finish_date','delivery_date','main_part_name','sub_part_name','main_part_qty','sub_part_qty'];
 const patch={};for(const key of allowed)if(Object.hasOwn(req.body,key)){let value=req.body[key];if(key.startsWith('station_')){if(typeof value!=='boolean')throw quotaError('ค่าสถานีต้องเป็น true หรือ false');}else if(['main_part_qty','sub_part_qty'].includes(key)){if(!Number.isSafeInteger(value)||value<0)throw quotaError('จำนวนชิ้นงานต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป');}else if(value!==null&&typeof value!=='string')throw quotaError('รูปแบบข้อมูลไม่ถูกต้อง');patch[key]=value===''?null:value;}
 if(!Object.keys(patch).length)throw quotaError('ไม่มีข้อมูลที่อนุญาตให้อัปเดต');
 await withBooking(pool,req.params.id,previous=>({...previous,...Object.fromEntries(['target_finish_date','delivery_date','main_part_qty','sub_part_qty'].filter(k=>Object.hasOwn(patch,k)).map(k=>[k,patch[k]]))}),async(client,next)=>{
 await ensureInsuranceSubmission(client,req.params.id,patch.job_status);
 for(const key of ['target_finish_date','delivery_date'])if(Object.hasOwn(patch,key))patch[key]=next[key];
 const keys=Object.keys(patch),values=keys.map(k=>patch[k]);values.push(req.params.id);
 return client.query('UPDATE rizenicreport SET '+keys.map((k,i)=>k+'=$'+(i+1)).join(',')+' WHERE id=$'+values.length,values);
 });res.json({success:true});
 }catch(error){res.status(error.status||500).json({error:error.message});}
});

router.put('/report/:id/parts',async(req,res)=>{try{
 const {field,name,quantity}=req.body;
 if(!['main_part_name','sub_part_name'].includes(field)||typeof name!=='string'||name.length>250||!Number.isSafeInteger(quantity)||quantity<0)throw quotaError('ข้อมูลชิ้นงานไม่ถูกต้อง');
 const qtyField=field==='main_part_name'?'main_part_qty':'sub_part_qty';
 await withBooking(pool,req.params.id,previous=>({...previous,[qtyField]:quantity}),client=>client.query('UPDATE rizenicreport SET '+field+'=$1,'+qtyField+'=$2 WHERE id=$3',[name||null,quantity,req.params.id]));res.json({success:true});
 }catch(error){res.status(error.status||500).json({error:error.message});}});

router.put('/report/:id/fast-date', async (req, res) => {
  try {
    const { field, value } = req.body;
    if(field==='sa_owner')return res.status(400).json({error:'กรุณาแก้ SA ผ่านฟอร์มใบงาน เพื่อเก็บรหัสผู้รับผิดชอบให้ถูกต้อง'});
    const validFields = ['target_finish_date', 'repair_finish_date', 'delivery_date', 'contact_date', 'arrived_date', 'order_part_date', 'est_part_date', 'appointment_date', 'car_plate', 'notes', 'qt_no', 'so_no', 'bl_no', 'sa_owner', 'damage_level', 'job_status','repair_notes', 'billing_date', 'ivn_no', 'cost_labor', 'cost_part', 'cost_external', 'department_routing', 'is_parked', 'customer_type', 'payment_type', 'car_brand', 'car_model', 'vin_no', 'customer_name', 'phone_number', 'customer_phone', 'epc_no', 'quotation_no', 'job_order_no', 'insurance_pay_date','car_color'];
    if (!validFields.includes(field)) return res.status(400).json({ error: 'ไม่อนุญาต' });
    let safeValue = value || null;
    if (['cost_labor', 'cost_part', 'cost_external'].includes(field)) safeValue = parseFloat(value) || 0;
    if(['arrived_date','target_finish_date','delivery_date'].includes(field)){
      await withBooking(pool,req.params.id,previous=>({...previous,[field]:safeValue}),(client,next)=>client.query(`UPDATE rizenicreport SET ${field}=$1 WHERE id=$2`,[next[field],req.params.id]));
      return res.json({success:true});
    }
    if (field === 'job_status') {
        await quotaTransaction(pool,async client=>{
        await ensureInsuranceSubmission(client,req.params.id,value);
        const statusRes = await client.query('SELECT department FROM rizenicstatusmaster WHERE status_name = $1', [value]);
        if (statusRes.rows.length > 0) {
            const newDepartment = statusRes.rows[0].department;
            await client.query(`UPDATE rizenicreport SET job_status = $1, department_routing = $2 WHERE id = $3`, [value, newDepartment, req.params.id]);
            return newDepartment;
        }
        await client.query('UPDATE rizenicreport SET job_status=$1 WHERE id=$2',[safeValue,req.params.id]);
        }).then(department=>res.json({success:true,...(department?{department_routing:department}:{})}));return;
    }
    await pool.query(`UPDATE rizenicreport SET ${field} = $1 WHERE id = $2`, [safeValue, req.params.id]);
    res.json({ success: true });
  } catch (err) { res.status(err.status||500).json({ error: err.message }); }
});

router.post('/inspection', async (req, res) => {
    const d = req.body;
    try {
        const result = await pool.query(`INSERT INTO inspection_reports (job_id, car_plate, branch_name, fuel_level, current_mileage, job_type, job_category, repair_checklist, inventory_checklist, electrical_checklist, car_diagram_image, customer_signature, inspector_signature, notes, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, CURRENT_TIMESTAMP) RETURNING *;`, [d.job_id, d.car_plate, d.branch_name, d.fuel_level || 0, d.current_mileage || 0, d.job_type, d.job_category, JSON.stringify(d.repair_checklist || {}), JSON.stringify(d.inventory_checklist || {}), JSON.stringify(d.electrical_checklist || {}), d.car_diagram_image, d.customer_signature, d.inspector_signature, d.notes]);
        res.json({ success: true, data: result.rows[0] });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

router.get('/inspection/:job_id', async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM inspection_reports WHERE job_id = $1 ORDER BY id DESC LIMIT 1', [req.params.job_id]);
        if (result.rows.length === 0) return res.status(404).json({ success: false, message: 'ไม่พบข้อมูล' });
        res.json({ success: true, data: result.rows[0] });
    } catch (err) { res.status(500).json({ success: false, error: err.message }); }
});

// ==========================================
// 📄 API จัดการรายการย่อย (Line Items) สำหรับ E-Claim
// ==========================================

router.get('/report/:id/eclaim-items', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM rizenic_eclaim_items WHERE report_id = $1 ORDER BY item_type ASC, item_id ASC', 
      [req.params.id]
    );
    res.json({ success: true, data: result.rows });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/report/:id/eclaim-items', async (req, res) => {
  const client = await pool.connect();
  try {
    const report_id = req.params.id;
    const { items } = req.body;

    await client.query('BEGIN');
    await client.query('DELETE FROM rizenic_eclaim_items WHERE report_id = $1', [report_id]);

    if (items && Array.isArray(items) && items.length > 0) {
      const insertQuery = `
        INSERT INTO rizenic_eclaim_items (
          report_id, item_type, part_no, item_name_th, qty, unit_price,
          total_before_discount, discount_amount, total_after_discount,
          damage_level, part_ship, scrap_return, status, comment
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      `;
      
      for (const item of items) {
        await client.query(insertQuery, [
          report_id,
          item.item_type || 'P',
          item.part_no || null,
          item.item_name_th || 'ไม่ระบุชื่อ',
          parseInt(item.qty) || 1,
          parseFloat(item.unit_price) || 0.00,
          parseFloat(item.total_before_discount) || 0.00,
          parseFloat(item.discount_amount) || 0.00,
          parseFloat(item.total_after_discount) || 0.00,
          item.damage_level || 'เบา',
          item.part_ship || 'garage',
          item.scrap_return || '0',
          item.status || 'pending',
          item.comment || null
        ]);
      }
    }

    await client.query('COMMIT');
    res.json({ success: true, message: 'บันทึกรายการ Line Items สำเร็จ' });
  } catch (e) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: e.message });
  } finally {
    client.release();
  }
});

router.get('/report/:id/eclaim-details', async (req, res) => {
  try {
    const report_id = req.params.id;
    const result = await pool.query('SELECT * FROM rizenic_eclaim_details WHERE report_id = $1', [report_id]);
    if (result.rows.length > 0) {
      res.json({ success: true, data: result.rows[0] });
    } else {
      res.json({ success: true, data: null });
    }
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.post('/report/:id/eclaim-details', async (req, res) => {
  try {
    const report_id = parseInt(req.params.id, 10);
    const d = req.body;

    const safeInt = (val) => {
      if (val === null || val === undefined || val === '') return null;
      const parsed = parseInt(val, 10);
      return isNaN(parsed) ? null : parsed;
    };

    const safeNum = (val) => {
      if (val === null || val === undefined || val === '') return 0;
      const parsed = parseFloat(val);
      return isNaN(parsed) ? 0 : parsed;
    };

    const safeDate = (val) => {
      if (!val || typeof val !== 'string' || val.trim() === '') return null;
      return val.trim();
    };

    const p = {
      car_province: d.eclaim_province || null,
      car_type: d.eclaim_car_type || null,
      model_year: d.eclaim_year || null,
      trim_level: d.eclaim_trim || null,
      engine_no: d.eclaim_engine_no || null,
      car_color: d.eclaim_car_color || null,
      paint_type_id: safeInt(d.eclaim_paint_type),
      car_km: safeInt(d.eclaim_mileage),
      engine_cc: safeInt(d.eclaim_cc),
      car_condition_id: safeInt(d.eclaim_condition),
      car_iden: d.eclaim_party || null,
      car_iden_no: d.eclaim_accident_no ? String(d.eclaim_accident_no) : '1',
      deduction_src: d.eclaim_deduction_src || null,
      deduction_amount: safeNum(d.eclaim_deduction_amount),
      deductible: safeNum(d.eclaim_deductible),
      policy_no: d.eclaim_policy_no || null,
      policy_type_id: safeInt(d.eclaim_policy_type),
      insuree_name: d.eclaim_insuree_name || null,
      claim_no: d.eclaim_claim_no || null,
      insured_value: safeNum(d.eclaim_insured_value),
      claim_ref_no: d.eclaim_claim_ref_no || null,
      claim_notify_date: safeDate(d.eclaim_notify_date),
      accident_occ_date: safeDate(d.eclaim_accident_date),
      driver_name: d.eclaim_driver_name || null,
      driver_idcard: d.eclaim_driver_idcard || null,
      driver_license_no: d.eclaim_driver_license || null,
      driver_phone: d.eclaim_driver_phone || null,
      bring_date: safeDate(d.eclaim_bring_date),
      bring_name: d.eclaim_bring_name || null,
      bring_phone: d.eclaim_bring_phone || null,
      get_car_name: d.eclaim_get_car_name || null,
      get_car_phone: d.eclaim_get_car_phone || null
    };

    const existing = await pool.query('SELECT report_id FROM rizenic_eclaim_details WHERE report_id = $1', [report_id]);

    if (existing.rows.length > 0) {
      const updateQuery = `
        UPDATE rizenic_eclaim_details SET
          car_province = $1, car_type = $2, model_year = $3, trim_level = $4, engine_no = $5,
          car_color = $6, paint_type_id = $7, car_km = $8, engine_cc = $9, car_condition_id = $10,
          car_iden = $11, car_iden_no = $12, deduction_src = $13, deduction_amount = $14, deductible = $15,
          policy_no = $16, policy_type_id = $17, insuree_name = $18, claim_no = $19, insured_value = $20,
          claim_ref_no = $21, claim_notify_date = $22, accident_occ_date = $23, driver_name = $24,
          driver_idcard = $25, driver_license_no = $26, driver_phone = $27, bring_date = $28,
          bring_name = $29, bring_phone = $30, get_car_name = $31, get_car_phone = $32, updated_at = CURRENT_TIMESTAMP
        WHERE report_id = $33
      `;
      await pool.query(updateQuery, [
        p.car_province, p.car_type, p.model_year, p.trim_level, p.engine_no,
        p.car_color, p.paint_type_id, p.car_km, p.engine_cc, p.car_condition_id,
        p.car_iden, p.car_iden_no, p.deduction_src, p.deduction_amount, p.deductible,
        p.policy_no, p.policy_type_id, p.insuree_name, p.claim_no, p.insured_value,
        p.claim_ref_no, p.claim_notify_date, p.accident_occ_date, p.driver_name,
        p.driver_idcard, p.driver_license_no, p.driver_phone, p.bring_date,
        p.bring_name, p.bring_phone, p.get_car_name, p.get_car_phone, report_id
      ]);
    } else {
      const insertQuery = `
        INSERT INTO rizenic_eclaim_details (
          report_id, car_province, car_type, model_year, trim_level, engine_no, car_color, paint_type_id,
          car_km, engine_cc, car_condition_id, car_iden, car_iden_no, deduction_src, deduction_amount,
          deductible, policy_no, policy_type_id, insuree_name, claim_no, insured_value, claim_ref_no,
          claim_notify_date, accident_occ_date, driver_name, driver_idcard, driver_license_no, driver_phone,
          bring_date, bring_name, bring_phone, get_car_name, get_car_phone
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32, $33)
      `;
      await pool.query(insertQuery, [
        report_id, p.car_province, p.car_type, p.model_year, p.trim_level, p.engine_no, p.car_color, p.paint_type_id,
        p.car_km, p.engine_cc, p.car_condition_id, p.car_iden, p.car_iden_no, p.deduction_src, p.deduction_amount,
        p.deductible, p.policy_no, p.policy_type_id, p.insuree_name, p.claim_no, p.insured_value, p.claim_ref_no,
        p.claim_notify_date, p.accident_occ_date, p.driver_name, p.driver_idcard, p.driver_license_no, p.driver_phone,
        p.bring_date, p.bring_name, p.bring_phone, p.get_car_name, p.get_car_phone
      ]);
    }

    res.json({ success: true, message: 'บันทึกข้อมูล E-Claim Details สำเร็จ' });
  } catch (error) {
    console.error('Eclaim Details Save Error:', error);
    res.status(500).json({ error: error.message });
  }
});

// ==========================================
// 📥 API Export ไฟล์ XML รูปแบบ EMCS (E-Claim)
// ==========================================
router.get('/report/:id/export-xml', async (req, res) => {
  try {
    const report_id = req.params.id;

    const reportRes = await pool.query('SELECT * FROM rizenicreport WHERE id = $1', [report_id]);
    const eclaimRes = await pool.query('SELECT * FROM rizenic_eclaim_details WHERE report_id = $1', [report_id]);
    const itemsRes = await pool.query('SELECT * FROM rizenic_eclaim_items WHERE report_id = $1 ORDER BY item_type ASC, item_id ASC', [report_id]);

    if (reportRes.rows.length === 0) return res.status(404).json({ error: 'ไม่พบข้อมูลใบงานนี้' });

    const report = reportRes.rows[0];
    const eclaim = eclaimRes.rows.length > 0 ? eclaimRes.rows[0] : {};
    const items = itemsRes.rows;

    const escapeXML = (str) => {
      if (!str) return '';
      return String(str).replace(/[<>&'"]/g, (c) => {
        switch (c) { case '<': return '&lt;'; case '>': return '&gt;'; case '&': return '&amp;'; case '\'': return '&apos;'; case '"': return '&quot;'; default: return c; }
      });
    };

    const formatDate = (dateStr) => {
      if (!dateStr) return '';
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return String(dateStr).split('T')[0];
      return d.toISOString().split('T')[0];
    };

    let estimateDays = 0;
    if (report.arrived_date && report.target_finish_date) {
      const start = new Date(report.arrived_date);
      const end = new Date(report.target_finish_date);
      estimateDays = Math.max(0, Math.floor((end - start) / (1000 * 60 * 60 * 24)));
    }

    const labors = items.filter(item => item.item_type === 'L');
    const parts = items.filter(item => item.item_type === 'P');

    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<TXN_CLAIM>\n`;
    
    xml += `  <c_car_regno>${escapeXML(report.car_plate)}</c_car_regno>\n`;
    xml += `  <car_provincename>${escapeXML(eclaim.car_province)}</car_provincename>\n`;
    xml += `  <ctype_code>${escapeXML(eclaim.car_type)}</ctype_code>\n`;
    xml += `  <chassino>${escapeXML(report.vin_no)}</chassino>\n`;
    xml += `  <c_engineno>${escapeXML(eclaim.engine_no)}</c_engineno>\n`;
    xml += `  <cmfg>${escapeXML(report.car_brand)}</cmfg>\n`;
    xml += `  <cmodel>${escapeXML(report.car_model)}</cmodel>\n`;
    xml += `  <ctrimlevel>${escapeXML(eclaim.trim_level)}</ctrimlevel>\n`;
    xml += `  <c_dstyear>${escapeXML(eclaim.model_year)}</c_dstyear>\n`;
    xml += `  <carcolor>${escapeXML(eclaim.car_color)}</carcolor>\n`;
    xml += `  <cpt_id>${escapeXML(eclaim.paint_type_id)}</cpt_id>\n`;
    xml += `  <car_km>${escapeXML(eclaim.car_km)}</car_km>\n`;
    xml += `  <c_engsize>${escapeXML(eclaim.engine_cc)}</c_engsize>\n`;
    xml += `  <car_desc_id>${escapeXML(eclaim.car_condition_id !== null && eclaim.car_condition_id !== '' ? eclaim.car_condition_id : '0')}</car_desc_id>\n`;
    xml += `  <cariden>${escapeXML(eclaim.car_iden || 'own')}</cariden>\n`;
    xml += `  <caridenno>${escapeXML(eclaim.car_iden_no || '1')}</caridenno>\n`;
    
    xml += `  <rep_bring_name>${escapeXML(eclaim.bring_name || report.customer_name)}</rep_bring_name>\n`;
    xml += `  <rep_get_name>${escapeXML(eclaim.get_car_name || report.sa_owner)}</rep_get_name>\n`;
    xml += `  <jobno>${escapeXML(report.id)}</jobno>\n`;
    xml += `  <rep_estimate_days>${estimateDays}</rep_estimate_days>\n`;
    xml += `  <rep_estimate_date>${formatDate(report.target_finish_date)}</rep_estimate_date>\n`;

    xml += `  <acc_policy_no>${escapeXML(eclaim.policy_no)}</acc_policy_no>\n`;
    xml += `  <acc_policy_type_id>${escapeXML(eclaim.policy_type_id)}</acc_policy_type_id>\n`;
    xml += `  <acc_insuree_name>${escapeXML(eclaim.insuree_name)}</acc_insuree_name>\n`;
    xml += `  <ref_claim_no>${escapeXML(eclaim.claim_no)}</ref_claim_no>\n`;
    xml += `  <acc_claimref_no>${escapeXML(eclaim.claim_ref_no)}</acc_claimref_no>\n`;
    
    if (labors.length > 0) {
      xml += `  <LABOR_ITEMS>\n`;
      labors.forEach(l => {
        xml += `    <ITEM>\n`;
        xml += `      <t_gendesc>${escapeXML(l.item_name_th)}</t_gendesc>\n`;
        xml += `      <rep_level>${escapeXML(l.damage_level)}</rep_level>\n`;
        xml += `      <rep_price>${escapeXML(l.total_after_discount)}</rep_price>\n`;
        xml += `    </ITEM>\n`;
      });
      xml += `  </LABOR_ITEMS>\n`;
    }

    if (parts.length > 0) {
      xml += `  <PART_ITEMS>\n`;
      parts.forEach(p => {
        xml += `    <ITEM>\n`;
        xml += `      <cmfgpartno>${escapeXML(p.part_no)}</cmfgpartno>\n`;
        xml += `      <t_partdesc>${escapeXML(p.item_name_th)}</t_partdesc>\n`;
        xml += `      <fprice>${escapeXML(p.unit_price)}</fprice>\n`;
        xml += `      <partnumber>${escapeXML(p.qty)}</partnumber>\n`;
        xml += `      <rep_edit_price>${escapeXML(p.total_after_discount)}</rep_edit_price>\n`;
        xml += `      <part_ship>${escapeXML(p.part_ship || 'garage')}</part_ship>\n`;
        xml += `      <scrap_return>${escapeXML(p.scrap_return || '0')}</scrap_return>\n`;
        xml += `    </ITEM>\n`;
      });
      xml += `  </PART_ITEMS>\n`;
    }

    xml += `</TXN_CLAIM>`;

    res.set('Content-Type', 'application/xml');
    res.attachment(`EMCS_Claim_Job_${report_id}.xml`);
    res.send(xml);

  } catch (error) { res.status(500).json({ error: error.message }); }
});

// =========================================================
// 🚀 1. API สร้างโครงสร้างโฟลเดอร์ Google Drive สำหรับใบงาน (ป้องกันการสร้างซ้ำ)
// =========================================================
router.post('/report/:id/create-drive-folder', async (req, res) => {
    const reportId = req.params.id;
    const { car_plate, arrived_date } = req.body;

    try {
        const configRes = await pool.query('SELECT drive_folder_id FROM drive_config WHERE is_active = true LIMIT 1');
        if (configRes.rows.length === 0) {
            return res.status(400).json({ error: 'ยังไม่ได้ตั้งค่า Google Drive ในระบบหลังบ้าน' });
        }
        
        const activeRootFolderId = configRes.rows[0].drive_folder_id;
        const mainFolderName = `${car_plate}_${arrived_date || new Date().toISOString().split('T')[0]}`;

        // 1. สร้าง Main Folder หลัก
        const mainFolder = await createFolderInDrive(mainFolderName, activeRootFolderId);

        // 2. สร้างโฟลเดอร์ Internal (ฝั่งช่าง)
        const internalFolder = await createFolderInDrive('01_Internal_ซ่อม', mainFolder.id);
        const intRepair = await createFolderInDrive('2_ระหว่างซ่อม', internalFolder.id);
        await createFolderInDrive('1_ก่อนซ่อม', internalFolder.id);
        await createFolderInDrive('3_หลังซ่อม_เสร็จ', internalFolder.id);

        // 3. สร้างโฟลเดอร์ Customer_View (ฝั่งลูกค้า)
        const customerFolder = await createFolderInDrive('02_Customer_View', mainFolder.id);
        const custBefore = await createFolderInDrive('1_สภาพรถก่อนซ่อม', customerFolder.id);
        const custRepair = await createFolderInDrive('2_อัปเดตงานซ่อม', customerFolder.id);
        const custAfter = await createFolderInDrive('3_รถของคุณพร้อมแล้ว', customerFolder.id);

        // 🌟 สร้าง Map จับลิงก์แยกตาม Key สถานีสำหรับลูกค้า
        const customerStationLinks = {
            'before': custBefore.webViewLink,
            'after': custAfter.webViewLink
        };

        const repairStations = [
            { key: 'kho', name: '01_เคาะ' },
            { key: 'pou', name: '02_โป๊ว' },
            { key: 'puan', name: '03_เตรียมพื้น' },
            { key: 'pon', name: '04_พ่นสี' },
            { key: 'prak', name: '05_ประกอบ' },
            { key: 'kat', name: '06_ขัดสี' },
            { key: 'qc', name: '07_QC' },
            { key: 'ready', name: '08_พร้อมส่งมอบ' }
        ];

        // วนลูปสร้างสถานีย่อยฝั่งช่าง และฝั่งลูกค้า
        for (const st of repairStations) {
            await createFolderInDrive(st.name, intRepair.id);
            const custStFolder = await createFolderInDrive(st.name, custRepair.id);
            
            // เก็บลิงก์โฟลเดอร์สถานีนี้ของฝั่งลูกค้าไว้ใน Object
            customerStationLinks[st.key] = custStFolder.webViewLink;
        }

        // 🌟 บันทึกลิงก์ทั้งหมดลง Neon DB
        await pool.query(
            'UPDATE rizenicreport SET drive_folder_link = $1, customer_drive_link = $2, customer_station_links = $3 WHERE id = $4',
            [mainFolder.webViewLink, customerFolder.webViewLink, JSON.stringify(customerStationLinks), reportId]
        );

        res.json({
            success: true,
            already_exists: false,
            drive_folder_url: mainFolder.webViewLink,
            customer_drive_url: customerFolder.webViewLink,
            station_links: customerStationLinks
        });

    } catch (err) {
        console.error('Create Drive Folder Error:', err);
        res.status(500).json({ error: err.message || 'เกิดข้อผิดพลาดในการสร้างโฟลเดอร์ Google Drive' });
    }
});
module.exports = router;
