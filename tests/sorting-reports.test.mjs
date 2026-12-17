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
  vm.runInContext(readFileSync("google-sheet/SortingReports.gs", "utf8") + "\n" + readFileSync("google-sheet/SortingOee.gs", "utf8"), context);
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

// Several named sheets, for the shift report (sorting_blocks + sorting_shift_reports).
function multiBackend() {
  const grids = {};
  const sheetOf = (grid) => ({
    getLastRow: () => grid.length, getLastColumn: () => grid[0]?.length || 0,
    getRange: (r, c, nr, nc) => ({
      getValues: () => grid.slice(r - 1, r - 1 + nr).map((row) => row.slice(c - 1, c - 1 + nc)),
      getDisplayValues: () => grid.slice(r - 1, r - 1 + nr).map((row) => row.slice(c - 1, c - 1 + nc).map(String)),
      setNumberFormat() { return this; },
      setValues: (v) => v.forEach((row, i) => { grid[r - 1 + i] = row.slice(); }),
    }),
    deleteRow: (r) => grid.splice(r - 1, 1),
    getDataRange: () => ({ getDisplayValues: () => grid.map((row) => row.map(String)) }),
  });
  const context = vm.createContext({
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ensureSheet: (name, headers) => { grids[name] ||= [headers.slice()]; return sheetOf(grids[name]); },
    getWorkbook: () => ({ getSheetByName: (name) => (grids[name] ? sheetOf(grids[name]) : null) }),
    formatRecordDate: (v) => String(v).slice(0, 10),
  });
  vm.runInContext(readFileSync("google-sheet/SortingReports.gs", "utf8") + "\n" + readFileSync("google-sheet/SortingOee.gs", "utf8"), context);
  return { context, grids };
}

test("sorting report slots match the press slots; older 2-hour labels fall in the slot holding their middle", () => {
  const { context } = multiBackend();
  assert.deepEqual(JSON.parse(JSON.stringify(context.sortingSlots_("night").map((x) => x.label))), ["20:00–22:00", "22:00–00:00", "01:00–03:00", "03:00–05:00", "05:30–08:00"]);
  assert.deepEqual(["12:00–14:00", "14:00–16:00", "16:00–18:00", "18:00–20:00", "13:00–15:00"].map((b) => context.sortingSlotOf_(b, "day")), [2, 3, 4, 4, 2]);
  assert.deepEqual(["00:00–02:00", "02:00–04:00", "06:00–08:00", "22:00–00:00"].map((b) => context.sortingSlotOf_(b, "night")), [2, 3, 4, 1]);
});

test("end of shift saves one report per date, shift and group with totals from the sent blocks", () => {
  const { context, grids } = multiBackend();
  assert.throws(() => context.saveSortingShiftReport_({ date: "2026-12-16", shift: "day", group: "Sorting 1", employeeName: "กนกวรรณ" }), /Nothing has been sent/);
  context.saveSortingBlock_(block());
  context.saveSortingBlock_(block({ submissionId: "srt-12345679", block: "10:00–12:00", rows: [{ partNo: "BRU53717", sortedQty: 300, ngQty: 0 }, { partNo: "X1", sortedQty: 100, ngQty: 5, ngReason: "บุบ" }] }));
  assert.throws(() => context.saveSortingShiftReport_({ date: "2026-12-16", shift: "day", group: "Sorting 1" }), /Sign in/);
  const r = context.saveSortingShiftReport_({ date: "2026-12-16", shift: "day", group: "Sorting 1", employeeId: "66054", employeeName: "สุวนันท์", note: "ok" });
  assert.equal(r.sortedQty, 900);
  assert.equal(r.ngQty, 17);
  assert.equal(r.goodQty, 883);
  assert.equal(r.blocksSent, 2);
  assert.equal(r.missingBlocks, "13:00–15:00, 15:00–17:00, 17:30–20:00");
  assert.equal(r.parts, "BRU53717 800, X1 100");
  context.saveSortingShiftReport_({ date: "2026-12-16", shift: "day", group: "Sorting 1", employeeId: "66054", employeeName: "สุวนันท์" });
  assert.equal(grids.sorting_shift_reports.length, 2, "saving again replaces the report");
  const back = context.getSortingShiftReport_({ date: "2026-12-16", shift: "day", group: "Sorting 1" });
  assert.equal(back.closedByName, "สุวนันท์");
  assert.equal(context.getSortingShiftReport_({ date: "2026-12-16", shift: "night", group: "Sorting 1" }), null);
});

test("a block's time can be edited; minutes follow it; note and kept photo ids are saved", () => {
  const { context } = backend();
  context.saveSortingBlock_(block({ block: "08:30–11:00", note: "ไลน์ 2 หยุด", keepPhotoIds: ["1AbCdEfGhIjKlMnOp", "bad id!"] }));
  const [row] = context.getSortingBlocks_({ date: "2026-12-16", shift: "day", group: "Sorting 1" });
  assert.equal(row.block, "08:30–11:00");
  assert.equal(row.minutes, 150);
  assert.equal(row.note, "ไลน์ 2 หยุด");
  assert.equal(row.photoIds, "1AbCdEfGhIjKlMnOp");
  context.saveSortingBlock_(block({ submissionId: "srt-87654321", block: "19:00–21:00" }));
  assert.equal(context.getSortingBlocks_({ date: "2026-12-16", shift: "day", group: "Sorting 1" })[1].minutes, 120); // over midnight-safe
  assert.throws(() => context.validateSortingBlock_(block({ block: "08:00–08:00" })), /differ/);
  assert.throws(() => context.validateSortingBlock_(block({ block: "25:00–26:00" })), /Invalid block/);
  assert.throws(() => context.validateSortingBlock_(block({ photos: [{ data: "data:image/png;base64,AAAA" }] })), /Invalid photo/);
  const seven = Array.from({ length: 7 }, (_, i) => "1AbCdEfGhIjKlMn" + i);
  assert.throws(() => context.validateSortingBlock_(block({ keepPhotoIds: seven })), /At most 6/);
});

test("each part row keeps its own time inside the block, and minutes follow it", () => {
  const { context } = backend();
  context.saveSortingBlock_(block({ block: "22:00–00:00", shift: "night", rows: [
    { start: "22:00", end: "23:15", partNo: "A", sortedQty: 10 }, { start: "23:15", end: "00:00", partNo: "B", sortedQty: 5 }] }));
  const rows = context.getSortingBlocks_({ date: "2026-12-16", shift: "night" });
  assert.deepEqual(rows.map((r) => [r.startTime, r.endTime, r.minutes, r.block]), [["22:00", "23:15", 75, "22:00–00:00"], ["23:15", "00:00", 45, "22:00–00:00"]]);
  assert.throws(() => context.saveSortingBlock_(block({ rows: [{ start: "09:00", end: "10:30", partNo: "A", sortedQty: 1 }] })), /inside the block/);
  assert.throws(() => context.saveSortingBlock_(block({ rows: [{ start: "09:30", end: "09:00", partNo: "A", sortedQty: 1 }] })), /inside the block/);
});

test("block photos are stored as data in their own spreadsheet and read back by id", () => {
  const { context, grid } = backend();
  const pgrid = [];
  const psheet = {
    getLastRow: () => pgrid.length, setName() {}, setFrozenRows() {},
    getRange: (r, c, nr, nc) => ({
      setValues(v) { v.forEach((row, i) => { pgrid[r - 1 + i] = pgrid[r - 1 + i] || []; row.forEach((x, j) => { pgrid[r - 1 + i][c - 1 + j] = x; }); }); return this; },
      setNumberFormat() { return this; }, setFontWeight() { return this; },
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (pgrid[r - 1 + i] || [])[c - 1 + j] ?? "")),
      getValue: () => (pgrid[r - 1] || [])[c - 1] ?? "",
    }),
  };
  const props = {};
  let n = 0;
  Object.assign(context, {
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    SpreadsheetApp: { create: () => ({ getId: () => "book1", getSheetByName: () => null, getSheets: () => [psheet] }), openById: () => ({ getSheetByName: () => psheet }) },
    Utilities: { getUuid: () => `${++n}a000000-0000-0000-0000-000000000000` },
  });
  const big = "data:image/jpeg;base64," + "A".repeat(100000);
  const saved = context.saveSortingBlock_(block({ photos: [{ data: big }, { data: "data:image/jpeg;base64,QUJD" }] }));
  assert.equal(saved.photoIds.length, 2);
  assert.ok(saved.photoIds.every((id) => /^sp-/.test(id)));
  assert.equal(grid[1][vm.runInContext("SORTING_HEADERS", context).indexOf("photoIds")], saved.photoIds.join("\n"));
  assert.equal(pgrid[1][9], 3); // 100,023 characters in 3 cells of ≤ 45,000
  const back = context.getSortingPhotos_({ ids: saved.photoIds.join(",") }).photos;
  assert.equal(back[saved.photoIds[0]], big);
  assert.equal(back[saved.photoIds[1]], "data:image/jpeg;base64,QUJD");
});

test("staff roster keeps every current employee with ID and photo, all sections", () => {
  const { context } = backend();
  const people = context.buildStaffRoster_([
    { id: "NCN101", thaiName: "นายเกียรติศักดิ์ แล่เพ็ชร", name: "Kiattisak", section: "Stamping Section", photoUrl: "https://x/a.jpg" },
    { id: "NCN543", thaiName: "นางสาว นิตยา", section: "Sorting Section", photoUrl: "javascript:alert(1)" },
    { id: "9", thaiName: "ลาออก", section: "Stamping Section" },
  ], [{ id: "9", archived: true }], []);
  assert.equal(people.map((p) => p.id).join(","), "NCN101,NCN543");
  assert.equal(people[0].photoUrl, "https://x/a.jpg");
  assert.equal(people[1].photoUrl, "");
  assert.equal(people[0].englishName, "Kiattisak");
});
