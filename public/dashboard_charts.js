function dashboardReportRows(item,jobs){return item.select?item.select(jobs):item.unit==='jobs'?jobs.filter(item.filter):item.scope==='status'?DashboardRules.statusRows(jobs).filter(item.filter):DashboardRules.unique(jobs,item.filter);}
// =====================================
// 📈 ANALYTICS, CHARTS & REPORTS (Mobile-Optimized)
// =====================================
if (typeof Chart !== 'undefined' && typeof ChartDataLabels !== 'undefined') {
    try {
        Chart.register(ChartDataLabels);
    } catch (e) {
        console.warn("ChartDataLabels register warning:", e);
    }
}

function renderKPIs(start, end) {
    // 1. รถเข้ามาที่ศูนย์
    const contacted = DashboardRules.contacts(filteredJobs,start,end).length;
    
    // 2. รถที่เข้ามาจอด (นับรถทุกคันที่มีวันเข้าจอดอยู่ในช่วงเวลาที่เลือก หลักการเดียวกับส่งมอบ)
    const parked=DashboardRules.events(filteredJobs,'arrival',start,end).length;

    // 3. ยอดปิดบิล
    const billedJobs = filteredJobs.filter(j => isDateInRange(j.billing_date, start, end));
    const billed = billedJobs.length;

    // 4. ยอดส่งมอบ
    const delivered=DashboardRules.events(filteredJobs,'delivery',start,end).length;

    if (document.getElementById('stat_contacted')) document.getElementById('stat_contacted').innerText = contacted;
    if (document.getElementById('stat_parked')) document.getElementById('stat_parked').innerText = parked;
    if (document.getElementById('stat_delivered')) document.getElementById('stat_delivered').innerText = delivered;
    if (document.getElementById('stat_billed')) document.getElementById('stat_billed').innerText = billed;

    let sumLabor = 0, sumParts = 0, sumOutsource = 0;
    billedJobs.forEach(j => {
        sumLabor += DashboardRules.money(j,'cost_labor','labor_total');
        sumParts += DashboardRules.money(j,'cost_part','part_total');
        sumOutsource += DashboardRules.money(j,'cost_external','outsource_total');
    });

    const formatMoney = (val) => val.toLocaleString('th-TH', {minimumFractionDigits: 2, maximumFractionDigits: 2});
    
    if (document.getElementById('sum_labor')) document.getElementById('sum_labor').innerText = formatMoney(sumLabor);
    if (document.getElementById('sum_parts')) document.getElementById('sum_parts').innerText = formatMoney(sumParts);
    if (document.getElementById('sum_outsource')) document.getElementById('sum_outsource').innerText = formatMoney(sumOutsource);
}

function renderDailyReport() {
    const start = document.getElementById('report_start_date')?.value || getFirstDayOfMonth();
    const end = document.getElementById('report_end_date')?.value || getLastDayOfMonth();
    if (start > end) {
        alert('กรุณาเลือกวันที่เริ่มต้นรายงานก่อนวันที่สิ้นสุด');
        return false;
    }
    const todayDate = document.getElementById('sa_report_date')?.value || localDashboardDate(new Date());

    const activeContacts = DashboardRules.contacts(filteredJobs,start,end);
    const uniqueCustomerTypes = [...new Set(activeContacts.map(j => (j.customer_type || 'ไม่ระบุ').trim()))].sort();

    const dynamicCustomerTypes = uniqueCustomerTypes.map(type => ({
        label: `${type}`,
        icon: "🏷️",
        select: jobs=>DashboardRules.contacts(jobs,start,end).filter(j=>(j.customer_type||'ไม่ระบุ').trim()===type)
    }));

    const reportDef = {
        customers: [
            { label: "รับลูกค้าวันนี้", icon: "🔥", select: jobs=>DashboardRules.contacts(jobs,todayDate,todayDate) },
            { label: "รับลูกค้าตามช่วงเวลา", icon: "📅", select: jobs=>DashboardRules.contacts(jobs,start,end) },
            ...dynamicCustomerTypes
        ],
        workStatus: [
            { label: "รถเข้าจอด (ประจำวัน Today)", icon: "🔥", select: jobs => DashboardRules.events(jobs,'arrival',todayDate,todayDate) },
            { label: "ซ่อมเสร็จ (ประจำวัน Today)", icon: "🔥", filter: j => j.repair_finish_date && j.repair_finish_date.split('T')[0] === todayDate },
            { label: "ส่งมอบ (ประจำวัน Today)", icon: "🔥", select: jobs => DashboardRules.events(jobs,'delivery',todayDate,todayDate) },
            { label: "รอเสนอประกัน", icon: "⏳", filter: j => (j.job_status||'').includes('รอเสนอประกัน') },
            { label: "รอประกันอนุมัติ", icon: "📝", filter: j => (j.job_status||'').includes('รอประกันอนุมัติ') },
            { label: "รอลูกค้าอนุมัติ (เงินสด)", icon: "💵", filter: j => (j.job_status||'').includes('รอลูกค้าอนุมัติ') },
            { label: "อนุมัติแล้ว", icon: "✅", filter: j => (j.job_status||'').includes('อนุมัติแล้ว') },
            { label: "สั่งอะไหล่", icon: "🛠️", filter: j => (j.job_status||'').includes('สั่งอะไหล่') },
            { label: "รอนัดหมายเข้าซ่อม", icon: "📅", filter: j => (j.job_status||'').includes('รอนัดหมายเข้าซ่อม') },
            { label: "นัดหมายแล้วรอเข้าซ่อม", icon: "🕒", filter: j => (j.job_status||'').includes('นัดหมายแล้วรอเข้าซ่อม') },
            { label: "จอดรอเข้าซ่อม", icon: "🚗", filter: j => (j.job_status||'').includes('จอดรอเข้าซ่อม') },
            { label: "กำลังซ่อม", icon: "🔧", filter: j => (j.job_status||'').includes('กำลังซ่อม') },
            { label: "ซ่อมTC", icon: "🏷️", filter: j => (j.job_status||'').includes('ซ่อม TC') || (j.job_status||'').includes('ซ่อมTC') },
            { label: "รถซ่อมเสร็จรอส่งมอบ", icon: "🎁", filter: j => (j.job_status||'').includes('ซ่อมเสร็จรอส่งมอบ') },
            { label: "ส่งมอบ", icon: "🏁", filter: j => DashboardRules.delivered(j)&&!DashboardRules.terminal(j) },
            { label: "พักซ่อม", icon: "👥", filter: j => (j.job_status||'').includes('พักซ่อม') }
        ],
        finance: [
            { label: "วางบิลประกัน (ตามช่วงเวลา)", icon: "💳", filter: j => (j.job_status||'').includes('วางบิลประกัน') && isDateInRange(j.billing_date, start, end) },
            { label: "ชำระเงินสด (ตามช่วงเวลา)", icon: "💵", filter: j => (j.job_status||'').includes('ชำระเงินสด') && isDateInRange(j.billing_date, start, end) },
            { label: "วางบิล Tesla (ตามช่วงเวลา)", icon: "🏎️", filter: j => (j.job_status||'').includes('วางบิล Tesla') && isDateInRange(j.billing_date, start, end) },
            { label: "วางบิล EV ME (ตามช่วงเวลา)", icon: "⚡", filter: j => ((j.job_status||'').includes('วางบิล EV ME') || (j.job_status||'').includes('วางบิล EVME')) && isDateInRange(j.billing_date, start, end) },
            { label: "รอออกบิล (สะสมรวม)", icon: "⏳", filter: j => (j.job_status||'').includes('รอออกบิล') },
            { label: "ลูกค้ายกเลิก", icon: "❌", filter: j => (j.job_status||'').includes('ยกเลิก') },
            { label: "ออกบิลแล้ว (ตามช่วงเวลา)", icon: "📄", filter: j => (j.job_status||'').includes('ออกบิลแล้ว') && isDateInRange(j.billing_date, start, end) },
            { label: "สรุปออกบิลรวม (ตามช่วงเวลา)", icon: "📄", filter: j => isDateInRange(j.billing_date, start, end) }
        ]
    };

    reportDef.finance.forEach(item=>{item.unit='jobs';});
    reportDef.workStatus.forEach(item=>{if(!item.select&&!item.label.includes('Today'))item.scope='status';});
    window.currentReportDef = reportDef;

    ['customers', 'workStatus', 'finance'].forEach((cat, colIdx) => {
        const containerId = colIdx === 0 ? 'report_col_customers' : (colIdx === 1 ? 'report_col_status' : 'report_col_finance');
        const container = document.getElementById(containerId);
        if(!container) return;
        
        container.innerHTML = reportDef[cat].map((item, itemIdx) => {
            const count = dashboardReportRows(item,filteredJobs).length;
            return `
                <div onclick="openReportModal('${cat}', ${itemIdx})" class="flex justify-between items-center py-2 px-3 hover:bg-slate-100 rounded-lg cursor-pointer transition-colors group border border-transparent hover:border-slate-200">
                    <span class="text-sm font-medium text-slate-700 group-hover:text-blue-600 transition-colors">${item.icon} ${item.label}</span>
                    <span class="text-base font-black ${count > 0 ? 'text-blue-600' : 'text-slate-400'}">${count}</span>
                </div>
            `;
        }).join('');
    });
}

function openReportModal(cat, itemIdx) {
    const item = window.currentReportDef[cat][itemIdx];
    const jobsToShow = dashboardReportRows(item,filteredJobs);
    if(document.getElementById('modal_status_name')) document.getElementById('modal_status_name').innerText = `รายงาน: ${item.label}`;
    if(typeof renderJobTableInModalGroupedBySA === 'function') renderJobTableInModalGroupedBySA(jobsToShow);
    if(document.getElementById('jobListModal')) document.getElementById('jobListModal').classList.remove('hidden');
}

function renderStatusChart() {
    const canvas = document.getElementById('statusChart');
    if (!canvas) return;

    const start = document.getElementById('dash_start_date')?.value;
    const end = document.getElementById('dash_end_date')?.value;

    const targetStatuses = [
        '01.ติดต่อสอบถาม', '02.รอเสนอประกัน', '03.รอประกันอนุมัติ', 
        '04.รอลูกค้าอนุมัติ', '05.อนุมัติแล้ว', '06.สั่งอะไหล่', 
        '07.รอนัดหมายเข้าซ่อม', '08.นัดหมายแล้วรอเข้าซ่อม', '09.จอดรอเข้าซ่อม', 
        '23.รื้อตรวจสอบความเสียหาย', '10.กำลังซ่อม', '11.รถซ่อมเสร็จรอส่งมอบ', 
        '12.ส่งมอบ', '13.วางบิลประกัน', '14.ชำระเงินสด', '15.วางบิล Tesla', 
        '16.วางบิล EV ME', '17.รอออกบิล', '18.ลูกค้ายกเลิก', '19.ออกบิลแล้ว', 
        '20.จอดซ่อม TC', '21.พักซ่อม', '22.ปิดงาน'
    ];
    
    const statusCounts = {};
    targetStatuses.forEach(s => statusCounts[s] = 0);

    DashboardRules.statusRows(filteredJobs).forEach(job => {
        const st = (job.job_status || "").trim();
        const prefix = st.substring(0, 2);
        const matchedStatus = targetStatuses.find(t => t.startsWith(prefix));
        
        if (matchedStatus) {
            if (matchedStatus.includes('วางบิล') || matchedStatus.includes('ชำระเงินสด') || matchedStatus.includes('ออกบิลแล้ว') || matchedStatus.includes('ส่งมอบ')) {
                /* ERP snapshot includes all dates; transaction KPIs apply date filters. */
            }
            statusCounts[matchedStatus]++;
        }
    });

    const activeDataPairs = [];
    targetStatuses.forEach(s => {
        if(statusCounts[s] > 0) {
            activeDataPairs.push({
                label: s.replace(/^[0-9.]+\s*/, ''),
                originalLabel: s,
                count: statusCounts[s]
            });
        }
    });

    const activeLabels = activeDataPairs.map(item => item.label);
    const activeData = activeDataPairs.map(item => item.count);
    const originalLabels = activeDataPairs.map(item => item.originalLabel);

    const barColors = activeData.map(val => val >= 10 ? '#ef4444' : (val >= 5 ? '#f97316' : '#00320D'));

    if (statusChartInstance) statusChartInstance.destroy();
    
    const ctx = canvas.getContext('2d');
    const isMobile = window.innerWidth < 768; // ตรวจสอบขนาดหน้าจอมือถือ
    
    statusChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: activeLabels, 
            datasets: [{ 
                label: 'จำนวน (คัน)', 
                data: activeData, 
                backgroundColor: barColors, 
                borderRadius: 4, 
                barPercentage: 0.75
            }]
        },
        options: { 
            indexAxis: 'y',
            responsive: true, 
            maintainAspectRatio: false, 
            layout: {
                // ขยาย padding ขวา ไม่ให้ตัวเลข '148 คัน' ชนขอบ
                padding: { right: isMobile ? 60 : 70 }
            },
            plugins: { 
                legend: { display: false },
                datalabels: { 
                    color: '#1e293b',
                    font: { family: 'Kanit', weight: '900', size: isMobile ? 11 : 13 },
                    anchor: 'end', 
                    align: 'right', 
                    formatter: (val) => val > 0 ? val + ' คัน' : ''
                }
            }, 
            scales: { 
                y: { 
                    grid: { display: false }, 
                    // ล็อกความกว้างแกน Y ป้องกันข้อความซ้ายถูกตัดเหลือตัวเดียว
                    afterFit: (scale) => {
                        scale.width = isMobile ? 120 : 160;
                    },
                    ticks: { 
                        font: { family: 'Kanit', size: isMobile ? 10 : 12, weight: '600' },
                        color: '#334155' 
                    } 
                }, 
                x: { 
                    beginAtZero: true, 
                    grace: '15%', // เว้นช่องว่างปลายแท่งกราฟ ป้องกันตัวเลขตกขอบ
                    ticks: { stepSize: 1, font: { family: 'Kanit', size: 10 } } 
                } 
            },
            onClick: (evt, elements) => {
                if(elements.length > 0) openStatusModal(originalLabels[elements[0].index]);
            }
        }
    });
}

function openStatusModal(statusName) {
    const start = document.getElementById('dash_start_date')?.value;
    const end = document.getElementById('dash_end_date')?.value;

    if(document.getElementById('modal_status_name')) document.getElementById('modal_status_name').innerText = `รายการ: ${statusName}`;
    const jobsToShow = DashboardRules.statusRows(filteredJobs).filter(job => {
        const st = (job.job_status || "").trim();
        const prefix = statusName.substring(0, 2);
        const isMatch = /^\d{2}/.test(prefix) ? st.startsWith(prefix) : st === statusName;

        if (isMatch) {
            if (statusName.includes('วางบิล') || statusName.includes('ชำระเงินสด') || statusName.includes('ออกบิลแล้ว') || statusName.includes('ส่งมอบ')) {
                return true;
            }
            return true;
        }
        return false;
    });

    if(typeof renderJobTableInModalGroupedBySA === 'function') renderJobTableInModalGroupedBySA(jobsToShow);
    if(document.getElementById('jobListModal')) document.getElementById('jobListModal').classList.remove('hidden');
}

function renderInsuranceChart() {
    const canvas = document.getElementById('insuranceChart');
    if (!canvas) return;

    const start = document.getElementById('dash_start_date')?.value;
    const end = document.getElementById('dash_end_date')?.value;

    const customerTypes = {};
    DashboardRules.contacts(filteredJobs,start,end).forEach(j => {
        const targetDate = j.contact_date;
        
        if (start && end && !isDateInRange(targetDate, start, end)) {
            return;
        }

        const type = (j.customer_type || 'ไม่มีข้อมูล').trim();
        customerTypes[type] = (customerTypes[type] || 0) + 1;
    });

    const sortedTypes = Object.entries(customerTypes).sort((a,b) => b[1] - a[1]);
    const labels = sortedTypes.map(i => i[0]);
    const data = sortedTypes.map(i => i[1]);
    const colors = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ef4444', '#ec4899', '#06b6d4', '#64748b'];

    if (insuranceChartInstance) insuranceChartInstance.destroy();
    const ctx = canvas.getContext('2d');
    insuranceChartInstance = new Chart(ctx, {
        type: 'doughnut',
        data: { labels: labels, datasets: [{ data: data, backgroundColor: colors, borderWidth: 0, hoverOffset: 8 }] },
        options: {
            responsive: true, maintainAspectRatio: false, cutout: '60%',
            plugins: { 
                legend: { position: window.innerWidth < 768 ? 'bottom' : 'right', labels: { font: { family: 'Kanit', size: 10 } } },
                datalabels: { color: '#fff', font: { family: 'Kanit', weight: 'bold', size: 12 }, formatter: (val) => val > 0 ? val : '' }
            }
        }
    });
}

function renderDailyLineChart(start, end) {
    const canvas = document.getElementById('dailyLineChart');
    if (!canvas || !start || !end) return;
    
    const startDate = new Date(start + 'T00:00:00Z');
    const endDate = new Date(end + 'T00:00:00Z');
    
    if ((endDate - startDate) / 86400000 > 366) {
        throw new Error('Daily chart range exceeds 366 days');
    }
    const labels = [];
    const fullDates = [];
    const dataArrived = [];
    const dataTarget = [];
    const dataDelivered = [];
    const counts = { arrived_date: new Map(), target_finish_date: new Map(), delivery_date: new Map() };
    const add=(field,rows,dateOf)=>rows.forEach(job=>{const date=dateOf(job);if(date)counts[field].set(date,(counts[field].get(date)||0)+1);});
    add('arrived_date',DashboardRules.events(filteredJobs,'arrival',start,end),j=>j.dashboard_event_date);
    add('delivery_date',DashboardRules.events(filteredJobs,'delivery',start,end),j=>j.dashboard_event_date);
    add('target_finish_date',DashboardRules.unique(filteredJobs,j=>!DashboardRules.terminal(j)&&DashboardRules.range(j.target_finish_date,start,end)),j=>DashboardRules.day(j.target_finish_date));

    for (let d = new Date(startDate); d <= endDate; d.setUTCDate(d.getUTCDate() + 1)) {
        const dateStr = d.toISOString().slice(0,10);
        const dayLabel = `${d.getUTCDate()}/${d.getUTCMonth()+1}`;
        
        labels.push(dayLabel);
        fullDates.push(dateStr);

        dataArrived.push(counts.arrived_date.get(dateStr) || 0);
        dataTarget.push(counts.target_finish_date.get(dateStr) || 0);
        dataDelivered.push(counts.delivery_date.get(dateStr) || 0);
    }

    if (dailyLineChartInstance) dailyLineChartInstance.destroy();
    const ctx = canvas.getContext('2d');
    dailyLineChartInstance = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [
                { label: 'รถเข้าจอด', data: dataArrived, borderColor: '#3b82f6', backgroundColor: '#3b82f6', tension: 0.3, borderWidth: 2 },
                { label: 'เป้าเสร็จ', data: dataTarget, borderColor: '#f59e0b', backgroundColor: '#f59e0b', tension: 0.3, borderWidth: 2 },
                { label: 'ส่งมอบ', data: dataDelivered, borderColor: '#10b981', backgroundColor: '#10b981', tension: 0.3, borderWidth: 2 }
            ]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            plugins: {
                legend: { position: 'top', labels: { font: { family: 'Kanit' } } },
                datalabels: { color: '#334155', font: { family: 'Kanit', weight: 'bold', size: 10 }, align: 'top', offset: 2, formatter: (val) => val > 0 ? val : '' }
            },
            scales: {
                y: { beginAtZero: true, ticks: { stepSize: 1, font: { family: 'Kanit' } } },
                x: { ticks: { font: { family: 'Kanit', size: 10 } } }
            },
            onClick: (evt, elements) => {
                if (elements.length > 0) {
                    const datasetIndex = elements[0].datasetIndex;
                    const dataIndex = elements[0].index;
                    openDailyLineModal(dailyLineChartInstance.data.datasets[datasetIndex].label, fullDates[dataIndex]);
                }
            }
        }
    });
}

function openDailyLineModal(type,dateStr){
 const jobs=type==='รถเข้าจอด'?DashboardRules.events(filteredJobs,'arrival',dateStr,dateStr):type==='ส่งมอบ'?DashboardRules.events(filteredJobs,'delivery',dateStr,dateStr):DashboardRules.unique(filteredJobs,j=>!DashboardRules.terminal(j)&&DashboardRules.day(j.target_finish_date)===dateStr);
 document.getElementById('modal_status_name').textContent='รายการ '+type+' '+AppDates.date(dateStr)+' ('+jobs.length+' คัน)';renderJobTableInModalGroupedBySA(jobs);document.getElementById('jobListModal').classList.remove('hidden');
}

function renderPaymentChart(start, end) {
    const canvas = document.getElementById('paymentChart');
    if (!canvas) return;

    const counts = {};
    DashboardRules.contacts(filteredJobs,start,end).forEach(j => {
        const type = (j.payment_type || 'ไม่ระบุ').trim();
        counts[type] = (counts[type] || 0) + 1;
    });

    const sorted = Object.entries(counts).sort((a,b) => b[1] - a[1]);
    const labels = sorted.map(i => i[0]); 
    const data = sorted.map(i => i[1]);
    const colors = ['#10b981', '#3b82f6', '#8b5cf6', '#f59e0b', '#ec4899', '#64748b'];

    if (paymentChartInstance) paymentChartInstance.destroy();
    const ctx = canvas.getContext('2d');
    paymentChartInstance = new Chart(ctx, {
        type: 'doughnut',
        data: { labels: labels, datasets: [{ data: data, backgroundColor: colors, borderWidth: 0 }] },
        options: {
            responsive: true, maintainAspectRatio: false, cutout: '50%',
            plugins: { 
                legend: { position: window.innerWidth < 768 ? 'bottom' : 'right', labels: { boxWidth: 10, font: { family: 'Kanit', size: 9 } } },
                datalabels: { color: '#fff', font: { family: 'Kanit', weight: 'bold', size: 10 }, formatter: (v) => v > 0 ? v : '' }
            },
            onClick: (evt, elements) => {
                if (elements.length > 0) openPaymentModal(labels[elements[0].index], start, end);
            }
        }
    });
}

function openPaymentModal(paymentType, start, end) {
    if(document.getElementById('modal_status_name')) document.getElementById('modal_status_name').innerText = `ประเภทการชำระเงิน: ${paymentType}`;
    const jobsToShow = DashboardRules.contacts(filteredJobs,start,end).filter(j => {
        const pType = (j.payment_type || 'ไม่ระบุ').trim();
        return pType === paymentType && isDateInRange(j.contact_date, start, end);
    });
    if(typeof renderJobTableInModalGroupedBySA === 'function') renderJobTableInModalGroupedBySA(jobsToShow);
    if(document.getElementById('jobListModal')) document.getElementById('jobListModal').classList.remove('hidden');
}

function renderFinanceChart(start, end) {
    const canvas = document.getElementById('financeChart');
    if (!canvas) return;

    const managed = filteredJobs.filter(j=>isDateInRange(j.billing_date,start,end)).length;

    const unmanaged = filteredJobs.filter(j => (j.job_status || '').includes('รอออกบิล')).length;

    if (financeChartInstance) financeChartInstance.destroy();
    const ctx = canvas.getContext('2d');
    financeChartInstance = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: ['รอออกบิล (สะสมทั้งหมด)', 'วางบิล (ช่วงวันที่เลือก)'],
            datasets: [{ data: [unmanaged, managed], backgroundColor: ['#ef4444', '#10b981'], borderWidth: 0, hoverOffset: 8 }]
        },
        options: {
            responsive: true, maintainAspectRatio: false,
            scales:{y:{beginAtZero:true,ticks:{precision:0}}},
            plugins: { 
                legend: { display:false },
                datalabels: { color: '#193525',anchor:'end',align:'top',formatter:value=>value+' ใบงาน',font: { family: 'Kanit', weight: 'bold', size: 12 } }
            }
        }
    });
}

let damageFilterMode = 'calendar'; 

function toggleDamageFilterMode() {
    damageFilterMode = (damageFilterMode === 'calendar') ? 'parked' : 'calendar';
    
    const lbl = document.getElementById('lbl_damage_mode');
    const btn = document.getElementById('btn_damage_toggle');
    
    if (damageFilterMode === 'parked') {
        if (lbl) lbl.innerText = 'เฉพาะรถจอดซ่อม';
        if (btn) { btn.classList.remove('bg-red-50', 'text-red-700', 'border-red-200'); btn.classList.add('bg-red-600', 'text-white', 'border-red-600'); }
    } else {
        if (lbl) lbl.innerText = 'ตามปฏิทิน';
        if (btn) { btn.classList.remove('bg-red-600', 'text-white', 'border-red-600'); btn.classList.add('bg-red-50', 'text-red-700', 'border-red-200'); }
    }

    const start = document.getElementById('dash_start_date')?.value;
    const end = document.getElementById('dash_end_date')?.value;
    renderDamageChart(start, end);
}

function renderDamageChart(start, end) {
    const canvas = document.getElementById('damageChart');
    if (!canvas) return;

    const damageMap = {
        'เบา': { count: 0, color: '#10b981' },   
        'กลาง': { count: 0, color: '#facc15' },  
        'หนัก': { count: 0, color: '#ef4444' },  
        'ไม่ระบุ': { count: 0, color: '#94a3b8' } 
    };

    const parkedStatuses = ['09.จอดรอเข้าซ่อม', '10.กำลังซ่อม', '11.รถซ่อมเสร็จรอส่งมอบ'];

    const targetJobs = damageFilterMode==='parked'?DashboardRules.parkedRows(filteredJobs):DashboardRules.unique(filteredJobs,j=>isDateInRange(j.contact_date,start,end));

    targetJobs.forEach(j => {
        const dmg = (j.damage_level || 'ไม่ระบุ').trim();
        if (damageMap[dmg]) {
            damageMap[dmg].count++;
        } else {
            if (dmg.includes('เบา')) damageMap['เบา'].count++;
            else if (dmg.includes('กลาง')) damageMap['กลาง'].count++;
            else if (dmg.includes('หนัก')) damageMap['หนัก'].count++;
            else damageMap['ไม่ระบุ'].count++;
        }
    });

    const labels = []; const data = []; const colors = [];
    Object.keys(damageMap).forEach(key => {
        if (damageMap[key].count > 0) {
            labels.push(key); data.push(damageMap[key].count); colors.push(damageMap[key].color);
        }
    });

    if (damageChartInstance) damageChartInstance.destroy();
    const ctx = canvas.getContext('2d');
    damageChartInstance = new Chart(ctx, {
        type: 'doughnut',
        data: { labels: labels, datasets: [{ data: data, backgroundColor: colors, borderWidth: 0 }] },
        options: {
            responsive: true, maintainAspectRatio: false, cutout: '50%',
            plugins: { 
                legend: { position: window.innerWidth < 768 ? 'bottom' : 'right', labels: { boxWidth: 10, font: { family: 'Kanit', size: 9 } } },
                datalabels: { color: '#fff', font: { family: 'Kanit', weight: 'bold', size: 10 }, formatter: (v) => v > 0 ? `${v} คัน` : '' }
            },
            onClick: (evt, elements) => {
                if (elements.length > 0) openDamageModal(labels[elements[0].index], start, end);
            }
        }
    });
}

function openDamageModal(dmgLevel, start, end) {
    const modeText = (damageFilterMode === 'parked') ? 'เฉพาะรถจอดซ่อม' : 'ตามปฏิทิน';
    if(document.getElementById('modal_status_name')) document.getElementById('modal_status_name').innerText = `ระดับความเสียหาย: ${dmgLevel} (${modeText})`;
    
    const parkedStatuses = ['09.จอดรอเข้าซ่อม', '10.กำลังซ่อม', '11.รถซ่อมเสร็จรอส่งมอบ'];

    const jobsToShow = (damageFilterMode==='parked'?DashboardRules.parkedRows(filteredJobs):DashboardRules.unique(filteredJobs,j=>isDateInRange(j.contact_date,start,end))).filter(j => {
        const st = (j.job_status || '').trim();
        const jDmg = (j.damage_level || 'ไม่ระบุ').trim();
        
        let isDmgMatch = dmgLevel === 'ไม่ระบุ' ? (!jDmg.includes('เบา') && !jDmg.includes('กลาง') && !jDmg.includes('หนัก')) : jDmg.includes(dmgLevel);
        if (!isDmgMatch) return false;

        return true;
    });

    if(typeof renderJobTableInModalGroupedBySA === 'function') renderJobTableInModalGroupedBySA(jobsToShow);
    if(document.getElementById('jobListModal')) document.getElementById('jobListModal').classList.remove('hidden');
}

function renderPartsStatusChart(){
 const canvas=document.getElementById('partsStatusChart');if(!canvas)return;
 const counts=new Map();for(const group of DashboardRules.partsGroups(filteredJobs,filteredPartOrders)){const status=DashboardRules.partsBucket(group);if(!counts.has(status))counts.set(status,{cars:0,qty:0});const n=counts.get(status);n.cars++;n.qty+=group.items.reduce((sum,p)=>sum+Math.max(0,Number(p.qty_ordered)||0),0);}
 const labels=[...counts.keys()],data=labels.map(label=>counts.get(label).cars);if(partsStatusChartInstance)partsStatusChartInstance.destroy();partsStatusChartInstance=new Chart(canvas.getContext('2d'),{type:'doughnut',data:{labels,datasets:[{data,backgroundColor:labels.map(s=>s==='ครบแล้ว'?'#15803d':s==='Back Order'?'#9333ea':'#f59e0b')}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom'},datalabels:{color:'#fff',formatter:(v,c)=>v+' คัน / '+counts.get(labels[c.dataIndex]).qty+' ชิ้น'}},onClick:(e,items)=>{if(items.length)openPartsStatusModal(labels[items[0].index]);}}});
}

function openPartsStatusModal(status){const groups=DashboardRules.partsGroups(filteredJobs,filteredPartOrders).filter(g=>DashboardRules.partsBucket(g)===status);document.getElementById('modal_status_name').textContent='อะไหล่ '+status+' ('+groups.length+' คัน)';renderJobTableInModalGroupedBySA(groups.map(g=>g.job));document.getElementById('jobListModal').classList.remove('hidden');}

function renderMechanicChart() {
    const canvas = document.getElementById('mechanicChart');
    if (!canvas) return;

    const activeStations = DashboardRules.stationNames;
    const targetStatuses = ["09.จอดรอเข้าซ่อม", "10.กำลังซ่อม", "11.รถซ่อมเสร็จรอส่งมอบ", "จอดรอเข้าซ่อม", "กำลังซ่อม", "รถซ่อมเสร็จรอส่งมอบ"];
    
    const counts = {};
    const targetJobs = DashboardRules.stationRows(filteredJobs);

    targetJobs.forEach(j => {
        const s = DashboardRules.station(j);
        if(activeStations.includes(s)) {
            const shortName = s.replace(/[0-9.]/g, ''); 
            counts[shortName] = (counts[shortName] || 0) + 1;
        }
    });

    const labels = Object.keys(counts); 
    const data = Object.values(counts);
    const stationColors = ['#ef4444', '#f97316', '#eab308', '#10b981', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899', '#14b8a6', '#6366f1'];
    
    if (mechanicChartInstance) mechanicChartInstance.destroy();
    const ctx = canvas.getContext('2d');
    mechanicChartInstance = new Chart(ctx, {
        type: 'doughnut',
        data: { labels: labels, datasets: [{ data: data, backgroundColor: stationColors.slice(0, labels.length), borderWidth: 2, borderColor: '#ffffff' }] },
        options: {
            responsive: true, maintainAspectRatio: false, cutout: '50%',
            plugins: { 
                legend: { position: window.innerWidth < 768 ? 'bottom' : 'right', labels: { boxWidth: 10, font: { family: 'Kanit', size: 9 } } },
                datalabels: { color: '#fff', font: { family: 'Kanit', weight: 'bold', size: 10 }, formatter: (v) => v > 0 ? `${v} คัน` : '' }
            },
            onClick: (evt, elements) => { if (elements.length > 0) openMechanicModal(labels[elements[0].index]); }
        }
    });
}

function openMechanicModal(stationName){const jobs=DashboardRules.stationRows(filteredJobs).filter(j=>DashboardRules.station(j)===stationName);document.getElementById('modal_status_name').textContent='สถานี '+stationName+' ('+jobs.length+' คัน)';renderJobTableInModalGroupedBySA(jobs);document.getElementById('jobListModal').classList.remove('hidden');}

function localDashboardDate(date) {
    return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
}

// These are the existing KPI predicates, shared with the cards' detail lists.
function openFilteredModal(type){const start=document.getElementById('dash_start_date').value,end=document.getElementById('dash_end_date').value;
 const jobs=type==='delivered'?DashboardRules.events(filteredJobs,'delivery',start,end):type==='parked'?DashboardRules.events(filteredJobs,'arrival',start,end):type==='contacted'?DashboardRules.contacts(filteredJobs,start,end):type==='billed'?filteredJobs.filter(j=>DashboardRules.range(j.billing_date,start,end)):null;if(!jobs)return;
 const labels={contacted:'รับลูกค้า',parked:'เข้าจอดจริง',delivered:'ส่งมอบจริง',billed:'วางบิล'};document.getElementById('modal_status_name').textContent=labels[type]+' ('+jobs.length+(type==='billed'?' ใบงาน':' คัน')+') · '+AppDates.date(start)+'–'+AppDates.date(end);renderJobTableInModalGroupedBySA(jobs);document.getElementById('jobListModal').classList.remove('hidden');}
