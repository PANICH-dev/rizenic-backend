// =====================================
// 1. GLOBAL VARIABLES & CORE SETUP
// =====================================
const API_BASE_URL = window.location.origin;
let allJobs = [];
let filteredJobs = [];
let allPartOrders = [];
let filteredPartOrders = [];
let allStatuses = [];
let allQuotas = [];
let globalStatusOptionsHtml = '';

let statusChartInstance = null;
let insuranceChartInstance = null;
let financeChartInstance = null;
let paymentChartInstance = null;
let dailyLineChartInstance = null;
let damageChartInstance = null;
let partsStatusChartInstance = null;
let mechanicChartInstance = null;

let userRole = '';
let userBranch = '';

const activeProcessStatuses = [
    '01.ติดต่อสอบถาม', '02.รอเสนอประกัน', '03.รอประกันอนุมัติ',
    '04.รอลูกค้าอนุมัติ', '05.อนุมัติแล้ว', '06.สั่งอะไหล่',
    '07.รอนัดหมายเข้าซ่อม', '08.นัดหมายแล้วรอเข้าซ่อม', '09.จอดรอเข้าซ่อม',
    '10.กำลังซ่อม', '11.รถซ่อมเสร็จรอส่งมอบ'
];

const stationLevels = ["ส่งจ๊อบ", "01.เคาะ", "02.โป๊ว", "03.เตรียมพื้น", "04.พ่นสี", "05.ประกอบ", "06.ขัดสี", "07.QC", "08.แม็ก", "09.กระจก", "10.ฟิล์ม", "11.พักซ่อม", "12.รอส่งมอบ"];

// =====================================
// 2. HELPER FUNCTIONS
// =====================================
function isTrue(val) {
    if (val === null || val === undefined) return false;
    const strVal = String(val).trim().toUpperCase();
    return strVal === 'TRUE' || strVal === '1' || val === true || val === 1;
}

function isSameBranch(jobBranch, selectedBranch) {
    if (!selectedBranch || selectedBranch === 'all') return true;
    if (!jobBranch) return false;
    const jb = String(jobBranch).trim().toLowerCase();
    const sb = String(selectedBranch).trim().toLowerCase();
    if (jb === sb) return true;
    if ((sb.match(/navamin|nawamin/) || sb.includes('นวมินทร์')) && (jb.match(/navamin|nawamin/) || jb.includes('นวมินทร์'))) return true;
    if ((sb.includes('rangsit') || sb.includes('รังสิต')) && (jb.includes('rangsit') || jb.includes('รังสิต'))) return true;
    return false;
}

function getFirstDayOfMonth(){return JobTeam.today().slice(0,7)+'-01';}
function getLastDayOfMonth(){const [year,month]=JobTeam.today().split('-').map(Number);return JobTeam.today().slice(0,7)+'-'+new Date(Date.UTC(year,month,0)).getUTCDate();}

function isDateInRange(dateStr, start, end) {
    if(!dateStr || String(dateStr).trim() === '') return false;
    const dStr = String(dateStr).split('T')[0];
    if(start && dStr < start) return false;
    if(end && dStr > end) return false;
    return true;
}

function closeModal(modalId) {
    const el = document.getElementById(modalId);
    if(el) el.classList.add('hidden');
}

function logout() {
    sessionStorage.clear();
    window.location.href = 'index.html';
}

function computeHighestStationIFS(j) {
    if(!j) return "รอรับรถ";
    // Main order: body work, glass, QC, ready. Wheel/film never override it.
    if (/^21(?:\.|$)/.test(String(j.job_status || '').trim())) return "12.พักซ่อม";
    if(isTrue(j.station_ready)) return "13.รอส่งมอบ";
    if(isTrue(j.station_pak)) return "12.พักซ่อม";
    if(isTrue(j.station_qc)) return "08.เก็บงาน";
    if(isTrue(j.station_kraj)) return "10.กระจก";
    if(isTrue(j.station_kat)) return "06.ขัดสี";
    if(isTrue(j.station_prak)) return "05.ประกอบ";
    if(isTrue(j.station_pon)) return "04.พ่นสี";
    if(isTrue(j.station_puan)) return "03.เตรียมพื้น";
    if(isTrue(j.station_pou)) return "02.โป๊ว";
    if(isTrue(j.station_kho)) return "01.เคาะ";
    return "รอรับรถ";
}

// =====================================
// 3. INIT & DATA FETCHING
// =====================================
document.addEventListener('DOMContentLoaded', () => {
    if(sessionStorage.getItem('isLoggedIn') !== 'true') {
        window.location.href = 'index.html'; return;
    }

    userRole = sessionStorage.getItem('emp_role') || '';
    userBranch = sessionStorage.getItem('branch_name') || sessionStorage.getItem('emp_branch') || 'สำนักงานใหญ่';

    const rStr = String(userRole).toLowerCase();
    const navAdmin = document.getElementById('nav_admin');

    if (navAdmin) {
        if (rStr.includes('admin') || rStr.includes('แอดมิน') || rStr.includes('manager') || rStr.includes('ba')) {
            navAdmin.classList.remove('hidden');
        } else {
            navAdmin.classList.add('hidden');
        }
    }

    if(document.getElementById('display_emp_name')) document.getElementById('display_emp_name').innerText = sessionStorage.getItem('emp_name') || 'ไม่ระบุชื่อ';
    if(document.getElementById('display_branch')) document.getElementById('display_branch').innerText = userBranch;

    const today = new Date();
    if(document.getElementById('current_date_display')) {
        document.getElementById('current_date_display').innerText = today.toLocaleDateString('en-GB',{timeZone:'Asia/Bangkok',calendar:'gregory',day:'2-digit',month:'2-digit',year:'numeric'});
    }

    if(document.getElementById('dash_start_date')) document.getElementById('dash_start_date').value = getFirstDayOfMonth();
    if(document.getElementById('dash_end_date')) document.getElementById('dash_end_date').value = getLastDayOfMonth();
    if(document.getElementById('report_start_date')) document.getElementById('report_start_date').value = getFirstDayOfMonth();
    if(document.getElementById('report_end_date')) document.getElementById('report_end_date').value = getLastDayOfMonth();

    const allowed = (sessionStorage.getItem('accessible_pages') || '').split(',');
    if (!allowed.includes('dashboard') && !allowed.includes('admin')) return;
    setupDashboardNavigation();
    setupBranchDropdown();
    fetchDashboardData();
});

function setupBranchDropdown() {
    const filterSelect = document.getElementById('branchFilter');
    if (!filterSelect) return;

    const rStr = String(userRole).toLowerCase();
    if (rStr.includes('admin') || rStr.includes('แอดมิน') || rStr.includes('manager') || rStr.includes('ba')) {
        filterSelect.innerHTML = `<option value="all">-- ทุกสาขา --</option>`;
        filterSelect.disabled = false;
    } else {
        filterSelect.innerHTML = `<option value="${userBranch}">${userBranch}</option>`;
        filterSelect.disabled = true;
    }
}

let dashboardRequest = 0;
let dashboardController;
let dashboardLoadedAt = null;
let dashboardLoading = false;
let dashboardLoadFailed = false;

function setDashboardStatus(message, state = 'loading') {
    const el = document.getElementById('dashboard_load_status');
    if (el) { el.textContent = message; el.dataset.state = state; }
}

async function fetchDashboardData() {
    if (dashboardSavingJobs.size) {
        setDashboardStatus('กำลังบันทึกสถานะ กรุณารอสักครู่');
        return false;
    }
    const request = ++dashboardRequest;
    dashboardController?.abort();
    dashboardController = new AbortController();
    const signal = dashboardController.signal;
    dashboardLoading = true;
    setDashboardStatus('กำลังอัปเดตข้อมูล…');
    const names = ['ใบงาน', 'อะไหล่', 'สถานะ', 'โควต้า'];
    const urls = ['reports', 'part-orders', 'statuses', 'quotas'];
    const results = await Promise.allSettled(urls.map(async name => {
        const res = await fetch(API_BASE_URL + '/api/' + name, { signal, cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const body = await res.json();
        const rows = Array.isArray(body) ? body : body.data;
        if (!Array.isArray(rows)) throw new Error('รูปแบบข้อมูลไม่ถูกต้อง');
        return rows;
    }));
    if (request !== dashboardRequest) return;
    dashboardLoading = false;
    const failed = results.flatMap((result, index) => result.status === 'rejected' ? [names[index]] : []);
    // Commit a complete snapshot so financial and parts totals never mix refreshes.
    if (failed.length) {
        dashboardLoadFailed = true;
        const previous = dashboardLoadedAt ? ' แสดงข้อมูลสำเร็จครั้งล่าสุด ' + dashboardLoadedAt.toLocaleTimeString('th-TH') : ' ยังไม่มีข้อมูลที่ยืนยันครบ';
        setDashboardStatus('โหลดไม่สำเร็จ: ' + failed.join(', ') + previous, 'error');
        return false;
    }
    allJobs = results[0].value.map(j => ({ ...j, calculated_station: computeHighestStationIFS(j) }));
    dashboardLoadFailed = false;
    allPartOrders = results[1].value;
    allStatuses = results[2].value;
    allQuotas = results[3].value;
    globalStatusOptionsHtml = allStatuses.map(s => '<option value="' + escapeDashboardHtml(s.status_name) + '">' + escapeDashboardHtml(s.status_name) + '</option>').join('');
    const select = document.getElementById('branchFilter');
    if (select && !select.disabled) {
        const selected = select.value;
        const branches = [...new Set(allJobs.map(j => j.branch_name).filter(Boolean))].sort();
        select.replaceChildren(new Option('-- ทุกสาขา --', 'all'), ...branches.map(b => new Option(b, b)));
        if (selected && (selected === 'all' || branches.includes(selected))) select.value = selected;
    }
    dashboardLoadedAt = new Date();
    setDashboardStatus('อัปเดตล่าสุด ' + dashboardLoadedAt.toLocaleTimeString('th-TH'), 'ready');
    applyFilters();
    return true;
}

let dashboardSelectedBranch;
let dashboardDateRange = '';

function applyFilters() {
    const filterSelect = document.getElementById('branchFilter');
    const selectedBranch = filterSelect ? filterSelect.value : 'all';

    if (dashboardSelectedBranch !== selectedBranch) {
        closeModal('jobListModal');
        if (typeof closePOExcelFilter === 'function') closePOExcelFilter();
        dashboardSelectedBranch = selectedBranch;
    }
    const startDate = document.getElementById('dash_start_date')?.value || getFirstDayOfMonth();
    const endDate = document.getElementById('dash_end_date')?.value || getLastDayOfMonth();

    if (startDate > endDate) {
        setDashboardStatus('กรุณาเลือกวันที่เริ่มต้นก่อนวันที่สิ้นสุด', 'error');
        return;
    }
    if (dashboardLoadedAt && !dashboardLoading && !dashboardLoadFailed) setDashboardStatus('อัปเดตล่าสุด ' + dashboardLoadedAt.toLocaleTimeString('th-TH'), 'ready');
    const chartBranchLabel = document.getElementById('chartBranchLabel');
    if (chartBranchLabel) {
        chartBranchLabel.innerText = selectedBranch === 'all' ? 'ทุกสาขา' : selectedBranch;
    }

    if (selectedBranch === 'all') {
        filteredJobs = [...allJobs];
        filteredPartOrders = [...allPartOrders];
    } else {
        filteredJobs = allJobs.filter(j => isSameBranch(j.branch_name, selectedBranch));
        filteredPartOrders = allPartOrders.filter(o => isSameBranch(o.branch_name, selectedBranch));
    }

    if(typeof renderERPStatuses === 'function') renderERPStatuses(filteredJobs);
    if(typeof renderStationSummary === 'function') renderStationSummary(filteredJobs);
    if(typeof renderPartsTracking === 'function') renderPartsTracking(filteredPartOrders);

    if(typeof renderKPIs === 'function') renderKPIs(startDate, endDate);
    if(typeof renderDailyReport === 'function') renderDailyReport();
    const charts = [
        ['dailyLineChart', () => renderDailyLineChart(startDate, endDate)],
        ['statusChart', () => renderStatusChart()],
        ['insuranceChart', () => renderInsuranceChart()],
        ['damageChart', () => renderDamageChart(startDate, endDate)],
        ['paymentChart', () => renderPaymentChart(startDate, endDate)],
        ['partsStatusChart', () => renderPartsStatusChart()],
        ['mechanicChart', () => renderMechanicChart()],
        ['financeChart', () => renderFinanceChart(startDate, endDate)]
    ];
    charts.forEach(([id, render]) => {
        const canvas = document.getElementById(id);
        let notice = document.getElementById(id + '_notice');
        if (!notice && canvas) {
            notice = document.createElement('p');
            notice.id = id + '_notice';
            notice.className = 'chart-notice';
            notice.setAttribute('role', 'status');
            canvas.parentElement.append(notice);
        }
        try {
            if (typeof Chart === 'undefined') throw new Error('Chart library unavailable');
            render();
            if (notice) notice.textContent = '';
            if (canvas) canvas.hidden = false;
        } catch (error) {
            if (canvas) canvas.hidden = true;
            if (notice) notice.textContent = 'แสดงกราฟไม่สำเร็จ กรุณารีเฟรช ตารางข้อมูลยังใช้งานได้';
            console.error('Dashboard chart failed:', id, error);
        }
    });

    if(typeof renderSASection === 'function') renderSASection();
    if(typeof renderStationTable === 'function') renderStationTable();
    if(typeof renderParkedCars === 'function') renderParkedCars();
    if (typeof renderCalendarByRange === 'function') {
        const range = startDate + '|' + endDate;
        if (range !== dashboardDateRange) {
            dashboardDateRange = range;
            renderCalendarByRange(startDate, endDate);
        } else {
            renderCalendarByRange(calendarVisibleStart || startDate, calendarVisibleEnd || endDate);
        }
    }
}

// 🎯 กล่อง ERP: เรียงลำดับตามที่กำหนด (01 - 23)
function renderERPStatuses(jobs) {
    const statusCounts = {};
    jobs.forEach(job => {
        const st = job.job_status || "ไม่ระบุสถานะ";
        statusCounts[st] = (statusCounts[st] || 0) + 1;
    });

    const grid = document.getElementById('erp_status_grid');
    if(!grid) return;

    // 🌟 ลำดับที่นายต้องการแบบเป๊ะๆ 🌟
    const exactOrder = [
        "01", "02", "03", "04", "05", "06", "07", "08", "09", "23",
        "10", "11", "12", "13", "14", "15", "16", "17", "18", "19",
        "20", "21", "22"
    ];

    const getSortIndex = (st) => {
        const prefix = st.substring(0, 2);
        const idx = exactOrder.indexOf(prefix);
        return idx !== -1 ? idx : 999;
    };

    // 🌟 เรียงลำดับตาม exactOrder
    const sortedStatuses = Object.entries(statusCounts).sort((a, b) => getSortIndex(a[0]) - getSortIndex(b[0]));

    if(sortedStatuses.length === 0) {
        grid.innerHTML = `<div class="col-span-full text-center text-slate-400 py-6 font-bold">ไม่มีงานค้าง</div>`;
        return;
    }

    grid.innerHTML = sortedStatuses.map(([st, count]) => {
        const cleanStatus = st.replace(/^[0-9.]+\s*/, '');

        let bgClass = "bg-white border-slate-200";
        let textClass = "text-blue-700";
        let iconClass = "text-slate-300";
        let pulse = "";

        if (count >= 10) {
            bgClass = "bg-rose-50 border-rose-300";
            textClass = "text-rose-700";
            iconClass = "text-rose-500";
            pulse = "animate-pulse";
        } else if (count >= 5) {
            bgClass = "bg-orange-50 border-orange-300";
            textClass = "text-orange-700";
            iconClass = "text-orange-500";
        }

        return `
        <div data-status="${escapeDashboardHtml(st)}" onclick="openERPStatusModal(encodeURIComponent(this.dataset.status))" class="${bgClass} border shadow-sm rounded-lg p-3 flex flex-col justify-between hover:shadow-md transition cursor-pointer transform hover:-translate-y-1">
            <span class="text-[10px] sm:text-xs font-bold text-slate-600 truncate mb-2" title="${st}">${cleanStatus}</span>
            <div class="flex justify-between items-end">
                <i class="fa-solid fa-car-side ${iconClass} text-lg"></i>
                <span class="text-xl sm:text-2xl font-black ${textClass} leading-none ${pulse}">${count}</span>
            </div>
        </div>`;
    }).join('');
}

function renderStationSummary(jobs) {
    const repairingJobs = jobs.filter(job => (job.job_status || '').includes('กำลังซ่อม'));
    const stationCounts = {
        '01.เคาะ': 0, '02.โป๊ว': 0, '03.เตรียมพื้น': 0, '04.พ่นสี': 0,
        '05.ประกอบ': 0, '06.ขัดสี': 0, '08.เก็บงาน': 0, '09.ซ่อมแม็ก': 0,
        '10.กระจก': 0, '11.ฟิล์ม': 0, '12.พักซ่อม': 0, '13.รอส่งมอบ': 0
    };

    repairingJobs.forEach(job => {
        const st = job.calculated_station || '';
        if (stationCounts[st] !== undefined) stationCounts[st]++;
    });

    for (const [station, count] of Object.entries(stationCounts)) {
        const stationIds = { '08.เก็บงาน': '07', '09.ซ่อมแม็ก': '08', '10.กระจก': '09', '11.ฟิล์ม': '10', '12.พักซ่อม': '11', '13.รอส่งมอบ': '12' };
        const prefix = stationIds[station] || station.substring(0, 2);
        const el = document.getElementById(`stat_${prefix}`);
        if(el) {
            el.innerText = count;
            if(count >= 10) el.classList.add('text-red-500', 'animate-pulse');
            else el.classList.remove('text-red-500', 'animate-pulse');
        }
    }
}

// =====================================
// 📱 LINE MESSAGING API REPORT SYSTEM (ยิงผ่าน Backend API 100%)
// =====================================
function buildDashboardLineReport(branchName) {
        if (renderDailyReport() === false) return null;
        const start = document.getElementById('report_start_date')?.value || getFirstDayOfMonth();
        const end = document.getElementById('report_end_date')?.value || getLastDayOfMonth();

        const reportSummary={date:new Date(Date.now()+7*3600000).toISOString().slice(0,10),start,end,customers:[],work:[],finance:[]};
        // 🎯 ดึงข้อมูลเฉพาะสาขาที่กดส่ง
        const branchJobs = allJobs.filter(j => isSameBranch(j.branch_name, branchName));

        // 📝 1. สร้างหัวรายงานให้เป๊ะตามแบบที่ให้มา
        let msg = `📋 RIZENIC Report\n`;
        msg += `🏢 สาขา: สาขา${branchName === 'Nawamin' ? 'นวมินทร์' : 'รังสิต'}\n`;
        msg += `📅 ช่วงเวลา: ${start} ถึง ${end}\n\n`;

        // 📝 2. ดึงข้อมูล 3 หมวดหมู่หลัก (กรองโชว์เฉพาะรายการที่ > 0)
        if (window.currentReportDef) {
            msg += `👥 จำแนกประเภทลูกค้า\n`;
            const types = [...new Set(branchJobs.filter(j => isDateInRange(j.contact_date, start, end)).map(j => (j.customer_type || 'ไม่ระบุ').trim()))].sort();
            const customerItems = [
                ...window.currentReportDef.customers.slice(0, 2),
                ...types.map(type => ({
                    icon: '🏷️', label: type,
                    filter: j => (j.customer_type || 'ไม่ระบุ').trim() === type && isDateInRange(j.contact_date, start, end)
                }))
            ];
            customerItems.forEach(item => {
                const count = branchJobs.filter(item.filter).length;
                if(count > 0) { msg += `${item.icon} ${item.label}: ${count}\n`; reportSummary.customers.push({label:item.label,count}); }
            });
            msg += `\n`;

            msg += `🛠️ สถานะงานซ่อม\n`;
            window.currentReportDef.workStatus.forEach(item => {
                const count = branchJobs.filter(item.filter).length;
                if(count > 0) { msg += `${item.icon} ${item.label}: ${count}\n`; reportSummary.work.push({label:item.label,count}); }
            });
            msg += `\n`;

            msg += `💵 การเงิน & ออกบิล\n`;
            window.currentReportDef.finance.forEach(item => {
                const count = branchJobs.filter(item.filter).length;
                if(count > 0) { msg += `${item.icon} ${item.label}: ${count}\n`; reportSummary.finance.push({label:item.label,count}); }
            });
        }

        return {branch:branchName,message:msg.trim(),include_sa_report:true,report_format:'flex',report_summary:reportSummary,report_date:document.getElementById('sa_report_date')?.value||new Date(Date.now()+7*3600000).toISOString().slice(0,10)};
}

async function sendReportToLine(branchName) {
    const btnId = `btnSendLine_${branchName}`;
    const btn = document.getElementById(btnId);
    const originalHtml = btn ? btn.innerHTML : '';

    if(btn) {
        btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin text-base"></i> กำลังส่ง...';
        btn.disabled = true;
    }

    try {
        const payload=buildDashboardLineReport(branchName);
        if(!payload)return;

        // 🚀 3. ยิงข้อความไปที่ Backend ของเรา (app.js) ตรงๆ 100%
        const res = await fetch(`${API_BASE_URL}/api/send-line-notify`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(payload)
        });

        if(res.ok) {
            alert(`✅ ส่งรายงานสาขา ${branchName === 'Nawamin' ? 'นวมินทร์' : 'รังสิต'} เข้ากลุ่ม LINE สำเร็จแล้ว!`);
        } else {
            const err = await res.json();
            alert(`❌ ไม่สามารถส่ง LINE ได้ (API Error): ${err.error || 'Unknown Error'}`);
        }

    } catch(e) {
        alert(`❌ เชื่อมต่อ API ไม่สำเร็จ: ${e.message}`);
    } finally {
        // 🔄 คืนค่าปุ่มให้กลับมาเหมือนเดิม
        if(btn) {
            btn.innerHTML = originalHtml;
            btn.disabled = false;
        }
    }
}

// 🎯 ภาพรวมสถิติ (KPIs) - คำนวณนับยอดรถเข้าจอดจำนวนเต็ม (อ้างอิง arrived_date)

function escapeDashboardHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function setupDashboardNavigation() {
    document.addEventListener('keydown', event => {
        const target = event.target.closest('[role="button"][onclick]');
        if (target && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); target.click(); }
        if (event.key === 'Escape') {
            closeModal('jobListModal');
            if (typeof closePOExcelFilter === 'function') closePOExcelFilter();
        }
    });
    const modal = document.getElementById('jobListModal');
    modal?.addEventListener('click', event => { if (event.target === modal) closeModal('jobListModal'); });
}

function openERPStatusModal(encodedStatus) {
    const status = decodeURIComponent(encodedStatus);
    document.getElementById('modal_status_name').textContent = 'รายการ: ' + status;
    renderJobTableInModalGroupedBySA(filteredJobs.filter(j => (j.job_status || 'ไม่ระบุสถานะ') === status));
    document.getElementById('jobListModal').classList.remove('hidden');
}

const dashboardSavingJobs = new Set();
async function fastUpdateJob(id, field, value) {
    if (field !== 'job_status' || dashboardSavingJobs.has(String(id))) return;
    const select = document.querySelector('[data-status-job="' + id + '"]');
    if (dashboardLoading) {
        if (select) select.value = select.dataset.savedStatus;
        setDashboardStatus('กำลังอัปเดตข้อมูล กรุณารอก่อนเปลี่ยนสถานะ');
        return;
    }
    dashboardSavingJobs.add(String(id));
    if (select) select.disabled = true;
    try {
        const res = await fetch(API_BASE_URL + '/api/report/' + encodeURIComponent(id) + '/fast-date', {
            method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ field, value })
        });
        const result = await res.json();
        if (!res.ok || result.success === false) throw new Error(result.error || 'บันทึกไม่สำเร็จ');
        const job = allJobs.find(j => String(j.id) === String(id));
        if (job) {
            job.job_status = value;
            if (result.department_routing !== undefined) job.department_routing = result.department_routing;
        }
        applyFilters();
        if (select) select.dataset.savedStatus = value;
        setDashboardStatus('บันทึกสถานะแล้ว', 'ready');
    } catch (error) {
        if (select) select.value = select.dataset.savedStatus;
        setDashboardStatus('บันทึกสถานะไม่สำเร็จ กรุณาลองใหม่', 'error');
        alert('บันทึกสถานะไม่สำเร็จ: ' + error.message);
    } finally {
        dashboardSavingJobs.delete(String(id));
        if (select) select.disabled = false;
    }
}
