const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const files = ['repair_board.js', 'repair.js', 'jobs_table_core.js', 'jobs_table.js', 'dashboard.js', 'jobs.js', 'repair_board.html', 'partner_jobs.html'];
const truth = value => value === true || value === 1 || /^(true|1)$/i.test(String(value));
function setup(file) {
    const source = fs.readFileSync(path.join(__dirname, '../public', file), 'utf8');
    const name = file === 'partner_jobs.html' ? 'computeStation' : 'computeHighestStationIFS';
    const fn = source.match(new RegExp('function ' + name + '\\(j\\) \\{[\\s\\S]*?\\n\\s*\\}'))?.[0];
    assert.ok(fn, 'Missing station function in ' + file);
    const context = {isTrue: truth, JobTeamTrue: truth,DashboardRules:require('../public/dashboard_rules')};
    vm.createContext(context); vm.runInContext(fn, context);
    return {source, context, compute: job => context[name](job)};
}
for (const file of files) {
    test(`${file}: checked specialist work does not mask any saved main station`, () => {
        const {compute} = setup(file);
        const extras = {station_mag: true, station_film: true};
        for (const [key, label] of [['kho', 'เคาะ'], ['pou', 'โป๊ว'], ['puan', 'เตรียมพื้น'], ['pon', 'พ่นสี'], ['prak', 'ประกอบ'], ['kat', 'ขัดสี'], ['kraj', 'กระจก'], ['qc', 'QC|เก็บงาน'], ['ready', 'รอส่งมอบ']]) {
            const job = {...extras, ['station_' + key]: true};
            assert.match(compute(job), new RegExp(label), key);
            assert.equal(job.station_mag, true);
        }
        assert.match(compute({station_mag: 'TRUE', station_film: 'false', station_pon: true}), /พ่นสี/);
        assert.doesNotMatch(compute({station_mag: true, station_film: true}), /แม็ก|ฟิล์ม/);
        assert.match(compute({station_kraj: true, station_qc: true, station_mag: true}), /QC|เก็บงาน/);
        assert.match(compute({station_kraj: true, station_kat: true}), /กระจก/);
        assert.match(compute({station_pak: true, station_pon: true}), /พักซ่อม/);
        assert.match(compute({job_status: '21.พักซ่อม', station_ready: true}), /พักซ่อม/);
    });
}
for (const file of files.slice(0, 4)) {
    test(`${file}: saving and reloading main progress retains wheel checkbox`, async () => {
        const {source, context, compute} = setup(file);
        const fn = source.match(/async function fastUpdateStationDropdown\(id, selectedLevel\) \{[\s\S]*?\n\}/)[0];
        const job = {id: 1, station_mag: true, station_kraj: true, station_film: true};
        let saved = {...job};
        Object.assign(context, {originalRepairJobs: [job], allJobsData: [job],
            stationLevels: JSON.parse(source.match(/const stationLevels = (\[[^\n]+\]);/)[1]),
            API_BASE_URL: '', fetch: async (_, options) => {saved = {...saved, ...JSON.parse(options.body)}; return {ok: true};},
            showToast() {}, updateKPIs() {}, runTableFilters() {}, applyFilters() {}});
        vm.runInContext(fn, context);
        for (const level of ['01.เคาะ', '02.โป๊ว', '04.พ่นสี', '09.กระจก', '07.QC', '12.รอส่งมอบ', '03.เตรียมพื้น']) {
            await context.fastUpdateStationDropdown(1, level);
            assert.equal(compute(job), level);
            assert.equal(compute(saved), level);
            assert.equal(saved.station_mag, true);
            assert.equal(saved.station_kraj, ['09.กระจก', '07.QC', '12.รอส่งมอบ'].includes(level));
            assert.equal(saved.station_film, true);
        }
    });
}
