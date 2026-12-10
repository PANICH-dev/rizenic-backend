const test = require('node:test');
const assert = require('node:assert/strict');
const {repairSummaryStationKey, buildRepairSummary, sortRepairSummaryJobs} = require('../public/repair_summary');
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
    for (const [station, expected] of [['07.QC', 'QC'], ['08.แม็ก', 'แม็ก'], ['09.กระจก', 'กระจก'], ['10.ฟิล์ม', 'ฟิล์ม'], ['11.พักซ่อม', 'พักซ่อม'], ['', 'ส่งจ๊อบ']]) {
        assert.equal(repairSummaryStationKey(job(1, {calculated_station: station})), expected);
    }
    assert.equal(buildRepairSummary([job(1)], 'ALL', () => '09.กระจก').get('กระจก').length, 1);
});
test('Opening a group sorts earliest targets first, missing dates last, without mutating source', () => {
    const jobs = [job(1, {target_finish_date: null}), job(2, {target_finish_date: '2026-12-20'}), job(3, {target_finish_date: '2026-12-10T17:00:00Z'}), job(4, {target_finish_date: '2026-12-10'}), job(5, {target_finish_date: ''})];
    assert.deepEqual(sortRepairSummaryJobs(jobs).map(row => row.id), [3, 4, 2, 1, 5]);
    assert.deepEqual(jobs.map(row => row.id), [1, 2, 3, 4, 5]);
});
