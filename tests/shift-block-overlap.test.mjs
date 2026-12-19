import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

// Two jobs running at the same time on one machine: production (A) rows of different Part Nos. may share minutes.
function load(sentRows) {
  const headers = ["submissionId", "productionDate", "shift", "machineId", "machineName", "startTime", "endTime", "activityCode", "partNo"];
  const data = [headers, ...sentRows.map((r) => headers.map((h) => r[h] ?? ""))];
  const sheet = {
    getLastRow: () => data.length, getLastColumn: () => headers.length,
    getRange: (row, col, rows, cols) => ({ getDisplayValues: () => data.slice(row - 1, row - 1 + rows).map((r) => r.slice(col - 1, col - 1 + cols)) }),
  };
  const app = vm.createContext({
    SHIFT_BLOCK_SHEET: "x", SHIFT_BLOCK_HEADERS: headers, timeSheetSheet_: () => sheet,
    formatRecordDate: (d) => String(d), toOriginalShift: (s) => String(s),
  });
  vm.runInContext(readFileSync(new URL("../google-sheet/ShiftBlockOverlap.gs", import.meta.url), "utf8"), app);
  return app;
}
const log = { date: "2026-12-19", shift: "day", machineId: "m1", machineName: "2# MHS-80T", partNo: "BRU53716" };
const sentRow = (over) => ({ submissionId: "s1", productionDate: "2026-12-19", shift: "day", machineId: "m1", machineName: "2# MHS-80T", startTime: "13:00", endTime: "15:00", activityCode: "A", partNo: "BRU53715", ...over });

test("another Part No. may run in the same minutes as a sent production row", () => {
  const app = load([sentRow()]);
  assert.doesNotThrow(() => app.assertShiftBlockNoOverlap_(log, [{ start: "13:00", end: "15:00", code: "A", partNo: "BRU53716" }], null));
});

test("the same Part No. or a stop code may not overlap", () => {
  const app = load([sentRow()]);
  assert.throws(() => app.assertShiftBlockNoOverlap_(log, [{ start: "14:00", end: "15:00", code: "A", partNo: "bru-53715" }], null), /ซ้อน/);
  assert.throws(() => app.assertShiftBlockNoOverlap_(log, [{ start: "14:00", end: "15:00", code: "B", partNo: "BRU53716" }], null), /ซ้อน/);
  assert.throws(() => app.assertShiftBlockNoOverlap_(log, [{ start: "13:00", end: "14:30", code: "A", partNo: "X1" }, { start: "14:00", end: "15:00", code: "A", partNo: "X1" }], null), /ทับ/);
});
