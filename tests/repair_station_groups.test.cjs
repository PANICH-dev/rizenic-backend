const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const files = ['repair_board.js', 'repair.js', 'jobs_table_core.js', 'jobs_table.js'];
function extract(source, name) {
  const start = source.indexOf(name);
  assert.notEqual(start, -1);
  return source.slice(start, source.indexOf('\n}', start) + 2);
}
for (const file of files) {
  const source = fs.readFileSync(path.join(__dirname, '../public', file), 'utf8');
  const levels = JSON.parse(source.match(/const stationLevels = (\[[^\n]+\]);/)[1]);
  function setup(job, ok = true) {
    const calls = [], notices = [];
    const context = {originalRepairJobs: [job], allJobsData: [job], stationLevels: levels,
      API_BASE_URL: '', fetch: async (url, options) => { calls.push({url, payload: JSON.parse(options.body)}); return {ok}; },
      showToast: (...args) => notices.push(args), computeHighestStationIFS: () => 'computed',
      updateKPIs() {}, runTableFilters() {}, applyFilters() {}};
    vm.createContext(context);
    vm.runInContext(extract(source, 'async function fastUpdateStationDropdown('), context);
    return {context, calls, notices};
  }
  test(`${file}: ready completes only main stations and preserves recorded extras`, async () => {
    const job = {id: 1, station_mag: true, station_kraj: false, station_film: false, station_pak: false};
    const x = setup(job);
    await x.context.fastUpdateStationDropdown(1, levels[12]);
    assert.equal(x.calls.length, 1);
    assert.equal(x.calls[0].url, '/api/report/1/station');
    const payload = x.calls[0].payload;
    assert.equal(Object.keys(payload).length, 9);
    assert.ok(Object.values(payload).every(value => value === true));
    for (const key of ['mag', 'film', 'pak']) assert.equal(Object.hasOwn(payload, `station_${key}`), false);
    assert.equal(payload.station_kraj, true);
    assert.equal(job.station_mag, true);
    assert.equal(job.station_film, false);
  });
  test(`${file}: each extra is independent and does not infer previous work`, async () => {
    for (const [level, name] of [['08.แม็ก', 'mag'], ['10.ฟิล์ม', 'film']]) {
      const job = {id: 1, station_kho: false, station_pou: false, station_ready: true};
      const x = setup(job);
      await x.context.fastUpdateStationDropdown(1, level);
      assert.deepEqual(x.calls[0].payload, {[`station_${name}`]: true});
      assert.equal(job.station_ready, true);
      assert.equal(job.station_kho, false);
      assert.equal(job.station_pou, false);
    }
  });
  test(`${file}: glass is between polishing and QC, and a hold retains main progress`, async () => {
    const job = {id: 1, station_mag: true, station_film: true, station_kat: true};
    const x = setup(job);
    await x.context.fastUpdateStationDropdown(1, '09.กระจก');
    assert.equal(x.calls.at(-1).payload.station_kraj, true);
    assert.equal(x.calls.at(-1).payload.station_kat, true);
    assert.equal(x.calls.at(-1).payload.station_qc, false);
    await x.context.fastUpdateStationDropdown(1, '07.QC');
    assert.equal(x.calls.at(-1).payload.station_qc, true);
    assert.equal(x.calls.at(-1).payload.station_kraj, true);
    await x.context.fastUpdateStationDropdown(1, '06.ขัดสี');
    assert.equal(x.calls.at(-1).payload.station_kraj, false);
    assert.equal(x.calls.at(-1).payload.station_qc, false);
    await x.context.fastUpdateStationDropdown(1, '11.พักซ่อม');
    assert.deepEqual(x.calls.at(-1).payload, {station_pak: true, station_ready: false});
    assert.equal(job.station_kat, true);
    assert.equal(job.station_mag, true);
    assert.equal(job.station_film, true);
  });
  test(`${file}: main regression preserves extras; invalid selection never writes`, async () => {
    const job = {id: 1, station_film: true};
    const x = setup(job);
    await x.context.fastUpdateStationDropdown(1, levels[3]);
    assert.equal(x.calls[0].payload.station_puan, true);
    assert.equal(x.calls[0].payload.station_pon, false);
    assert.equal(x.calls[0].payload.station_ready, false);
    assert.equal(job.station_film, true);
    await x.context.fastUpdateStationDropdown(1, 'invalid');
    assert.equal(x.calls.length, 1);
  });
  test(`${file}: rejected save does not change station records`, async () => {
    const job = {id: 1, station_ready: false, station_mag: false};
    const original = {...job};
    const x = setup(job, false);
    await x.context.fastUpdateStationDropdown(1, levels[12]);
    assert.deepEqual(job, original);
    assert.equal(x.notices.at(-1)[1], 'error');
  });
  if (file.startsWith('repair')) test(`${file}: timeline separates extras and retains all editable checkboxes`, () => {
    const container = {innerHTML: ''};
    const context = {document: {getElementById: () => container}, stationsTimeline: vm.runInNewContext(source.match(/const stationsTimeline = (\[[\s\S]+?\n\]);/)[1])};
    vm.createContext(context);
    vm.runInContext(extract(source, 'function renderTimelineModal()'), context);
    context.renderTimelineModal();
    const sections = container.innerHTML.split('<section').slice(1);
    assert.equal(sections.length, 3);
    assert.ok(sections[0].includes('chk_ready'));
    assert.ok(sections[0].includes('chk_kraj'));
    assert.ok(sections[0].indexOf('chk_kat') < sections[0].indexOf('chk_kraj'));
    assert.ok(sections[0].indexOf('chk_kraj') < sections[0].indexOf('chk_qc'));
    assert.ok(sections[1].includes('chk_pak'));
    for (const name of ['mag', 'film']) {
      assert.ok(!sections[0].includes(`chk_${name}`));
      assert.ok(sections[2].includes(`chk_${name}`));
    }
    assert.equal((container.innerHTML.match(/type="checkbox"/g) || []).length, 12);
    assert.ok(!sections[1].includes('timeline-arrow'));
    assert.ok(!sections[2].includes('timeline-arrow'));
  });
}
