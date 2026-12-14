/* Mobile presentation only; station updates use the existing repair form/API. */
const RepairMobile = (() => {
    const viewport = window.matchMedia('(max-width: 767px)');
    const pageSize = 20;
    let rows = [], shown = pageSize, signature = '', searchTimer, opener, failed = false;
    const byId = id => document.getElementById(id);
    function node(tag, className, text) {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (text !== undefined) element.textContent = text;
        return element;
    }
    function matches(job) {
        const station = byId('repair_mobile_station')?.value;
        return !viewport.matches || !station || (typeof RepairSummary !== 'undefined' ? RepairSummary.matchesFilter(job, [station]) : job.calculated_station === station);
    }
    function reset() {
        if (byId('repair_mobile_search')) byId('repair_mobile_search').value = '';
        if (byId('repair_mobile_station')) byId('repair_mobile_station').value = '';
        shown = pageSize;
    }
    function card(job) {
        const overdue = checkOverdue(job);
        const article = node('article', 'repair-car-card' + (overdue ? ' is-overdue' : ''));
        const top = node('div', 'repair-card-top');
        top.append(node('h3', '', job.car_plate || 'ไม่ระบุทะเบียน'));
        const station = typeof RepairSummary !== 'undefined' ? RepairSummary.filterValue(job) : job.calculated_station;
        top.append(node('span', 'repair-card-station', station || 'ส่งจ๊อบ'));
        article.append(top, node('p', 'repair-card-model', [job.car_brand, job.car_model, job.car_color].filter(Boolean).join(' · ') || 'ไม่ระบุรุ่นรถ'));
        const owners = node('p', 'repair-card-owner', 'SA: ' + (job.sa_owner || 'ไม่ระบุ'));
        const collaborators = JobTeam.names(job);
        if (collaborators.length) owners.append(node('span', '', ' | ร่วม: ' + collaborators.join(', ')));
        article.append(owners);
        const additional = [['station_mag', 'แม็ก'], ['station_film', 'ฟิล์ม']]
            .filter(([key]) => isTrue(job[key])).map(([, label]) => label);
        if (additional.length) article.append(node('p', 'repair-card-owner', 'สถานีรอง: ' + additional.join(' · ')));
        const dates = node('div', 'repair-card-dates');
        dates.append(node('p', '', 'เป้าซ่อมเสร็จ: ' + formatThaiDate(job.target_finish_date)), node('p', '', 'นัดส่งมอบ: ' + formatThaiDate(job.delivery_date)));
        article.append(dates);
        if (overdue) article.append(node('p', 'repair-card-alert', 'เลยกำหนดซ่อมเสร็จ'));
        const details = node('details', 'repair-card-details');
        details.append(node('summary', '', 'รายละเอียดใบงาน #' + job.id));
        for (const [label, value] of [['สถานะ', job.job_status], ['VIN', job.vin_no], ['QT', job.qt_no], ['SO', job.so_no], ['หมายเหตุ', job.repair_notes]]) {
            if (value) details.append(node('p', '', label + ': ' + value));
        }
        article.append(details);
        const actions = node('div', 'repair-card-actions');
        const label = node('label', 'repair-card-select');
        const checkbox = node('input', 'row-export-check');
        checkbox.type = 'checkbox';
        checkbox.dataset.jobId = String(job.id);
        checkbox.checked = selectedExportJobIds.has(String(job.id));
        checkbox.addEventListener('change', () => toggleSelectExportJob(job.id, checkbox.checked));
        label.append(checkbox, document.createTextNode('เลือกส่งออก'));
        const update = node('button', 'repair-card-update', 'อัปเดตสถานี');
        update.type = 'button';
        update.addEventListener('click', () => { opener = update; openModal(job.id); });
        actions.append(label, update);
        article.append(actions);
        return article;
    }
    function paint() {
        const list = byId('repair_mobile_cards');
        if (!list) return;
        const fragment = document.createDocumentFragment();
        for (const job of rows.slice(0, shown)) fragment.append(card(job));
        if (!rows.length) fragment.append(node('p', 'repair-mobile-empty', 'ไม่พบรถที่ตรงกับตัวกรอง ลองค้นหาใหม่หรือล้างตัวกรอง'));
        list.replaceChildren(fragment);
        const more = byId('repair_mobile_more');
        more.hidden = rows.length <= shown;
        more.textContent = 'ดูเพิ่มอีก ' + Math.min(pageSize, Math.max(0, rows.length - shown)) + ' คัน';
        byId('repair_mobile_count').textContent = (failed ? 'อัปเดตไม่สำเร็จ กดรีเฟรชเพื่อลองใหม่ · ' : '') + 'แสดง ' + Math.min(shown, rows.length) + ' จาก ' + rows.length + ' คัน';
        syncSelectAllExportCheckbox();
        updateSelectedExportCount();
    }
    function render(data) {
        if (!byId('repair_mobile_cards')) return false;
        if (!viewport.matches) {
            byId('repair_mobile_cards').replaceChildren();
            return false;
        }
        byId('repair_mobile_search').value = byId('global_search_input').value;
        const next = data.map(job => String(job.id)).join(',');
        if (next !== signature) shown = pageSize;
        signature = next;
        rows = data;
        // Avoid creating the wide desktop table underneath the mobile cards.
        byId('repair_list_body').replaceChildren();
        byId('table_row_count').innerText = data.length;
        paint();
        return true;
    }
    function loading(error = false) {
        failed = error;
        if (!viewport.matches) return;
        const list = byId('repair_mobile_cards');
        list?.replaceChildren(node('p', 'repair-mobile-empty', failed ? 'โหลดไม่สำเร็จ กดรีเฟรชเพื่อลองใหม่' : 'กำลังโหลดคิวรถ…'));
        if (byId('repair_mobile_more')) byId('repair_mobile_more').hidden = true;
    }
    function onOpen() {
        if (viewport.matches) byId('station_modal_close')?.focus({preventScroll: true});
    }
    function onClose() {
        if (opener?.isConnected) opener.focus({preventScroll: true});
    }
    document.addEventListener('DOMContentLoaded', () => {
        const search = byId('repair_mobile_search');
        if (!search) return;
        for (const [label, stations] of [
            ['สถานีหลัก', ['ส่งจ๊อบ', '01.เคาะ', '02.โป๊ว', '03.เตรียมพื้น', '04.พ่นสี', '05.ประกอบ', '06.ขัดสี', '09.กระจก', '07.QC', '11.พักซ่อม', '12.รอส่งมอบ']],
            ['สถานีรอง', ['08.แม็ก', '10.ฟิล์ม']]
        ]) {
            const group = document.createElement('optgroup'); group.label = label;
            for (const station of stations) group.append(new Option(station, station));
            byId('repair_mobile_station').append(group);
        }
        search.addEventListener('input', () => {
            byId('global_search_input').value = search.value;
            clearTimeout(searchTimer);
            searchTimer = setTimeout(() => { shown = pageSize; runTableFilters(); }, 150);
        });
        byId('repair_mobile_station').addEventListener('change', () => { shown = pageSize; runTableFilters(); });
        byId('repair_mobile_clear').addEventListener('click', () => { reset(); clearAllFilters(); });
        byId('repair_mobile_more').addEventListener('click', () => { shown += pageSize; paint(); });
        if (viewport.matches) switchTab('tab-board');
        viewport.addEventListener('change', () => runTableFilters());
    });
    return { matches, render, reset, loading, onOpen, onClose };
})();
