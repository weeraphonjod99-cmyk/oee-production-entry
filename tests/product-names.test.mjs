import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// The OEE tab of a machine: Product Name in column D, Part No. in column E (data from row 4).
function context(tabRows, capacity) {
  const sheet = {
    getLastRow: () => 3 + tabRows.length,
    getRange: (r, c, nr, nc) => ({ getDisplayValues: () => tabRows.slice(r - 4, r - 4 + nr).map((row) => row.slice(c - 1, c - 1 + nc)) }),
  };
  const ctx = vm.createContext({
    console, OEE_FIRST_DATA_ROW: 4,
    getOeeLayout: () => ({ productName: 4, partNo: 5 }),
    getWorkbook: () => ({}),
    findOeeMachineSheet: () => sheet,
    getPublicProductionCapacityData: () => capacity,
  });
  vm.runInContext(readFileSync(new URL("../google-sheet/ProductNames.gs", import.meta.url), "utf8"), ctx);
  vm.runInContext(readFileSync(new URL("../google-sheet/OeeSlotHistory.gs", import.meta.url), "utf8"), ctx);
  return ctx;
}
const row = (name, part) => ["", "2026-12-01", "白", name, part];

test("a Part No. sent as the product name takes the machine's own name for it", () => {
  const ctx = context([row("INNER", "TM-865A-2"), row("TM-865A-2", "TM-865A-2")], { machines: [] });
  const p = ctx.withProductName_({ machineName: "8# GTX-500T", partNo: "TM-865A-2", productName: "TM-865A-2", timeIntervals: [{ partNo: "TM-865A-2", productName: "" }] });
  assert.equal(p.productName, "INNER");
  assert.equal(p.timeIntervals[0].productName, "INNER");
});

test("a part new on this machine takes its name from Production Capacity, this machine first", () => {
  const ctx = context([], { machines: [
    { machineName: "CNC-C1", records: [{ machineName: "CNC-C1", partNo: "NVE96525", productName: "BRACKET C1" }] },
    { machineName: "8# GTX-500T", records: [{ machineName: "8# GTX-500T", partNo: "NVE96525", productName: "BRACKET" }] },
  ] });
  assert.equal(ctx.withProductName_({ machineName: "8# GTX-500T", partNo: "NVE-96525", productName: "" }).productName, "BRACKET");
  assert.equal(ctx.withProductName_({ machineName: "9# X", partNo: "NVE96525", productName: "NVE96525" }).productName, "BRACKET C1");
  // A real name typed by the user is kept; an unknown part keeps what was sent.
  assert.equal(ctx.withProductName_({ machineName: "8# GTX-500T", partNo: "NVE96525", productName: "MY NAME" }).productName, "MY NAME");
  assert.equal(ctx.withProductName_({ machineName: "8# GTX-500T", partNo: "ZZZ-1", productName: "ZZZ-1" }).productName, "ZZZ-1");
});
