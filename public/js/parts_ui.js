// ==========================================
// 🎨 RIZENIC - Parts UI & Rendering (parts_ui.js)
// ==========================================

const fallbackStatuses = [
    {status_name: 'รอสั่งซื้อ'},
    {status_name: 'รออะไหล่'},
    {status_name: 'เข้าครบ'},
    {status_name: 'มีสต๊อก'},
    {status_name: 'Back Order'}
];

let allPartStatusesCache = [];

async function fetchPartStatuses() {
    if(allPartStatusesCache.length > 0) return;
    try {
        const res = await fetch(`${API_BASE_URL}/api/part-statuses?_t=` + new Date().getTime());
        if (res.ok) allPartStatusesCache = await res.json();
    } catch(e) {}
}
fetchPartStatuses(); 

document.addEventListener('input', function(e) {
    if (e.target.tagName === 'INPUT' && e.target.getAttribute('list') === 'master_parts_datalist') {
        const keyword = e.target.value.trim().toLowerCase();
        const datalist = document.getElementById('master_parts_datalist');
        if(!datalist) return;

        if (keyword.length < 2) { datalist.innerHTML = ''; return; }

        const filteredParts = allMasterPartsCache.filter(p => 
            (p.part_no && p.part_no.toLowerCase().includes(keyword)) || 
            (p.part_name && p.part_name.toLowerCase().includes(keyword))
        ).slice(0, 50);

        datalist.innerHTML = filteredParts.map(p => 
            `<option value="${p.part_no}">${p.part_name} (MAIN: ${p.part_main_no || '-'})</option>`
        ).join('');
    }
});

window.initResizableColumns = function(tableId) {
    const table = document.getElementById(tableId);
    if (!table) return;
    const cols = table.querySelectorAll('th');
    cols.forEach(col => {
        const resizer = col.querySelector('.resizer, .resizer-po');
        if (!resizer) return;

        let startX = 0;
        let startWidth = 0;

        const onMouseDown = (e) => {
            e.stopPropagation();
            e.preventDefault();
            startX = e.clientX;
            startWidth = col.offsetWidth;
            resizer.classList.add('resizing');
            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', onMouseUp);
        };

        const onMouseMove = (e) => {
            const newWidth = Math.max(50, startWidth + (e.clientX - startX));
            col.style.width = `${newWidth}px`;
            col.style.minWidth = `${newWidth}px`;
        };

        const onMouseUp = () => {
            resizer.classList.remove('resizing');
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
        };

        if(resizer.dataset.bound==='true')return;resizer.dataset.bound='true';
        resizer.addEventListener('mousedown', onMouseDown);
    });
};

let partsRenderVersion=0;
async function renderSAAlerts() {
    const version=++partsRenderVersion;
    const tbody = document.getElementById('sa_alerts_body');
    const badge = document.getElementById('alert_count');
    if(!tbody) return;

    const jobsToDisplay = [];

    if (typeof allReports !== 'undefined') {
        allReports.forEach(job => {
            const jobId = job.report_id || job.id;
            const st = job.job_status || '';
            const isPartsDept = job.department_routing === 'อะไหล่';
            const isWaitingParts = st.includes('สั่งอะไหล่') || st.includes('รอรถเข้าซ่อม') || st.includes('รออะไหล่');

            const hasPartOrders = Number(job.parts_order_count)>0||partsByJob.has(String(jobId));

            if (isPartsDept || isWaitingParts || hasPartOrders) {
                jobsToDisplay.push(job);
            }
        });
    }

    if (jobsToDisplay.length === 0) {
        tbody.innerHTML = `<tr><td colspan="9" class="text-center py-10 text-slate-400 font-bold bg-white"><i class="fa-solid fa-check-circle text-3xl mb-3 text-emerald-300 block"></i> ไม่มีรายการใบงานที่ต้องจัดการครับ! 🎉</td></tr>`;
        if(badge) badge.classList.add('hidden');
        return;
    }

    if(badge) {
        badge.innerText = jobsToDisplay.length;
        badge.classList.remove('hidden');
    }

    const visibleJobs=pagePartsRows('alert',jobsToDisplay);
    try{await ensurePageOrders(visibleJobs.map(j=>j.id));}catch(error){showToast(error.message,'error');return;}
    if(version!==partsRenderVersion)return;
    tbody.innerHTML = visibleJobs.map(job => {
        const jobId = job.report_id || job.id; 
        const plate = job.car_plate || 'ไม่ระบุทะเบียน';
        const arrDate = AppDates.date(job.arrived_date||job.contact_date,'-');
        const customerName = job.customer_name || '-';
        const saOwner = job.sa_owner || 'ไม่ระบุ';
        const engineNoDisplay = job.engine_no || job.vin_no || '-'; 

        const relatedParts = partsByJob.get(String(jobId)) || [];

        const qtDisplay = job.qt_no || job.quotation_no || (relatedParts.length > 0 ? (relatedParts[0].qt_no || '-') : '-');
        const soDisplay = job.so_no || job.job_order_no || (relatedParts.length > 0 ? (relatedParts[0].so_no || '-') : '-');

        let itemsHtml = '';
        if (relatedParts.length === 0) {
            itemsHtml = `<span class="text-[11px] font-bold text-rose-500 animate-pulse block truncate"><i class="fa-solid fa-circle-exclamation"></i> ⚠️ ยังไม่มีรายการสั่งอะไหล่</span>`;
        } else {
            itemsHtml = relatedParts.slice(0,5).map(p => {
                const isComplete = PartReadiness.complete(p);
                const color = isComplete ? 'text-emerald-600' : ((p.order_status === 'รอสั่งซื้อ' || p.order_status === 'รออัปเดต') ? 'text-red-600' : 'text-amber-600');
                const icon = isComplete ? '<i class="fa-solid fa-circle-check text-emerald-500 text-sm"></i>' : '<i class="fa-solid fa-clock text-amber-500 text-sm"></i>';

                let partNoDisplay = (p.part_no && p.part_no !== 'AUTO-PART') ? `<span class="text-blue-600 font-mono">[${p.part_no}]</span> ` : '';
                let epcDisplay = p.epc_no ? `<span class="text-purple-600 font-mono ml-1 bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200 shadow-sm"><i class="fa-solid fa-barcode mr-1"></i>EPC: ${p.epc_no}</span>` : '';
                let typeDisplay = `<span class="text-blue-700 font-bold ml-1 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200 shadow-sm">${p.part_type || p.part_category || 'หลัก'}</span>`;

                let dateInfo = '';
                if (p.est_arrival_date) {
                    dateInfo += `<span class="text-amber-600 font-mono ml-1 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 shadow-sm"><i class="fa-solid fa-calendar-day mr-1"></i>ETA: ${AppDates.date(p.est_arrival_date)}</span>`;
                }
                const rcvDate = p.received_date || p.part_received_all_date;
                if (rcvDate) {
                    dateInfo += `<span class="text-emerald-600 font-mono ml-1 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 shadow-sm"><i class="fa-solid fa-box-open mr-1"></i>เข้าครบ: ${AppDates.date(rcvDate)}</span>`;
                }

                return `
                    <div class="text-[11px] font-bold ${color} mb-1.5 flex items-start gap-2 p-1.5 hover:bg-white rounded-lg transition border border-transparent hover:border-slate-200" title="${p.part_name}">
                        <div class="mt-0.5 shrink-0">${icon}</div>
                        <div class="leading-tight w-full flex flex-wrap items-center gap-1">
                            <span>${partNoDisplay}${p.part_name}</span> 
                            ${typeDisplay}
                            <span class="text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded shadow-sm">${p.order_status || '-'}</span>
                            ${epcDisplay}
                            ${dateInfo}
                        </div>
                    </div>`;
            }).join('');
        }

        return `
            <tr class="hover:bg-amber-50/50 transition border-b border-slate-100">
                <td class="font-black text-amber-700 text-xs px-2 py-2">
                    <span class="bg-amber-50 px-2 py-1 rounded shadow-sm border border-amber-200 font-mono">${plate}</span>
                    <div class="text-[9px] text-slate-400 mt-1">ID: ${jobId}</div>
                </td>
                <td class="text-slate-500 font-mono font-bold text-center px-2 py-2 text-xs">${arrDate}</td>
                <td class="font-bold text-slate-600 text-xs px-2 py-2">${job.car_model || '-'}</td>
                <td class="font-mono text-xs font-bold text-purple-700 px-2 py-2 bg-purple-50/30 rounded border border-purple-100">${engineNoDisplay}</td>
                <td class="font-bold text-slate-700 text-xs px-2 py-2 truncate max-w-[150px]" title="${customerName}">
                    ${customerName}
                    <div class="text-[10px] text-blue-600 mt-1 flex items-center gap-1 bg-blue-50 px-1.5 py-0.5 rounded-full inline-block border border-blue-100"><i class="fa-solid fa-user-tie"></i> ${saOwner}</div>
                </td>
                <td class="font-mono text-xs font-bold text-slate-700 px-2 py-2">${qtDisplay}</td>
                <td class="font-mono text-xs font-bold text-amber-700 px-2 py-2">${soDisplay}</td>
                <td class="px-2 py-2 max-h-[120px] overflow-y-auto block custom-scrollbar bg-slate-50/50 rounded-xl my-1 border border-slate-200 shadow-inner">${itemsHtml}${relatedParts.length>5?'<span>อีก '+(relatedParts.length-5)+' รายการ — เปิดโต๊ะคีย์เพื่อดูทั้งหมด</span>':''}</td>
                <td class="text-center px-2 py-2">
                    <button onclick="openAlertModal('${jobId}', '${plate}')" class="bg-[#00320D] text-white px-3 py-2 rounded-lg text-xs font-bold hover:bg-black transition shadow-sm w-full">
                        <i class="fa-solid fa-table-cells"></i> โต๊ะคีย์
                    </button>
                </td>
            </tr>
        `;
    }).join('');

    initResizableColumns('saTable');
}

window.deleteAlertPartRow = async function(btn, partId) {
    if (partId === 'new') {
        btn.closest('tr').remove();
        return;
    }
    if(confirm('🚨 ยืนยันการลบรายการสั่งซื้อนี้ออกจากระบบฐานข้อมูล?')) {
        try {
            const originalIcon = btn.innerHTML;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
            btn.disabled = true;

            const res = await fetch(`${API_BASE_URL}/api/part-orders/${partId}`, { method: 'DELETE' });
            if(!res.ok) throw new Error();

            if(typeof showToast === 'function') showToast('ลบข้อมูลออกจากระบบเรียบร้อยแล้ว!', 'success');
            btn.closest('tr').remove();

            if (typeof fetchAllData === 'function') {
                fetchAllData();
            } else if (typeof loadAllData === 'function') {
                loadAllData();
            }
        } catch(e) {
            if(typeof showToast === 'function') showToast('ลบข้อมูลไม่สำเร็จ', 'error');
            btn.innerHTML = '<i class="fa-solid fa-trash"></i>';
            btn.disabled = false;
        }
    }
};

// ------------------------------------------
// โต๊ะคีย์ Modal
// ------------------------------------------
async function openAlertModal(jobId, plate) {
    try{await ensurePageOrders([jobId]);await ensureMaster();await fetchPartStatuses();}catch(error){showToast(error.message,'error');return;}
    modalPartFilters={};
    const mainJob = (typeof allReports !== 'undefined') ? allReports.find(j => String(j.id) === String(jobId) || String(j.report_id) === String(jobId)) : null;

    let defaultQt = '';
    let defaultSo = '';
    let carModel = '';
    let vinNo = '';

    if (mainJob) {
        if (mainJob.qt_no) defaultQt = String(mainJob.qt_no).split(',')[0].trim();
        else if (mainJob.quotation_no) defaultQt = String(mainJob.quotation_no).split(',')[0].trim();

        if (mainJob.so_no) defaultSo = String(mainJob.so_no).split(',')[0].trim();
        else if (mainJob.job_order_no) defaultSo = String(mainJob.job_order_no).split(',')[0].trim();

        carModel = mainJob.car_model || '';
        vinNo = mainJob.vin_no || mainJob.engine_no || '';
    }

    const jobParts = partsByJob.get(String(jobId)) || [];

    const container = document.getElementById('modal_dynamic_table_container');
    const epcInput = document.getElementById('mass_epc_update');
    const existingEpc = epcInput ? epcInput.value : '';

    let html = `
        <div class="mb-4 bg-gradient-to-r from-emerald-50 to-white p-4 rounded-xl border border-emerald-200 shadow-sm flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
                <h4 class="font-black text-emerald-900 text-lg flex items-center gap-2">
                    <i class="fa-solid fa-file-excel text-emerald-600"></i> โต๊ะคีย์อะไหล่ ProMax: 
                    <span class="bg-white px-2 py-0.5 rounded shadow-sm font-mono border border-emerald-300 text-emerald-700">${plate}</span>
                </h4>
                <p class="text-[11px] font-bold text-slate-500 mt-1">
                    💡 <span class="text-emerald-600">Tip:</span> Copy จาก Excel ตามลำดับ <b>[EPC] > [Part No] > [จำนวน]</b> แล้วคลิกช่องซ้ายสุด กด <b>Ctrl+V</b> วางรวดเดียวได้เลย!
                </p>
            </div>
            <div class="flex items-center gap-2 bg-white px-3 py-2 rounded-lg border border-slate-200 shadow-sm">
                <span class="text-[10px] font-bold text-slate-500 uppercase">ตั้งค่า EPC ด่วน:</span>
                <input type="text" id="mass_epc_update" class="px-2 py-1 border-b-2 border-slate-300 font-mono text-xs w-28 outline-none focus:border-emerald-500 uppercase bg-slate-50" placeholder="พิมพ์แล้ว Enter..." value="${existingEpc}" onkeyup="if(event.key==='Enter') document.querySelectorAll('.dyn-epc').forEach(el=>el.value=this.value)">
            </div>
        </div>
        <div class="overflow-x-auto bg-white rounded-xl shadow-sm border border-slate-200 custom-scrollbar">
            <table class="excel-table w-full modern-table" id="sa_modal_table">
                <thead class="bg-[#00320D] text-white sticky top-0 z-10 text-[11px]">
                    <tr>
                        <th class="w-28 px-2 py-2 relative"><div class="flex items-center justify-between"><span>EPC No</span><i class="fa-solid fa-filter filter-icon text-slate-400 hover:text-amber-400 cursor-pointer" onclick="openExcelFilter(event, 0, 'EPC No', 'sa_modal_table')"></i></div><div class="resizer absolute right-0 top-0 w-2 h-full cursor-col-resize hover:bg-amber-400 z-20"></div></th>
                        <th class="w-36 px-2 py-2 relative"><div class="flex items-center justify-between"><span>หมายเลขอะไหล่</span><i class="fa-solid fa-filter filter-icon text-slate-400 hover:text-amber-400 cursor-pointer" onclick="openExcelFilter(event, 1, 'หมายเลขอะไหล่', 'sa_modal_table')"></i></div><div class="resizer absolute right-0 top-0 w-2 h-full cursor-col-resize hover:bg-amber-400 z-20"></div></th>
                        <th class="w-20 text-center px-2 py-2 relative"><span>จำนวน</span><div class="resizer absolute right-0 top-0 w-2 h-full cursor-col-resize hover:bg-amber-400 z-20"></div></th>
                        <th class="w-48 px-2 py-2 relative"><div class="flex items-center justify-between"><span>ชื่อชิ้นส่วน</span></div><div class="resizer absolute right-0 top-0 w-2 h-full cursor-col-resize hover:bg-amber-400 z-20"></div></th>
                        <th class="w-28 px-2 py-2 relative"><div class="flex items-center justify-between"><span>MAIN No</span></div><div class="resizer absolute right-0 top-0 w-2 h-full cursor-col-resize hover:bg-amber-400 z-20"></div></th>
                        <th class="w-24 px-2 py-2 relative"><div class="flex items-center justify-between"><span>ประเภท</span><i class="fa-solid fa-filter filter-icon text-slate-400 hover:text-amber-400 cursor-pointer" onclick="openExcelFilter(event, 5, 'ประเภท', 'sa_modal_table')"></i></div><div class="resizer absolute right-0 top-0 w-2 h-full cursor-col-resize hover:bg-amber-400 z-20"></div></th>
                        <th class="w-28 px-2 py-2 relative"><div class="flex items-center justify-between"><span>QT</span><i class="fa-solid fa-filter filter-icon text-slate-400 hover:text-amber-400 cursor-pointer" onclick="openExcelFilter(event, 6, 'QT', 'sa_modal_table')"></i></div><div class="resizer absolute right-0 top-0 w-2 h-full cursor-col-resize hover:bg-amber-400 z-20"></div></th>
                        <th class="w-28 px-2 py-2 relative"><div class="flex items-center justify-between"><span>SO</span><i class="fa-solid fa-filter filter-icon text-slate-400 hover:text-amber-400 cursor-pointer" onclick="openExcelFilter(event, 7, 'SO', 'sa_modal_table')"></i></div><div class="resizer absolute right-0 top-0 w-2 h-full cursor-col-resize hover:bg-amber-400 z-20"></div></th>
                        <th class="w-32 text-center px-2 py-2 relative"><div class="flex items-center justify-center gap-2"><span>สถานะ</span><i class="fa-solid fa-filter filter-icon text-slate-400 hover:text-amber-400 cursor-pointer" onclick="openExcelFilter(event, 8, 'สถานะ', 'sa_modal_table')"></i></div><div class="resizer absolute right-0 top-0 w-2 h-full cursor-col-resize hover:bg-amber-400 z-20"></div></th>
                        <th class="w-28 text-center px-2 py-2 relative">คาดการณ์ (ETA)</th>
                        <th class="w-28 text-center px-2 py-2 relative">เข้าครบ</th>
                        <th class="w-40 px-2 py-2 relative">หมายเหตุ</th>
                        <th class="w-10 text-center px-2 py-2 relative"><i class="fa-solid fa-trash text-slate-400"></i></th>
                    </tr>
                </thead>
                <tbody class="divide-y divide-slate-200">
    `;

    const safeStatusList = (allPartStatusesCache.length > 0) ? allPartStatusesCache : fallbackStatuses;
    const statusOptionsHtml = safeStatusList.map(s => `<option value="${s.status_name}">${s.status_name}</option>`).join('');

    jobParts.forEach(p => {
        let safeOpts = statusOptionsHtml;
        if (p.order_status && !safeOpts.includes(`value="${p.order_status}"`)) { safeOpts = `<option value="${p.order_status}">${p.order_status}</option>` + safeOpts; }
        safeOpts = safeOpts.replace(`value="${p.order_status || 'รอสั่งซื้อ'}"`, `value="${p.order_status || 'รอสั่งซื้อ'}" selected`);

        const receivedDateVal = p.received_date || p.part_received_all_date;
        const qtVal = p.qt_no || defaultQt;
        const soVal = p.so_no || defaultSo;
        const partTypeVal = p.part_type || p.part_category || 'หลัก';

        html += `
            <tr class="hover:bg-amber-50/50 transition-colors" data-id="${p.order_id || p.id}" data-jobid="${jobId}" data-plate="${plate}" data-carmodel="${carModel}" data-vin="${vinNo}">
                <td class="p-0 border border-slate-200"><input type="text" class="inline-edit-input dyn-epc font-mono uppercase text-center" value="${p.epc_no || ''}" onpaste="handleModalGridPaste(event, this)"></td>
                <td class="p-0 border border-slate-200"><input type="text" list="master_parts_datalist" class="inline-edit-input dyn-partno font-mono uppercase text-center font-bold text-blue-700 bg-blue-50/30" value="${p.part_no || ''}" onchange="autoFillDynName(this)" onpaste="handleModalGridPaste(event, this)"></td>
                <td class="p-0 border border-slate-200"><input type="number" class="inline-edit-input dyn-qty text-center font-black text-amber-600 bg-amber-50" value="${p.qty_ordered || 1}" onpaste="handleModalGridPaste(event, this)"></td>
                <td class="p-0 border border-slate-200"><input type="text" class="inline-edit-input dyn-name font-bold" value="${p.part_name || ''}"></td>
                <td class="p-0 border border-slate-200"><input type="text" class="inline-edit-input dyn-main font-mono text-slate-500" value="${p.part_main_no || ''}"></td>
                <td class="p-0 border border-slate-200"><input type="text" class="inline-edit-input dyn-type text-center font-bold text-blue-700 bg-blue-50/30" value="${partTypeVal}"></td>
                <td class="p-0 border border-slate-200"><input type="text" class="inline-edit-input dyn-qt font-mono uppercase text-center" value="${qtVal}"></td>
                <td class="p-0 border border-slate-200"><input type="text" class="inline-edit-input dyn-so font-mono uppercase text-center" value="${soVal}"></td>
                <td class="p-0 border border-slate-200"><select class="inline-edit-select dyn-status font-bold text-purple-700 bg-purple-50 hover:bg-purple-100 cursor-pointer">${safeOpts}</select></td>
                <td class="p-0 border border-slate-200"><input type="date" class="inline-edit-input dyn-eta font-mono text-center text-xs" value="${p.est_arrival_date ? String(p.est_arrival_date).split('T')[0] : ''}"></td>
                <td class="p-0 border border-slate-200"><input type="date" class="inline-edit-input dyn-rcv font-mono text-center text-xs" value="${receivedDateVal ? String(receivedDateVal).split('T')[0] : ''}"></td>
                <td class="p-0 border border-slate-200"><input type="text" class="inline-edit-input dyn-notes text-xs" value="${p.notes || ''}"></td>
                <td class="p-0 border border-slate-200 text-center"><button type="button" onclick="deleteAlertPartRow(this, '${p.order_id || p.id}')" class="text-slate-300 hover:text-red-500 py-1 transition"><i class="fa-solid fa-trash"></i></button></td>
            </tr>
        `;
    });

    html += `</tbody></table></div>`;

    html += `
        <div class="mt-3 flex justify-between items-center">
            <button type="button" onclick="addNewAlertRow('${jobId}', '${plate}', '', '${defaultQt}', '${defaultSo}', '${carModel}', '${vinNo}')" class="px-5 py-2.5 bg-white border border-emerald-300 text-emerald-700 font-bold rounded-lg hover:bg-emerald-50 text-xs shadow-sm transition flex items-center gap-2">
                <i class="fa-solid fa-plus"></i> กดเพิ่มแถว
            </button>
            <button type="button" onclick="clearSpecificExcelFilter()" class="text-xs font-bold text-slate-400 hover:text-red-500 transition"><i class="fa-solid fa-filter-circle-xmark"></i> ล้างตัวกรองทั้งหมด</button>
        </div>
    `;

    container.innerHTML = html;
    document.getElementById('alertModal').classList.remove('hidden');
    document.getElementById('alertModal').classList.add('flex');

    setTimeout(() => {
        initResizableColumns('sa_modal_table');
    }, 100);
}

window.addNewAlertRow = function(jobId, plate, epcNo, defaultQt = '', defaultSo = '', carModel = '', vinNo = '') {
    const tbody = document.querySelector('#modal_dynamic_table_container tbody');
    const safeStatusList = (allPartStatusesCache.length > 0) ? allPartStatusesCache : fallbackStatuses;
    const statusOptionsHtml = safeStatusList.map(s => `<option value="${s.status_name}">${s.status_name}</option>`).join('');
    let safeOpts = statusOptionsHtml.replace(`value="รอสั่งซื้อ"`, `value="รอสั่งซื้อ" selected`);

    const epcInput = document.getElementById('mass_epc_update');
    const currentEpc = epcNo || (epcInput ? epcInput.value : '');

    const tr = document.createElement('tr');
    tr.className = "hover:bg-amber-50/50 transition-colors";
    tr.setAttribute('data-id', 'new');
    tr.setAttribute('data-jobid', jobId);
    tr.setAttribute('data-plate', plate);
    tr.setAttribute('data-carmodel', carModel);
    tr.setAttribute('data-vin', vinNo);

    tr.innerHTML = `
        <td class="p-0 border border-slate-200"><input type="text" class="inline-edit-input dyn-epc font-mono uppercase text-center" value="${currentEpc}" onpaste="handleModalGridPaste(event, this)"></td>
        <td class="p-0 border border-slate-200"><input type="text" list="master_parts_datalist" class="inline-edit-input dyn-partno font-mono uppercase text-center font-bold text-blue-700 bg-blue-50/30" onchange="autoFillDynName(this)" onpaste="handleModalGridPaste(event, this)"></td>
        <td class="p-0 border border-slate-200"><input type="number" class="inline-edit-input dyn-qty text-center font-black text-amber-600 bg-amber-50" value="1" min="1" onpaste="handleModalGridPaste(event, this)"></td>
        <td class="p-0 border border-slate-200"><input type="text" class="inline-edit-input dyn-name font-bold"></td>
        <td class="p-0 border border-slate-200"><input type="text" class="inline-edit-input dyn-main font-mono text-slate-500"></td>
        <td class="p-0 border border-slate-200"><input type="text" class="inline-edit-input dyn-type text-center font-bold text-blue-700 bg-blue-50/30" value="หลัก"></td>
        <td class="p-0 border border-slate-200"><input type="text" class="inline-edit-input dyn-qt font-mono uppercase text-center" value="${defaultQt}"></td>
        <td class="p-0 border border-slate-200"><input type="text" class="inline-edit-input dyn-so font-mono uppercase text-center" value="${defaultSo}"></td>
        <td class="p-0 border border-slate-200"><select class="inline-edit-select dyn-status font-bold text-purple-700 bg-purple-50 hover:bg-purple-100 cursor-pointer">${safeOpts}</select></td>
        <td class="p-0 border border-slate-200"><input type="date" class="inline-edit-input dyn-eta font-mono text-center text-xs"></td>
        <td class="p-0 border border-slate-200"><input type="date" class="inline-edit-input dyn-rcv font-mono text-center text-xs"></td>
        <td class="p-0 border border-slate-200"><input type="text" class="inline-edit-input dyn-notes text-xs"></td>
        <td class="p-0 border border-slate-200 text-center"><button type="button" onclick="deleteAlertPartRow(this, 'new')" class="text-slate-300 hover:text-red-500 py-1 transition"><i class="fa-solid fa-trash"></i></button></td>
    `;
    tbody.appendChild(tr);
};

window.handleModalGridPaste = function(e, cellInput) {
    e.preventDefault(); 
    const clipboardData = e.clipboardData || window.clipboardData; 
    const pastedText = clipboardData.getData('Text'); 
    if (!pastedText) return;

    const rows = pastedText.split(/\r\n|\n|\r/).filter(row => row.trim() !== ''); 
    const tbody = cellInput.closest('tbody'); 
    let currentRow = cellInput.closest('tr');

    const allTds = Array.from(currentRow.children);
    const startColIndex = allTds.indexOf(cellInput.closest('td'));

    const jobId = currentRow.getAttribute('data-jobid') || '';
    const plate = currentRow.getAttribute('data-plate') || '';
    const carModel = currentRow.getAttribute('data-carmodel') || '';
    const vinNo = currentRow.getAttribute('data-vin') || '';
    const epcNo = currentRow.querySelector('.dyn-epc').value || '';

    const defaultQt = document.querySelector('.dyn-qt')?.value || '';
    const defaultSo = document.querySelector('.dyn-so')?.value || '';

    rows.forEach((rowStr) => {
        const cols = rowStr.split('\t'); 
        if (!currentRow) { 
            addNewAlertRow(jobId, plate, epcNo, defaultQt, defaultSo, carModel, vinNo); 
            currentRow = tbody.lastElementChild; 
        }

        const inputs = Array.from(currentRow.querySelectorAll('td')).map(td => td.querySelector('input, select'));

        cols.forEach((colVal, j) => { 
            const targetInput = inputs[startColIndex + j];
            if (targetInput && !targetInput.readOnly) { 
                const raw=colVal.trim();
                if(targetInput.type==='date'){const day=AppDates.valid(raw)?raw:AppDates.parse(raw);if(day===null){showToast('วันที่ต้องเป็น dd/mm/yyyy เช่น 04/12/2026','error');return;}targetInput.value=day;}else targetInput.value=raw;
                targetInput.classList.add('bg-emerald-100', 'transition-colors'); 
                setTimeout(() => targetInput.classList.remove('bg-emerald-100'), 800); 

                if (targetInput.classList.contains('dyn-partno')) {
                    autoFillDynName(targetInput);
                }
            } 
        });
        currentRow = currentRow.nextElementSibling;
    });
};

function autoFillDynName(inputEl) {
    const pNo = inputEl.value.trim().toUpperCase(); if (!pNo) return;
    const tr = inputEl.closest('tr');
    const matched = allMasterPartsCache.find(x => x.part_no && x.part_no.toUpperCase() === pNo);
    if(matched) {
        tr.querySelector('.dyn-name').value = matched.part_name || '';
        tr.querySelector('.dyn-main').value = matched.part_main_no || '';
        const typeInp = tr.querySelector('.dyn-type');
        if (typeInp) typeInp.value = matched.part_category || matched.part_type || 'หลัก';
    }
}

function closeAlertModal() { document.getElementById('alertModal').classList.add('hidden'); document.getElementById('alertModal').classList.remove('flex'); }

async function saveSAAlertUpdate(e) {
    e.preventDefault();
    const rows = document.querySelectorAll('#modal_dynamic_table_container tbody tr');
    const updates = [];


    let currentJobId = '';
    let currentPlate = '';
    if (rows.length > 0) {
        currentJobId = rows[0].getAttribute('data-jobid');
        currentPlate = rows[0].getAttribute('data-plate');
    }

    rows.forEach(tr => {


        const isNew = tr.getAttribute('data-id') === 'new';
        const partName = tr.querySelector('.dyn-name').value.trim();
        const partNo = tr.querySelector('.dyn-partno').value.trim();

        if (isNew && !partName && !partNo) return;

        const rawRcv = tr.querySelector('.dyn-rcv').value;
        const rawEta = tr.querySelector('.dyn-eta').value;

        const qtRaw = tr.querySelector('.dyn-qt').value.trim();
        const soRaw = tr.querySelector('.dyn-so').value.trim();

        updates.push({
            source_row:tr,
            id: tr.getAttribute('data-id'),
            report_id: tr.getAttribute('data-jobid') || currentJobId,
            job_id: tr.getAttribute('data-jobid') || currentJobId,
            car_plate: tr.getAttribute('data-plate') || currentPlate,
            car_model: tr.getAttribute('data-carmodel') || null, // 🌟 แนบรุ่นรถไปด้วย
            vin_no: tr.getAttribute('data-vin') || null, // 🌟 แนบเลขตัวถังไปด้วย
            epc_no: tr.querySelector('.dyn-epc').value.trim() || null,
            part_no: partNo || (isNew ? 'AUTO-PART' : null),
            part_main_no: tr.querySelector('.dyn-main').value.trim() || null,
            part_name: partName || (isNew ? 'อะไหล่ทั่วไป' : null),
            part_type: tr.querySelector('.dyn-type').value.trim() || 'หลัก',
            qty_ordered: parseInt(tr.querySelector('.dyn-qty').value) || 1,
            qt_no: qtRaw ? qtRaw.split(',')[0].trim() : null, 
            so_no: soRaw ? soRaw.split(',')[0].trim() : null, 
            order_status: tr.querySelector('.dyn-status').value,
            est_arrival_date: rawEta ? rawEta : null,
            received_date: rawRcv ? rawRcv : null,
            notes: tr.querySelector('.dyn-notes').value.trim() || null
        });
    });


    const fields=['epc_no','part_no','part_main_no','part_name','part_type','qty_ordered','qt_no','so_no','order_status','est_arrival_date','received_date','notes'];
    const normalize=(key,value)=>key==='qty_ordered'?String(Number(value)||1):key.endsWith('_date')?String(value||'').slice(0,10):String(value||'').trim();
    const changed=updates.filter(u=>u.id==='new'||!fields.every(key=>normalize(key,u[key])===normalize(key,(partsById.get(String(u.id))?.[key]??(key==='part_type'?'หลัก':key==='qt_no'?reportsById.get(String(u.job_id))?.qt_no?.split(',')[0].trim():key==='so_no'?reportsById.get(String(u.job_id))?.so_no?.split(',')[0].trim():null)))));
    if(!changed.length){showToast('ไม่มีข้อมูลเปลี่ยนแปลง','info');return;}

    const btn = e.target.querySelector('button[type="submit"]');
    const originalBtnHtml = btn.innerHTML;

    try {
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังบันทึก...'; 
        btn.disabled = true;

        for (const u of changed) {
            if (u.id === 'new') {
                const todayStr = new Date().toISOString().split('T')[0];
                const currentBranch = reportsById.get(String(u.job_id))?.branch_name || userBranch;

                const res = await fetch(`${API_BASE_URL}/api/part-orders`, {
                    method: 'POST', headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify({ 
                        report_id: u.report_id, job_id: u.job_id, 
                        car_plate: u.car_plate, car_model: u.car_model, vin_no: u.vin_no, // 🌟 ยิงค่าส่งให้ครบป้องกัน Error
                        part_no: u.part_no, part_main_no: u.part_main_no, part_name: u.part_name, part_type: u.part_type,
                        qty_ordered: u.qty_ordered, 
                        qt_no: u.qt_no, so_no: u.so_no, order_status: u.order_status, 
                        est_arrival_date: u.est_arrival_date, 
                        received_date: u.received_date,       
                        order_date: todayStr, epc_no: u.epc_no, notes: u.notes, branch_name: currentBranch
                    })
                });

                const result=await res.json();if(!res.ok)throw Error(result.error||'บันทึกแถวใหม่ไม่สำเร็จ');
                const saved=result.data;if(!saved?.order_id)throw Error('ไม่พบรหัสรายการที่บันทึก');
                const sourceRow=u.source_row;
                if(sourceRow)sourceRow.setAttribute('data-id',String(saved.order_id));
                allPartOrders.push(saved);indexParts();
            } else {
                const payload = {
                    epc_no: u.epc_no, part_no: u.part_no, part_main_no: u.part_main_no, 
                    part_name: u.part_name, part_type: u.part_type, qty_ordered: u.qty_ordered, 
                    qt_no: u.qt_no, so_no: u.so_no, order_status: u.order_status, 
                    est_arrival_date: u.est_arrival_date, received_date: u.received_date, notes: u.notes
                };

                const res = await fetch(`${API_BASE_URL}/api/part-orders/${u.id}`, {
                    method: 'PUT', headers: {'Content-Type': 'application/json'},
                    body: JSON.stringify(payload)
                });

                if(!res.ok){const error=await res.json();throw Error(error.error||'บันทึกรายการไม่สำเร็จ');}
                Object.assign(partsById.get(String(u.id))||{},payload);

            }
        } 

        if(typeof showToast === 'function') showToast('อัปเดตข้อมูลอะไหล่เรียบร้อย!', 'success');



        if (typeof fetchAllData === 'function') {
            await fetchAllData(); 
        } else if (typeof loadAllData === 'function') {
            await loadAllData();
        }

        if (currentJobId && currentPlate) {
            openAlertModal(currentJobId, currentPlate);
        }

    } catch(err) {
        if(typeof showToast === 'function') showToast(err.message||'บันทึกไม่สำเร็จ กรุณาลองใหม่', 'error');
        console.error("Save Error Process:", err);
    } finally {
        btn.innerHTML = originalBtnHtml || '<i class="fa-solid fa-floppy-disk"></i> บันทึกข้อมูล';
        btn.disabled = false;
    }
}

// ------------------------------------------
// 2. ข้อมูลมาสเตอร์ (Master Data)
// ------------------------------------------
function renderMasterTable() {
    const tbody = document.getElementById('master_table_body'); if(!tbody) return;
    if (allMasterPartsCache.length === 0) { tbody.innerHTML = `<tr><td colspan="8" class="text-center py-10 text-slate-400 font-bold bg-white">ไม่มีข้อมูลมาสเตอร์อะไหล่</td></tr>`; return; }

    tbody.innerHTML = pagePartsRows('master',allMasterPartsCache).map(m => `
        <tr class="hover:bg-slate-50 transition-colors border-b border-slate-100">
            <td class="font-mono text-blue-700 font-bold px-4 py-2.5">${m.part_no}</td>
            <td class="font-bold text-slate-800 px-4 py-2.5">${m.part_name}</td>
            <td class="font-mono text-slate-500 px-4 py-2.5">${m.part_main_no || '-'}</td>
            <td class="text-slate-600 text-xs font-bold px-4 py-2.5">${m.car_model || '-'}</td>
            <td class="px-4 py-2.5"><span class="bg-slate-100 text-[#00320D] border border-slate-200 px-2 py-1 rounded-lg text-[10px] font-bold shadow-sm">${m.part_category || m.part_type || 'หลัก'}</span></td>
            <td class="text-right font-mono font-bold text-slate-700 px-4 py-2.5">${parseFloat(m.unit_price || 0).toLocaleString('th-TH', {minimumFractionDigits:2})}</td>
            <td class="text-center font-bold text-slate-600 px-4 py-2.5">${m.location || '-'}</td>
            <td class="text-center px-4 py-2.5"><button onclick="editMaster('${m.part_no}')" class="text-blue-500 hover:text-blue-700 px-2 transition"><i class="fa-solid fa-pen-to-square"></i></button><button onclick="deleteMaster('${m.part_id}')" class="text-slate-300 hover:text-red-500 px-2 transition"><i class="fa-solid fa-trash"></i></button></td>
        </tr>
    `).join('');
}

function searchMasterTable() { filterTableByText('master_table_body', event.target.value); }

function openMasterModal() {
    document.getElementById('edit_master_id').value = ''; document.getElementById('master_part_no').value = '';
    document.getElementById('master_part_name').value = ''; document.getElementById('master_part_main').value = '';
    document.getElementById('master_category').value = 'หลัก'; document.getElementById('master_price').value = '0.00';
    document.getElementById('master_location').value = ''; document.getElementById('master_safety').value = '0';
    renderCarModelsCheckbox(''); document.getElementById('masterModal').classList.remove('hidden'); document.getElementById('masterModal').classList.add('flex');
}

function closeMasterModal() { document.getElementById('masterModal').classList.add('hidden'); document.getElementById('masterModal').classList.remove('flex'); }

async function editMaster(partNo) {
    try {
        const userBranch = sessionStorage.getItem('emp_branch') || 'สำนักงานใหญ่';
        const res = await fetch(`${API_BASE_URL}/api/parts/check/${encodeURIComponent(partNo)}?branch=${encodeURIComponent(userBranch)}`);
        if(res.ok) {
            const data = await res.json(); const m = Array.isArray(data) ? data[0] : (data.data ? (Array.isArray(data.data) ? data.data[0] : data.data) : data);
            if(m) {
                document.getElementById('edit_master_id').value = m.part_id; document.getElementById('master_part_no').value = m.part_no;
                document.getElementById('master_part_name').value = m.part_name; document.getElementById('master_part_main').value = m.part_main_no || '';
                document.getElementById('master_category').value = m.part_category || m.part_type || 'หลัก'; document.getElementById('master_price').value = parseFloat(m.unit_price || 0).toFixed(2);
                document.getElementById('master_location').value = m.location || ''; document.getElementById('master_safety').value = m.safety_stock || '0';
                renderCarModelsCheckbox(m.car_model || '');
                document.getElementById('masterModal').classList.remove('hidden'); document.getElementById('masterModal').classList.add('flex');
            }
        }
    } catch(e) { if(typeof showToast === 'function') showToast('ดึงข้อมูลผิดพลาด', 'error'); }
}

async function saveMasterPart() {
    const id = document.getElementById('edit_master_id').value; const pNo = document.getElementById('master_part_no').value.trim().toUpperCase(); const pName = document.getElementById('master_part_name').value.trim();
    if(!pNo || !pName) return alert('กรุณากรอกบาร์โค้ดและชื่อชิ้นส่วนให้ครบถ้วน');
    const chks = document.querySelectorAll('.master-car-chk:checked'); const models = Array.from(chks).map(c => c.value).join(', ');
    const userBranch = sessionStorage.getItem('emp_branch') || 'สำนักงานใหญ่';

    const payload = {
        part_no: pNo, part_main_no: document.getElementById('master_part_main').value.trim().toUpperCase() || null,
        part_name: pName, car_model: models || null, part_category: document.getElementById('master_category').value,
        unit_price: parseFloat(document.getElementById('master_price').value) || 0, location: document.getElementById('master_location').value.trim() || null,
        safety_stock: parseInt(document.getElementById('master_safety').value) || 0, branch_name: userBranch
    };

    try {
        const url = id ? `${API_BASE_URL}/api/parts/${id}` : `${API_BASE_URL}/api/parts`;
        const method = id ? 'PUT' : 'POST';
        const res = await fetch(url, { method, headers: {'Content-Type': 'application/json'}, body: JSON.stringify(payload) });
        if(res.ok) { if(typeof showToast === 'function') showToast('บันทึกมาสเตอร์สำเร็จ!'); closeMasterModal(); await ensureMaster(true);renderMasterTable(); } else throw new Error();
    } catch(e) { if(typeof showToast === 'function') showToast('บันทึกล้มเหลว', 'error'); }
}

async function deleteMaster(id) {
    if(!confirm('🚨 ยืนยันการลบข้อมูลมาสเตอร์นี้?')) return;
    try {
        const res = await fetch(`${API_BASE_URL}/api/parts/${id}`, { method: 'DELETE' });
        if(res.ok) { if(typeof showToast === 'function') showToast('ลบมาสเตอร์สำเร็จ'); await ensureMaster(true);renderMasterTable(); } else throw new Error();
    } catch(e) { if(typeof showToast === 'function') showToast('ลบไม่สำเร็จ', 'error'); }
}

function renderCarModelsCheckbox(selectedStr) {
    const container = document.getElementById('master_car_models_container'); if(!container) return;
    const selectedArr = selectedStr.split(',').map(s => s.trim());

    fetch(`${API_BASE_URL}/api/car-models`).then(async r => {
        if(r.ok) {
            const data = await r.json();
            container.innerHTML = data.map(c => `
                <label class="flex items-center gap-2 cursor-pointer hover:bg-white p-2 rounded border border-transparent hover:border-slate-200 transition">
                    <input type="checkbox" value="${c.car_model}" class="master-car-chk w-4 h-4 accent-blue-600 cursor-pointer" ${selectedArr.includes(c.car_model) ? 'checked' : ''}>
                    <span class="text-sm font-bold text-slate-700 select-none">${c.car_brand} <span class="font-medium text-slate-500">${c.car_model}</span></span>
                </label>
            `).join('');
        }
    }).catch(()=>{});
}