import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function backend() {
  const context = vm.createContext({});
  vm.runInContext(readFileSync(new URL("../google-sheet/CapacityMaster.gs", import.meta.url), "utf8"), context);
  return context;
}

// Mirrors the sheet formulas: speed target = output per 10 min / 10 × efficiency; 8 h target = × 480.
const newTarget8h = (row) => (row[6] / 10) * row[7] * 480;

test("new capacity rows reproduce today's 8 h targets", () => {
  const app = backend();
  const rows = app.capacityMasterRows_({
    machines: [
      { machineName: " 13#-110T", sheetName: " 13#-110T", group: "110T", records: [
        { rowNumber: 14, sheetName: " 13#-110T", productName: "HEAT SHIELD", partNo: "SB-070D-1", step: "4/5", kpi85PerMinute: 4.42, kpi100PerMinute: 5.2 },
        { rowNumber: 15, productName: "ODD", partNo: "X-1", step: "2/3-3/3", kpi85PerMinute: 0.7, kpi100PerMinute: 0.8 },
        { rowNumber: 16, productName: "ONLY85", partNo: "X-2", step: "1/1", kpi85PerMinute: 1.7 },
        { rowNumber: 17, productName: "NONE", partNo: "X-3", step: "1/1" },
      ] },
    ],
  });
  assert.equal(rows.length, 4);
  assert.equal(JSON.stringify(rows[0].slice(0, 6)), JSON.stringify([1, "110T", "13#-110T", "HEAT SHIELD", "SB-070D-1", "4/5"]));
  assert.equal(rows[0][9], "13#-110T · 14");
  for (const row of rows.slice(0, 3)) assert.ok(Math.abs(newTarget8h(row) - row[8]) <= Math.max(1, row[8] * 0.01), JSON.stringify(row));
  assert.equal(rows[1][7], 0.875); // keeps the file's own ratio rather than forcing 85%
  assert.equal(rows[2][7], 0.85);
  assert.equal(rows[3][6], "");
  assert.equal(rows[3][8], "");
});

test("status formula flags missing speed, bad steps, duplicates and changed targets", () => {
  const f = backend().capacityMasterFormulasR1C1_();
  assert.match(f.status, /ไม่มีความเร็ว/);
  assert.match(f.status, /REGEXMATCH\(TO_TEXT\(RC6\),"\^\\d\+\(\/\\d\+\)\?\$"\)/);
  assert.match(f.status, /COUNTIFS\(C3,RC3,C5,RC5,C6,RC6\)>1/);
  assert.match(f.status, /ต่างจากเป้าเดิม/);
  assert.equal(f.t8, '=IF(RC7>0,RC11*480,"")');
});
