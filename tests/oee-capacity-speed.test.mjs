import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// Machine sheets take the ideal rate from the Production Capacity master (100% pcs/min), like the web.
const context = vm.createContext({ console });
for (const f of ["Code.gs", "PartSpellingCleanup.gs", "OeeCapacitySpeed.gs"]) vm.runInContext(readFileSync(`google-sheet/${f}`, "utf8"), context);
const index = context.capacityRateIndex_({ machines: [
  { machineName: "CNC-C2", records: [{ partNo: "TM-865A-2", step: "", productName: "OUTER", kpi100PerMinute: 2.5 }] },
  { machineName: "RV 2", records: [{ partNo: "2567475-AA", step: "2/4", kpi100PerMinute: 4 }, { partNo: "2567475-AA", step: "4/4", kpi100PerMinute: 6 }] },
  { machineName: "8#-GTX 500T", records: [{ partNo: "SB-1", step: "1/2", productName: "A", kpi100PerMinute: 20 }, { partNo: "SB-1", step: "1/2", productName: "B", kpi100PerMinute: 25 }] },
] });

test("part, step ordinal and machine spelling are matched like the web", () => {
  assert.equal(context.capacityRateFor_(index, "CNC-C2", { partNo: "tm865a2", step: "-", productName: "x" }), 2.5);
  assert.equal(context.capacityRateFor_(index, "RV2", { partNo: "2567475-AA", step: "2/4" }), 4);
  assert.equal(context.capacityRateFor_(index, "RV2", { partNo: "2567475-AA", step: "4" }), 6);
});

test("an ambiguous or missing part gives no rate, so the sheet keeps its own speed", () => {
  assert.equal(context.capacityRateFor_(index, "RV2", { partNo: "2567475-AA", step: "-" }), 0); // 2 steps, 2 rates
  assert.equal(context.capacityRateFor_(index, "8# GTX-500T", { partNo: "SB-1", step: "1/2", productName: "C" }), 0);
  assert.equal(context.capacityRateFor_(index, "8# GTX-500T", { partNo: "SB-1", step: "1/2", productName: "B" }), 25);
  assert.equal(context.capacityRateFor_(index, "CNC-C1", { partNo: "TM-865A-2", step: "-" }), 0); // other machine
});
