const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const headers = [
  'วันที่ / Date', 'กะ / Shift', 'เครื่อง / Machine', 'ชิ้นงาน / Part / Step',
  'รายการ / Items', 'ยอดผลิต / Output', 'เวลารวม / Total Time',
  'ปัญหาและเวลาหยุด / Recorded Losses',
  'เป้าเฉลี่ย / Average Target ชิ้น/นาที', 'เป้าหมาย / Target',
  'สถานะ / Status', 'ผู้บันทึก / Recorded By',
];
const report = {querySelectorAll: () => [], querySelector: () => null};

for (const filename of ['product-report-clean.js', 'h9-production-report.js', 'report-export-buttons.js']) {
  test(`${filename}: uses total target, not target rate`, () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'docs', filename), 'utf8');
    const start = source.indexOf('  function buildH9Report(');
    const end = source.indexOf('\n  function showMachineChooser(', start);
    assert.ok(start >= 0 && end > start);
    const implementation = source.slice(start, end);
    const build = vm.runInNewContext(`
      const esc = value => String(value ?? '');
      const normalizeMachine = value => String(value ?? '').trim().toLowerCase();
      ${implementation}
      buildH9Report;
    `);
    const rows = [headers, [
      '2026-12-12', 'day', 'BENDING #1', 'PART-1', '1', '955',
      'เดิน 1070 / หยุด 130', '', '0.8', '900', 'ถึงเป้า', 'Operator',
    ]];
    const html = build(rows, report, '*', '2026-12-12');
    assert.match(html, /106\.1%/);
    assert.match(html, /955 pcs \/ 900 target/);
    assert.doesNotMatch(html, /112750|955 pcs \/ 0\.8 target/);

    rows.push([
      '2026-12-12', 'day', 'BENDING #1', 'PART-2', '1', '100',
      'เดิน 60 / หยุด 0', '', '0.8', '—', 'ตรวจสอบข้อมูล', 'Operator',
    ]);
    const partial = build(rows, report, '*', '2026-12-12');
    assert.match(partial, /955 pcs \/ 900 target · 1 of 2 rows have a target/);
    assert.match(partial, /1,055<\/td><td class="num">900<\/td><td class="num">106\.1%/);
  });
}
