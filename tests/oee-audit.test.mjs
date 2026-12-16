import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// ?action=auditOeeCalc only reads the machine sheets and reports rows whose OEE is off.
const context = vm.createContext({ console });
vm.runInContext(readFileSync("google-sheet/Code.gs", "utf8") + "\n" + readFileSync("google-sheet/OeeAudit.gs", "utf8"), context);

test("a correct row passes; a broken formula, a wrong OEE value and a missing speed are reported", () => {
  const layout = { hasStep: true, date: 2, shift: 3, productName: 4, partNo: 5, step: 6, normalSlot: 7, downtimeStart: 8, normalMinutes: 16,
    goodQty: 25, ngQty: 26, testQty: 27, totalQty: 28, theoreticalImpulse: 29, cavityQty: 30, theoreticalEffectiveTime: 31,
    totalProductionTime: 32, equipmentUtilizationRate: 33, passRate: 34, timeUtilizationRate: 35, oeeRate: 36 };
  const width = 36, first = vm.runInContext("OEE_FIRST_DATA_ROW", context);
  const mk = (i, o) => {
    const v = Array(width).fill(""), f = Array(width - 15).fill("");
    const row = first + i;
    Object.assign(v, { 1: "2026-12-15", 2: "白", 3: "OUTER", 4: "TM-860A-1", 5: "-", 6: 400, 8: 30 });
    v[24] = 3800; v[25] = 50; v[28] = 10; v[29] = 1;
    const A = 400 / 430, P = 3850 / 10 / 400, Q = 3800 / 3850;
    v[34] = A; v[32] = P; v[33] = Q; v[35] = A * P * Q;
    context.buildOeeMinuteOutputFormulas(row, layout).forEach((x, k) => { f[k] = x; });
    f[12] = context.buildTotalQuantityFormula(row, layout);
    context.buildOeeComputedFormulas(row, layout).forEach((x, k) => { f[15 + k] = x; });
    o(v, f); return { v, f };
  };
  const rows = [mk(0, () => {}), mk(1, (v, f) => { f[20] = "=Z1"; }), mk(2, (v) => { v[35] = 0.5; }), mk(3, (v) => { v[28] = 0; v[32] = 0; v[35] = 0; })];
  const sheet = { getName: () => "8#", getLastRow: () => first + rows.length - 1,
    getRange: (r, c, n, w) => ({ getValues: () => rows.map((x) => x.v.slice(c - 1, c - 1 + w)), getFormulas: () => rows.map((x) => x.f.slice(c - 16, c - 16 + w)) }) };
  context.getWorkbook = () => ({ getSheets: () => [sheet] });
  context.getMachineMap = () => ({ [context.normalizeSheetName("8#")]: { id: "m8", name: "8#" } });
  context.getOeeLayout = () => layout; layout.oeeRate = 3;
  const res = context.auditOeeCalculations_({});
  const s = res.sheets[0];
  assert.equal(s.rows, 4);
  assert.equal(s.formulaRows, 1);
  assert.equal(s.samples.formula[0].row, first + 1);
  assert.equal(s.noSpeed, 1);
  assert.ok(s.samples.value.some((x) => x.row === first + 2));
  assert.ok(!s.samples.value.some((x) => x.row === first));
});
