import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// OEE = A × P × Q (JRTL-PRD-PRO-OEE-001) in the KPI sheets built by Code.gs.
const context = vm.createContext({ console });
vm.runInContext(readFileSync("google-sheet/Code.gs", "utf8"), context);

// Worked example of the procedure: PPT 500 min, downtime 200, run 300, ICT 0.05 min/pc (20 pcs/min),
// total 5,400, good 5,300 → A 60%, P 90%, Q 98.15%, OEE 53.00%.
const example = { date: "2026-12-01", shift: "白", machineName: "M1", partNo: "P1", workMinutes: 500, normalMinutes: 300,
  equipmentRepairMinutes: 200, machineSpeed: 20, cavityQty: 1, goodQty: 5300, ngQty: 100, testQty: 0 };

test("one record matches the procedure's worked example (A was counted twice before)", () => {
  const row = context.normalizeKpiLog(example, {});
  assert.ok(Math.abs(row.availability - 0.6) < 1e-9);
  assert.ok(Math.abs(row.performance - 0.9) < 1e-9);
  assert.ok(Math.abs(row.quality - 5300 / 5400) < 1e-9);
  assert.equal(row.oee.toFixed(4), "0.5300");
});

test("mixed Part No. periods weight P by each part's ideal time, not by an average of %", () => {
  const a = context.normalizeKpiLog(example, {});
  // Second part: 100 min PPT, all run, speed 10 pcs/min, 800 made (P 80%), no NG.
  const b = context.normalizeKpiLog({ ...example, partNo: "P2", workMinutes: 100, normalMinutes: 100, equipmentRepairMinutes: 0, machineSpeed: 10, goodQty: 800, ngQty: 0 }, {});
  const m = context.aggregateKpiRows([a, b]);
  const idealMin = 5400 / 20 + 800 / 10; // 350
  assert.ok(Math.abs(m.availability - 400 / 600) < 1e-9);
  assert.ok(Math.abs(m.performance - idealMin / 400) < 1e-9);
  // Cross-check of the procedure: OEE = Σ(ICT × Good) ÷ ΣPPT
  const crossCheck = (5300 / 20 + 800 / 10) / 600;
  assert.ok(Math.abs(m.oee - crossCheck) < 1e-9, `${m.oee} vs ${crossCheck}`);
});

test("planned stop (X) is outside planned time: not in the target, PPT or availability", () => {
  // 10.5 h shift = 630 min: 400 run, 60 inspection, 50 repair, 120 planned stop → PPT 510 min.
  const row = context.normalizeKpiLog({ ...example, workMinutes: 630, normalMinutes: 400, inspectionMinutes: 60,
    equipmentRepairMinutes: 50, plannedStopMinutes: 120, goodQty: 7000, ngQty: 0 }, {});
  assert.equal(row.plannedMinutes, 510);
  assert.equal(row.targetQty, 20 * 510);
  assert.ok(Math.abs(row.availability - 400 / 510) < 1e-9);
  assert.equal(row.downtimeMinutes, 110);
  assert.ok(Math.abs(row.oee - (7000 / 20) / 510) < 1e-9);
  const m = context.aggregateKpiRows([row]);
  assert.ok(Math.abs(m.availability - 400 / 510) < 1e-9);
  assert.ok(Math.abs(m.oee - row.oee) < 1e-9);
});

test("machine sheet formulas: total time excludes planned stop, OEE = P × Q × A", () => {
  const fake = { date: 8, shift: 9, normalMinutes: 21, theoreticalEffectiveTime: 36, totalProductionTime: 37, equipmentUtilizationRate: 38, passRate: 39, timeUtilizationRate: 40, oeeRate: 41, totalQty: 33, theoreticalImpulse: 34, cavityQty: 35, goodQty: 30, ngQty: 31 };
  const total = context.buildTotalProductionTimeFormula(4, fake);
  assert.ok(!/\+MAX\(AC4/.test(total), total); // planned stop AC is not added
  // capped at 630 per date + shift (X already left out), rows scaled together by the shift's entered total
  assert.ok(total.includes("*MIN(1,630/(SUMIFS("), total);
  assert.ok(!total.includes("SUMIFS($AC$4:$AC"), total); // planned stop does not shrink the cap
  assert.ok(total.includes("SUMIFS($U$4:$U,$H$4:$H,H4,$I$4:$I,I4)"), total);
  assert.equal(context.buildTimeUtilizationRateFormula(4, fake), "=IFERROR(MIN(1,MAX(U4,0)/AK4),0)"); // A ≤ 100%
  assert.ok(total.includes("AB4"), total);
  assert.equal(context.buildOeeRateFormula(4, fake), "=IFERROR(AL4*AM4*AN4,0)");
});

test("one machine-shift never plans more than 630 min (planned stop excluded); records are scaled together", () => {
  const base = { ...example, equipmentRepairMinutes: 0, ngQty: 0 };
  const logs = context.dedupeKpiLogs([
    { ...base, partNo: "P1", workMinutes: 400, normalMinutes: 300, inspectionMinutes: 100, goodQty: 5000 },
    { ...base, partNo: "P2", workMinutes: 360, normalMinutes: 300, plannedStopMinutes: 60, goodQty: 5000 },
  ], {});
  // Recorded without X: 400 + 300 = 700 > 630 → scaled by 630 / 700 (X = 60 does not lower the cap).
  const planned = logs.reduce((sum, log) => sum + log.plannedMinutes, 0);
  assert.ok(Math.abs(planned - 630) < 1e-9, String(planned));
  assert.ok(Math.abs(logs.reduce((s, l) => s + l.targetQty, 0) - 20 * 630) < 1e-6);
  // The user's example: 630 entered besides X = 90 → planned 630, not 540.
  const ex = context.dedupeKpiLogs([{ ...base, workMinutes: 720, normalMinutes: 445, inspectionMinutes: 90, plannedStopMinutes: 90, goodQty: 5000 }], {});
  assert.equal(ex[0].plannedMinutes, 630);
  // A shift within the plan is left as recorded.
  const ok = context.dedupeKpiLogs([{ ...base, workMinutes: 500, normalMinutes: 500, goodQty: 5000 }], {});
  assert.equal(ok[0].plannedMinutes, 500);
});
