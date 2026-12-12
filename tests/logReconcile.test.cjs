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
