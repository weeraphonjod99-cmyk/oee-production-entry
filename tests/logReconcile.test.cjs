const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const context = { globalThis: {} };
vm.runInNewContext(fs.readFileSync(require.resolve('../docs/log-reconcile.js'), 'utf8'), context);
const uniqueLogs = context.globalThis.__JRTL_UNIQUE_LOGS__;

const base = {
  date: '2026-12-12', shift: '白', machineId: '8-gtx-500t',
  productName: 'CG BASE', partNo: '1191827', step: '-',
  goodQty: 1500, ngQty: 0, testQty: 0, normalMinutes: 150,
};

test('one Google Sheet submission and its OEE mirror count once', () => {
  const rows = uniqueLogs([
    { ...base, id: '023ca7f3', source: 'google-sheet', shiftStartAt: '2026-12-12T08:00:00+07:00' },
    { ...base, id: 'legacy-8-gtx-500t-810', source: 'excel-seed', shiftStartAt: '2026-12-12T08:00:00' },
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].goodQty, 1500);
});

test('multiple real submissions still accumulate while one matching mirror is removed', () => {
  const rows = uniqueLogs([
    { ...base, id: 'a', source: 'google-sheet', goodQty: 1000, normalMinutes: 100 },
    { ...base, id: 'b', source: 'google-sheet', goodQty: 500, normalMinutes: 50 },
    { ...base, id: 'legacy', source: 'excel-seed' },
  ]);
  assert.equal(rows.length, 2);
  assert.equal(rows.reduce((sum, row) => sum + row.goodQty, 0), 1500);
});

test('unmatched OEE history remains visible', () => {
  const rows = uniqueLogs([{ ...base, id: 'legacy', source: 'excel-seed' }]);
  assert.equal(rows.length, 1);
});

test('server and dashboard count a report once, with the figures of the OEE tab', () => {
  const server = vm.createContext({ console });
  vm.runInContext(fs.readFileSync(require.resolve('../google-sheet/Code.gs'), 'utf8'), server);
  const web = { ...base, machineName: '8# GTX-500T', source: 'google-sheet', shiftStartAt: '2026-12-12T08:00:00+07:00' };
  const oee = { ...web, source: 'excel-seed', shiftStartAt: '2026-12-12T08:00:00' };
  const at = '2026-12-12 17:00:00';
  const cases = [
    ['same figures', [{ ...web, id: 'a' }, { ...oee, id: 'legacy-1' }], 1500],
    ['corrected in the OEE tab', [{ ...web, id: 'a', submittedAt: at }, { ...oee, id: 'legacy-1', submittedAt: at, goodQty: 3000 }], 3000],
    ['part spelled differently', [{ ...web, id: 'a', partNo: 'BRU30889' }, { ...oee, id: 'legacy-1', partNo: 'NMS/BRU30889' }], 1500],
    ['report not in the OEE tab yet', [{ ...web, id: 'a', partNo: 'TM-860A-1', goodQty: 700 }, { ...oee, id: 'legacy-1' }], 2200],
    ['another shift', [{ ...web, id: 'a', shift: '夜', shiftStartAt: '2026-12-12T20:00:00+07:00' }, { ...oee, id: 'legacy-1' }], 3000],
    ['two runs of one part', [{ ...oee, id: 'legacy-1' }, { ...oee, id: 'legacy-2', goodQty: 400, normalMinutes: 60 }], 1900],
    ['one row entered twice', [{ ...oee, id: 'legacy-1' }, { ...oee, id: 'legacy-2' }], 1500],
  ];
  const good = (rows) => rows.reduce((sum, row) => sum + row.goodQty, 0);
  for (const [name, logs, expected] of cases) {
    assert.equal(good(uniqueLogs(logs)), expected, `dashboard: ${name}`);
    server.logs = logs;
    assert.equal(good(vm.runInContext('dedupeKpiLogs(logs, {})', server)), expected, `server: ${name}`);
  }
});
