const API_BASE_URL = window.location.origin;
let globalCarData = [];
let globalStatuses = [];
let currentEditingJob = null; 

let repairBodyPartsList = { main: [], sub: [] };
let selectedBodyParts = { main: [], sub: [] };

function getJobBranchForSave() {
    return (document.getElementById('sa_report_id')?.value ? currentEditingJob?.branch_name : null) || sessionStorage.getItem('emp_branch') || 'สำนักงานใหญ่';
}

document.addEventListener('DOMContentLoaded', () => {
    if(sessionStorage.getItem('isLoggedIn') !== 'true') {
        const loginScr = document.getElementById('login-screen');
        const mainApp = document.getElementById('main-app');
        if (loginScr) loginScr.classList.remove('hidden');
        if (mainApp) mainApp.classList.add('hidden');
        return;
    }

    // 🚗 ระบบเปลี่ยนสถานะจอดซ่อมอัตโนมัติตาม Job Status
    const jobStatusInput = document.getElementById('job_status');
    const isParkedInput = document.getElementById('park_status');

    if (jobStatusInput && isParkedInput) {
        jobStatusInput.addEventListener('change', function() {
            const statusValue = this.value;
            const parkedStatuses = [
                '09.จอดรอเข้าซ่อม',
                '10.กำลังซ่อม',
                '11.รถซ่อมเสร็จรอส่งมอบ',
                '20.จอดซ่อม TC',
                '23.รื้อตรวจสอบความเสียหาย'
            ];

            const shouldBeParked = parkedStatuses.some(s => statusValue.includes(s));
            if(/^21\./.test(statusValue))return;
            if (shouldBeParked) {
                isParkedInput.value = 'จอดซ่อม';
            } else {
                isParkedInput.value = 'ไม่จอดซ่อม';
            }
        });
    }

    enterApp();
});

function logout() {
    sessionStorage.clear();
    window.location.reload();
}

function formatToThaiDate(isoStr) {
    if (!isoStr) return '';
    const parts = String(isoStr).split('T')[0].split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return isoStr;
}

function updateTargetDateSuggestion() {
    const suggestionEl = document.getElementById('target_date_suggestion');
    if (!suggestionEl) return;

    const damageLevel = document.getElementById('damage_level')?.value || 'เบา';
    const cleanMainParts = selectedBodyParts.main.filter(p => !p.includes('ไม่ชิ้นงาน'));
    const mainQty = cleanMainParts.length;
    const hasGlass = cleanMainParts.some(p => p.includes('กระจก')) || selectedBodyParts.sub.some(p => p.includes('กระจก'));

    if (mainQty === 0) {
        suggestionEl.innerHTML = '';
        suggestionEl.classList.add('hidden');
        return;
    }

    let days = 0;
    if (mainQty === 1) days = 3;
    else if (mainQty === 2) days = 5;
    else if (mainQty >= 3) days = 5 + (mainQty - 2);

    let msg = `💡 แนะนำ: ทำสีชิ้นหลัก ${mainQty} ชิ้น ควรใช้เวลาซ่อม <b>${days} วัน</b>`;
    let colorClass = "text-blue-600";

    if (damageLevel === 'หนัก') {
        msg = `⚠️ แผลหนัก: กรุณาประเมินวันซ่อมตามหน้างานจริง`;
        colorClass = "text-rose-600";
    } else if (hasGlass) {
        msg = `⚠️ มีงานกระจก: แนะนำ <b>${days} วัน</b> + ประเมินเวลาเผื่อกระจก`;
        colorClass = "text-amber-600 border-amber-200 bg-amber-50";
    }

    suggestionEl.innerHTML = `<span class="${colorClass}">${msg}</span>`;
    suggestionEl.classList.remove('hidden');
}

function selectDamage(level) {
    const dmgInput = document.getElementById('damage_level');
    if (dmgInput) dmgInput.value = level;

    const b = document.getElementById('dmg_btn_เบา');
    const m = document.getElementById('dmg_btn_กลาง');
    const h = document.getElementById('dmg_btn_หนัก');

    if (b) b.className = 'dmg-btn dmg-btn-light'; 
    if (m) m.className = 'dmg-btn dmg-btn-medium'; 
    if (h) h.className = 'dmg-btn dmg-btn-heavy';

    if(level === 'เบา' && b) b.className = 'dmg-btn bg-emerald-600 text-white border-emerald-700 shadow-md scale-[1.02]';
    if(level === 'กลาง' && m) m.className = 'dmg-btn bg-amber-500 text-slate-900 border-amber-600 shadow-md scale-[1.02]';
    if(level === 'หนัก' && h) h.className = 'dmg-btn bg-rose-600 text-white border-rose-700 shadow-md scale-[1.02]';

    updateTargetDateSuggestion(); 
}

async function handleLogin(e) {
    e.preventDefault();
    const userEl = document.getElementById('login_user');
    const passEl = document.getElementById('login_pass');

    if (!userEl || !passEl) return alert('❌ ไม่พบช่องกรอกข้อมูล');

    try {
        const res = await fetch(`${API_BASE_URL}/api/login`, { 
            method: 'POST', 
            headers: { 'Content-Type': 'application/json' }, 
            body: JSON.stringify({ username: userEl.value, password: passEl.value }) 
        });
        const data = await res.json();

        if (data.success) {
            const emp = data.employee || {};
            sessionStorage.setItem('employee_id',String(emp.employee_id||''));sessionStorage.setItem('emp_username',userEl.value);sessionStorage.setItem('employee_session_error',data.tracking_session_error||'');
            if(data.employee_session)sessionStorage.setItem('employee_session',data.employee_session);else sessionStorage.removeItem('employee_session');
            sessionStorage.setItem('isLoggedIn', 'true'); 
            sessionStorage.setItem('emp_name', emp.employee_name || userEl.value);
            sessionStorage.setItem('emp_role', emp.employee_role || 'SA'); 
            sessionStorage.setItem('emp_branch', emp.branch_name || 'สำนักงานใหญ่');

            const defaultAccess = 'dashboard,jobs,jobs_table,repair,parts,finance,admin,audit,history,index';
            sessionStorage.setItem('accessible_pages', emp.accessible_pages || defaultAccess);

            if(window.StaffPortal)StaffPortal.afterLogin();else enterApp();
        } else {
            alert('❌ ' + (data.error || 'เข้าสู่ระบบไม่สำเร็จ'));
        }
    } catch (err) { 
        console.error("Login Error:", err);
        alert('❌ ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้'); 
    }
}

async function enterApp() {
    const loginScr = document.getElementById('login-screen');
    const mainApp = document.getElementById('main-app');

    if (loginScr) loginScr.classList.add('hidden');
    if (mainApp) mainApp.classList.remove('hidden');

    let currentAccess = sessionStorage.getItem('accessible_pages');
    if (!currentAccess || currentAccess.trim() === '') {
        sessionStorage.setItem('accessible_pages', 'dashboard,jobs,jobs_table,repair,parts,finance,admin,audit,history,index');
    }

    const empNameEl = document.getElementById('display_emp_name');
    const branchEl = document.getElementById('display_branch');
    const saOwnerInp = document.getElementById('sa_owner_input');
    const contactDateInp = document.getElementById('contact_date');

    if (empNameEl) empNameEl.innerText = sessionStorage.getItem('emp_name') || 'Admin Test';
    if (branchEl) branchEl.innerText = sessionStorage.getItem('emp_branch') || 'สำนักงานใหญ่';
    if (saOwnerInp) saOwnerInp.value = sessionStorage.getItem('emp_name') || '';
    if (contactDateInp) contactDateInp.value = new Date().toISOString().split('T')[0];

    try {
        if (typeof selectDamage === 'function') selectDamage('เบา'); 
        await loadInitialData(); 
        if (typeof buildPartDatalist === 'function') buildPartDatalist();
        if (typeof checkCrossPageEditMode === 'function') await checkCrossPageEditMode();
    } catch (err) {
        console.error("enterApp Processing Error:", err);
    }
}

async function loadInitialData() {
    try {
        const results = await Promise.allSettled([
            fetch(`${API_BASE_URL}/api/sa-employees`).then(r => {if(!r.ok)throw new Error("โหลดรายชื่อ SA ไม่สำเร็จ");return r.json();}),
            fetch(`${API_BASE_URL}/api/statuses`).then(r => r.json()),
            fetch(`${API_BASE_URL}/api/customer-types`).then(r => r.json()),
            fetch(`${API_BASE_URL}/api/car-models`).then(r => r.json()),
            fetch(`${API_BASE_URL}/api/insurances`).then(r => r.json()),
            fetch(`${API_BASE_URL}/api/body-parts`).then(r => r.json()),
            fetch(`${API_BASE_URL}/api/part-orders`).then(r => r.json())
        ]);

        if (results[0].status === 'fulfilled' && Array.isArray(results[0].value)) {
            const data = results[0].value;
            window.SAAssignment?.setEmployees(data);
        }

        if (results[1].status === 'fulfilled' && Array.isArray(results[1].value)) {
            globalStatuses = results[1].value;
            const statusSelect = document.getElementById('job_status');
            if (statusSelect) {
                statusSelect.innerHTML = '<option value="">-- เลือกสถานะใบงาน --</option>' + 
                    globalStatuses.map(item => `<option value="${item.status_name}">${item.status_name}</option>`).join('');
            }
        }

        if (results[2].status === 'fulfilled' && Array.isArray(results[2].value)) {
            let listEl = document.getElementById('customer_type_list');
            if (listEl) {
                listEl.innerHTML = results[2].value.map(item => `<option value="${item.type_name}">`).join('');
            }
        }

        if (results[3].status === 'fulfilled' && Array.isArray(results[3].value)) {
            globalCarData = results[3].value; 
            const uniqueBrands = [...new Set(globalCarData.map(car => car.car_brand).filter(Boolean))];
            const brandList = document.getElementById('brand_list'); 
            if (brandList) {
                brandList.innerHTML = '';
                uniqueBrands.forEach(brand => brandList.innerHTML += `<option value="${brand}">`);
            }
            updateCarModels('Tesla'); 
        }

        if (results[4].status === 'fulfilled' && Array.isArray(results[4].value)) {
            let listEl = document.getElementById('payment_type_list');
            if (listEl) {
                listEl.innerHTML = results[4].value.map(item => `<option value="${item.insurance_name}">`).join('');
            }
        }

        if (results[5].status === 'fulfilled' && Array.isArray(results[5].value)) {
            const data = results[5].value;
            repairBodyPartsList.main = data.filter(p => p && p.category === 'ชิ้นส่วนหลัก').map(p => p.part_name);
            repairBodyPartsList.sub = data.filter(p => p && p.category === 'ชิ้นส่วนรอง').map(p => p.part_name);
            if (typeof renderBodyPartsUI === 'function') renderBodyPartsUI();
        }

        if (results[6].status === 'fulfilled' && Array.isArray(results[6].value)) {
            window.allPartOrders = results[6].value;
        } else {
            window.allPartOrders = [];
        }

    } catch (err) {
        console.error("Error loading initial data", err);
    }
}

function updateCarModels(brandName) {
    const select = document.getElementById('car_model'); 
    if (!select) return;
    select.innerHTML = '<option value="">-- เลือกรุ่นรถ --</option>';
    globalCarData.filter(car => car.car_brand === brandName).forEach(car => { 
        select.innerHTML += `<option value="${car.car_model}">${car.car_model}</option>`; 
    });
}

function renderBodyPartsUI() {
    const mainContainer = document.getElementById('body_parts_main'); 
    const subContainer = document.getElementById('body_parts_sub');
    if (!mainContainer || !subContainer) return;

    mainContainer.innerHTML = ''; 
    subContainer.innerHTML = '';

    repairBodyPartsList.main.forEach(part => {
        const isSelected = selectedBodyParts.main.includes(part);
        mainContainer.innerHTML += `<span onclick="toggleBodyPart('main', '${part}')" class="part-badge ${isSelected ? 'selected-main' : 'unselected'}">${part}</span>`;
    });
    repairBodyPartsList.sub.forEach(part => {
        const isSelected = selectedBodyParts.sub.includes(part);
        subContainer.innerHTML += `<span onclick="toggleBodyPart('sub', '${part}')" class="part-badge ${isSelected ? 'selected-sub' : 'unselected'}">${part}</span>`;
    });

    const cMain = document.getElementById('count_main');
    const cSub = document.getElementById('count_sub');
    if (cMain) cMain.innerText = selectedBodyParts.main.length;
    if (cSub) cSub.innerText = selectedBodyParts.sub.length;

    autoCalculateDamageLevel();
    updateTargetDateSuggestion(); 
}

function toggleBodyPart(category, partName) {
    const index = selectedBodyParts[category].indexOf(partName);
    if (index > -1) { selectedBodyParts[category].splice(index, 1); } 
    else { selectedBodyParts[category].push(partName); }
    renderBodyPartsUI();
}

function autoCalculateDamageLevel() {
    const validMain = selectedBodyParts.main.filter(p => !p.includes('ไม่ชิ้นงาน'));
    const validSub = selectedBodyParts.sub.filter(p => !p.includes('ไม่ชิ้นงาน'));
    const totalParts = validMain.length + validSub.length;

    if (totalParts >= 1 && totalParts <= 3) { selectDamage('เบา'); } 
    else if (totalParts >= 4 && totalParts <= 7) { selectDamage('กลาง'); } 
    else if (totalParts > 7) { selectDamage('หนัก'); }
}

window.addPipelineRow = function(claim = '', qt = '', so = '', bl = '') {
    const container = document.getElementById('doc_pipeline_container');
    if (!container) return;

    const div = document.createElement('div');
    div.className = "pipeline-set relative bg-white p-5 rounded-2xl border-2 border-slate-200 shadow-sm transition-all hover:border-blue-300";

    div.innerHTML = `
        <div class="flex justify-between items-center mb-3 pb-2 border-b border-slate-100">
            <span class="text-xs font-black text-blue-900 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200">
                <i class="fa-solid fa-folder-tree mr-1"></i> ชุดเอกสารที่ <span class="row-num">1</span>
            </span>
            <button type="button" onclick="this.closest('.pipeline-set').remove(); updatePipelineNumbers();" class="text-slate-300 hover:text-red-500 transition px-2 py-1 text-xs font-bold" title="ลบชุดนี้">
                <i class="fa-solid fa-trash mr-1"></i> ลบชุดนี้
            </button>
        </div>

        <div class="flex flex-col md:flex-row items-stretch justify-between gap-4 relative">
            <div class="hidden md:block absolute top-1/2 left-[10%] right-[10%] h-1 bg-slate-200 -z-10 -translate-y-1/2 rounded-full"></div>

            <div class="flex-1 bg-white p-4 rounded-xl border-2 border-indigo-200 shadow-sm relative z-0 flex flex-col items-center text-center group hover:border-indigo-400 transition-colors">
                <div class="w-10 h-10 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center font-black mb-3 border-2 border-indigo-300 group-hover:scale-110 transition-transform">1</div>
                <label class="label-text text-indigo-800 text-[10px]">เลขที่ เคลม/รับแจ้ง</label>
                <input type="text" class="pipe-claim w-full mt-1 text-center font-mono font-black text-indigo-700 border-b-2 border-indigo-200 focus:border-indigo-500 outline-none bg-transparent py-1 uppercase" placeholder="ระบุเลขที่..." value="${claim}">

            </div>

            <i class="fa-solid fa-chevron-right text-slate-300 md:self-center hidden md:block text-xl"></i>
            <i class="fa-solid fa-chevron-down text-slate-300 self-center md:hidden text-xl"></i>

            <div class="flex-1 bg-white p-4 rounded-xl border-2 border-emerald-200 shadow-sm relative z-0 flex flex-col items-center text-center group hover:border-emerald-400 transition-colors">
                <div class="w-10 h-10 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center font-black mb-3 border-2 border-emerald-300 group-hover:scale-110 transition-transform">2</div>
                <label class="label-text text-emerald-800 text-[10px]">ใบเสนอราคา (QT)</label>
                <input type="text" class="pipe-qt w-full mt-1 text-center font-mono font-black text-emerald-700 border-b-2 border-emerald-200 focus:border-emerald-500 outline-none bg-transparent py-1 uppercase" placeholder="ระบุเลขที่..." value="${qt}">
            </div>

            <i class="fa-solid fa-chevron-right text-slate-300 md:self-center hidden md:block text-xl"></i>
            <i class="fa-solid fa-chevron-down text-slate-300 self-center md:hidden text-xl"></i>

            <div class="flex-1 bg-white p-4 rounded-xl border-2 border-amber-200 shadow-sm relative z-0 flex flex-col items-center text-center group hover:border-amber-400 transition-colors">
                <div class="w-10 h-10 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center font-black mb-3 border-2 border-amber-300 group-hover:scale-110 transition-transform">3</div>
                <label class="label-text text-amber-800 text-[10px]">ใบสั่งซ่อม (SO)</label>
                <input type="text" class="pipe-so w-full mt-1 text-center font-mono font-black text-amber-700 border-b-2 border-amber-200 focus:border-amber-500 outline-none bg-transparent py-1 uppercase" placeholder="ระบุเลขที่..." value="${so}">
            </div>

            <i class="fa-solid fa-chevron-right text-slate-300 md:self-center hidden md:block text-xl"></i>
            <i class="fa-solid fa-chevron-down text-slate-300 self-center md:hidden text-xl"></i>

            <div class="flex-1 bg-slate-50 p-4 rounded-xl border-2 border-slate-200 shadow-inner relative z-0 flex flex-col items-center text-center opacity-80">
                <div class="w-10 h-10 rounded-full bg-slate-200 text-slate-500 flex items-center justify-center font-black mb-3 border-2 border-slate-300"><i class="fa-solid fa-file-invoice-dollar"></i></div>
                <label class="label-text text-slate-600 text-[10px]">ใบวางบิล / แจ้งหนี้ (BL)</label>
                <div class="w-full mt-1 flex flex-col items-center justify-center">
                    <input type="text" class="pipe-bl w-full text-center font-mono font-bold text-slate-500 bg-transparent border-none outline-none py-1" placeholder="-" value="${bl}" readonly title="รอแผนกบัญชีดำเนินการ">
                    <span class="text-[9px] text-slate-400 bg-slate-200 px-2 py-0.5 rounded-full mt-1">ส่วนของบัญชี</span>
                </div>
            </div>
        </div>
    `;
    container.appendChild(div);
    updatePipelineNumbers();
    window.SAActivity?.paint();
};

function updatePipelineNumbers() {
    document.querySelectorAll('.pipeline-set').forEach((row, index) => {
        const numEl = row.querySelector('.row-num');
        if(numEl) numEl.innerText = index + 1;
    });
}

function addDocRow(type = 'QT', val = '') {
    console.log("addDocRow is deprecated. Using new Document Pipeline UI.");
}

async function checkCrossPageEditMode() {
    const idToEdit = sessionStorage.getItem('edit_job_id'); 
    const orderPartsBody = document.getElementById('order_parts_body');
    const container = document.getElementById('doc_pipeline_container');

    if(!idToEdit) {
        if (container) { container.innerHTML = ''; addPipelineRow(); }
        if(orderPartsBody && orderPartsBody.children.length === 0 && typeof addPartRow === 'function') addPartRow();
        document.getElementById('btn_unlink_drive')?.classList.add('hidden');
        return;
    }

    try {
        const res = await fetch(`${API_BASE_URL}/api/report/${idToEdit}`); 
        if (!res.ok) return;
        const job = await res.json();
        currentEditingJob = job; 

        // 🌟 เช็ก drive_folder_link เพื่อแสดง/ซ่อน ปุ่มลบลิงก์หลังรีเฟรชหน้า
        const btnUnlink = document.getElementById('btn_unlink_drive');
        if (btnUnlink) {
            if (job.drive_folder_link && String(job.drive_folder_link).trim() !== '') {
                btnUnlink.classList.remove('hidden');
            } else {
                btnUnlink.classList.add('hidden');
            }
        }

        const saRepId = document.getElementById('sa_report_id');
        const curEditId = document.getElementById('current_editing_id');
        const editBadge = document.getElementById('edit_mode_badge');
        const btnSubSa = document.getElementById('btn_submit_sa');

        if (saRepId) saRepId.value = job.id || idToEdit;
        if (curEditId) curEditId.innerText = job.id || idToEdit;
        if (editBadge) editBadge.classList.remove('hidden'); 
        if (btnSubSa) btnSubSa.innerHTML = '<i class="fa-solid fa-file-pen mr-2"></i> บันทึกอัปเดตใบงานซ่อม';

        const saOwnerInp = document.getElementById('sa_owner_input');
        const custNameInp = document.getElementById('customer_name');
        const phoneInp = document.getElementById('phone_number');
        const carBrandInp = document.getElementById('car_brand');

        window.SAAssignment?.setJob(job);
        if (custNameInp) custNameInp.value = job.customer_name || ''; 
        if (phoneInp) phoneInp.value = job.phone_number || '';
        if (carBrandInp) carBrandInp.value = job.car_brand || 'Tesla';

        await updateCarModels(job.car_brand || 'Tesla');

        const safeSetSelect = (elementId, value) => {
            if (!value) return;
            const el = document.getElementById(elementId);
            if (!el) return;
            if (!el.options) { el.value = value; return; }
            const optionExists = Array.from(el.options).some(opt => opt.value === value);
            if (!optionExists) { el.add(new Option(value, value)); }
            el.value = value;
        };

        const custTypeInp = document.getElementById('customer_type');
        if (custTypeInp) custTypeInp.value = job.customer_type || '';

        const payTypeInp = document.getElementById('payment_type');
        if (payTypeInp) payTypeInp.value = job.payment_type || '';

        safeSetSelect('car_model', job.car_model);
        safeSetSelect('job_status', job.job_status);

        if (job.department_routing) safeSetSelect('department_routing', job.department_routing);
        else autoMapRouting();

        if (job.is_parked) safeSetSelect('park_status', job.is_parked);
        else autoMapRouting(); 

        const notesEl = document.getElementById('notes');
        const carPlateEl = document.getElementById('car_plate');
        const vinEl = document.getElementById('vin_no');

        if (notesEl) notesEl.value = job.notes || '';
        if (carPlateEl) carPlateEl.value = job.car_plate || ''; 
        if (vinEl) vinEl.value = job.vin_no || '';
        document.getElementById('car_color').value = job.car_color || '';
        document.getElementById('model_year').value = job.model_year || '';

        if (container) container.innerHTML = '';

        const claims = job.claim_no ? job.claim_no.split(',').map(s=>s.trim()) : [];
        const qts = job.qt_no ? job.qt_no.split(',').map(s=>s.trim()) : [];
        const sos = job.so_no ? job.so_no.split(',').map(s=>s.trim()) : [];
        const bls = job.bl_no ? job.bl_no.split(',').map(s=>s.trim()) : [];

        const maxLen = Math.max(claims.length, qts.length, sos.length, bls.length, 1);
        for(let i=0; i<maxLen; i++) {
            addPipelineRow(claims[i]||'', qts[i]||'', sos[i]||'', bls[i]||'');
        }

        if (orderPartsBody) orderPartsBody.innerHTML = '';
        if (typeof addPartRow === 'function') addPartRow();

        selectDamage(job.damage_level || 'เบา');
        selectedBodyParts.main = job.main_part_name ? job.main_part_name.split(',').map(s => s.trim()).filter(Boolean) : [];
        selectedBodyParts.sub = job.sub_part_name ? job.sub_part_name.split(',').map(s => s.trim()).filter(Boolean) : [];
        renderBodyPartsUI();

        // 🌟 โหลดข้อมูลรายละเอียดรถ ประกันภัย และรายการประเมินราคา E-Claim เก่ามาแสดง 🌟
        if (typeof loadEclaimDetails === 'function') {
            await loadEclaimDetails(job.id || idToEdit);
        }
        if (typeof loadEclaimItems === 'function') {
            await loadEclaimItems(job.id || idToEdit);
        }

        const stations = ['kho', 'pou', 'puan', 'pon', 'prak', 'kat', 'qc', 'mag', 'kraj', 'film', 'pak', 'ready'];
        stations.forEach(st => {
            const badge = document.getElementById('badge_st_' + st);
            if (badge) {
                if (job[`station_${st}`] === true || job[`station_${st}`] === 'true' || job[`station_${st}`] === 1) {
                    badge.className = 'px-3 py-1.5 rounded-lg text-[11px] font-bold bg-[#00320D] text-amber-400 border border-[#00320D] shadow-md transition-all transform scale-105';
                } else {
                    badge.className = 'px-3 py-1.5 rounded-lg text-[11px] font-bold bg-white text-slate-400 border border-slate-200 shadow-sm transition-all';
                }
            }
        });

        const noteDisplay = document.getElementById('repair_note_display');
        const noteText = document.getElementById('repair_note_text');
        if (job.repair_notes && String(job.repair_notes).trim() !== '') {
            if (noteText) noteText.innerText = job.repair_notes;
            if (noteDisplay) noteDisplay.classList.remove('hidden');
        } else {
            if (noteDisplay) noteDisplay.classList.add('hidden');
            if (noteText) noteText.innerText = '';
        }

        const setDateVal = (elemId, isoVal) => {
            const el = document.getElementById(elemId);
            if (el) el.value = isoVal ? String(isoVal).split('T')[0] : '';
        };
        setDateVal('contact_date', job.contact_date);
        setDateVal('arrived_date', job.arrived_date);
        setDateVal('target_finish_date', job.target_finish_date);
        setDateVal('repair_finish_date', job.repair_finish_date);
        setDateVal('delivery_date', job.delivery_date);
        document.getElementById('service_visit_no').value=job.service_visit_no||'';
        window.SAActivity?.setJob(job);window.TrackingTools?.setJob(job);

        if (job.car_plate && typeof loadPartsTrackingTable === 'function') {
            loadPartsTrackingTable(job.car_plate.trim(), job.id || idToEdit);
        }

    } catch(e) {
        console.error("Error loading job for edit:", e);
    }
}

function cancelEditMode() {
    currentEditingJob = null;
    sessionStorage.removeItem('edit_job_id'); 

    // 🌟 ซ่อนปุ่มลบลิงก์เมื่อเปิดบิลใหม่
    document.getElementById('btn_unlink_drive')?.classList.add('hidden');

    const saForm = document.getElementById('saForm');
    const saRepId = document.getElementById('sa_report_id');
    const editBadge = document.getElementById('edit_mode_badge');
    const btnSubSa = document.getElementById('btn_submit_sa');
    const orderPartsBody = document.getElementById('order_parts_body');
    const trackPartsBody = document.getElementById('track_parts_body');
    const container = document.getElementById('doc_pipeline_container');

    if (saForm) saForm.reset(); 
    if (saRepId) saRepId.value = '';
    if (editBadge) editBadge.classList.add('hidden');
    if (btnSubSa) btnSubSa.innerHTML = '<i class="fa-solid fa-save mr-2"></i> บันทึกข้อมูลและดำเนินการ';

    if (container) { container.innerHTML = ''; addPipelineRow(); }

    if (orderPartsBody) { orderPartsBody.innerHTML = ''; if(typeof addPartRow === 'function') addPartRow(); }
    if (trackPartsBody) trackPartsBody.innerHTML = `<tr><td colspan="12" class="text-center py-8 text-slate-400 text-xs font-bold bg-white">กรุณาบันทึกใบงานเพื่อติดตามสถานะอะไหล่</td></tr>`;

    selectedBodyParts.main = [];
    selectedBodyParts.sub = [];
    renderBodyPartsUI();

    // 🌟 เคลียร์ตาราง E-Claim (Line Items) ตอนกดยกเลิก
    const eclaimBody = document.getElementById('eclaim_items_body');
    if (eclaimBody) {
        eclaimBody.innerHTML = '<tr id="eclaim_empty_row"><td colspan="7" class="text-center py-10 text-purple-400 text-xs font-bold bg-purple-50/20">ยังไม่มีรายการ (กดปุ่ม "นำเข้าไฟล์บัญชี" จากด้านบนเพื่อดึงข้อมูลอัตโนมัติ)</td></tr>';
    }

    selectDamage('เบา');

    const stations = ['kho', 'pou', 'puan', 'pon', 'prak', 'kat', 'qc', 'mag', 'kraj', 'film', 'pak', 'ready'];
    stations.forEach(st => {
        const badge = document.getElementById('badge_st_' + st);
        if (badge) {
            badge.className = 'px-3 py-1.5 rounded-lg text-[11px] font-bold bg-white text-slate-400 border border-slate-200 shadow-sm transition-all';
        }
    });
    const noteDisplay = document.getElementById('repair_note_display');
    if (noteDisplay) noteDisplay.classList.add('hidden');

    const deptRoute = document.getElementById('department_routing');
    const parkStat = document.getElementById('park_status');
    const saOwnerInp = document.getElementById('sa_owner_input');

    // 🌟 เคลียร์ฟิลด์ E-Claim Details
    const resetVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
    resetVal('service_visit_no','');window.SAActivity?.setJob(null);window.TrackingTools?.setJob(null);
    resetVal('car_color', ''); resetVal('model_year', '');
    resetVal('eclaim_province', ''); resetVal('eclaim_car_type', ''); resetVal('eclaim_year', '');
    resetVal('eclaim_trim', ''); resetVal('eclaim_engine_no', ''); resetVal('eclaim_car_color', '');
    resetVal('eclaim_paint_type', ''); resetVal('eclaim_mileage', ''); resetVal('eclaim_cc', '');
    resetVal('eclaim_condition', ''); resetVal('eclaim_party', 'own'); resetVal('eclaim_accident_no', '1');
    resetVal('eclaim_policy_no', ''); resetVal('eclaim_policy_type', ''); resetVal('eclaim_deductible', '0');
    if (deptRoute) deptRoute.value = 'รอดำเนินการ';
    if (parkStat) parkStat.value = 'ไม่จอดซ่อม';
    window.SAAssignment?.setJob(null);
}

async function submitSaForm(event) {
    event.preventDefault();
    const form=document.getElementById('saForm');
    if(form?.dataset.saving==='true')return;
    if(form)form.dataset.saving='true';
    try{return await saveSaFormOnce(event);}finally{if(form)delete form.dataset.saving;}
}

async function saveSaFormOnce(event) {
    event.preventDefault();
    let assignment;try{assignment=window.SAAssignment.payload();}catch(error){alert(error.message);return;}

    const jobStatusCheck = document.getElementById('job_status')?.value || '';
    const arrivedDateCheck = document.getElementById('arrived_date')?.value || '';

    const mandatoryArrivedStatuses = [
        '09.จอดรอเข้าซ่อม', 
        '10.กำลังซ่อม', 
        '11.รถซ่อมเสร็จรอส่งมอบ', 
        '12.ส่งมอบ', 
        '23.รื้อตรวจสอบความเสียหาย'
    ];

    const requiresArrivedDate = mandatoryArrivedStatuses.some(st => jobStatusCheck.includes(st) || jobStatusCheck === st);

    if (requiresArrivedDate && !arrivedDateCheck) {
        alert(`❌ ไม่สามารถบันทึกได้:\nเมื่อรถอยู่ในสถานะ "${jobStatusCheck}"\nกรุณาระบุ "วันที่รถเข้าจอดอู่" (ในข้อ 7) ให้ครบถ้วนด้วยครับ!`);

        const arrInput = document.getElementById('arrived_date');
        if (arrInput) {
            arrInput.focus();
            arrInput.classList.add('ring-4', 'ring-red-500/50', 'border-red-500');
            setTimeout(() => arrInput.classList.remove('ring-4', 'ring-red-500/50', 'border-red-500'), 3000);
        }
        return; 
    }

    let claimArr = [], qtArr = [], soArr = [], blArr = [];
    document.querySelectorAll('.pipeline-set').forEach(row => {
        const claim = row.querySelector('.pipe-claim')?.value?.trim() || '';
        const qt = row.querySelector('.pipe-qt')?.value?.trim() || '';
        const so = row.querySelector('.pipe-so')?.value?.trim() || '';
        const bl = row.querySelector('.pipe-bl')?.value?.trim() || '';

        if(claim || qt || so || bl) {
            claimArr.push(claim);
            qtArr.push(qt);
            soArr.push(so);
            blArr.push(bl);
        }
    });

    const requiredFields = [
        { id: 'contact_date', name: '1. วันที่ติดต่อ' },
        { id: 'sa_owner_input', name: 'SA ผู้รับผิดชอบ' },
        { id: 'customer_name', name: '4. ชื่อลูกค้า' },
        { id: 'customer_type', name: '5. ประเภทลูกค้า' },
        { id: 'payment_type', name: '6. ประเภทการชำระเงิน/ประกัน' },
        { id: 'car_plate', name: '2. ทะเบียนรถ' },
        { id: 'car_brand', name: 'ยี่ห้อรถ' },
        { id: 'vin_no', name: '3. หมายเลขตัวถัง (VIN)' },
        { id: 'job_status', name: 'สถานะใบงาน' }
    ];

    let missingFields = [];
    requiredFields.forEach(field => {
        const el = document.getElementById(field.id);
        if (!el || !el.value.trim()) missingFields.push(field.name);
    });


    if (missingFields.length > 0) { 
        alert(`⚠️ กรุณากรอกข้อมูลบังคับให้ครบถ้วนก่อนบันทึกครับ:\n\n- ` + missingFields.join('\n- ')); 
        return; 
    }

    const modelYear = document.getElementById('model_year')?.value.trim() || '';
    if (modelYear && !/^[0-9]{4}$/.test(modelYear)) { alert('กรุณาระบุปีรถเป็นตัวเลข 4 หลัก'); return; }
    const branchName = getJobBranchForSave();
    const arrivedDate = document.getElementById('arrived_date')?.value || '';
    const targetFinishDate = document.getElementById('target_finish_date')?.value || '';
    const deliveryDate = document.getElementById('delivery_date')?.value || '';

    const cleanMainParts = selectedBodyParts.main.filter(p => !p.includes('ไม่ชิ้นงาน'));
    const cleanSubParts = selectedBodyParts.sub.filter(p => !p.includes('ไม่ชิ้นงาน'));

    const btnSubmit = document.getElementById('btn_submit_sa');
    const oldBtnText = btnSubmit ? btnSubmit.innerHTML : '';

    if (arrivedDate || targetFinishDate || deliveryDate) {
        if (btnSubmit) {
            btnSubmit.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> กำลังตรวจสอบโควต้า...';
            btnSubmit.disabled = true;
        }

        if(typeof checkQuotaBeforeSubmit === 'function') {
            const quotaCheck = await checkQuotaBeforeSubmit(branchName, arrivedDate, targetFinishDate, deliveryDate, cleanMainParts.length, cleanSubParts.length);

            if (quotaCheck !== true) {
                alert(`❌ ไม่สามารถบันทึกได้:\n\n` + quotaCheck + `\n\nกรุณาเลือกวันที่ใหม่ครับ`);
                if (btnSubmit) {
                    btnSubmit.innerHTML = oldBtnText;
                    btnSubmit.disabled = false;
                }
                return;
            }
        }

        if (btnSubmit) btnSubmit.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> กำลังบันทึก...';
    }

    const editId = document.getElementById('sa_report_id')?.value || '';
    const routingDept = document.getElementById('department_routing')?.value || 'รอดำเนินการ';

    let formData = {};
    if (editId && currentEditingJob) { formData = { ...currentEditingJob }; } 
    else {
        formData.appointment_date = null; formData.customer_phone = null; formData.expected_finish_date = null;
        formData.cost_labor = 0; formData.cost_part = 0; formData.cost_external = 0; formData.quotation_no = null;
        formData.job_order_no = null; formData.ivn_no = null;
    }

    Object.assign(formData,assignment);
    formData.branch_name = branchName;
    formData.customer_name = document.getElementById('customer_name')?.value || ''; 
    formData.phone_number = document.getElementById('phone_number')?.value || '';
    formData.customer_type = document.getElementById('customer_type')?.value || ''; 
    formData.car_brand = document.getElementById('car_brand')?.value || '';
    formData.car_model = document.getElementById('car_model')?.value || ''; 
    formData.service_visit_no=document.getElementById('service_visit_no')?.value.trim()||'';
    formData.customer_source=document.getElementById('customer_source')?.value||'';
    formData.vin_no = document.getElementById('vin_no')?.value || '';
    formData.car_color = document.getElementById('car_color')?.value.trim() || '';
    formData.model_year = document.getElementById('model_year')?.value.trim() || '';


    formData.claim_no = claimArr.join(', ');
    formData.qt_no = qtArr.join(', '); 
    formData.so_no = soArr.join(', '); 
    formData.bl_no = blArr.join(', ');

    formData.payment_type = document.getElementById('payment_type')?.value || ''; 
    formData.damage_level = document.getElementById('damage_level')?.value || 'เบา';
    formData.contact_date = document.getElementById('contact_date')?.value || null; 
    formData.arrived_date = arrivedDate || null;
    formData.target_finish_date = targetFinishDate || null; 
    formData.repair_finish_date = document.getElementById('repair_finish_date')?.value || null;
    formData.delivery_date = deliveryDate || null; 
    formData.notes = document.getElementById('notes')?.value || ''; 
    formData.is_parked = document.getElementById('park_status')?.value || 'ไม่จอดซ่อม'; 
    formData.job_status = document.getElementById('job_status')?.value || ''; 
    formData.car_plate = document.getElementById('car_plate')?.value || '';
    formData.department_routing = routingDept;
    formData.main_part_qty = cleanMainParts.length;
    formData.sub_part_qty = cleanSubParts.length;
    formData.main_part_name = cleanMainParts.join(' , '); 
    formData.sub_part_name = cleanSubParts.join(' , ');

    if(window.SAActivity?.beforeJobSave&&!await window.SAActivity.beforeJobSave(formData)){
        if(btnSubmit){btnSubmit.innerHTML=editId?'บันทึกอัปเดตใบงานซ่อม':'บันทึกข้อมูลและดำเนินการ';btnSubmit.disabled=false;}
        return;
    }

    const url = editId ? `${API_BASE_URL}/api/report/${editId}` : `${API_BASE_URL}/api/report`;
    const method = editId ? 'PUT' : 'POST';

    try {
        const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json', ...(formData.insurance_submission?{Authorization:'Bearer '+sessionStorage.getItem('employee_session')}:{}) }, body: JSON.stringify(formData) });
        if (!response.ok) {
            if(response.status===401&&formData.insurance_submission)sessionStorage.removeItem('employee_session');
            const errData = await response.json();
            alert(`❌ บันทึกล้มเหลว:\n\n` + (errData.error || 'โปรดตรวจสอบอีกครั้ง'));
            if (btnSubmit) {
                btnSubmit.innerHTML = editId ? '<i class="fa-solid fa-file-pen"></i> บันทึกอัปเดตใบงานซ่อม' : '<i class="fa-solid fa-save mr-2"></i> บันทึกข้อมูลและดำเนินการ';
                btnSubmit.disabled = false; 
            }
            return;
        }

        const resJson = await response.json();
        const savedJobId = editId || resJson?.insertedId || resJson?.id || null;
        if(savedJobId){document.getElementById('sa_report_id').value=savedJobId;window.TrackingTools?.setJob({...formData,id:savedJobId});}

        // 🌟 1. บันทึกข้อมูล E-Claim Details (ข้อมูลรายละเอียดรถและประกัน) 🌟
        if (savedJobId) {
            const eclaimDetails = {
                eclaim_province: (typeof getProvinceCode === 'function') ? getProvinceCode(document.getElementById('eclaim_province')?.value) : (document.getElementById('eclaim_province')?.value || ''),
                eclaim_car_type: document.getElementById('eclaim_car_type')?.value || '',
                eclaim_year: document.getElementById('model_year')?.value || '',
                eclaim_trim: document.getElementById('eclaim_trim')?.value || '',
                eclaim_engine_no: document.getElementById('eclaim_engine_no')?.value || '',
                eclaim_car_color: document.getElementById('car_color')?.value || '',
                eclaim_paint_type: document.getElementById('eclaim_paint_type')?.value || '',
                eclaim_mileage: document.getElementById('eclaim_mileage')?.value || '',
                eclaim_cc: document.getElementById('eclaim_cc')?.value || '',
                eclaim_condition: document.getElementById('eclaim_condition')?.value || '',
                eclaim_party: document.getElementById('eclaim_party')?.value || '',
                eclaim_accident_no: document.getElementById('eclaim_accident_no')?.value || '1',

                eclaim_policy_no: document.getElementById('eclaim_policy_no')?.value || '',
                eclaim_policy_type: document.getElementById('eclaim_policy_type')?.value || '',
                eclaim_insuree_name: document.getElementById('eclaim_insuree_name')?.value || '',
                eclaim_claim_no: document.getElementById('eclaim_claim_no')?.value || '',
                eclaim_claim_ref_no: document.getElementById('eclaim_claim_ref_no')?.value || '',
                eclaim_insured_value: document.getElementById('eclaim_insured_value')?.value || 0,
                eclaim_deductible: document.getElementById('eclaim_deductible')?.value || 0,
                eclaim_deduction_src: document.getElementById('eclaim_deduction_src')?.value || '',
                eclaim_deduction_amount: document.getElementById('eclaim_deduction_amount')?.value || 0,
                eclaim_notify_date: document.getElementById('eclaim_notify_date')?.value || '',
                eclaim_accident_date: document.getElementById('eclaim_accident_date')?.value || '',

                eclaim_driver_name: document.getElementById('eclaim_driver_name')?.value || '',
                eclaim_driver_idcard: document.getElementById('eclaim_driver_idcard')?.value || '',
                eclaim_driver_license: document.getElementById('eclaim_driver_license')?.value || '',
                eclaim_driver_phone: document.getElementById('eclaim_driver_phone')?.value || '',
                eclaim_bring_date: document.getElementById('eclaim_bring_date')?.value || '',
                eclaim_bring_name: document.getElementById('eclaim_bring_name')?.value || '',
                eclaim_bring_phone: document.getElementById('eclaim_bring_phone')?.value || '',
                eclaim_get_car_name: document.getElementById('eclaim_get_car_name')?.value || '',
                eclaim_get_car_phone: document.getElementById('eclaim_get_car_phone')?.value || ''
            };

            try {
                const resDet = await fetch(`${API_BASE_URL}/api/report/${savedJobId}/eclaim-details`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(eclaimDetails)
                });

                if (!resDet.ok) {
                    const errData = await resDet.json().catch(() => ({}));
                    throw new Error(errData.error || resDet.statusText);
                }
            } catch (err) {
                // The main job may already exist: retain its ID so retry updates it.
                document.getElementById('sa_report_id').value = savedJobId;
                sessionStorage.setItem('edit_job_id', savedJobId);
                if(btnSubmit) { btnSubmit.disabled=false; btnSubmit.innerHTML=oldBtnText; }
                alert('บันทึกใบงานหลักแล้ว แต่สีรถ ปีรถ และรายละเอียด E-Claim ยังไม่สำเร็จ กรุณากดบันทึกอีกครั้ง');
                console.error("Save Eclaim Details Error:", err);
                return;
            }

            // 🌟 2. บันทึกรายการย่อย (E-Claim Line Items) 🌟
            if (typeof saveEclaimItems === 'function') {
                await saveEclaimItems(savedJobId);
            }
        }

        if (routingDept.includes('อะไหล่') || formData.job_status.includes('06.สั่งอะไหล่')) {
            const partRows = document.querySelectorAll('#order_parts_body tr');
            for (let tr of partRows) {
                const pNo = tr.querySelector('.part-no-input')?.value; 
                const pMain = tr.querySelector('.part-main-input')?.value;
                const pName = tr.querySelector('.part-name-input')?.value; 
                const pType = tr.querySelector('.part-type-input')?.value || 'อะไหล่หลัก';
                const pQty = tr.querySelector('.part-qty-input')?.value || '1';

                if (pNo && pName) {
                    await fetch(`${API_BASE_URL}/api/part-orders`, {
                        method: 'POST', headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ 
                            job_id: savedJobId,
                            report_id: savedJobId,
                            qt_no: formData.qt_no, so_no: formData.so_no, epc_no: null,
                            order_date: new Date().toISOString().split('T')[0], car_plate: formData.car_plate, vin_no: formData.vin_no, car_model: formData.car_model, 
                            part_no: pNo, part_main_no: pMain, part_name: pName, qty_ordered: pQty, part_type: pType, branch_name: formData.branch_name, order_status: 'รอสั่งซื้อ' 
                        })
                    });

                    await fetch(`${API_BASE_URL}/api/part-outbound`, {
                        method: 'POST', headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            job_id: savedJobId,
                            report_id: savedJobId,
                            issue_date: new Date().toISOString().split('T')[0],
                            part_no: pNo, part_main_no: pMain || null, part_name: pName, qty: pQty,
                            car_plate: formData.car_plate, qt_no: formData.qt_no || null, so_no: formData.so_no || null,
                            unit_price: 0, car_model: formData.car_model || null,
                            job_status: 'รอเข้าซ่อม', part_type: pType,
                            branch_name: formData.branch_name
                        })
                    }).catch(e => console.warn(e));
                }
            }
        }

        if (editId) { 
            alert(`🎉 อัปเดตใบงานเรียบร้อย!`); 
            if(formData.car_plate && typeof loadPartsTrackingTable === 'function') loadPartsTrackingTable(formData.car_plate, savedJobId);
            if (btnSubmit) {
                btnSubmit.innerHTML = '<i class="fa-solid fa-file-pen"></i> บันทึกอัปเดตใบงานซ่อม';
                btnSubmit.disabled = false;
            }
        } 
        else { 
            alert(`🎉 เปิดบิลเรียบร้อย!`); 
            if (savedJobId) {
                sessionStorage.setItem('edit_job_id', savedJobId);
                await checkCrossPageEditMode();
            } else {
                cancelEditMode();
            }
        }

        if(savedJobId) await window.SAActivity?.afterJobSaved(savedJobId);

    } catch (e) { 
        alert('❌ เครือข่ายขัดข้อง'); 
        if (btnSubmit) {
            btnSubmit.innerHTML = editId ? '<i class="fa-solid fa-file-pen"></i> บันทึกอัปเดตใบงานซ่อม' : '<i class="fa-solid fa-save mr-2"></i> บันทึกข้อมูลและดำเนินการ'; 
            btnSubmit.disabled = false;
        }
    }
}

function autoMapRouting() {
    const statusVal = document.getElementById('job_status')?.value || '';
    const deptSelect = document.getElementById('department_routing');

    if (!statusVal || !deptSelect) return;

    const matchedStatus = globalStatuses.find(s => s.status_name === statusVal);
    let targetDept = "รอดำเนินการ";

    if (matchedStatus && matchedStatus.default_department) {
        targetDept = matchedStatus.default_department;
    } else {
        if (/^(01|02|03|04|05|07|08|12)/.test(statusVal)) {
            targetDept = "บริการ";
        } else if (/^(06)/.test(statusVal)) {
            targetDept = "อะไหล่";
        } else if (/^(09|10|11|20|21)/.test(statusVal)) {
            targetDept = "ซ่อม";
        } else if (/^(13|14|15|16|17|19)/.test(statusVal)) {
            targetDept = "บัญชี";
        }
    }

    deptSelect.value = targetDept;
}

// 🚗 เช็กประวัติรถเก่าเพื่อดึงข้อมูลลูกค้าอัตโนมัติ
let carHistoryRequest = 0;

async function checkCarHistory(plateInput) {
    const request = ++carHistoryRequest;
    const plate = plateInput.trim().toUpperCase();
    if (!plate) return;

    if (typeof loadPartsTrackingTable === 'function') {
        loadPartsTrackingTable(plate);
    }

    if (document.getElementById('sa_report_id')?.value) return;

    try {
        const query = new URLSearchParams({ plate, limit: '1' });
        const res = await fetch(API_BASE_URL + '/api/reports/search?' + query);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const carHistory = await res.json();
        if (request !== carHistoryRequest ||
            document.getElementById('car_plate')?.value.trim().toUpperCase() !== plate ||
            document.getElementById('sa_report_id')?.value) return;

        if (!carHistory.length) {
            if (typeof showToast === 'function') showToast('ไม่พบประวัติรถทะเบียนนี้', 'info');
            return;
        }

        const lastJob = carHistory[0];

        if(typeof showToast === 'function') showToast('พบประวัติรถ กำลังเติมข้อมูลจากใบงานล่าสุด', 'info');

        const cName = document.getElementById('customer_name');
        const phone = document.getElementById('phone_number');
        const brand = document.getElementById('car_brand');
        const model = document.getElementById('car_model');
        const vin = document.getElementById('vin_no');
        const cType = document.getElementById('customer_type');

        if (cName && !cName.value) cName.value = lastJob.customer_name || '';
        if (phone && !phone.value) phone.value = lastJob.phone_number || '';
        if (brand && !brand.value) {
            brand.value = lastJob.car_brand || '';
            updateCarModels(lastJob.car_brand);
        }
        if (model && !model.value) {
            model.value = lastJob.car_model || '';
        }
        if (vin && !vin.value) vin.value = lastJob.vin_no || '';
        if (cType && !cType.value) cType.value = lastJob.customer_type || '';
    } catch (e) {
        if (request === carHistoryRequest && document.getElementById('car_plate')?.value.trim().toUpperCase() === plate) {
            if (typeof showToast === 'function') showToast('ค้นประวัติรถไม่สำเร็จ', 'error');
            console.error('Error checking car history:', e);
        }
    }
}

// =========================================================
// 📁 ระบบจัดการโฟลเดอร์ Google Drive
// =========================================================

// 🚀 1. ฟังก์ชันเปิด/สั่งสร้างโฟลเดอร์ Google Drive (เช็กลิงก์อัตโนมัติ พร้อมล็อกปุ่มกันกดเบิ้ล)
async function openJobGoogleDrive() {
    const reportId = document.getElementById('sa_report_id')?.value;
    const carPlate = document.getElementById('car_plate')?.value || 'ไม่ระบุทะเบียน';
    const arrivedDate = document.getElementById('arrived_date')?.value || new Date().toISOString().split('T')[0];

    if (!reportId) {
        alert('⚠️ กรุณาบันทึกข้อมูลใบงานเข้าสู่ระบบก่อนสร้างหรือเปิดโฟลเดอร์ Google Drive ครับ!');
        return;
    }

    // 🌟 ดักจับปุ่มและเปลี่ยนสถานะเป็น Loading ทันทีที่กด เพื่อป้องกันการกดเบิ้ล
    const btnDrive = document.getElementById('btn_open_drive');
    const btnText = document.getElementById('btn_drive_text');
    const originalText = btnText ? btnText.innerText : 'เปิดรูป Google Drive';

    if (btnDrive) {
        btnDrive.disabled = true;
        btnDrive.classList.add('opacity-70', 'cursor-wait');
        if (btnText) btnText.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังสร้างโฟลเดอร์...';
    }

    try {
        const res = await fetch(`${API_BASE_URL}/api/report/${reportId}`);
        const result = await res.json();

        let driveUrl = result?.drive_folder_link || result?.data?.drive_folder_link;

        // ถ้ามีลิงก์อยู่แล้ว ให้เปิดเลย
        if (driveUrl) {
            document.getElementById('btn_unlink_drive')?.classList.remove('hidden');
            window.open(driveUrl, '_blank');
        } else {
            // ถ้ายังไม่มีลิงก์ ให้ถามยืนยันการสร้าง
            if (confirm('ใบงานนี้ยังไม่มีโฟลเดอร์เก็บรูปภาพ ต้องการสั่งสร้างโฟลเดอร์ Google Drive ใหม่หรือไม่? (อาจใช้เวลา 3-5 วินาที)')) {
                const createRes = await fetch(`${API_BASE_URL}/api/report/${reportId}/create-drive-folder`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ car_plate: carPlate, arrived_date: arrivedDate })
                });
                const createResult = await createRes.json();

                if (createResult.success) {
                    driveUrl = createResult.drive_folder_url;
                    document.getElementById('btn_unlink_drive')?.classList.remove('hidden');
                    if (currentEditingJob) currentEditingJob.drive_folder_link = driveUrl;
                    window.open(driveUrl, '_blank');
                } else {
                    alert('❌ ไม่สามารถสร้างโฟลเดอร์ได้: ' + (createResult.error || 'กรุณาตรวจสอบการตั้งค่าในหน้า Admin'));
                }
            }
        }
    } catch (err) {
        console.error('Open Drive Error:', err);
        alert('❌ เกิดข้อผิดพลาดในการเชื่อมต่อ Google Drive');
    } finally {
        // 🌟 ปลดล็อกปุ่มคืนค่าเดิมเสมอ ไม่ว่าจะสร้างสำเร็จ ยกเลิก หรือเกิดข้อผิดพลาด
        if (btnDrive) {
            btnDrive.disabled = false;
            btnDrive.classList.remove('opacity-70', 'cursor-wait');
            if (btnText) btnText.innerText = originalText;
        }
    }
}

// 🗑️ 2. ฟังก์ชันลบลิงก์ Google Drive ออกจาก Neon DB (พร้อมกล่องข้อความถามยืนยันชื่อผู้ใช้งาน/รหัสผ่าน)
async function unlinkJobGoogleDrive() {
    const reportId = document.getElementById('sa_report_id')?.value;

    if (!reportId) return;

    const passInput = prompt('🚨 คำเตือน: ระบบจะลบทั้งโฟลเดอร์ใน Google Drive และล้างลิงก์ในฐานข้อมูล!\n\nกรุณากรอกชื่อผู้ใช้งาน หรือ พิมพ์ "admin" เพื่อยืนยันการลบ:');
    if (!passInput) return;

    const currentEmpName = sessionStorage.getItem('emp_name') || '';
    if (passInput.trim() !== currentEmpName && passInput.trim().toLowerCase() !== 'admin') {
        alert('❌ รหัสยืนยันไม่ถูกต้อง! ไม่อนุญาตให้ทำการลบ');
        return;
    }

    try {
        const res = await fetch(`${API_BASE_URL}/api/report/${reportId}/unlink-drive-folder`, {
            method: 'DELETE'
        });
        const result = await res.json();

        if (result.success) {
            alert('✅ ลบโฟลเดอร์ใน Google Drive และเคลียร์ลิงก์สำเร็จ');
            document.getElementById('btn_unlink_drive')?.classList.add('hidden');
            if (currentEditingJob) currentEditingJob.drive_folder_link = null;
        } else {
            alert('❌ เกิดข้อผิดพลาด: ' + (result.error || 'ไม่สามารถลบลิงก์ได้'));
        }
    } catch (err) {
        alert('❌ ไม่สามารถติดต่อเซิร์ฟเวอร์ได้');
    }
}
// Both vehicle sections edit the same existing E-Claim fields.
document.addEventListener('DOMContentLoaded',()=>{
    for(const [basic,detail] of [['car_color','eclaim_car_color'],['model_year','eclaim_year']]) {
        const a=document.getElementById(basic),b=document.getElementById(detail);
        if(a&&b){a.addEventListener('input',()=>{b.value=a.value;});b.addEventListener('input',()=>{a.value=b.value;});}
    }
});
