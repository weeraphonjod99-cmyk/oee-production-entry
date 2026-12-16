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
