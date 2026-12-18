import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function backend() {
  const context = vm.createContext({ console: { warn() {}, log() {} } });
  vm.runInContext(readFileSync(new URL("../google-sheet/Code.gs", import.meta.url), "utf8"), context);
  vm.runInContext(readFileSync(new URL("../google-sheet/OeeSlotHistory.gs", import.meta.url), "utf8"), context);
  return context;
}

// A small in-memory sheet: grid[row][col], 1-based.
function fakeSheet(rows) {
  const grid = rows.map(r => r.slice());
  const s = {
    hidden: [], formats: [], getName: () => "CNC-C1",
    getLastRow: () => grid.length,
    getLastColumn: () => Math.max(...grid.map(r => r.length)),
    getMaxColumns: () => s.getLastColumn(),
    getMaxRows: () => grid.length,
    insertColumnsAfter() {},
    setColumnWidths() {},
    hideColumns(c, n) { s.hidden.push([c, n]); },
    getRange(r, c, nr, nc) {
      const range = {
        getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (grid[r - 1 + i] || [])[c - 1 + j] ?? "")),
        getDisplayValues: () => range.getValues().map(row => row.map(v => String(v))),
        setValues(values) { values.forEach((row, i) => row.forEach((v, j) => { grid[r - 1 + i] ||= []; grid[r - 1 + i][c - 1 + j] = v; })); return range; },
        setNumberFormat(f) { s.formats.push([r, c, f]); return range; },
        setFontWeight: () => range, setWrap: () => range, setBackground: () => range, setVerticalAlignment: () => range,
      };
      return range;
    },
    grid,
  };
  return s;
}

const header = ["No.", "Date", "Shift", "Product", "Part No.", "Step", "M", "A", "B", "C", "D", "E", "F", "G", "H", "X", "V", "W", "X2", "Y", "Z", "AA", "AB", "AC", "AD", "Good", "NG"];

function setup(app, blocks) {
  const sheet = fakeSheet([["title"], ["sub"], header, [1, "2026-12-18", "白", "INNER", "P-1", "-"], [2, "2026-12-18", "夜", "INNER", "P-1", "-"]]);
  app.getWorkbook = () => ({});
  app.findOeeMachineSheet = () => sheet;
  app.getOeeLayout = () => ({ hasStep: true, date: 2, shift: 3, productName: 4, partNo: 5, step: 6, normalSlot: 7, downtimeStart: 8, normalMinutes: 17 });
  app.formatRecordDate = v => String(v || "");
  app.formatLegacyDate = v => String(v || "");
  const H = vm.runInContext("SHIFT_BLOCK_HEADERS", app);
  const blockSheet = fakeSheet([H, ...blocks.map(b => H.map(h => b[h] ?? ""))]);
  app.timeSheetSheet_ = () => blockSheet;
  return sheet;
}

const block = (o) => ({ productionDate: "2026-12-18", shift: "day", machineId: "m1", machineName: "CNC-C1", partNo: "P-1", step: "-", ...o });

test("slot history writes each report slot's times on the shift row and hides the minute formulas once", () => {
  const app = backend();
  const sheet = setup(app, [
    block({ submissionId: "s1", block: "08:00-10:00", startTime: "08:00", endTime: "10:00", activityCode: "A", activityLabel: "ผลิตงาน", minutes: 120, goodQty: 300, ngQty: 2 }),
    block({ submissionId: "s2", block: "13:00-15:00", startTime: "13:50", endTime: "15:00", activityCode: "A", minutes: 70, goodQty: 0, ngQty: 0 }),
    block({ submissionId: "s2", block: "13:00-15:00", startTime: "13:30", endTime: "13:50", activityCode: "D", activityLabel: "ซ่อมเครื่อง", minutes: 20 }),
    block({ submissionId: "s3", block: "17:30-20:00", startTime: "17:30", endTime: "20:00", activityCode: "X", minutes: 150 }),
    block({ submissionId: "other", partNo: "P-2", block: "10:00-12:00", startTime: "10:00", endTime: "12:00", activityCode: "A", minutes: 120 }),
    block({ submissionId: "night", shift: "night", block: "10:00-12:00", startTime: "10:00", endTime: "12:00", activityCode: "A", minutes: 120 }),
  ]);
  const log = { date: "2026-12-18", shift: "day", machineName: "CNC-C1", machineId: "m1", partNo: "P-1", step: "-" };
  assert.equal(app.refreshOeeSlotHistory_(log), true);
  const first = header.length + 1;
  assert.match(sheet.grid[2][first - 1], /^ประวัติช่วง 1 \/ Slot history 1\n08:00–10:00 · 20:00–22:00/);
  const row = sheet.grid[3].slice(first - 1, first + 4);
  assert.equal(row[0], "08:00–10:00 A ผลิตงาน 120 นาที/min · ดี/Good 300 · NG 2");
  assert.equal(row[1], "", "another Part No. stays out");
  assert.equal(row[2], "13:30–13:50 D ซ่อมเครื่อง 20 นาที/min\n13:50–15:00 A ผลิตงาน 70 นาที/min · ดี/Good 0 · NG 0");
  assert.equal(row[4], "17:30–20:00 X หยุดตามแผน 150 นาที/min");
  assert.deepEqual(sheet.hidden, [[17, 9]]);
  // A second run finds the columns by header and does not hide again.
  assert.equal(app.refreshOeeSlotHistory_(log), true);
  assert.deepEqual(sheet.hidden, [[17, 9]]);
  assert.equal(sheet.getLastColumn(), first + 4);
});

test("night blocks after midnight land in their slots; a failure never throws", () => {
  const app = backend();
  const sheet = setup(app, [
    block({ submissionId: "n", shift: "night", block: "22:00-00:00", startTime: "22:00", endTime: "00:00", activityCode: "A", minutes: 120, goodQty: 5 }),
    block({ submissionId: "n", shift: "night", block: "", startTime: "05:30", endTime: "08:00", activityCode: "H", minutes: 150 }),
  ]);
  assert.equal(app.refreshOeeSlotHistory_({ date: "2026-12-18", shift: "night", machineName: "CNC-C1", partNo: "P-1", step: "-" }), true);
  const first = header.length + 1;
  const row = sheet.grid[4].slice(first - 1, first + 4);
  assert.match(row[1], /^22:00–00:00 A/);
  assert.match(row[4], /^05:30–08:00 H/);
  assert.equal(row[0], "");
  app.findOeeMachineSheet = () => { throw new Error("boom"); };
  assert.equal(app.refreshOeeSlotHistory_({ date: "2026-12-18", shift: "day", machineName: "x", partNo: "P-1" }), false);
});

test("backfill previews by default and writes only with apply=1", () => {
  const app = backend();
  const sheet = setup(app, [block({ submissionId: "s1", block: "08:00-10:00", startTime: "08:00", endTime: "10:00", activityCode: "A", minutes: 120 })]);
  const preview = app.backfillOeeSlotHistoryAction_({ date: "2026-12-18" });
  assert.equal(preview.rows, 1);
  assert.equal(preview.written, 0);
  assert.equal(sheet.getLastColumn(), header.length);
  const applied = app.backfillOeeSlotHistoryAction_({ date: "2026-12-18", apply: "1" });
  assert.equal(applied.written, 1);
  assert.equal(sheet.grid[3][header.length], "08:00–10:00 A ผลิตงาน 120 นาที/min · ดี/Good 0 · NG 0");
});

test("tabs=1 adds the columns to every machine tab, history or not", () => {
  const app = backend();
  const sheet = setup(app, []);
  const other = { getName: () => "submit_history" };
  sheet.getName = () => "CNC-C1";
  app.getWorkbook = () => ({ getSheets: () => [sheet, other] });
  app.isOeeDataSheet = () => true;
  const preview = app.backfillOeeSlotHistoryAction_({ date: "2026-12-18", tabs: "1" });
  assert.deepEqual([preview.tabs.total, preview.tabs.missing, preview.tabs.added], [1, 1, 0]);
  assert.equal(sheet.getLastColumn(), header.length);
  const applied = app.backfillOeeSlotHistoryAction_({ date: "2026-12-18", tabs: "1", apply: "1" });
  assert.equal(applied.tabs.added, 1);
  assert.deepEqual(sheet.hidden, [[17, 9]]);
  assert.equal(app.backfillOeeSlotHistoryAction_({ date: "2026-12-18", tabs: "1" }).tabs.missing, 0);
});

test("a time row typed with another spelling still finds the OEE row", () => {
  const app = backend();
  for (const f of ["TimeSheetCorrections.gs", "PartSpellingCleanup.gs"]) vm.runInContext(readFileSync(new URL(`../google-sheet/${f}`, import.meta.url), "utf8"), app);
  const sheet = setup(app, [block({ submissionId: "s1", partNo: "p1", block: "08:00-10:00", startTime: "08:00", endTime: "10:00", activityCode: "A", minutes: 120 })]);
  const result = app.backfillOeeSlotHistoryAction_({ date: "2026-12-18", apply: "1" });
  assert.equal(result.written, 1);
  assert.match(sheet.grid[3][header.length], /^08:00–10:00 A/);
});

test("an OEE row renamed in the sheet gets the history of every spelling, an ambiguous one gets none", () => {
  const app = backend();
  const sheet = setup(app, [
    block({ submissionId: "a", partNo: "BRU30888", step: "2/3", block: "08:00-10:00", startTime: "08:00", endTime: "10:00", activityCode: "A", minutes: 120 }),
    block({ submissionId: "b", partNo: "BRU30888(3-4-5)", step: "-", block: "10:00-12:00", startTime: "10:00", endTime: "12:00", activityCode: "A", minutes: 120 }),
  ]);
  sheet.grid[3][4] = "NMS/BRU30888"; sheet.grid[3][5] = "2/5";
  const log = { date: "2026-12-18", shift: "day", machineName: "CNC-C1", partNo: "BRU30888", step: "2/3" };
  assert.equal(app.refreshOeeSlotHistory_(log), true);
  const row = sheet.grid[3].slice(header.length, header.length + 5);
  assert.match(row[0], /^08:00–10:00 A/);
  assert.match(row[1], /^10:00–12:00 A/);
  // Two rows of that part on the shift with neither step typed: no guess.
  sheet.grid.push([3, "2026-12-18", "白", "", "NMS/BRU30888", "3/5"]);
  sheet.grid[3].length = header.length;
  assert.equal(app.refreshOeeSlotHistory_({ ...log, step: "1/5" }), false);
});
