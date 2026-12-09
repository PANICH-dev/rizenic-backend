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
    assert.equal(Object.keys(payload).length, 8);
    assert.ok(Object.values(payload).every(value => value === true));
    for (const key of ['mag', 'kraj', 'film', 'pak']) assert.equal(Object.hasOwn(payload, `station_${key}`), false);
    assert.equal(job.station_mag, true);
    assert.equal(job.station_film, false);
  });
  test(`${file}: each extra is independent and does not infer previous work`, async () => {
    for (const [offset, name] of ['mag', 'kraj', 'film', 'pak'].entries()) {
      const job = {id: 1, station_kho: false, station_pou: false, station_ready: true};
      const x = setup(job);
      await x.context.fastUpdateStationDropdown(1, levels[8 + offset]);
      assert.deepEqual(x.calls[0].payload, {[`station_${name}`]: true, station_ready: false});
      assert.equal(job.station_kho, false);
      assert.equal(job.station_pou, false);
    }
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
    assert.equal(sections.length, 2);
    assert.ok(sections[0].includes('chk_ready'));
    for (const name of ['mag', 'kraj', 'film', 'pak']) {
      assert.ok(!sections[0].includes(`chk_${name}`));
      assert.ok(sections[1].includes(`chk_${name}`));
    }
    assert.equal((container.innerHTML.match(/type="checkbox"/g) || []).length, 12);
    assert.ok(!sections[1].includes('timeline-arrow'));
  });
}
