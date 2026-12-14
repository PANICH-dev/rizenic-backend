const test = require('node:test');
const assert = require('node:assert/strict');
const {repairSummaryStationKey, repairSummaryFilterValue, matchesRepairStationFilter, buildRepairSummary, buildRepairSecondarySummary, sortRepairSummaryJobs} = require('../public/repair_summary');
const job = (id, extra = {}) => ({id, branch_name: 'Nawamin', department_routing: 'ซ่อม', job_status: '10.กำลังซ่อม', calculated_station: '04.พ่นสี', ...extra});
test('Summary counts each eligible job once and filters branch, routing and cancellations', () => {
    const jobs = [job(1), job(2, {branch_name: 'Rangsit'}), job(3, {department_routing: 'บริการ'}), job(4, {job_status: '18.ลูกค้ายกเลิก'}), job(5, {job_status: '11.รถซ่อมเสร็จรอส่งมอบ'})];
    const groups = buildRepairSummary(jobs, 'ALL');
    assert.equal(groups.get('พ่นสี').length, 2);
    assert.equal(groups.get('รอส่งมอบ').length, 1);
    assert.equal([...groups.values()].reduce((sum, rows) => sum + rows.length, 0), 3);
    assert.equal(buildRepairSummary(jobs, 'Nawamin').get('พ่นสี').length, 1);
    assert.equal(buildRepairSummary(jobs, 'Rangsit').get('พ่นสี')[0].id, 2);
    assert.equal([...buildRepairSummary(jobs, 'Unknown').values()].flat().length, 0);
});
test('Ready status overrides earlier station, and additional stations stay separate', () => {
    assert.equal(repairSummaryStationKey(job(1, {job_status: '12.รอส่งมอบ'})), 'รอส่งมอบ');
    for (const [station, expected] of [['07.QC', 'QC'], ['08.แม็ก', 'ส่งจ๊อบ'], ['09.กระจก', 'กระจก'], ['10.ฟิล์ม', 'ส่งจ๊อบ'], ['11.พักซ่อม', 'พักซ่อม'], ['', 'ส่งจ๊อบ']]) {
        assert.equal(repairSummaryStationKey(job(1, {calculated_station: station})), expected);
    }
    assert.equal(buildRepairSummary([job(1)], 'ALL', () => '09.กระจก').get('กระจก').length, 1);
});

test('Main totals stay exclusive while wheel/film counts and drilldowns are independent', () => {
    const jobs = [job(1, {station_mag: true, station_film: true}), job(2, {calculated_station: '09.กระจก', station_film: true}), job(3, {station_mag: 'TRUE', branch_name: 'Rangsit'}), job(4, {station_mag: 'false', station_film: false}), job(5, {station_pak: true, station_mag: true}), job(6, {department_routing: 'บริการ', station_mag: true})];
    const main = buildRepairSummary(jobs, 'ALL');
    const secondary = buildRepairSecondarySummary(jobs, 'ALL');
    assert.equal([...main.values()].flat().length, 5);
    assert.equal(main.has('แม็ก'), false);
    assert.equal(main.has('ฟิล์ม'), false);
    assert.deepEqual(secondary.get('แม็ก').map(row => row.id), [1, 3, 5]);
    assert.deepEqual(secondary.get('ฟิล์ม').map(row => row.id), [1, 2]);
    assert.deepEqual(buildRepairSecondarySummary(jobs, 'Nawamin').get('แม็ก').map(row => row.id), [1, 5]);
    assert.deepEqual(jobs.slice(0, 5).filter(row => matchesRepairStationFilter(row, ['08.แม็ก'])).map(row => row.id), [1, 3, 5]);
    assert.deepEqual(jobs.slice(0, 5).filter(row => matchesRepairStationFilter(row, ['10.ฟิล์ม'])).map(row => row.id), [1, 2]);
    assert.deepEqual(jobs.slice(0, 5).filter(row => matchesRepairStationFilter(row, ['09.กระจก'])).map(row => row.id), [2]);
    assert.deepEqual(jobs.slice(0, 5).filter(row => matchesRepairStationFilter(row, ['08.แม็ก', '10.ฟิล์ม'])).map(row => row.id), [1, 2, 3, 5]);
});
test('Opening a group sorts earliest targets first, missing dates last, without mutating source', () => {
    const jobs = [job(1, {target_finish_date: null}), job(2, {target_finish_date: '2026-12-20'}), job(3, {target_finish_date: '2026-12-10T17:00:00Z'}), job(4, {target_finish_date: '2026-12-10'}), job(5, {target_finish_date: ''})];
    assert.deepEqual(sortRepairSummaryJobs(jobs).map(row => row.id), [3, 4, 2, 1, 5]);
    assert.deepEqual(jobs.map(row => row.id), [1, 2, 3, 4, 5]);
});

test('Paused jobs remain in their own summary group despite saved main progress', () => {
    const jobs = [job(1, {station_pak: true}), job(2, {job_status: '21.พักซ่อม', station_pak: false, calculated_station: '07.QC'}), job(3, {station_pak: 'TRUE'}), job(4, {station_pak: 'false'}), job(5, {station_mag: true}), job(6, {station_film: true}), job(7, {branch_name: 'Rangsit', station_pak: 1})];
    const groups = buildRepairSummary(jobs, 'ALL');
    assert.deepEqual(groups.get('พักซ่อม').map(row => row.id), [1, 2, 3, 7]);
    assert.deepEqual(groups.get('พ่นสี').map(row => row.id), [4, 5, 6]);
    assert.equal([...groups.values()].flat().length, jobs.length);
    assert.equal(buildRepairSummary(jobs, 'Nawamin').get('พักซ่อม').length, 3);
    assert.deepEqual(jobs.filter(row => repairSummaryFilterValue(row) === '11.พักซ่อม').map(row => row.id), [1, 2, 3, 7]);
});

test('Explicit paused status wins over old ready flags, while ordinary ready jobs stay ready', () => {
    assert.equal(repairSummaryStationKey(job(1, {job_status: '21.พักซ่อม', calculated_station: '12.รอส่งมอบ'})), 'พักซ่อม');
    assert.equal(repairSummaryStationKey(job(2, {job_status: '11.รถซ่อมเสร็จรอส่งมอบ', station_pak: true})), 'รอส่งมอบ');
    assert.equal(repairSummaryStationKey(job(3, {calculated_station: '12.รอส่งมอบ', station_pak: true})), 'รอส่งมอบ');
    assert.equal(repairSummaryStationKey(job(4, {station_pak: false, station_mag: true})), 'พ่นสี');
});
