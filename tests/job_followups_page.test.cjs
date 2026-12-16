const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {isManager} = require('../services/line_channels');
const source = fs.readFileSync(require.resolve('../public/job_followups_page.js'), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));
async function setup(role, search = '', cachedRole = role) {
    let currentRole = role;
    const fields = new Map(), requests = [];
    const element = id => {
        if (!fields.has(id)) fields.set(id, {value: '', checked: false, hidden: true, textContent: '', innerHTML: '', replaceChildren() {}, add() {}, querySelectorAll: () => []});
        return fields.get(id);
    };
    element('followup-mine').checked = true;
    element('followup-status').value = 'active';
    element('followup-branch').value = 'all';
    const context = {URLSearchParams, location: {search}, document: {getElementById: element, querySelector: () => null, addEventListener() {}}, window: {addEventListener() {}},
        sessionStorage: {getItem: key => ({isLoggedIn: 'true', employee_session: 'fixture-session', emp_role: cachedRole})[key]},
        Option: function(text, value) {return {text, value};}, StaffSession: {signIn: async () => {}},
        AppDates: {date: value => value || 'ไม่ระบุ'}, JobFollowups: {authorized: task => task(), esc: String, labels: {open: 'เปิดเรื่อง'}, reference: () => 'ใบงาน #1', overdue: () => false, read() {}, create() {},
            request: async url => {
                requests.push(url);
                if (url.endsWith('/overview')) return {owners: [{assignee_id: '2', name: 'Other SA'}]};
                const params = new URLSearchParams(url.split('?')[1]);
                const manager = isManager({employee_role: currentRole});
                const personal = params.get('mine') === 'true' || !manager;
                return {rows: [{id: '1', title: personal ? 'Personal issue' : 'Other employee issue', branch: 'navamin', status: 'open', created_by: '2', assignee_id: '3'}], total: personal ? 1 : 57, employee: {id: '9', manager}};
            }}};
    vm.createContext(context); vm.runInContext(source, context); await flush();
    return {fields, element, requests, lists: () => requests.filter(url => url.startsWith('/api/job-followups?')), role: value => {currentRole = value;}};
}
for (const role of ['Manager', 'BA']) test(`${role} opens everyone's issues by default using the authenticated role`, async () => {
    const h = await setup(role, '', 'SA');
    assert.equal(h.lists().length, 1);
    const params = new URLSearchParams(h.lists()[0].split('?')[1]);
    assert.equal(params.has('mine'), false);
    assert.equal(params.get('branch'), 'all');
    assert.equal(h.element('followup-mine').checked, false);
    assert.equal(h.element('followup-manager-tools').hidden, false);
    assert.match(h.element('followup-list').innerHTML, /Other employee issue/);
    assert.match(h.element('followup-summary').textContent, /ประเด็นของทุกคน/);
    h.element('followup-next').onclick(); await flush();
    assert.equal(new URLSearchParams(h.lists().at(-1).split('?')[1]).get('page'), '2');
    assert.equal(new URLSearchParams(h.lists().at(-1).split('?')[1]).has('mine'), false);
});
test('Ordinary staff still get a personal view even with an incorrect cached manager role', async () => {
    const h = await setup('SA', '', 'Manager');
    assert.equal(h.element('followup-mine').checked, true);
    assert.equal(h.element('followup-manager-tools').hidden, true);
    assert.match(h.element('followup-list').innerHTML, /Personal issue/);
});
test('Manager can choose personal issues and keep that choice on refresh', async () => {
    const h = await setup('Manager');
    h.element('followup-mine').checked = true;
    h.element('followup-mine').onchange(); await flush();
    assert.equal(new URLSearchParams(h.lists().at(-1).split('?')[1]).get('mine'), 'true');
    assert.match(h.element('followup-list').innerHTML, /Personal issue/);
    h.element('followup-filters').onsubmit({preventDefault() {}}); await flush();
    assert.equal(h.element('followup-mine').checked, true);
    assert.equal(new URLSearchParams(h.lists().at(-1).split('?')[1]).get('mine'), 'true');
    h.element('followup-mine').checked = false;
    h.element('followup-mine').onchange(); await flush();
    assert.match(h.element('followup-list').innerHTML, /Other employee issue/);
});
test('Explicit links retain their selected scope and job links retain job filtering', async () => {
    for (const selected of ['true', 'false']) {
        const h = await setup('BA', '?mine=' + selected);
        assert.equal(new URLSearchParams(h.lists()[0].split('?')[1]).get('mine'), selected);
        assert.equal(h.element('followup-mine').checked, selected === 'true');
    }
    const h = await setup('Manager', '?job_id=12');
    const params = new URLSearchParams(h.lists()[0].split('?')[1]);
    assert.equal(params.get('job_id'), '12');
    assert.equal(params.get('mine'), 'false');
});
test('Reauthentication refreshes the default from the current server role', async () => {
    const h = await setup('Manager');
    h.role('SA'); await h.element('followup-auth').onclick(); await flush();
    assert.equal(h.element('followup-mine').checked, true);
    assert.equal(h.element('followup-manager-tools').hidden, true);
    assert.match(h.element('followup-list').innerHTML, /Personal issue/);
});
