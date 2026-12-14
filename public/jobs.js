const API_BASE_URL = window.location.origin;
let masterJobsData = [];
let allJobsData = [];
let allPartOrders = [];
let allStatuses = []; 
let allMasterPartsCache = []; 
let globalStatusOptionsHtml = '';
let userRole = '';
let userBranch = '';
let currentViewSA = '';
let currentSARole='main';
function jobsForSA(name){return allJobsData.filter(j=>JobTeam.matches(j,name,currentSARole));}
function changeSARole(role){currentSARole=role;openSADetail(currentViewSA);}
let selectedBranchFilter = 'ALL';

let currentKeyDeskJobId = null;
let keyDeskRows = [];

// 🌟 ตัวแปรสำหรับเก็บสถานะตัวกรองรายชื่อ SA บนหน้าบอร์ด
let globalActiveSAFilters = new Set();
let isSAFilterUserModified = false;

const activeProcessStatuses = [
    '01.ติดต่อสอบถาม', '02.รอเสนอประกัน', '03.รอประกันอนุมัติ', 
    '04.รอลูกค้าอนุมัติ', '05.อนุมัติแล้ว', '06.สั่งอะไหล่', 
    '07.รอนัดหมายเข้าซ่อม', '08.นัดหมายแล้วรอเข้าซ่อม', '09.จอดรอเข้าซ่อม', 
    '10.กำลังซ่อม', '11.รถซ่อมเสร็จรอส่งมอบ'
];

function isTrue(val) { return val === 'TRUE' || val === '1' || val === true || val === 1; }

function computeHighestStationIFS(j) {
    // Specialist checkboxes are independent; show saved main progress first.
    if(isTrue(j.station_ready)) return "13.รอส่งมอบ";
    if(isTrue(j.station_qc)) return "08.เก็บงาน";
    if(isTrue(j.station_kat)) return "06.ขัดสี";
    if(isTrue(j.station_prak)) return "05.ประกอบ";
    if(isTrue(j.station_pon)) return "04.พ่นสี";
    if(isTrue(j.station_puan)) return "03.เตรียมพื้น";
    if(isTrue(j.station_pou)) return "02.โป๊ว";
    if(isTrue(j.station_kho)) return "01.เคาะ";
    if(isTrue(j.station_pak)) return "12.พักซ่อม";
    if(isTrue(j.station_film)) return "11.ฟิล์ม";
    if(isTrue(j.station_kraj)) return "10.กระจก";
    if(isTrue(j.station_mag)) return "09.ซ่อมแม็ก";
    return "รอรับรถ";
}

function getValidDateStr(val) {
    if (!val || String(val).trim() === '' || String(val) === 'null' || String(val) === 'undefined') return '';
    const str = String(val).split('T')[0];
    if (str.startsWith('1970') || str.startsWith('0000')) return '';
    return str;
}

function showToast(msg, type='success') {
    const toast = document.getElementById('toastMsg');
    const icon = type === 'error' ? 'fa-circle-xmark' : (type === 'info' ? 'fa-circle-info' : 'fa-circle-check');
    toast.className = `fixed bottom-5 right-5 font-bold px-6 py-3 rounded-xl shadow-2xl transform transition-all duration-300 z-[200] flex items-center gap-2 border border-white/20 ${type === 'error' ? 'bg-red-600' : 'bg-emerald-600'} text-white`;
    document.getElementById('toastContent').innerHTML = `<i class="fa-solid ${icon} text-xl"></i> ${JobTeam.text(msg)}`;
    toast.classList.remove('translate-y-20', 'opacity-0');
    setTimeout(() => { toast.classList.add('translate-y-20', 'opacity-0'); }, 2500);
}

function closeModal(modalId) { document.getElementById(modalId).classList.add('hidden'); }
function goToEditJob(jobId) { sessionStorage.setItem('edit_job_id', jobId); window.location.href = 'index.html'; }

// =====================================
// INIT
// =====================================
document.addEventListener('DOMContentLoaded', () => {
    if(sessionStorage.getItem('isLoggedIn') !== 'true') { window.location.href = 'index.html'; return; }
    userRole = sessionStorage.getItem('emp_role') || 'Admin';
    userBranch = sessionStorage.getItem('emp_branch') || 'สำนักงานใหญ่';
    document.getElementById('display_emp_name').innerText = sessionStorage.getItem('emp_name') || 'Admin Test';
    document.getElementById('display_branch').innerText = userBranch;
    
    const today = new Date();
    document.getElementById('sa_cal_month').value = JobTeam.today().slice(5,7);

    loadJobsData();
});

async function loadJobsData() {
    try {
        const results = await Promise.allSettled([
            fetch(`${API_BASE_URL}/api/statuses`).then(res => res.json()),
            fetch(`${API_BASE_URL}/api/part-orders`).then(res => res.json()),
            JobTeam.request(`${API_BASE_URL}/api/reports?fields=table${['BA','Manager','Admin','แอดมิน'].includes(userRole)?'':'&branch='+encodeURIComponent(userBranch)}`),
            JobTeam.request(`${API_BASE_URL}/api/sa-employees`),
            fetch(`${API_BASE_URL}/api/part-statuses`).then(res => res.json()),
            fetch(`${API_BASE_URL}/api/parts?branch=${encodeURIComponent(userBranch)}`).then(res => res.json())
        ]);

        if (results[0].status === 'fulfilled') {
            const statData = Array.isArray(results[0].value) ? results[0].value : (results[0].value.data || []);
            globalStatusOptionsHtml = statData.length > 0 ? statData.map(s => `<option value="${s.status_name}">${s.status_name}</option>`).join('') : `<option value="09.จอดรอเข้าซ่อม">09.จอดรอเข้าซ่อม</option>`;
        }
        if (results[1].status === 'fulfilled') {
            allPartOrders = Array.isArray(results[1].value) ? results[1].value : (results[1].value.data || []);
        }
        if (results[3].status === 'fulfilled') {
            const employees = Array.isArray(results[3].value) ? results[3].value : (results[3].value.data || []);
            JobTeam.setEmployees(employees);
            let masterBranches = [...new Set(employees.map(e => e.branch_name).filter(Boolean))].sort();
            const branchSelect = document.getElementById('branch_filter');
            const isManager = ['BA','Manager','Admin','แอดมิน'].includes(userRole);
            let optionsHtml = isManager ? `<option value="ALL">🏢 รวมทุกสาขา</option>` : '';
            if(masterBranches.length === 0) masterBranches = [userBranch];
            masterBranches.forEach(b => { optionsHtml += `<option value="${b}">${b}</option>`; });
            
            if (branchSelect) {
                branchSelect.innerHTML = optionsHtml;
                if (isManager) { branchSelect.value = selectedBranchFilter; branchSelect.disabled = false; } 
                else { selectedBranchFilter = userBranch; branchSelect.value = userBranch; branchSelect.disabled = true; }
            }
        }
        if (results[4].status === 'fulfilled') {
            allStatuses = Array.isArray(results[4].value) ? results[4].value : (results[4].value.data || []);
        }
        if (results[5].status === 'fulfilled') {
            allMasterPartsCache = Array.isArray(results[5].value) ? results[5].value : (results[5].value.data || []);
        }

        if(results[2].status==='rejected')throw results[2].reason;
        if (results[2].status === 'fulfilled') {
            masterJobsData = Array.isArray(results[2].value) ? results[2].value : (results[2].value.data || []);
            masterJobsData=masterJobsData.map(j=>JobTeam.decorate(j));
            filterDataByBranch();
        }
    } catch (error) { 
        console.error("Load Data Error:", error); 
        showToast('มีปัญหาในการโหลดข้อมูล', 'error'); 
    }
}

function onBranchChange() {
    selectedBranchFilter = document.getElementById('branch_filter').value;
    filterDataByBranch();
}

function syncSABranchFilter(){
    const header=document.getElementById('branch_filter'),local=document.getElementById('sa_branch_filter');
    if(!header||!local)return;
    local.innerHTML=header.innerHTML;local.value=header.value;local.disabled=header.disabled;
}
function onSABranchChange(value){
    const header=document.getElementById('branch_filter');if(!header)return;
    if(!header.disabled)header.value=value;
    onBranchChange();
}
function filterDataByBranch() {
    syncSABranchFilter();
    if (selectedBranchFilter === 'ALL') allJobsData = masterJobsData;
    else allJobsData = masterJobsData.filter(d => d.branch_name === selectedBranchFilter);
    
    const yearSelect = document.getElementById('sa_cal_year');
    const years = new Set([new Date().getFullYear()]);
    allJobsData.forEach(j=>{for(const field of ['arrived_date','contact_date','billing_date','delivery_date','target_finish_date']){const y=Number(String(j[field]||'').slice(0,4));if(y>=1900&&y<=2500)years.add(y);}});
    let savedYear = yearSelect.value || new Date().getFullYear().toString();
    yearSelect.innerHTML = '';
    [...years].sort((a,b)=>b-a).forEach(y => yearSelect.innerHTML += `<option value="${y}">${y}</option>`);
    if(years.has(parseInt(savedYear))) yearSelect.value = savedYear;
    
    updateHeaderSummaryBadges(allJobsData);

    if(currentViewSA) openSADetail(currentViewSA); 
    else renderSAList();
}

function updateHeaderSummaryBadges(jobs) {
    const fMonth = document.getElementById('sa_cal_month')?.value || String(new Date().getMonth() + 1).padStart(2, '0');
    const fYear = document.getElementById('sa_cal_year')?.value || String(new Date().getFullYear());
    let waitBillCount = 0; let billedCount = 0; let mainP = 0; let subP = 0;

    jobs.forEach(job => {
        const st = job.job_status || "";
        if (st.includes('รอออกบิล')) waitBillCount++;
        
        const isBilledStatus = st.includes('ชำระเงินสด') || st.includes('ออกบิลแล้ว') || st.includes('วางบิล');
        if (isBilledStatus && getValidDateStr(job.billing_date)) {
            const d = new Date(job.billing_date);
            if (String(d.getMonth() + 1).padStart(2, '0') === fMonth && String(d.getFullYear()) === fYear) {
                billedCount++;
                mainP += Number(job.main_part_qty) || 0;
                subP += Number(job.sub_part_qty) || 0;
            }
        }
    });

    if (document.getElementById('badge_wait_bill')) document.getElementById('badge_wait_bill').innerText = waitBillCount;
    if (document.getElementById('badge_billed')) document.getElementById('badge_billed').innerText = billedCount;
    if (document.getElementById('badge_main_parts')) document.getElementById('badge_main_parts').innerText = mainP;
    if (document.getElementById('badge_sub_parts')) document.getElementById('badge_sub_parts').innerText = subP;applySAZeroVisibility(document.querySelector('header'));
}

function globalSearchCar() {
    const plate = document.getElementById('global_search_plate').value.trim().toLowerCase();
    if(!plate) return;
    const matchedJobs = masterJobsData.filter(j => j.car_plate && j.car_plate.toLowerCase().includes(plate));
    if(matchedJobs.length === 0) showToast('ไม่พบรถทะเบียน: ' + plate, 'error');
    else if (matchedJobs.length === 1) { showToast('🚀 กำลังพุ่งไป...', 'info'); setTimeout(() => goToEditJob(matchedJobs[0].id), 400); } 
    else {
        document.getElementById('modal_status_name').innerText = `ค้นหาทะเบียน: ${plate}`;
        renderJobTableInModal(matchedJobs, 'general');
        document.getElementById('jobListModal').classList.remove('hidden');
    }
}

// =====================================
// 🌟 โค้ดเพิ่มฟังก์ชันกรอง SA Dropdown
// =====================================
function injectSAFilterUI() {
    if (document.getElementById('saFilterModal')) return; 
    
    const searchInput = document.getElementById('sa_search_plate_input');
    if (searchInput && !document.getElementById('btn_sa_filter')) {
        const btnHtml = `
            <button id="btn_sa_filter" onclick="openSAFilterModal(event)" class="px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-700 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-400 transition shadow-sm flex items-center gap-1.5 whitespace-nowrap">
                <i class="fa-solid fa-users text-amber-500"></i> กรอง SA
            </button>
        `;
        // สร้างปุ่มกรองไว้ข้างๆ ช่องค้นหา
        searchInput.parentElement.insertAdjacentHTML('beforebegin', btnHtml);
    }

    const modalHtml = `
    <div id="saFilterModal" class="hidden fixed bg-white border border-slate-300 shadow-2xl rounded-xl w-60 z-[9999] flex-col overflow-hidden text-xs">
        <div class="bg-[#00320D] text-white border-b border-green-800 px-3 py-2.5 flex justify-between items-center">
            <span class="font-bold flex items-center gap-1.5"><i class="fa-solid fa-filter text-amber-400"></i> แสดงรายชื่อ SA</span>
            <button onclick="closeSAFilterModal()" class="text-slate-300 hover:text-red-400 transition"><i class="fa-solid fa-xmark text-base"></i></button>
        </div>
        <div class="p-2.5 pb-1">
            <label class="flex items-center gap-2 px-1.5 py-1 border-b border-slate-100 mb-1 cursor-pointer hover:bg-slate-50 rounded transition">
                <input type="checkbox" id="sa_ef_select_all" onchange="toggleAllSAFilters(this.checked)" class="w-3.5 h-3.5 accent-[#00320D] cursor-pointer rounded">
                <span class="font-bold text-slate-700 select-none">เลือกทั้งหมด</span>
            </label>
            <div id="sa_ef_checkbox_list" class="max-h-60 overflow-y-auto space-y-0.5 custom-scrollbar pr-1"></div>
        </div>
        <div class="bg-slate-50 border-t border-slate-200 p-2 flex gap-2">
            <button onclick="applySAFilter()" class="flex-1 bg-[#00320D] text-white font-bold py-1.5 rounded-lg hover:bg-black transition shadow-sm flex justify-center items-center gap-1"><i class="fa-solid fa-check"></i> ตกลง</button>
        </div>
    </div>`;
    document.body.insertAdjacentHTML('beforeend', modalHtml);
    
    document.addEventListener('click', (e) => {
        const modal = document.getElementById('saFilterModal');
        if (modal && !modal.contains(e.target) && !e.target.closest('#btn_sa_filter') && !modal.classList.contains('hidden')) {
            closeSAFilterModal();
        }
    });
}

function updateSAFilterModalList(saStats) {
    const listDiv = document.getElementById('sa_ef_checkbox_list');
    if (!listDiv) return;
    
    let html = '';
    const allSAs = Object.keys(saStats).sort();
    
    allSAs.forEach(sa => {
        const isChecked = globalActiveSAFilters.has(sa);
        const pendingCount = saStats[sa].pending;
        const waitBillCount = saStats[sa].waitBill;
        
        const info = '('+[pendingCount?'ค้าง '+pendingCount:'',waitBillCount?'รอออกบิล '+waitBillCount:'',saStats[sa].billed?'ปิดบิล '+saStats[sa].billed:'',saStats[sa].sharedCount?'งานร่วม '+saStats[sa].sharedCount:''].filter(Boolean).join(', ')+')';
        const activeClass = (pendingCount > 0 || waitBillCount > 0) ? 'text-amber-600 font-bold' : 'text-slate-400 font-normal';

        html += `
            <label class="flex items-start gap-2 hover:bg-slate-100 p-1.5 rounded cursor-pointer sa-ef-item transition">
                <input type="checkbox" value="${sa}" ${isChecked ? 'checked' : ''} class="sa-ef-check accent-[#00320D] mt-0.5 cursor-pointer w-4 h-4">
                <span class="text-slate-700 font-medium truncate w-full text-sm" title="${JobTeam.text(sa)}">
                    ${JobTeam.text(sa)} <span class="text-[10px] ${activeClass}">${info}</span>
                </span>
            </label>
        `;
    });
    
    listDiv.innerHTML = html;
    
    const checks = document.querySelectorAll('.sa-ef-check');
    const selAll = document.getElementById('sa_ef_select_all');
    if(selAll && checks.length > 0) {
        selAll.checked = Array.from(checks).every(cb => cb.checked);
    }
}

function openSAFilterModal(e) {
    if(e) e.stopPropagation();
    const modal = document.getElementById('saFilterModal');
    const btn = document.getElementById('btn_sa_filter');
    if(btn && modal) {
        const rect = btn.getBoundingClientRect();
        modal.style.top = (rect.bottom + window.scrollY + 8) + 'px';
        let leftPos = rect.left + window.scrollX;
        if (leftPos + 240 > window.innerWidth) leftPos = window.innerWidth - 250;
        modal.style.left = leftPos + 'px';
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }
}

function closeSAFilterModal() {
    const modal = document.getElementById('saFilterModal');
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); modal.style.transform = 'none'; }
}

function toggleAllSAFilters(checked) {
    document.querySelectorAll('.sa-ef-check').forEach(cb => cb.checked = checked);
}

function applySAFilter() {
    const checks = document.querySelectorAll('.sa-ef-check');
    globalActiveSAFilters.clear();
    checks.forEach(cb => {
        if (cb.checked) globalActiveSAFilters.add(cb.value);
    });
    isSAFilterUserModified = true; // ล็อคไว้ไม่ให้ระบบเซ็ตทับใหม่เมื่อ Refresh
    closeSAFilterModal();
    renderSAList(); 
}

// =====================================
// View 1: SA Cards List
// =====================================
function saHasVisibleMetrics(stats){return ['pending','waitBill','billed','totalOverdue','sumLabor','sumParts','sumOutsource','mainParts','subParts','sharedCount'].some(key=>Number.isFinite(Number(stats[key]))&&Number(stats[key])!==0);}
function saPartsLabel(main,sub){return [Number(main)!==0?'หลัก '+main:'',Number(sub)!==0?'รอง '+sub:''].filter(Boolean).join(' · ');}
function applySAZeroVisibility(root=document){if(!root)return;root.querySelectorAll('[data-sa-values],[data-sa-ids]').forEach(el=>{const values=el.dataset.saIds?el.dataset.saIds.split('|').map(id=>document.getElementById(id)?.textContent.replace(/,/g,'')||0):el.dataset.saValues.split('|');el.style.display=values.some(v=>Number.isFinite(Number(v))&&Number(v)!==0)?'':'none';});}
function renderSAList() {
    // โหลดปุ่มกรองเข้าระบบ
    injectSAFilterUI();

    const container = document.getElementById('sa_cards_container');
    const saStats = {}; 
    const fMonth = document.getElementById('sa_cal_month')?.value || String(new Date().getMonth() + 1).padStart(2, '0');
    const fYear = document.getElementById('sa_cal_year')?.value || String(new Date().getFullYear());
    const todayStr = JobTeam.today();
    const arrivedPrefixes = ['09','10','11','12','13','14','15','16','17','19'];
    const pendingStatuses = ['01.ติดต่อสอบถาม', '02.รอเสนอประกัน', '03.รอประกันอนุมัติ', '04.รอลูกค้าอนุมัติ', '05.อนุมัติแล้ว', '06.สั่งอะไหล่', '07.รอนัดหมายเข้าซ่อม', '08.นัดหมายแล้วรอเข้าซ่อม', '09.จอดรอเข้าซ่อม', '10.กำลังซ่อม', '11.รถซ่อมเสร็จรอส่งมอบ', '12.ส่งมอบ','21.พักซ่อม'];

    let totalWaitBill = 0, totalBilled = 0, totalMain = 0, totalSub = 0, totalLabor = 0, totalParts = 0, totalOutsource = 0;

    allJobsData.forEach(job => { 
        const sa = job.sa_owner || "ไม่ระบุ SA"; 
        const st = job.job_status || "";
        
        if (!saStats[sa]) saStats[sa] = { pending: 0, waitBill: 0, billed: 0, ovApp: 0, ovTgt: 0, ovDel: 0, totalOverdue: 0, sumLabor: 0, sumParts: 0, sumOutsource: 0, mainParts: 0, subParts: 0 };
        
        if (pendingStatuses.some(s => st.includes(s))) saStats[sa].pending++; 

        if (st.includes('รอออกบิล')) {
            saStats[sa].waitBill++;
            totalWaitBill++;
        }

        const isBilled = st.includes('ชำระเงินสด') || st.includes('ออกบิลแล้ว') || st.includes('วางบิล');
        if (isBilled && getValidDateStr(job.billing_date)) {
            const d = new Date(job.billing_date);
            if (String(d.getMonth() + 1).padStart(2, '0') === fMonth && String(d.getFullYear()) === fYear) {
                saStats[sa].billed++;
                totalBilled++;
                
                const mQty = Number(job.main_part_qty) || (job.main_part_name ? job.main_part_name.split(',').filter(Boolean).length : 0);
                const sQty = Number(job.sub_part_qty) || (job.sub_part_name ? job.sub_part_name.split(',').filter(Boolean).length : 0);
                const labor = Number(job.cost_labor || job.labor_total || 0);
                const partsCost = Number(job.cost_part || job.part_total || 0);
                const outsource = Number(job.cost_external || job.outsource_total || 0);

                saStats[sa].mainParts += mQty;
                saStats[sa].subParts += sQty;
                saStats[sa].sumLabor += labor;
                saStats[sa].sumParts += partsCost;
                saStats[sa].sumOutsource += outsource;

                totalMain += mQty; totalSub += sQty; totalLabor += labor; totalParts += partsCost; totalOutsource += outsource;
            }
        }

        const isProcess = activeProcessStatuses.some(s => st.includes(s) || st.startsWith(s.substring(0, 2)));
        if (isProcess) {
            const appVal = getValidDateStr(job.arrived_date);
            // Arrival overdue is counted per vehicle visit below.
            
            const tgtVal = getValidDateStr(job.target_finish_date);
            if (JobTeam.overdue(job,'repair',todayStr)) { saStats[sa].ovTgt++; saStats[sa].totalOverdue++; }
            
            const delVal = getValidDateStr(job.delivery_date);
            // Delivery overdue is counted per vehicle visit below.
        }
    });

    const visitGroups=VehicleVisits.group(allJobsData);
    for(const [sa,stats] of Object.entries(saStats)){
        const owned=allJobsData.filter(j=>JobTeam.primary(j)===sa);
        stats.ovApp=saVisitOverdueRows(owned,'appointment',visitGroups).length;
        stats.ovDel=saVisitOverdueRows(owned,'delivery',visitGroups).length;
        stats.totalOverdue=stats.ovApp+stats.ovTgt+stats.ovDel;
    }
    const mainCounts=new Map(),sharedCounts=new Map();
    for(const job of allJobsData){const owner=JobTeam.primary(job);mainCounts.set(owner,(mainCounts.get(owner)||0)+1);for(const name of new Set(JobTeam.names(job))){sharedCounts.set(name,(sharedCounts.get(name)||0)+1);if(!saStats[name])saStats[name]={pending:0,waitBill:0,billed:0,ovApp:0,ovTgt:0,ovDel:0,totalOverdue:0,sumLabor:0,sumParts:0,sumOutsource:0,mainParts:0,subParts:0};}}
    for(const name of Object.keys(saStats)){saStats[name].mainCount=mainCounts.get(name)||0;saStats[name].sharedCount=sharedCounts.get(name)||0;}
    const visibleStats=Object.fromEntries(Object.entries(saStats).filter(([,stats])=>saHasVisibleMetrics(stats)));
    if(!isSAFilterUserModified)globalActiveSAFilters=new Set(Object.keys(visibleStats));
    // วาดรายการ Checkbox ใน Modal
    updateSAFilterModalList(visibleStats);

    // กรองการ์ด SA บนหน้าจอตามรายชื่อที่ถูกเลือก (Check)
    const sortedSAs = Object.keys(visibleStats)
        .filter(sa => globalActiveSAFilters.has(sa))
        .sort((a, b) => saStats[b].pending - saStats[a].pending);
        
    const formatMoney = (val) => Number(val).toLocaleString('th-TH', {minimumFractionDigits: 0, maximumFractionDigits: 2});

    let html = `
    <div data-sa-values="${totalWaitBill}|${totalBilled}|${totalMain}|${totalSub}|${totalLabor}|${totalParts}|${totalOutsource}" class="col-span-full bg-white rounded-2xl shadow-sm border border-slate-200 p-5 mb-2 flex flex-col md:flex-row gap-6">
        <div data-sa-values="${totalWaitBill}" class="flex-1 flex flex-col justify-center bg-amber-50 border border-amber-200 rounded-xl p-4">
            <div class="flex justify-between items-center">
                <div class="flex items-center gap-3">
                    <i class="fa-solid fa-file-invoice text-3xl text-amber-400"></i>
                    <div>
                        <h3 class="text-amber-800 font-bold text-sm">ยอดรถรอปิดบิลรวม</h3>
                        <span class="text-[10px] text-amber-600">(ยอดสะสมทั้งหมด ไม่สนใจเดือน)</span>
                    </div>
                </div>
                <span class="text-4xl font-black text-amber-600">${totalWaitBill}</span>
            </div>
        </div>
        
        <div data-sa-values="${totalBilled}|${totalMain}|${totalSub}|${totalLabor}|${totalParts}|${totalOutsource}" class="flex-[2.5] bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-col justify-center">
            <div class="flex justify-between items-center mb-3">
                <div class="flex items-center gap-3">
                    <i class="fa-solid fa-file-invoice-dollar text-3xl text-emerald-400"></i>
                    <div>
                        <h3 class="text-emerald-800 font-bold text-sm">ยอดปิดบิลแล้วรวมทั้งหมด</h3>
                        <span class="text-[10px] text-emerald-600">(เดือน ${fMonth}/${fYear})</span>
                    </div>
                </div>
                <span class="text-4xl font-black text-emerald-600">${totalBilled}</span>
            </div>
            <div class="grid grid-cols-4 gap-2 text-center border-t border-emerald-200/60 pt-3">
                <div data-sa-values="${totalMain}|${totalSub}">
                    <p class="text-[11px] text-emerald-700 font-bold mb-0.5">ชิ้น(หลัก/รอง)</p>
                    <p class="text-base font-black text-slate-700"><span class="text-blue-600">${saPartsLabel(totalMain,totalSub)}</span></p>
                </div>
                <div data-sa-values="${totalLabor}" class="border-l border-emerald-200/60">
                    <p class="text-[11px] text-emerald-700 font-bold mb-0.5">ค่าแรง</p>
                    <p class="text-base font-black text-emerald-700">${formatMoney(totalLabor)}</p>
                </div>
                <div data-sa-values="${totalParts}" class="border-l border-emerald-200/60">
                    <p class="text-[11px] text-emerald-700 font-bold mb-0.5">ค่าอะไหล่</p>
                    <p class="text-base font-black text-purple-600">${formatMoney(totalParts)}</p>
                </div>
                <div data-sa-values="${totalOutsource}" class="border-l border-emerald-200/60">
                    <p class="text-[11px] text-emerald-700 font-bold mb-0.5">งานนอก</p>
                    <p class="text-base font-black text-orange-600">${formatMoney(totalOutsource)}</p>
                </div>
            </div>
        </div>
    </div>
    `;

    if(sortedSAs.length === 0) { 
        container.innerHTML = html + `<div class="col-span-full text-center py-10 text-slate-400 font-bold bg-white rounded-xl border border-slate-200">ไม่พบ SA ที่มีงานค้าง งานร่วม หรือยอดในเดือนที่เลือก</div>`;
        applySAZeroVisibility(container);return;
    }

    html += sortedSAs.map(sa => {
        const stats = saStats[sa];
        return `
        <div data-sa-card="${JobTeam.text(sa)}" onclick="openSADetail(${JobTeam.text(JSON.stringify(sa))})" class="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col justify-between cursor-pointer hover:border-amber-500 hover:shadow-lg transition-all duration-300 transform hover:-translate-y-1 relative overflow-hidden group">
            <div class="absolute -right-4 -bottom-4 text-slate-100 text-6xl opacity-30 rotate-12 transition-transform group-hover:scale-110"><i class="fa-solid fa-user-tie"></i></div>
            
            <div class="flex items-center gap-4 mb-3 relative z-10">
                <div class="w-12 h-12 rounded-full bg-gradient-to-br from-amber-400 to-amber-600 text-white flex items-center justify-center text-xl font-black shadow-md shrink-0"><i class="fa-solid fa-user-tie"></i></div>
                <div class="truncate w-full">
                    <p class="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-0.5">Service Advisor</p>
                    <h3 class="text-base font-black text-[#00320D] leading-tight truncate w-full" title="${JobTeam.text(sa)}">${JobTeam.text(sa)}</h3><p class="text-xs text-blue-700"><span data-sa-values="${stats.mainCount}">งานหลักสะสม ${stats.mainCount}</span><span data-sa-values="${stats.sharedCount}"> งานร่วมสะสม ${stats.sharedCount}</span></p>
                </div>
            </div>
            
            <div class="flex flex-col gap-1.5 relative z-10">
                <div data-sa-values="${stats.pending}" class="bg-slate-50 rounded-lg px-3 py-2 border border-slate-100 flex justify-between items-center mb-1">
                    <span class="text-[11px] font-bold text-slate-600">งานค้างในระบบ</span>
                    <div class="text-right"><span class="text-lg font-black text-blue-600 leading-none">${stats.pending}</span> <span class="text-[10px] text-slate-500 font-bold">คัน</span></div>
                </div>

                <div class="flex items-center justify-between gap-1 mt-1 mb-2 text-[9px] font-bold">
                    <span data-sa-values="${stats.waitBill}" class="bg-amber-500/10 text-amber-600 px-1.5 py-0.5 rounded border border-amber-300 shadow-sm flex-1 text-center truncate" title="ยอดสะสมรถรอออกบิล (ไม่สนใจเดือน)">
                        📄 รอออกบิล: <span class="font-black text-amber-600 text-[10px]">${stats.waitBill}</span>
                    </span>
                    <span data-sa-values="${stats.billed}" class="bg-emerald-500/10 text-emerald-600 px-1.5 py-0.5 rounded border border-emerald-300 shadow-sm flex-1 text-center truncate" title="ปิดบิลแล้วประจำเดือน">
                        ✅ ปิดบิล: <span class="font-black text-emerald-600 text-[10px]">${stats.billed}</span>
                    </span>
                    <span data-sa-values="${stats.mainParts}|${stats.subParts}" class="bg-blue-500/10 text-blue-600 px-1.5 py-0.5 rounded border border-blue-300 shadow-sm flex-[1.2] text-center truncate" title="ชิ้นส่วนอะไหล่ (หลัก / รอง)">
                        📦 อะไหล่: <span class="font-black text-blue-600 text-[10px]">${saPartsLabel(stats.mainParts,stats.subParts)}</span>
                    </span>
                </div>

                ${stats.totalOverdue > 0 ? `<div class="flex justify-between gap-1">${stats.ovApp > 0 ? `<div class="bg-red-50 text-red-700 text-[9px] font-bold px-1.5 py-1 rounded shadow-xs border border-red-200 flex-1 text-center"><i class="fa-solid fa-triangle-exclamation animate-pulse"></i> เข้า <span class="font-black text-xs">${stats.ovApp}</span></div>` : ''}${stats.ovTgt > 0 ? `<div class="bg-amber-50 text-amber-800 text-[9px] font-bold px-1.5 py-1 rounded shadow-xs border border-amber-300 flex-1 text-center"><i class="fa-solid fa-clock"></i> เสร็จ <span class="font-black text-xs">${stats.ovTgt}</span></div>` : ''}${stats.ovDel > 0 ? `<div class="bg-purple-50 text-purple-800 text-[9px] font-bold px-1.5 py-1 rounded shadow-xs border border-purple-300 flex-1 text-center"><i class="fa-solid fa-key"></i> ส่ง <span class="font-black text-xs">${stats.ovDel}</span></div>` : ''}</div>` : `<div class="text-[9px] text-emerald-600 font-bold px-2 py-1 bg-emerald-50 rounded border border-emerald-100 text-center"><i class="fa-solid fa-circle-check"></i> ไร้งาน Overdue</div>`}
                
            </div>
        </div>`;
    }).join('');

    container.innerHTML = html;applySAZeroVisibility(container);
}

function backToSAList() {
    currentSARole='main';
    currentViewSA = ''; 
    document.getElementById('sa_detail_view').classList.add('hidden'); 
    document.getElementById('sa_list_view').classList.remove('hidden'); 
}

// =====================================
// View 2: SA Details (Stats, Calendar, Parked, PO)
// =====================================
function openSADetail(saName) {
    currentViewSA = saName; 
    document.getElementById('sa_list_view').classList.add('hidden'); 
    document.getElementById('sa_detail_view').classList.remove('hidden'); 
    document.getElementById('current_sa_name').innerText = saName;

    let roles=document.getElementById('sa_role_picker');if(!roles){roles=document.createElement('div');roles.id='sa_role_picker';roles.className='flex gap-4 p-3 bg-blue-50 border border-blue-100 rounded-lg text-blue-800 font-bold';document.getElementById('sa_detail_view')?.prepend(roles);}
    roles.innerHTML='<button type="button" onclick="changeSARole(\'main\')">งานหลัก</button><button type="button" onclick="changeSARole(\'shared\')">งานร่วม</button><span>'+ (currentSARole==='main'?'กำลังดูงานหลัก':'กำลังดูงานร่วม (ไม่รวมยอดหลัก)')+'</span>';
    const saJobs = jobsForSA(saName);
    
    refreshSADashboardFilter(); 
    renderSAParkedCars(saJobs); 
    renderSAPOTracking(saJobs); 
}

// ---- Overdue ----
function refreshSAReportPeriod(){updateHeaderSummaryBadges(allJobsData);if(currentViewSA)openSADetail(currentViewSA);else renderSAList();}

function refreshSADashboardFilter() {
    if(!currentViewSA) return;
    const saJobs = jobsForSA(currentViewSA);
    calculateSAOverdues(saJobs);
    renderSACalendar(saJobs);
    renderSAStatuses(saJobs); 
}

function saVisitOverdueRows(jobs,type,groups){
    return VehicleVisits.overdue(allJobsData,jobs,type==='appointment'?'arrival':'delivery',JobTeam.today(),groups);
}
function calculateSAOverdues(jobs) {
    const todayStr = JobTeam.today();
    const visitGroups=VehicleVisits.group(allJobsData);
    let ovApp = saVisitOverdueRows(jobs,'appointment',visitGroups).length, ovTgt = 0, ovDel = saVisitOverdueRows(jobs,'delivery',visitGroups).length;
    const arrivedPrefixes = ['09','10','11','12','13','14','15','16','17','19'];

    jobs.forEach(j => {
        const st = j.job_status || '';
        if (activeProcessStatuses.some(status => st.includes(status) || st.startsWith(status.substring(0, 2)))) {
            const appVal = getValidDateStr(j.arrived_date);
            // Counted per visit above.

            const tgtVal = getValidDateStr(j.target_finish_date);
            if (JobTeam.overdue(j,'repair',todayStr)) ovTgt++;

            const delVal = getValidDateStr(j.delivery_date);
            // Counted per visit above.
        }
    });

    const setBtn = (id, count, color) => {
        const btn = document.getElementById(id);btn.style.display=count===0?'none':'';
        document.getElementById(id.replace('btn_', '') + '_count').innerText = count;
        if(count > 0) btn.className = `px-2.5 py-1 bg-${color}-100 border-2 border-${color}-500 rounded-lg text-xs font-bold text-${color}-700 transition flex items-center gap-1 shadow-md animate-pulse`;
        else btn.className = `px-2.5 py-1 bg-white border border-${color}-300 hover:bg-${color}-100 rounded-lg text-xs font-bold text-${color}-700 transition flex items-center gap-1 shadow-sm`;
    };

    setBtn('btn_ov_app', ovApp, 'red');
    setBtn('btn_ov_tgt', ovTgt, 'amber');
    setBtn('btn_ov_del', ovDel, 'purple');
}

function openSAOverdueModal(type) {
    const todayStr = JobTeam.today();
    const saJobs = jobsForSA(currentViewSA);
    const arrivedPrefixes = ['09','10','11','12','13','14','15','16','17','19'];

    const jobsToShow = type==='target' ? saJobs.filter(j=>{
        const st=j.job_status||'';
        return activeProcessStatuses.some(status=>st.includes(status)||st.startsWith(status.substring(0,2)))&&JobTeam.overdue(j,'repair',todayStr);
    }) : saVisitOverdueRows(saJobs,type);

    const titles = { 'appointment': 'เลยกำหนดรถเข้าจอด', 'target': 'เลยเป้าซ่อมเสร็จ', 'delivery': 'เลยกำหนดส่งมอบ' };
    document.getElementById('modal_status_name').innerText = `🚨 OVERDUE: ${titles[type]}`;
    renderJobTableInModal(jobsToShow, 'overdue');
    document.getElementById('jobListModal').classList.remove('hidden');
}

// ---- Calendar ----
function renderSACalendar(jobs) {
    const m = parseInt(document.getElementById('sa_cal_month').value) - 1; 
    const y = parseInt(document.getElementById('sa_cal_year').value); 
    const grid = document.getElementById('sa_calendar_grid'); grid.innerHTML = '';
    if(isNaN(m) || isNaN(y)) return;

    const firstDay = new Date(y, m, 1).getDay(); 
    const totalDays = new Date(y, m + 1, 0).getDate();
    for(let i = 0; i < firstDay; i++) { grid.innerHTML += `<div class="bg-slate-50/50 rounded-xl border border-transparent"></div>`; }
    const todayStr = JobTeam.today();

    for(let day = 1; day <= totalDays; day++) {
        const dateStr = `${y}-${String(m+1).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
        const arrC = jobs.filter(j => getValidDateStr(j.arrived_date) === dateStr).length;
        const tgtC = jobs.filter(j => getValidDateStr(j.target_finish_date) === dateStr).length;
        const delC = jobs.filter(j => getValidDateStr(j.delivery_date) === dateStr).length;
        
        let barBlock = `<div class="flex items-center justify-center h-[40px] w-full mt-auto"><span class="text-[10px] font-bold text-slate-300">ว่าง</span></div>`;
        if(arrC > 0 || tgtC > 0 || delC > 0) {
            barBlock = `<div class="flex flex-col gap-1 w-full mt-auto">`;
            if(arrC > 0) barBlock += `<div onclick="openSAJobListModalCalendar('${dateStr}', 'arrived')" class="flex justify-between items-center px-1.5 py-0.5 bg-blue-50 border border-blue-200 rounded text-[10px] font-bold text-blue-700 cursor-pointer hover:bg-blue-100 transition shadow-sm"><span>🚗 เข้า</span> <span class="bg-blue-200 px-1.5 rounded-sm">${arrC}</span></div>`;
            if(tgtC > 0) barBlock += `<div onclick="openSAJobListModalCalendar('${dateStr}', 'target')" class="flex justify-between items-center px-1.5 py-0.5 bg-amber-50 border border-amber-200 rounded text-[10px] font-bold text-amber-700 cursor-pointer hover:bg-amber-100 transition shadow-sm"><span>🛠️ เป้า</span> <span class="bg-amber-200 px-1.5 rounded-sm">${tgtC}</span></div>`;
            if(delC > 0) barBlock += `<div onclick="openSAJobListModalCalendar('${dateStr}', 'delivery')" class="flex justify-between items-center px-1.5 py-0.5 bg-emerald-50 border border-emerald-200 rounded text-[10px] font-bold text-emerald-700 cursor-pointer hover:bg-emerald-100 transition shadow-sm"><span>🤝 ส่ง</span> <span class="bg-emerald-200 px-1.5 rounded-sm">${delC}</span></div>`;
            barBlock += `</div>`;
        }
        grid.innerHTML += `<div class="calendar-cell ${dateStr === todayStr ? 'today' : ''}"><span class="calendar-day-label">${day}</span><div class="flex-1 flex flex-col justify-end w-full">${barBlock}</div></div>`;
    }
}

function openSAJobListModalCalendar(dateStr, type) {
    const saJobs = jobsForSA(currentViewSA);
    let typeLabel = ""; let jobsToShow = [];
    if(type === 'arrived') { typeLabel = "รถเข้าจอด"; jobsToShow = saJobs.filter(j => getValidDateStr(j.arrived_date) === dateStr); }
    else if(type === 'target') { typeLabel = "เป้าซ่อมเสร็จ"; jobsToShow = saJobs.filter(j => getValidDateStr(j.target_finish_date) === dateStr); }
    else if(type === 'delivery') { typeLabel = "นัดส่งมอบ"; jobsToShow = saJobs.filter(j => getValidDateStr(j.delivery_date) === dateStr); }

    document.getElementById('modal_status_name').innerText = `วันที่ ${new Date(dateStr).toLocaleDateString('en-GB',{timeZone:'Asia/Bangkok',calendar:'gregory',day:'2-digit',month:'2-digit',year:'numeric'})} (${typeLabel})`;
    renderJobTableInModal(jobsToShow, 'general'); 
    document.getElementById('jobListModal').classList.remove('hidden');
}

// ---- Statuses & Finance Summary ----
function updateBilledCount(jobs) {
    const fMonth = document.getElementById('sa_cal_month').value;
    const fYear = document.getElementById('sa_cal_year').value;
    let billedCount = 0; let waitBillCount = 0;
    let sumMain = 0; let sumSub = 0; let sumLabor = 0; let sumParts = 0; let sumOutsource = 0;
    
    jobs.forEach(job => {
        const st = job.job_status || "";
        if (st.includes('รอออกบิล')) waitBillCount++;
        
        const isBilled = st.includes('ชำระเงินสด') || st.includes('ออกบิลแล้ว') || st.includes('วางบิล');
        if (isBilled && getValidDateStr(job.billing_date)) {
            const d = new Date(job.billing_date);
            if (String(d.getMonth() + 1).padStart(2, '0') === fMonth && String(d.getFullYear()) === fYear) {
                billedCount++;
                sumMain += Number(job.main_part_qty) || 0;
                sumSub += Number(job.sub_part_qty) || 0;
                sumLabor += Number(job.cost_labor || 0);
                sumParts += Number(job.cost_part || 0);
                sumOutsource += Number(job.cost_external || 0);
            }
        }
    });
    
    document.getElementById('sa_waitbill_count').innerText = waitBillCount;
    document.getElementById('sa_billed_count').innerText = billedCount;
    
    document.getElementById('waitbill_month_label').innerText = `(ยอดสะสมรวมทั้งหมด)`;
    document.getElementById('billed_month_label').innerText = `(เดือน ${fMonth}/${fYear})`;

    const formatMoney = (val) => val.toLocaleString('th-TH', {minimumFractionDigits: 0, maximumFractionDigits: 2});
    document.getElementById('sum_main_parts').innerText = sumMain;
    document.getElementById('sum_sub_parts').innerText = sumSub;
    document.getElementById('sum_labor').innerText = formatMoney(sumLabor);
    document.getElementById('sum_parts').innerText = formatMoney(sumParts);
    document.getElementById('sum_outsource').innerText = formatMoney(sumOutsource);applySAZeroVisibility(document.getElementById('sa_detail_view'));
}

function renderSAStatuses(jobs) {
    const statusCounts = {}; 
    jobs.forEach(job => { 
        const st = job.job_status || "ไม่ระบุสถานะ"; 
        const isBilled = getValidDateStr(job.billing_date) || st.includes('ออกบิล') || st.includes('ชำระเงินสด') || st.includes('วางบิล') || job.department_routing === 'บัญชี';
        if (!isBilled) statusCounts[st] = (statusCounts[st] || 0) + 1; 
    });
    
    updateBilledCount(jobs);
    const grid = document.getElementById('sa_status_grid'); 
    const sortedStatuses = Object.keys(statusCounts).sort();
    if(sortedStatuses.length === 0) { grid.innerHTML = `<div class="col-span-full text-center py-4 text-slate-400 font-bold">ไม่มีงานค้าง 🎉</div>`; return; }

    grid.innerHTML = sortedStatuses.map(st => `<div onclick="openSAFilteredModal('${st}')" class="bg-slate-50 border border-slate-200 rounded-lg p-2.5 flex justify-between items-center cursor-pointer hover:border-purple-400 hover:shadow-sm transition group"><span class="text-[10px] font-bold text-slate-600 group-hover:text-purple-700 truncate w-3/4">${st.replace(/[0-9.]/g, '')}</span><span class="bg-purple-100 text-purple-700 px-2 py-0.5 rounded text-xs font-black shadow-inner">${statusCounts[st]}</span></div>`).join('');
}

function openSAFilteredModal(statusType) {
    const saJobs = jobsForSA(currentViewSA);
    const fMonth = document.getElementById('sa_cal_month').value;
    const fYear = document.getElementById('sa_cal_year').value;
    let jobsToShow = []; let vType = 'general';

    if (statusType === 'Billed') { 
        jobsToShow = saJobs.filter(job => {
            const st = job.job_status || "";
            const isBilled = st.includes('ชำระเงินสด') || st.includes('ออกบิล') || st.includes('วางบิล');
            if (isBilled && getValidDateStr(job.billing_date)) {
                const d = new Date(job.billing_date);
                return (String(d.getMonth() + 1).padStart(2, '0') === fMonth && String(d.getFullYear()) === fYear);
            } return false;
        });
        document.getElementById('modal_status_name').innerText = `งานปิดบิลแล้ว`; vType = 'finance';
    } else if (statusType === 'WaitBill') {
        jobsToShow = saJobs.filter(job => (job.job_status || "").includes('รอออกบิล'));
        document.getElementById('modal_status_name').innerText = `งานรอปิดบิล (ยอดสะสมทั้งหมด)`; vType = 'finance';
    } else { 
        jobsToShow = saJobs.filter(j => j.job_status === statusType); 
        document.getElementById('modal_status_name').innerText = `สถานะ: ${statusType}`; 
    }
    renderJobTableInModal(jobsToShow, vType); 
    document.getElementById('jobListModal').classList.remove('hidden');
}

// ---- Parked Cars ----
function renderSAParkedCars(jobs) {
    const tbody = document.getElementById('sa_parked_body'); 
    const parkedCars = jobs.filter(j => /^(09|10|11)\./.test(j.job_status||''));

    if(parkedCars.length === 0) { 
        tbody.innerHTML = `<tr><td colspan="6" class="text-center py-10 text-slate-400 font-bold bg-white">ไม่มีรถจอดซ่อมในศูนย์</td></tr>`; 
        return; 
    }

    tbody.innerHTML = parkedCars.map(j => `
        <tr class="hover:bg-amber-50/50 transition-colors">
            <td class="font-black text-amber-600 text-center px-2 py-2">${JobTeam.text(j.car_plate || '-')}</td>
            <td class="font-bold text-slate-800 text-[11px] px-2">${JobTeam.text(j.car_brand)} ${JobTeam.text(j.car_model || '')}</td>
            <td class="truncate max-w-[120px] font-medium text-xs px-2" title="${JobTeam.text(j.customer_name)}">${JobTeam.text(j.customer_name || '-')}</td>
            <td class="font-bold text-xs px-2"><span class="bg-slate-100 border border-slate-200 px-2 py-1 rounded shadow-sm">${j.job_status || '-'}</span></td>
            <td class="font-bold text-orange-600 text-xs px-2"><i class="fa-solid fa-wrench"></i> ${j.department_routing || 'รอระบุ'}</td>
            <td class="text-[10px] text-blue-700 font-bold leading-tight px-2 py-1">
                <span class="text-blue-900 font-black">M:</span> ${j.main_part_name||'-'}<br>
                <span class="text-amber-900 font-black">S:</span> ${j.sub_part_name||'-'}
            </td>
        </tr>
    `).join('');
}

// ========================================================
// 📦 ฟังก์ชันแสดงผลตาราง PO Tracking สำหรับ SA + ระบบกรอง Excel
// ========================================================

let activePOFilters = {};
let currentPOFilterKey = '';

function injectPOFilterModal() {
    if (document.getElementById('poExcelFilterModal')) return;
    const modalHtml = `
    <div id="poExcelFilterModal" class="hidden fixed bg-white border border-slate-300 shadow-2xl rounded-xl w-64 z-[9999] flex-col overflow-hidden text-xs">
        <div class="bg-[#00320D] text-white border-b border-green-800 px-3 py-2.5 flex justify-between items-center">
            <span class="font-bold flex items-center gap-1.5"><i class="fa-solid fa-filter text-amber-400"></i> ตัวกรอง: <span id="po_ef_col_name" class="text-slate-200"></span></span>
            <button onclick="closePOExcelFilter()" class="text-slate-300 hover:text-red-400 transition"><i class="fa-solid fa-xmark text-base"></i></button>
        </div>
        <div class="p-2.5 pb-1">
            <div class="relative mb-2">
                <i class="fa-solid fa-search absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs"></i>
                <input type="text" id="po_ef_search" class="w-full border border-slate-300 rounded-lg pl-8 pr-2 py-1.5 text-xs outline-none focus:border-amber-500 transition-all bg-white" placeholder="ค้นหา..." onkeyup="searchPOExcelFilter()">
            </div>
            <label class="flex items-center gap-2 px-1.5 py-1 border-b border-slate-100 mb-1 cursor-pointer hover:bg-slate-50 rounded transition">
                <input type="checkbox" id="po_ef_select_all" checked onchange="toggleAllPOExcelFilters(this.checked)" class="w-3.5 h-3.5 accent-[#00320D] cursor-pointer rounded">
                <span class="font-bold text-slate-700 select-none">เลือกทั้งหมด</span>
            </label>
            <div id="po_ef_checkbox_list" class="max-h-44 overflow-y-auto space-y-0.5 custom-scrollbar pr-1"></div>
        </div>
        <div class="bg-slate-50 border-t border-slate-200 p-2 flex gap-2">
            <button onclick="applyPOExcelFilter()" class="flex-1 bg-[#00320D] text-white font-bold py-1.5 rounded-lg hover:bg-black transition shadow-sm flex justify-center items-center gap-1"><i class="fa-solid fa-check"></i> ตกลง</button>
            <button onclick="clearSpecificPOExcelFilter()" class="flex-1 bg-white text-slate-600 border border-slate-300 font-bold py-1.5 rounded-lg hover:bg-slate-100 transition shadow-sm flex justify-center items-center gap-1"><i class="fa-solid fa-eraser"></i> ล้าง</button>
        </div>
    </div>`;
    document.body.insertAdjacentHTML('beforeend', modalHtml);
    
    document.addEventListener('click', (e) => {
        const modal = document.getElementById('poExcelFilterModal');
        if (modal && !modal.contains(e.target) && !e.target.closest('.po-filter-icon') && !modal.classList.contains('hidden')) {
            closePOExcelFilter();
        }
    });
}

function renderSAPOTracking(saJobs) {
    injectPOFilterModal();
    const tbody = document.getElementById('sa_po_body');
    const thead = document.querySelector('#poTable thead tr');
    
    if (thead && !thead.dataset.filtered) {
        thead.innerHTML = `
            <th style="width: 130px;" class="select-none text-left" id="po_th_plate">
                <div class="flex justify-between items-center pr-2">
                    <span>ทะเบียนรถ</span><i class="fa-solid fa-filter cursor-pointer text-slate-400 hover:text-amber-400 po-filter-icon transition-colors" onclick="openPOExcelFilter(event, 'plate', 'ทะเบียนรถ')"></i>
                </div>
                <div class="resizer-green"></div>
            </th>
            <th style="width: 100px;" class="select-none text-left" id="po_th_parked">
                <div class="flex justify-between items-center pr-2">
                    <span>สถานะจอด</span><i class="fa-solid fa-filter cursor-pointer text-slate-400 hover:text-amber-400 po-filter-icon transition-colors" onclick="openPOExcelFilter(event, 'parked', 'สถานะจอดซ่อม')"></i>
                </div>
                <div class="resizer-green"></div>
            </th>
            <th style="width: 100px;">วันที่รับงาน<div class="resizer-green"></div></th>
            <th style="width: 140px;">รุ่นรถ<div class="resizer-green"></div></th>
            <th style="width: 140px;">หมายเลขเครื่อง/VIN<div class="resizer-green"></div></th>
            <th style="width: 150px;">ชื่อลูกค้า<div class="resizer-green"></div></th>
            <th style="width: 100px;">QT<div class="resizer-green"></div></th>
            <th style="width: 100px;">SO<div class="resizer-green"></div></th>
            <th style="width: 350px;" class="text-left pl-4 select-none" id="po_th_status">
                <div class="flex justify-between items-center pr-2">
                    <span><i class="fa-solid fa-list-ul"></i> รายการสั่งซื้ออะไหล่ (PO)</span>
                    <i class="fa-solid fa-filter cursor-pointer text-slate-400 hover:text-amber-400 po-filter-icon transition-colors" onclick="openPOExcelFilter(event, 'status', 'สถานะอะไหล่')"></i>
                </div>
                <div class="resizer-green"></div>
            </th>
            <th style="width: 100px;">จัดการ</th>
        `;
        thead.dataset.filtered = 'true';
    }

    if (!tbody) return;

    const relevantJobs = saJobs.filter(job => {
        return (job.job_status || '').includes('06.สั่งอะไหล่');
    });

    if (relevantJobs.length === 0) { 
        tbody.innerHTML = `<tr><td colspan="10" class="text-center py-10 text-slate-400 font-bold bg-white">ไม่มีรถในสถานะ "06.สั่งอะไหล่" ของ SA ท่านนี้</td></tr>`; return; 
    }

    relevantJobs.sort((a,b) => new Date(b.arrived_date || b.contact_date || 0) - new Date(a.arrived_date || a.contact_date || 0));

    let finalHtml = '';
    let visibleCount = 0;

    relevantJobs.forEach((job, index) => {
        const jobPOs = allPartOrders.filter(po => po.car_plate === job.car_plate && po.order_status !== 'ยกเลิก');
        const rowId = `part_group_${index}`;

        let worstStatus = 'มีของ/ครบ';
        const statuses = jobPOs.map(i => i.order_status || '');
        if (jobPOs.length === 0) worstStatus = 'รอสั่งซื้อ';
        else if (statuses.includes('รอสั่งซื้อ')) worstStatus = 'รอสั่งซื้อ';
        else if (statuses.includes('ติด Back Order')) worstStatus = 'ติด Back Order';
        else if (statuses.includes('รออะไหล่')) worstStatus = 'รออะไหล่';
        else if (statuses.some(s => !s.includes('ครบ') && !s.includes('มีของ'))) {
            worstStatus = statuses.find(s => !s.includes('ครบ') && !s.includes('มีของ')) || 'รออะไหล่';
        }

        const pkFilterVal = job.is_parked === 'จอดซ่อม' ? 'จอดซ่อม' : 'ไม่จอดซ่อม';
        const plateVal = job.car_plate || '-';

        if (activePOFilters['plate'] && !activePOFilters['plate'].has(plateVal)) return;
        if (activePOFilters['status'] && !activePOFilters['status'].has(worstStatus)) return;
        if (activePOFilters['parked'] && !activePOFilters['parked'].has(pkFilterVal)) return;

        visibleCount++;

        let mainBadgeClass = 'bg-amber-50 text-amber-700 border-amber-300';
        if (worstStatus === 'รอสั่งซื้อ' || worstStatus === 'รออะไหล่' || worstStatus === 'ติด Back Order') {
            mainBadgeClass = 'bg-red-50 text-red-700 border-red-300';
        } else if (worstStatus.includes('ครบ') || worstStatus.includes('มีของ')) {
            mainBadgeClass = 'bg-emerald-50 text-emerald-700 border-emerald-300';
        }

        const arrDate = job.arrived_date ? job.arrived_date.split('T')[0] : (job.contact_date ? job.contact_date.split('T')[0] : '-');

        const parkedBadge = job.is_parked === 'จอดซ่อม' ? 
            `<span class="bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 rounded font-black text-[10px] whitespace-nowrap"><i class="fa-solid fa-square-p text-amber-600"></i> จอดซ่อม</span>` : 
            `<span class="bg-slate-100 text-slate-500 border border-slate-200 px-2 py-0.5 rounded font-bold text-[10px] whitespace-nowrap">ไม่จอดซ่อม</span>`;

        finalHtml += `
            <tr class="hover:bg-amber-50/80 transition-colors border-b border-slate-200 cursor-pointer font-medium" onclick="togglePartAccordion('${rowId}')">
                <td class="text-center px-3 py-3 font-black text-amber-800"><span class="bg-amber-100 border border-amber-300 rounded px-2 py-1 shadow-sm whitespace-nowrap">${plateVal}</span></td>
                <td class="text-center px-2 py-3">${parkedBadge}</td>
                <td class="text-center font-bold text-slate-700 px-3 py-3 font-mono">${arrDate}</td>
                <td class="text-center font-bold text-slate-700 px-3 py-3 truncate max-w-[140px]" title="${JobTeam.text(job.car_model || '-')}">${JobTeam.text(job.car_model || '-')}</td>
                <td class="text-center font-bold text-slate-600 px-3 py-3 font-mono text-[11px] truncate max-w-[140px]" title="${JobTeam.text(job.vin_no || '-')}">${JobTeam.text(job.vin_no || '-')}</td>
                <td class="px-4 py-3"><div class="font-bold text-slate-800 text-xs truncate max-w-[150px]" title="${JobTeam.text(job.customer_name || '-')}">${JobTeam.text(job.customer_name || '-')}</div></td>
                <td class="text-center font-mono font-bold text-slate-600 px-3 py-3 text-[11px]">${JobTeam.text(job.qt_no || '-')}</td>
                <td class="text-center font-mono font-bold text-slate-600 px-3 py-3 text-[11px]">${JobTeam.text(job.so_no || '-')}</td>
                <td class="px-4 py-3 align-middle"><span class="inline-flex items-center px-3 py-1 rounded-md border text-[11px] font-black shadow-sm ${mainBadgeClass} whitespace-nowrap">${worstStatus}</span> <span class="text-[10px] text-slate-500 font-bold ml-2">(${jobPOs.length} ชิ้น)</span> <i id="icon_${rowId}" class="fa-solid fa-chevron-right text-slate-400 transition-transform duration-200 ml-2"></i></td>
                <td class="text-center px-3 py-3" onclick="event.stopPropagation()">
                    <button onclick="openSAKeyDeskModal('${job.id}')" class="bg-[#00320D] text-white px-3 py-2 rounded-lg text-xs font-bold hover:bg-black transition shadow-md w-full whitespace-nowrap"><i class="fa-solid fa-table-cells"></i> โต๊ะคีย์</button>
                </td>
            </tr>
        `;

        let subRowsHtml = '';
        if (jobPOs.length === 0) {
            subRowsHtml = `<tr><td colspan="7" class="text-center py-4 text-rose-500 font-bold text-xs"><i class="fa-solid fa-circle-exclamation"></i> ยังไม่มีการคีย์รายการอะไหล่เข้าระบบ (กรุณากด 'โต๊ะคีย์' เพื่อเพิ่มข้อมูล)</td></tr>`;
        } else {
            subRowsHtml = jobPOs.map(item => {
                const st = item.order_status || 'รออัปเดต';
                let badgeClass = 'bg-amber-100 text-amber-800 border-amber-300';
                if (st === 'รอสั่งซื้อ' || st === 'รออะไหล่' || st === 'ติด Back Order') badgeClass = 'bg-red-100 text-red-800 border-red-300';
                else if (st.includes('ครบ') || st.includes('มีของ')) badgeClass = 'bg-emerald-100 text-emerald-800 border-emerald-300';

                const orderDate = item.order_date ? item.order_date.split('T')[0] : '-';
                const estDate = item.est_arrival_date ? item.est_arrival_date.split('T')[0] : '-';

                return `
                    <tr class="hover:bg-slate-50 border-b border-slate-100 text-xs">
                        <td class="px-3 py-2 text-center font-mono font-bold text-purple-700 bg-purple-50/50">${item.epc_no || '-'}</td>
                        <td class="px-3 py-2 font-mono font-bold text-blue-700">${item.part_no || '-'}</td>
                        <td class="px-3 py-2 font-bold text-slate-700 max-w-[220px] truncate" title="${item.part_name || '-'}">${item.part_name || '-'}</td>
                        <td class="px-3 py-2 text-center font-black text-amber-700">${item.qty_ordered || 1}</td>
                        <td class="px-3 py-2 text-center font-mono text-slate-600 font-bold">${orderDate}</td>
                        <td class="px-3 py-2 text-center font-mono text-emerald-700 font-bold">${estDate}</td>
                        <td class="px-3 py-2 text-center"><span class="px-2 py-0.5 rounded text-[10px] border font-bold ${badgeClass}">${st}</span></td>
                    </tr>
                `;
            }).join('');
        }

        finalHtml += `
            <tr id="${rowId}" class="hidden bg-slate-100/70">
                <td colspan="10" class="p-3">
                    <div class="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-inner w-full max-w-[1000px] ml-auto">
                        <div class="bg-slate-200/80 px-3 py-1.5 text-[11px] font-bold text-slate-700 border-b border-slate-300 flex justify-between items-center">
                            <span><i class="fa-solid fa-list-check text-blue-600 mr-1.5"></i>ตารางตรวจสอบสั่งอะไหล่: ${plateVal}</span>
                        </div>
                        <table class="w-full text-left border-collapse">
                            <thead class="bg-slate-50 text-[10px] uppercase font-bold text-slate-600 border-b border-slate-200">
                                <tr>
                                    <th class="px-3 py-2 text-center w-28">เลข EPC</th><th class="px-3 py-2 w-36">รหัสอะไหล่</th><th class="px-3 py-2">ชื่อรายการอะไหล่</th><th class="px-3 py-2 text-center w-16">จำนวน</th><th class="px-3 py-2 text-center w-28">วันที่สั่ง</th><th class="px-3 py-2 text-center w-28">กำหนดเข้า</th><th class="px-3 py-2 text-center w-32">สถานะ</th>
                                </tr>
                            </thead>
                            <tbody>${subRowsHtml}</tbody>
                        </table>
                    </div>
                </td>
            </tr>
        `;
    });

    if (visibleCount === 0) {
        tbody.innerHTML = `<tr><td colspan="10" class="text-center py-10 text-slate-400 font-bold bg-slate-50">ไม่พบข้อมูลที่ตรงกับตัวกรอง</td></tr>`;
    } else {
        tbody.innerHTML = finalHtml;
        setTimeout(initResizableGreenGridColumns, 300);
    }
}

window.togglePartAccordion = function(id) {
    const el = document.getElementById(id);
    const icon = document.getElementById('icon_' + id);
    if (el) {
        if (el.classList.contains('hidden')) {
            el.classList.remove('hidden');
            if(icon) icon.classList.add('rotate-90');
        } else {
            el.classList.add('hidden');
            if(icon) icon.classList.remove('rotate-90');
        }
    }
};

function openPOExcelFilter(e, colKey, title) {
    e.stopPropagation();
    
    setTimeout(() => {
        currentPOFilterKey = colKey;
        document.getElementById('po_ef_col_name').innerText = title;
        document.getElementById('po_ef_search').value = '';

        const uniqueValues = new Set();
        const saJobs = jobsForSA(currentViewSA);
        const relevantJobs = saJobs.filter(job => (job.job_status || '').includes('06.สั่งอะไหล่'));

        relevantJobs.forEach(job => {
            const jobPOs = allPartOrders.filter(po => po.car_plate === job.car_plate && po.order_status !== 'ยกเลิก');
            let worstStatus = 'มีของ/ครบ';
            const statuses = jobPOs.map(i => i.order_status || '');
            if (jobPOs.length === 0) worstStatus = 'รอสั่งซื้อ';
            else if (statuses.includes('รอสั่งซื้อ')) worstStatus = 'รอสั่งซื้อ';
            else if (statuses.includes('ติด Back Order')) worstStatus = 'ติด Back Order';
            else if (statuses.includes('รออะไหล่')) worstStatus = 'รออะไหล่';
            else if (statuses.includes('รออัปเดต')) worstStatus = 'รออัปเดต';
            else if (statuses.some(s => !s.includes('ครบ') && !s.includes('มีของ'))) worstStatus = statuses.find(s => !s.includes('ครบ') && !s.includes('มีของ')) || 'รออะไหล่';

            const plate = job.car_plate || '-';
            const parkedStatus = job.is_parked === 'จอดซ่อม' ? 'จอดซ่อม' : 'ไม่จอดซ่อม';

            if (colKey === 'plate') uniqueValues.add(plate);
            else if (colKey === 'parked') uniqueValues.add(parkedStatus);
            else if (colKey === 'status') uniqueValues.add(worstStatus);
        });

        const listDiv = document.getElementById('po_ef_checkbox_list');
        listDiv.innerHTML = '';
        
        [...uniqueValues].sort().forEach(val => {
            const isChecked = activePOFilters[colKey] ? activePOFilters[colKey].has(val) : true;
            listDiv.innerHTML += `
                <label class="flex items-start gap-2 hover:bg-slate-100 p-1.5 rounded cursor-pointer po-ef-item transition">
                    <input type="checkbox" value="${val}" ${isChecked ? 'checked' : ''} class="po-ef-check accent-[#00320D] mt-0.5 cursor-pointer w-4 h-4">
                    <span class="text-slate-700 font-medium truncate w-full text-sm" title="${val}">${val}</span>
                </label>
            `;
        });
        
        const selAll = document.getElementById('po_ef_select_all');
        if(selAll) selAll.checked = Array.from(document.querySelectorAll('.po-ef-check')).every(cb => cb.checked);
        
        const modal = document.getElementById('poExcelFilterModal');
        const th = e.target.closest('th');
        if(th) {
            const rect = th.getBoundingClientRect();
            modal.style.top = (rect.bottom + window.scrollY + 8) + 'px';
            let leftPos = rect.left + window.scrollX;
            if (leftPos + 260 > window.innerWidth) leftPos = window.innerWidth - 270;
            modal.style.left = leftPos + 'px';
        } else {
            modal.style.top = '50%';
            modal.style.left = '50%';
            modal.style.transform = 'translate(-50%, -50%)';
        }
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    }, 0);
}

function closePOExcelFilter() {
    const modal = document.getElementById('poExcelFilterModal');
    if (modal) { modal.classList.add('hidden'); modal.classList.remove('flex'); modal.style.transform = 'none'; }
}

function searchPOExcelFilter() {
    const txt = document.getElementById('po_ef_search').value.toLowerCase();
    document.querySelectorAll('.po-ef-item').forEach(l => {
        l.style.display = l.querySelector('.po-ef-check').value.toLowerCase().includes(txt) ? 'flex' : 'none';
    });
}

function toggleAllPOExcelFilters(checked) {
    document.querySelectorAll('.po-ef-item:not([style*="display: none"]) .po-ef-check').forEach(cb => cb.checked = checked);
}

function applyPOExcelFilter() {
    const checks = document.querySelectorAll('.po-ef-check');
    const checkedVals = Array.from(checks).filter(cb => cb.checked).map(cb => cb.value);
    const thIcon = document.querySelector(`#po_th_${currentPOFilterKey} .po-filter-icon`);
    
    if (checkedVals.length === checks.length || checkedVals.length === 0) {
        delete activePOFilters[currentPOFilterKey];
        if(thIcon) { thIcon.classList.remove('text-amber-400'); thIcon.classList.add('text-slate-400'); }
    } else {
        activePOFilters[currentPOFilterKey] = new Set(checkedVals);
        if(thIcon) { thIcon.classList.remove('text-slate-400'); thIcon.classList.add('text-amber-400'); }
    }
    
    closePOExcelFilter();
    const saJobs = jobsForSA(currentViewSA);
    renderSAPOTracking(saJobs);
}

function clearSpecificPOExcelFilter() {
    delete activePOFilters[currentPOFilterKey];
    const thIcon = document.querySelector(`#po_th_${currentPOFilterKey} .po-filter-icon`);
    if(thIcon) { thIcon.classList.remove('text-amber-400'); thIcon.classList.add('text-slate-400'); }
    closePOExcelFilter();
    const saJobs = jobsForSA(currentViewSA);
    renderSAPOTracking(saJobs);
}

window.filterPOTable = function(keyword) {
    const tbody = document.getElementById('sa_po_body');
    if (!tbody) return;
    const lowerKeyword = keyword.toLowerCase().trim();
    const mainRows = Array.from(tbody.querySelectorAll('tr[onclick^="togglePartAccordion"]'));
    
    setTimeout(() => {
        mainRows.forEach(row => {
            const nextRow = row.nextElementSibling;
            let isMatch = false;

            if (lowerKeyword === '') isMatch = true;
            else {
                const mainText = row.innerText.toLowerCase();
                if (mainText.includes(lowerKeyword)) isMatch = true;
                else if (nextRow && nextRow.id.startsWith('part_group_')) {
                    const subText = nextRow.innerText.toLowerCase();
                    if (subText.includes(lowerKeyword)) isMatch = true;
                }
            }

            if (isMatch) row.style.display = '';
            else {
                row.style.display = 'none';
                if (nextRow && nextRow.id.startsWith('part_group_')) {
                    nextRow.classList.add('hidden');
                    const icon = row.querySelector('.fa-chevron-right');
                    if(icon) icon.classList.remove('rotate-90');
                }
            }
        });
    }, 0);
};

// =====================================
// View 3: Key Desk ProMax Modal
// =====================================
function openSAKeyDeskModal(jobId) {
    currentKeyDeskJobId = jobId;
    const job = masterJobsData.find(j => j.id == jobId);
    if(!job) return;

    document.getElementById('kd_plate').innerText = job.car_plate || '-';
    const jobPOs = allPartOrders.filter(po => po.car_plate === job.car_plate && po.order_status !== 'ยกเลิก');
    keyDeskRows = JSON.parse(JSON.stringify(jobPOs)); 

    if(keyDeskRows.length === 0) addSAKeyDeskRow(job);
    else renderSAKeyDeskTable();

    document.getElementById('saKeyDeskModal').classList.remove('hidden');
}

function addSAKeyDeskRow(jobObj = null) {
    let job = jobObj;
    if(!job) job = masterJobsData.find(j => j.id == currentKeyDeskJobId);
    
    keyDeskRows.push({
        order_id: 'new_' + Date.now(),
        epc_no: '', part_no: '', qty_ordered: 1, part_name: '', part_main_no: '', part_type: 'อะไหล่รอง',
        qt_no: job?.qt_no || '', so_no: job?.so_no || '', order_status: 'รอสั่งซื้อ', est_arrival_date: '',
        is_new: true, car_plate: job?.car_plate, vin_no: job?.vin_no, car_model: job?.car_model, sa_owner: job?.sa_owner, job_id: job?.id
    });
    renderSAKeyDeskTable();
}

window.autoFillSAKeyDeskName = function(inputEl) {
    const pNo = inputEl.value.trim().toUpperCase();
    if (!pNo) return;
    const tr = inputEl.closest('tr');
    const matched = allMasterPartsCache.find(x => x.part_no && x.part_no.toUpperCase() === pNo);
    
    if(matched) {
        tr.querySelector('[data-field="part_name"]').value = matched.part_name || '';
        tr.querySelector('[data-field="part_main_no"]').value = matched.part_main_no || '';
        
        const rowId = tr.dataset.id;
        const r = keyDeskRows.find(x => x.order_id == rowId);
        if (r) {
            r.part_name = matched.part_name;
            r.part_main_no = matched.part_main_no;
        }
    }
};

function removeSAKeyDeskRow(id) {
    if(String(id).startsWith('new_')) keyDeskRows = keyDeskRows.filter(r => r.order_id !== id);
    else { const row = keyDeskRows.find(r => r.order_id === id); if(row) row._delete = true; }
    renderSAKeyDeskTable();
}

function renderSAKeyDeskTable() {
    const tbody = document.getElementById('kd_tbody');
    let html = '';
    
    const statusOptionsHtml = allStatuses.map(s => `<option value="${s.status_name}">${s.status_name}</option>`).join('');
    const typeOpts = ['อะไหล่หลัก', 'อะไหล่รอง', 'อะไหล่สิ้นเปลือง'];

    keyDeskRows.filter(r => !r._delete).forEach((row) => {
        let stOptsHtml = statusOptionsHtml;
        if(row.order_status && !stOptsHtml.includes(`value="${row.order_status}"`)) stOptsHtml = `<option value="${row.order_status}">${row.order_status}</option>` + stOptsHtml;
        stOptsHtml = stOptsHtml.replace(`value="${row.order_status || 'รอสั่งซื้อ'}"`, `value="${row.order_status || 'รอสั่งซื้อ'}" selected`);

        let tpOptsHtml = typeOpts.map(t => `<option value="${t}" ${row.part_type===t?'selected':''}>${t}</option>`).join('');
        const etaVal = row.est_arrival_date ? String(row.est_arrival_date).split('T')[0] : '';

        html += `
            <tr class="hover:bg-slate-50 transition-colors" data-id="${row.order_id}">
                <td class="p-0 border border-slate-200"><input type="text" class="kd-input w-full p-2.5 border-0 bg-transparent text-center text-xs font-mono uppercase outline-none focus:bg-amber-50" data-field="epc_no" value="${row.epc_no || ''}"></td>
                <td class="p-0 border border-slate-200"><input type="text" list="master_parts_datalist" class="kd-input w-full p-2.5 border-0 bg-transparent text-center text-xs font-mono font-bold text-blue-700 uppercase outline-none focus:bg-amber-50" data-field="part_no" value="${row.part_no || ''}" onchange="autoFillSAKeyDeskName(this)"></td>
                <td class="p-0 border border-slate-200"><input type="number" class="kd-input w-full p-2.5 border-0 bg-transparent text-center text-xs font-black text-amber-700 outline-none focus:bg-amber-50" data-field="qty_ordered" value="${row.qty_ordered || 1}"></td>
                <td class="p-0 border border-slate-200"><input type="text" class="kd-input w-full p-2.5 border-0 bg-transparent text-xs font-bold outline-none focus:bg-amber-50" data-field="part_name" value="${row.part_name || ''}"></td>
                <td class="p-0 border border-slate-200"><input type="text" class="kd-input w-full p-2.5 border-0 bg-transparent text-center text-xs font-mono outline-none focus:bg-amber-50" data-field="part_main_no" value="${row.part_main_no || ''}"></td>
                <td class="p-0 border border-slate-200"><select class="kd-input w-full p-2.5 border-0 bg-transparent text-[11px] font-bold outline-none cursor-pointer focus:bg-amber-50" data-field="part_type">${tpOptsHtml}</select></td>
                <td class="p-0 border border-slate-200"><input type="text" class="kd-input w-full p-2.5 border-0 bg-transparent text-center text-xs font-mono outline-none focus:bg-amber-50" data-field="qt_no" value="${row.qt_no || ''}"></td>
                <td class="p-0 border border-slate-200"><input type="text" class="kd-input w-full p-2.5 border-0 bg-transparent text-center text-xs font-mono outline-none focus:bg-amber-50" data-field="so_no" value="${row.so_no || ''}"></td>
                <td class="p-0 border border-slate-200"><select class="kd-input w-full p-2.5 border-0 bg-transparent text-[11px] font-bold outline-none cursor-pointer focus:bg-amber-50 text-[#00320D]" data-field="order_status">${stOptsHtml}</select></td>
                <td class="p-0 border border-slate-200"><input type="date" class="kd-input w-full p-2.5 border-0 bg-transparent text-center text-xs font-mono outline-none focus:bg-amber-50" data-field="est_arrival_date" value="${etaVal}"></td>
                <td class="p-0 text-center border border-slate-200"><button onclick="removeSAKeyDeskRow('${row.order_id}')" class="text-red-400 hover:text-red-600 transition bg-white border border-slate-200 shadow-sm rounded p-1.5"><i class="fa-solid fa-trash"></i></button></td>
            </tr>
        `;
    });
    tbody.innerHTML = html;

    document.querySelectorAll('.kd-input').forEach(input => {
        input.addEventListener('change', (e) => {
            const tr = e.target.closest('tr');
            const rowId = tr.dataset.id;
            const field = e.target.dataset.field;
            const r = keyDeskRows.find(x => x.order_id == rowId);
            if(r) r[field] = e.target.value;
        });
    });
}

async function saveSAKeyDesk() {
    const btn = document.getElementById('btn_save_kd');
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังบันทึก...';
    btn.disabled = true;

    let completed=0;
    try {
        const toDelete = keyDeskRows.filter(r => r._delete && !r.is_new);
        for(const row of toDelete){await JobTeam.request(`${API_BASE_URL}/api/part-orders/${row.order_id}`, { method: 'DELETE' });keyDeskRows=keyDeskRows.filter(r=>r!==row);completed++;}

        const toSave = keyDeskRows.filter(r => !r._delete);
        for(const row of toSave) {
            if(!row.part_name && !row.part_no) continue; 
            const payload = { ...row };
            const today = JobTeam.today();
            if(row.is_new) {
                payload.order_date = payload.order_date || today;
                payload.branch_name = userBranch;
                const saved=await JobTeam.request(`${API_BASE_URL}/api/part-orders`, { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload) });if(!saved.data?.order_id)throw Error('ไม่ได้รับรหัสรายการใหม่');Object.assign(row,saved.data,{is_new:false});completed++;
            } else {
                await JobTeam.request(`${API_BASE_URL}/api/part-orders/${row.order_id}`, { method: 'PUT', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload) });completed++;
            }
        }
        showToast('บันทึกข้อมูลสำเร็จ!', 'success');
        closeModal('saKeyDeskModal');
        await loadJobsData(); 
    } catch(e) {
        renderSAKeyDeskTable();showToast('บันทึกแล้ว '+completed+' รายการ ส่วนที่เหลือไม่สำเร็จ: '+e.message, 'error');
    } finally {
        btn.innerHTML = '<i class="fa-solid fa-save"></i> บันทึกข้อมูล';
        btn.disabled = false;
    }
}

// ---- Modal general tables ----
function renderJobTableInModal(jobs, viewType = 'general') {
    const thead = document.querySelector('#jobListModal thead tr');
    const tbody = document.getElementById('modal_job_table');
    if (jobs.length === 0) { tbody.innerHTML = `<tr><td colspan="7" class="text-center py-10 text-slate-500 font-bold">ไม่มีข้อมูล</td></tr>`; return; }

    if (viewType === 'finance') {
        thead.innerHTML = `<th class="px-4 py-2 font-bold text-left">ทะเบียนรถ</th><th class="px-4 py-2 font-bold text-left">ลูกค้า / ยี่ห้อรถ</th><th class="px-4 py-2 font-bold text-center">จำนวนชิ้น(หลัก/รอง)</th><th class="px-4 py-2 font-bold text-right">ค่าแรง</th><th class="px-4 py-2 font-bold text-right">ค่าอะไหล่</th><th class="px-4 py-2 font-bold text-right">งานนอก</th><th class="px-4 py-2 font-bold text-center">จัดการ</th>`;
    } else if (viewType === 'overdue') {
        thead.innerHTML = `<th class="px-4 py-2 font-bold text-left">ทะเบียนรถ</th><th class="px-4 py-2 font-bold text-left">ลูกค้า / SA</th><th class="px-4 py-2 font-bold text-left">วันที่รถเข้าจอดอู่</th><th class="px-4 py-2 font-bold text-left">เป้าซ่อมเสร็จ</th><th class="px-4 py-2 font-bold text-left">กำหนดส่งมอบ</th><th class="px-4 py-2 font-bold text-center">จัดการ</th>`;
    } else {
        thead.innerHTML = `<th class="px-4 py-2 font-bold text-left">ทะเบียนรถ</th><th class="px-4 py-2 font-bold text-left">ยี่ห้อ/รุ่น</th><th class="px-4 py-2 font-bold text-left">ลูกค้า / SA</th><th class="px-4 py-2 font-bold text-left">ความเสียหาย</th><th class="px-4 py-2 font-bold text-left">อัปเดตสถานะ (ERP)</th><th class="px-4 py-2 font-bold text-center">จัดการ</th>`;
    }

    let safeOptsGlobal = globalStatusOptionsHtml;
    
    tbody.innerHTML = jobs.map(j => {
        const formatMoney = (val) => Number(val || 0).toLocaleString('th-TH', {minimumFractionDigits: 2, maximumFractionDigits: 2});
        const mainQty = Number(j.main_part_qty) || (j.main_part_name ? j.main_part_name.split(',').filter(Boolean).length : 0);
        const subQty = Number(j.sub_part_qty) || (j.sub_part_name ? j.sub_part_name.split(',').filter(Boolean).length : 0);
        const formatDt = (d) => { const validStr = getValidDateStr(d); return validStr ? new Date(validStr).toLocaleDateString('en-GB',{timeZone:'Asia/Bangkok',calendar:'gregory',day:'2-digit',month:'2-digit',year:'numeric'}) : '-'; };

        if (viewType === 'finance') {
            return `<tr class="hover:bg-emerald-50/50 transition cursor-pointer border-b border-slate-100" onclick="goToEditJob('${j.id}')">
                <td class="px-4 py-3 font-bold text-[#00320D]"><span class="bg-slate-100 border border-slate-300 px-2.5 py-1 rounded font-mono text-xs shadow-inner whitespace-nowrap">${JobTeam.text(j.car_plate || '-')}</span></td>
                <td class="px-4 py-3 font-bold text-slate-800 text-[11px] leading-tight">${JobTeam.text(j.customer_name || '-')}<br><span class="text-slate-500 font-medium">${JobTeam.text(j.car_brand)} ${JobTeam.text(j.car_model || '')}</span></td>
                <td class="px-4 py-3 text-center text-xs font-bold text-slate-700"><span class="text-blue-600">${mainQty}</span> / <span class="text-amber-600">${subQty}</span></td>
                <td class="px-4 py-3 text-right text-xs font-mono font-bold text-emerald-600">${formatMoney(j.cost_labor || j.labor_total || 0)}</td>
                <td class="px-4 py-3 text-right text-xs font-mono font-bold text-purple-600">${formatMoney(j.cost_part || j.part_total || 0)}</td>
                <td class="px-4 py-3 text-right text-xs font-mono font-bold text-orange-600">${formatMoney(j.cost_external || j.outsource_total || 0)}</td>
                <td class="px-4 py-3 text-center"><button onclick="event.stopPropagation(); goToEditJob('${j.id}')" class="bg-[#00320D] text-white px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-black transition shadow-md w-full whitespace-nowrap"><i class="fa-solid fa-pen"></i> เปิด</button></td>
            </tr>`;
        } else if (viewType === 'overdue') {
            return `<tr class="hover:bg-red-50 transition cursor-pointer border-b border-slate-100" onclick="goToEditJob('${j.id}')">
                <td class="px-4 py-3 font-bold text-[#00320D]"><span class="bg-red-100 border border-red-300 text-red-700 px-2.5 py-1 rounded font-mono text-xs shadow-inner whitespace-nowrap">${JobTeam.text(j.car_plate || '-')}</span></td>
                <td class="px-4 py-3 text-[11px] leading-tight"><div class="font-bold text-slate-700">${JobTeam.text(j.customer_name || '-')}</div><div class="text-amber-600 font-bold mt-0.5">${JobTeam.text(j.sa_owner || "-")}<br><span class="text-blue-600">ร่วม: ${JobTeam.text(j.sa_collaborators||"—")}</span></div></td>
                <td class="px-4 py-3 text-xs font-mono font-bold text-blue-600">${formatDt(j.arrived_date)}</td>
                <td class="px-4 py-3 text-xs font-mono font-bold text-amber-600">${formatDt(j.target_finish_date)}</td>
                <td class="px-4 py-3 text-xs font-mono font-bold text-purple-600">${formatDt(j.delivery_date)}</td>
                <td class="px-4 py-3 text-center"><button onclick="event.stopPropagation(); goToEditJob('${j.id}')" class="bg-red-600 text-white px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-red-700 transition shadow-md w-full whitespace-nowrap"><i class="fa-solid fa-triangle-exclamation"></i> เคลียร์ด่วน</button></td>
            </tr>`;
        } else {
            const damageColor = j.damage_level === 'หนัก' ? 'text-red-600' : (j.damage_level === 'กลาง' ? 'text-amber-500' : 'text-emerald-600');
            let safeStatus = j.job_status || ''; 
            let safeOptions = safeOptsGlobal;
            if(!safeOptions.includes(`value="${safeStatus}"`)) { safeOptions = `<option value="${safeStatus}">${safeStatus}</option>` + safeOptions; } 
            safeOptions = safeOptions.replace(`value="${safeStatus}"`, `value="${safeStatus}" selected`); 

            return `<tr class="hover:bg-emerald-50/50 transition cursor-pointer border-b border-slate-100" onclick="goToEditJob('${j.id}')"><td class="px-4 py-3 font-bold text-[#00320D]"><span class="bg-slate-100 border border-slate-300 px-2.5 py-1 rounded font-mono text-xs shadow-inner whitespace-nowrap">${JobTeam.text(j.car_plate || '-')}</span></td><td class="px-4 py-3 font-bold text-slate-800 text-[11px] leading-tight">${JobTeam.text(j.car_brand)} <br><span class="text-slate-500 font-medium">${JobTeam.text(j.car_model || '')}</span></td><td class="px-4 py-3 text-[11px] leading-tight"><div class="font-bold text-slate-700 truncate max-w-[150px]" title="${JobTeam.text(j.customer_name)}">${JobTeam.text(j.customer_name || '-')}</div><div class="text-[10px] text-amber-600 font-bold mt-0.5"><i class="fa-solid fa-user-tie"></i> ${JobTeam.text(j.sa_owner || '-')}</div></td><td class="px-4 py-3 text-xs font-bold ${damageColor}">${j.damage_level || '-'}</td><td class="px-4 py-3 text-[10px] font-bold text-slate-700"><select onclick="event.stopPropagation()" onchange="fastUpdateJob('${j.id}', 'job_status', this.value)" class="bg-slate-50 border border-slate-300 rounded px-2 py-1 outline-none focus:border-amber-500 w-full cursor-pointer font-bold text-[#00320D]">${safeOptions}</select></td><td class="px-4 py-3 text-center"><button onclick="event.stopPropagation(); goToEditJob('${j.id}')" class="bg-[#00320D] text-white px-3 py-1.5 rounded-lg text-xs font-bold hover:bg-black transition shadow-md w-full whitespace-nowrap"><i class="fa-solid fa-pen"></i> เปิด</button></td></tr>`;
        }
    }).join('');
}

function initResizableGreenGridColumns() {
    const cols = document.querySelectorAll('.excel-table-green th');
    cols.forEach(col => {
        const resizer = col.querySelector('.resizer-green'); if(!resizer) return;
        let startX = 0; let startWidth = 0;
        const onMouseDown = (e) => { e.stopPropagation(); e.preventDefault(); startX = e.clientX; startWidth = col.offsetWidth; resizer.classList.add('resizing'); document.addEventListener('mousemove', onMouseMove); document.addEventListener('mouseup', onMouseUp); };
        const onMouseMove = (e) => { const newWidth = Math.max(40, startWidth + (e.clientX - startX)); col.style.width = `${newWidth}px`; col.style.minWidth = `${newWidth}px`; };
        const onMouseUp = () => { resizer.classList.remove('resizing'); document.removeEventListener('mousemove', onMouseMove); document.removeEventListener('mouseup', onMouseUp); };
        resizer.removeEventListener('mousedown', onMouseDown); resizer.addEventListener('mousedown', onMouseDown);
    });
}