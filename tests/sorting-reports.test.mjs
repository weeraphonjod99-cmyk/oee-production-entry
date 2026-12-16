import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// Loads SortingReports.gs with an in-memory sheet.
function backend() {
  const grid = [];
  const sheet = {
    getLastRow: () => grid.length, getLastColumn: () => grid[0]?.length || 0,
    getRange: (r, c, nr, nc) => ({
      getValues: () => grid.slice(r - 1, r - 1 + nr).map((row) => row.slice(c - 1, c - 1 + nc)),
      getDisplayValues: () => grid.slice(r - 1, r - 1 + nr).map((row) => row.slice(c - 1, c - 1 + nc).map(String)),
      setNumberFormat() { return this; },
      setValues: (v) => v.forEach((row, i) => { grid[r - 1 + i] = row.slice(); }),
    }),
    deleteRow: (r) => grid.splice(r - 1, 1),
    getDataRange: () => ({ getDisplayValues: () => grid.map((row) => row.map(String)) }),
  };
  const context = vm.createContext({
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ensureSheet: (name, headers) => { if (!grid.length) grid.push(headers.slice()); return sheet; },
    getWorkbook: () => ({ getSheetByName: () => (grid.length ? sheet : null) }),
    formatRecordDate: (v) => String(v).slice(0, 10),
  });
  vm.runInContext(readFileSync("google-sheet/SortingReports.gs", "utf8"), context);
  return { context, grid };
}
const block = (o = {}) => ({ submissionId: "srt-12345678", date: "2026-12-16", shift: "day", group: "Sorting 1", block: "08:00–10:00", employeeId: "68004", employeeName: "กนกวรรณ", rows: [{ partNo: "BRU53717", sortedQty: 500, ngQty: 12, ngReason: "รอย", workers: 4 }], ...o });

test("saves a block, works out good = sorted − NG, and reads it back by date, shift and group", () => {
  const { context, grid } = backend();
  const saved = context.saveSortingBlock_(block());
  assert.equal(saved.rows, 1);
  assert.equal(grid.length, 2);
  const rows = context.getSortingBlocks_({ date: "2026-12-16", shift: "day", group: "sorting 1" });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].goodQty, 488);
  assert.equal(rows[0].ngQty, 12);
  assert.equal(rows[0].startTime, "08:00");
  assert.equal(context.getSortingBlocks_({ date: "2026-12-16", shift: "night" }).length, 0);
});

test("re-sending the same block replaces its rows", () => {
  const { context, grid } = backend();
  context.saveSortingBlock_(block());
  context.saveSortingBlock_(block({ rows: [{ partNo: "A", sortedQty: 10, ngQty: 1 }, { partNo: "B", sortedQty: 20, goodQty: 20 }] }));
  assert.equal(grid.length, 3);
  assert.deepEqual(grid.slice(1).map((r) => r[7]), ["A", "B"]);
});

test("refuses a report without a signed-in name or with impossible quantities", () => {
  const { context } = backend();
  assert.throws(() => context.saveSortingBlock_(block({ employeeName: "" })), /Sign in/);
  assert.throws(() => context.saveSortingBlock_(block({ rows: [{ partNo: "A", sortedQty: 5, goodQty: 5, ngQty: 2 }] })), /more than sorted/);
  assert.throws(() => context.saveSortingBlock_(block({ rows: [{ partNo: "", sortedQty: 5 }] })), /Part No/);
});

test("roster keeps Sorting Section staff who have not resigned, leaders first in each group", () => {
  const { context } = backend();
  const people = context.buildSortingRoster_([
    { id: "1", thaiName: "ข", name: "B", section: "Sorting Section", sortingGroup: "Sorting 1", position: "Operator" },
    { id: "2", thaiName: "ก", section: "Sorting Section", sortingGroup: "Sorting 1", position: "Leader" },
    { id: "3", thaiName: "ค", section: "Sorting Section", sortingGroup: "Sorting 2", position: "Operator" },
    { id: "4", thaiName: "ง", section: "Stamping Section", position: "Operator" },
    { id: "5", thaiName: "จ", section: "Sorting Section", sortingGroup: "Sorting 2", position: "Operator" },
  ], [{ id: "5", archived: true, employmentStatus: "resigned" }], ["3"]);
  assert.equal(people.map((p) => p.id).join(","), "2,1");
  assert.equal(people[1].englishName, "B");
});
