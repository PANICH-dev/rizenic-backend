// Group existing jobs once; create vehicle rows only when a station is opened.
const repairSummaryStations = [
    ['ส่งจ๊อบ', 'ส่งจ๊อบ', '#64748b'], ['เคาะ', '01.เคาะ', '#ef4444'],
    ['โป๊ว', '02.โป๊ว', '#f97316'], ['เตรียมพื้น', '03.เตรียมพื้น', '#f59e0b'],
    ['พ่นสี', '04.พ่นสี', '#eab308'], ['ประกอบ', '05.ประกอบ', '#84cc16'],
    ['ขัดสี', '06.ขัดสี', '#22c55e'], ['กระจก', '09.กระจก', '#3b82f6'],
    ['QC', '07.QC', '#10b981'], ['พักซ่อม', '11.พักซ่อม', '#a855f7'],
    ['รอส่งมอบ', '12.รอส่งมอบ', '#ec4899']
];
const repairSecondaryStations = [['แม็ก', '08.แม็ก', 'station_mag'], ['ฟิล์ม', '10.ฟิล์ม', 'station_film']];
const repairSummaryTrue = value => value === true || value === 1 || /^(true|1)$/i.test(String(value || '').trim());
function repairSummaryStationKey(job, station = job.calculated_station || '') {
    const status = String(job.job_status || '').trim();
    // A hold is a work state, not a specialist task. Keep it visible separately.
    if (/^21(?:\.|$)/.test(status) || status === 'พักซ่อม') return 'พักซ่อม';
    if (station.includes('รอส่งมอบ') || status.includes('11.รถซ่อมเสร็จรอส่งมอบ') || status.includes('12.รอส่งมอบ')) return 'รอส่งมอบ';
    if (repairSummaryTrue(job.station_pak)) return 'พักซ่อม';
    return repairSummaryStations.find(([label]) => label !== 'ส่งจ๊อบ' && station.includes(label))?.[0] || 'ส่งจ๊อบ';
}
function repairSummaryFilterValue(job, station = job.calculated_station || '') {
    const key = repairSummaryStationKey(job, station);
    return repairSummaryStations.find(([label]) => label === key)[1];
}
function matchesRepairStationFilter(job, values, station = job.calculated_station || '') {
    for (const value of values) {
        const secondary = repairSecondaryStations.find(([, code]) => code === value);
        if (secondary ? repairSummaryTrue(job[secondary[2]]) : repairSummaryFilterValue(job, station) === value) return true;
    }
    return false;
}
function buildRepairSecondarySummary(jobs, branch) {
    const groups = new Map(repairSecondaryStations.map(([label]) => [label, []]));
    for (const job of jobs) {
        if (branch !== 'ALL' && job.branch_name !== branch) continue;
        if (job.department_routing !== 'ซ่อม' || String(job.job_status || '').includes('ยกเลิก')) continue;
        for (const [label, , key] of repairSecondaryStations) if (repairSummaryTrue(job[key])) groups.get(label).push(job);
    }
    return groups;
}
function buildRepairSummary(jobs, branch, stationFor = job => job.calculated_station || '') {
    const groups = new Map(repairSummaryStations.map(([label]) => [label, []]));
    for (const job of jobs) {
        if (branch !== 'ALL' && job.branch_name !== branch) continue;
        if (job.department_routing !== 'ซ่อม' || String(job.job_status || '').includes('ยกเลิก')) continue;
        groups.get(repairSummaryStationKey(job, stationFor(job))).push(job);
    }
    return groups;
}
function sortRepairSummaryJobs(jobs) {
    const day = value => /^\d{4}-\d{2}-\d{2}/.test(String(value || '')) ? String(value).slice(0, 10) : '9999-99-99';
    return jobs.map((job, index) => ({job, index, day: day(job.target_finish_date)}))
        .sort((a, b) => a.day.localeCompare(b.day) || a.index - b.index).map(item => item.job);
}
const RepairSummary = (() => {
    const pageSize = 20;
    let dirty = true, pending = false, lastBranch, lastDay, lastJobs;
    let groups = new Map(), expanded = new Set();
    const byId = id => document.getElementById(id);
    const active = () => byId('tab-summary')?.classList.contains('active');
    function node(tag, className, text) {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (text !== undefined) element.textContent = text;
        return element;
    }
    function showStation(label, kind = 'main') {
        if (typeof RepairMobile !== 'undefined') RepairMobile.reset();
        if (kind === 'main' && label === 'รอส่งมอบ') { filterBoardByKpi('done'); return; }
        activeFilters = {};
        activeKpiFilter = null;
        isCalendarFilterActive = false;
        byId('global_search_input').value = '';
        const column = columnsDef.find(item => item.key === 'calculated_station');
        const stations = kind === 'secondary' ? repairSecondaryStations : repairSummaryStations;
        if (column) activeFilters[column.idx] = new Set([stations.find(([key]) => key === label)[1]]);
        switchTab('tab-board');
        runTableFilters();
    }
    function updateChart() {
        const canvas = byId('stationPieChart');
        if (!canvas) return;
        const visible = repairSummaryStations.filter(([label]) => groups.get(label).length);
        const labels = visible.map(([label]) => label);
        const values = visible.map(([label]) => groups.get(label).length);
        const colors = visible.map(([, , color]) => color);
        if (chartInstance) {
            chartInstance.data.labels = labels;
            Object.assign(chartInstance.data.datasets[0], {data: values, backgroundColor: colors});
            chartInstance.update('none');
            return;
        }
        chartInstance = new Chart(canvas.getContext('2d'), {
            type: 'doughnut',
            data: {labels, datasets: [{data: values, backgroundColor: colors, borderWidth: 1, borderColor: '#fff', hoverOffset: 8}]},
            options: {
                responsive: true, maintainAspectRatio: false, animation: false, cutout: '55%',
                plugins: {
                    legend: {position: 'bottom', labels: {color: '#475569', font: {family: 'Kanit', size: 12}}},
                    datalabels: {color: '#fff', font: {family: 'Kanit', weight: 'bold', size: 12}, textAlign: 'center', formatter: (value, context) => value > 0 ? context.chart.data.labels[context.dataIndex] + '\n' + value + ' คัน' : ''},
                    tooltip: {callbacks: {label: item => item.label + ': ' + item.raw + ' คัน'}}
                },
                onClick: (_, elements) => { if (elements.length) showStation(chartInstance.data.labels[elements[0].index]); }
            }
        });
    }
    function vehicleRow(job) {
        const overdue = checkOverdue(job);
        const row = node('div', 'station-summary-car' + (overdue ? ' is-overdue' : ''));
        const info = node('div', 'station-summary-car-info');
        info.append(node('strong', 'station-summary-plate', job.car_plate || 'ไม่ระบุทะเบียน'));
        info.append(node('p', '', [job.car_brand, job.car_model].filter(Boolean).join(' · ')));
        info.append(node('small', '', 'SA: ' + (job.sa_owner || 'ไม่ระบุ') + ' · ใบงาน #' + job.id));
        const additional = [['station_mag', 'แม็ก'], ['station_film', 'ฟิล์ม']]
            .filter(([key]) => isTrue(job[key])).map(([, label]) => label);
        if (additional.length) info.append(node('p', '', 'สถานีรอง: ' + additional.join(' · ')));
        const dates = node('div', 'station-summary-dates');
        dates.append(node('p', overdue ? 'station-summary-overdue' : '', 'เป้าซ่อมเสร็จ: ' + (job.target_finish_date ? formatThaiDate(job.target_finish_date) : 'ยังไม่ระบุ')));
        dates.append(node('p', '', 'เสร็จจริง: ' + (job.repair_finish_date ? formatThaiDate(job.repair_finish_date) : 'ยังไม่ระบุ')));
        const update = node('button', 'station-summary-update', 'อัปเดต');
        update.type = 'button';
        update.addEventListener('click', () => openModal(job.id));
        row.append(info, dates, update);
        return row;
    }
    function stationSection(label, jobs, index, kind = 'main') {
        const section = node('section', 'station-summary-group');
        section.dataset.stationKind = kind;
        const heading = node('h3');
        const toggle = node('button', 'station-summary-toggle');
        const panelId = 'station_summary_panel_' + kind + '_' + index;
        toggle.type = 'button';
        toggle.setAttribute('aria-controls', panelId);
        toggle.append(node('span', '', (kind === 'secondary' ? 'สถานีรอง: ' : 'สถานี: ') + label), node('span', 'station-summary-badge', jobs.length + ' คัน'), node('span', 'station-summary-arrow', '⌄'));
        heading.append(toggle);
        const panel = node('div', 'station-summary-panel');
        panel.id = panelId;
        const list = node('div', 'station-summary-vehicles');
        const count = node('p', 'station-summary-count');
        const more = node('button', 'station-summary-more', 'ดูเพิ่มอีก 20 คัน'); more.type = 'button';
        const board = node('button', 'station-summary-board', 'ดูสถานีนี้ในคิวรถ'); board.type = 'button';
        board.addEventListener('click', () => showStation(label, kind));
        panel.append(count, list, more, board);
        let sorted, shown = 0;
        function appendPage() {
            if (!sorted) sorted = sortRepairSummaryJobs(jobs);
            const end = Math.min(shown + pageSize, sorted.length);
            const fragment = document.createDocumentFragment();
            for (let i = shown; i < end; i++) fragment.append(vehicleRow(sorted[i]));
            list.append(fragment); shown = end;
            count.textContent = 'แสดง ' + shown + ' จาก ' + jobs.length + ' คัน · เรียงตามเป้าซ่อมเสร็จ';
            more.hidden = shown >= jobs.length;
            more.textContent = 'ดูเพิ่มอีก ' + Math.min(pageSize, jobs.length - shown) + ' คัน';
        }
        more.addEventListener('click', appendPage);
        function setOpen(open) {
            toggle.setAttribute('aria-expanded', String(open)); panel.hidden = !open;
            if (open) { expanded.add(label); if (!shown) appendPage(); }
            else { expanded.delete(label); list.replaceChildren(); shown = 0; }
        }
        toggle.addEventListener('click', () => setOpen(panel.hidden));
        setOpen(expanded.has(label));
        section.append(heading, panel);
        return section;
    }
    function draw() {
        pending = false;
        if (!active()) return;
        const holder = byId('station_breakdown_list');
        if (!holder) return;
        const today = getTodayString();
        if (!dirty && lastJobs === originalRepairJobs && lastBranch === selectedBranchFilter && lastDay === today) return;
        if (lastBranch !== selectedBranchFilter) expanded.clear();
        groups = buildRepairSummary(originalRepairJobs, selectedBranchFilter, computeHighestStationIFS);
        const fragment = document.createDocumentFragment();
        for (const [index, [label]] of repairSummaryStations.entries()) {
            if (groups.get(label).length) fragment.append(stationSection(label, groups.get(label), index));
            else expanded.delete(label);
        }
        if (!fragment.childNodes.length) fragment.append(node('p', 'station-summary-empty', 'ไม่มีรถค้างในสถานีสำหรับสาขาที่เลือก'));
        holder.replaceChildren(fragment); updateChart();
        const secondaryHolder = byId('station_secondary_summary');
        if (secondaryHolder) {
            const secondary = buildRepairSecondarySummary(originalRepairJobs, selectedBranchFilter);
            const content = document.createDocumentFragment();
            for (const [index, [label]] of repairSecondaryStations.entries()) {
                if (secondary.get(label).length) content.append(stationSection(label, secondary.get(label), index, 'secondary'));
                else expanded.delete(label);
            }
            if (!content.childNodes.length) content.append(node('p', 'station-summary-empty', 'ไม่มีงานสถานีรองสำหรับสาขาที่เลือก'));
            secondaryHolder.replaceChildren(content);
        }
        lastJobs = originalRepairJobs; lastBranch = selectedBranchFilter; lastDay = today; dirty = false;
    }
    function render() { if (!pending && active()) {pending = true; requestAnimationFrame(draw);} }
    function invalidate() {dirty = true; render();}
    return {render, invalidate, filterValue: job => repairSummaryFilterValue(job, computeHighestStationIFS(job)), matchesFilter: (job, values) => matchesRepairStationFilter(job, values, computeHighestStationIFS(job))};
})();
function renderPieChartAndList() { RepairSummary.render(); }
if (typeof module === 'object' && module.exports) module.exports = {repairSummaryStationKey, repairSummaryFilterValue, matchesRepairStationFilter, buildRepairSummary, buildRepairSecondarySummary, sortRepairSummaryJobs};
