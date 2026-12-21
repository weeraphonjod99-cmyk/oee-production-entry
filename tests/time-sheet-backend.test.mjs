import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function backend() {
  const context = vm.createContext({
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { getUuid: () => "generated" },
  });
  vm.runInContext(readFileSync(new URL("../google-sheet/Code.gs", import.meta.url), "utf8"), context);
  vm.runInContext(readFileSync(new URL("../google-sheet/ProductNames.gs", import.meta.url), "utf8"), context);
  vm.runInContext(readFileSync(new URL("../google-sheet/OeeSlotHistory.gs", import.meta.url), "utf8"), context);
  vm.runInContext(readFileSync(new URL("../google-sheet/ShiftBlockOverlap.gs", import.meta.url), "utf8"), context);
  return context;
}

test("time rows validate codes and clock values", () => {
  const app = backend();
  assert.equal(app.validateTimeIntervals([{ start: "23:00", end: "01:30", code: "D", minutes: 150 }]).length, 1);
  assert.throws(() => app.validateTimeIntervals([{ start: "23:00", end: "01:30", code: "Z", minutes: 150 }]));
  assert.throws(() => app.validateTimeIntervals([{ start: "25:00", end: "01:30", code: "D", minutes: 150 }]));
});

test("another submission adds quantities and minutes, retaining each time sheet row", () => {
  const app = backend();
  const calls = { writes: [], history: [], intervals: [] };
  const existing = {
    id: "old", createdAt: "original", goodQty: 10, ngQty: 1, testQty: 0,
    workMinutes: 90, normalMinutes: 80, equipmentRepairMinutes: 10,
    buttonDetails: "previous interval", note: "first note",
  };
  app.formatRecordDate = value => value;
  app.formatRecordTime = value => value;
  app.formatRecordDateTime = value => value;
  app.todayBangkok = () => "2026-12-12";
  app.timeBangkok = () => "10:00";
  app.dateTimeBangkok = () => "2026-12-12 10:00";
  app.getShiftStartAt = () => "start";
  app.getShiftEndAt = () => "end";
  app.normalizeProductionLogMinuteFields = value => value;
  app.ensureSheet = () => ({});
  app.findDuplicateOeeLogRow_ = () => ({ row: 2, log: existing });
  app.timeIntervalSubmissionExists = () => false;
  app.writeSerializedLogRow = (_sheet, _row, log) => calls.writes.push({ ...log });
  app.updateFormattedOeeRow = () => ({ sheetName: "machine", row: 4 });
  app.appendSubmitHistory = (log) => calls.history.push({ ...log });
  app.updateProductionOrderProgressFromLog = () => null;
  app.appendTimeIntervals = (id, log, rows) => calls.intervals.push({ id, log, rows });
  calls.shots = [];
  app.recordToolingShots_ = (id, log) => calls.shots.push({ id, good: log.goodQty, ng: log.ngQty, test: log.testQty });
  app.canonicalizeSubmissionParts_ = (payload) => { calls.canonical = (calls.canonical || 0) + 1; return payload; };
  const payload = {
    id: "new-submission", date: "2026-12-12", shift: "day", machineName: "CNC-C1", partNo: "P1", step: "-",
    goodQty: 5, ngQty: 2, testQty: 1, workMinutes: 20, normalMinutes: 10, equipmentRepairMinutes: 10,
    minutesPerSlot: 5, buttonDetails: "new interval", note: "second note",
    timeIntervals: [{ start: "10:00", end: "10:10", code: "D", minutes: 10 }],
  };
  const result = app.appendLog(payload);
  // Die shots count only what this submission produced, not the accumulated shift total.
  assert.deepEqual(calls.shots, [{ id: "new-submission", good: 5, ng: 2, test: 1 }]);
  assert.equal(calls.canonical, 1, "submissions use the machine's usual Part No. spelling");
  assert.equal(result.goodQty, 15);
  assert.equal(result.ngQty, 3);
  assert.equal(result.workMinutes, 110);
  assert.equal(result.normalMinutes, 90);
  assert.equal(result.equipmentRepairMinutes, 20);
  assert.match(result.buttonDetails, /previous interval\n---\nnew interval/);
  assert.equal(calls.writes.length, 1);
  assert.equal(calls.history[0].workMinutes, 20);
  assert.equal(calls.history[0].id, "new-submission");
  assert.equal(calls.intervals[0].id, "new-submission");
  assert.equal(calls.intervals[0].rows[0].code, "D");

  app.timeIntervalSubmissionExists = () => true;
  app.appendLog(payload);
  assert.equal(calls.writes.length, 1, "retry with the same submission ID must not add again");
});

test("duplicate lookup reads only the key columns and returns the first matching row", () => {
  const app = backend();
  const headers = ["id", "x", "date", "shift", "machineName", "y", "partNo", "step", "goodQty"];
  const data = [headers,
    ["a", "", "2026-12-11", "白", "CNC-C1", "", "P1", "-", 1],
    ["b", "", "2026-12-12", "白", "CNC-C2", "", "P1", "-", 2],
    ["c", "", "2026-12-12", "白", "cnc-c1 ", "", "p1", "-", 3],
    ["d", "", "2026-12-12", "白", "CNC-C1", "", "P1", "-", 4],
  ];
  const reads = [];
  const sheet = { getLastRow: () => data.length, getLastColumn: () => headers.length,
    getRange: (r, c, nr, nc) => ({ getValues: () => { reads.push([r, c, nr, nc]); return data.slice(r - 1, r - 1 + nr).map((row) => row.slice(c - 1, c - 1 + nc)); } }) };
  const key = app.buildDuplicateOeeLogKey({ date: "2026-12-12", shift: "day", machineName: "CNC-C1", partNo: "P1", step: "-" });
  const match = app.findDuplicateOeeLogRow_(sheet, key);
  assert.equal(match.row, 4);
  assert.equal(match.log.id, "c");
  assert.deepEqual(reads[1], [2, 3, 4, 6], "scan reads only date..step columns");
  assert.equal(app.findDuplicateOeeLogRow_(sheet, app.buildDuplicateOeeLogKey({ date: "2026-12-13", shift: "day", machineName: "CNC-C1", partNo: "P1" })), null);
});

test("a machine sheet without Step updates its existing row", () => {
  const app = backend();
  const written = [];
  const sheet = {
    getLastRow: () => 4,
    getRange: () => ({ getValues: () => [[1, "2026-12-11", "夜", "TEST ONLY", "TEST-PART"]] }),
    getName: () => "1# OCP-80T",
  };
  app.getWorkbook = () => ({});
  app.findOeeMachineSheet = () => sheet;
  app.getOeeLayout = () => ({ hasStep: false, date: 2, shift: 3, partNo: 5 });
  app.buildDuplicateOeeLogKey = log => String(log.step || "-");
  app.writeOeeInputRow = (_sheet, _layout, row) => written.push(row);
  app.appendFormattedOeeRow = () => { throw new Error("must update, not append"); };
  const result = app.updateFormattedOeeRow({ machineName: "1# OCP-80T", partNo: "TEST-PART", step: "TEST" });
  assert.equal(result.row, 4);
  assert.deepEqual(written, [4]);
});

test("time sheet status returns the selected machine and shift with interval job details", () => {
  const app = backend();
  const headers = Array.from(vm.runInContext("TIME_INTERVAL_HEADERS", app));
  const make = values => headers.map(header => values[header] ?? "");
  const rows = [headers,
    make({ submissionId: "one", productionDate: "2026-12-12", shift: "day", machineId: "M1", machineName: "Machine 1", productName: "Part A", partNo: "A1", startTime: "08:00", endTime: "08:05", activityCode: "A", minutes: 5, machineSpeed: 110, goodQty: 4 }),
    make({ submissionId: "two", productionDate: "2026-12-12", shift: "night", machineId: "M1", machineName: "Machine 1", productName: "Part B", partNo: "B1", startTime: "20:00", endTime: "20:05", activityCode: "A", minutes: 5, machineSpeed: 90, goodQty: 2 }),
    make({ submissionId: "three", productionDate: "2026-12-12", shift: "day", machineId: "M2", machineName: "Machine 2", productName: "Part C", startTime: "08:00", endTime: "08:05", activityCode: "A", minutes: 5 }),
  ];
  app.ensureSheet = () => ({ getLastRow: () => rows.length, getRange: (row, column, height) => ({ getDisplayValues: () => rows.slice(row - 1, row - 1 + height).map(item => item.slice(column - 1)) }) });
  const result = app.getTimeSheetStatus({ machineId: "M1", machineName: "Machine 1", date: "2026-12-12", shift: "day" });
  assert.equal(result.length, 1);
  assert.equal(result[0].productName, "Part A");
  assert.equal(result[0].machineSpeed, 110);
  assert.equal(result[0].goodQty, 4);
});

test("shift report deletion matcher stays scoped to the exact date, shift, and machine", () => {
  const app = backend();
  const target = { machineId: "M1", machineName: "Machine 1", date: "2026-12-12", shift: "day" };
  const base = { date: "2026-12-12", shift: "白", machineId: "M1", machineName: "Machine 1" };
  assert.equal(app.matchesMachineShiftReport_(base, target), true);
  assert.equal(app.matchesMachineShiftReport_({ ...base, shift: "夜" }, target), false);
  assert.equal(app.matchesMachineShiftReport_({ ...base, date: "2026-12-11" }, target), false);
  assert.equal(app.matchesMachineShiftReport_({ ...base, machineId: "M2" }, target), false,
    "a same-named row with a different machine ID must not be cleared");
  assert.equal(app.matchesMachineShiftReport_({ ...base, machineId: "" }, target), true,
    "legacy rows without machine ID can use the exact machine name");
});

test("time interval rows retain each interval's model and speed", () => {
  const app = backend();
  let saved;
  const formats = [];
  const sheet = { getLastRow: () => 1, getRange: (row, col, rows, cols) => ({ setNumberFormat: f => formats.push([col, cols, f]), setValues: values => { saved = values; } }) };
  app.ensureSheet = () => sheet;
  const log = { date: "2026-12-12", shift: "day", machineId: "M1", machineName: "Machine 1", productName: "Part A", partNo: "A1", entryUser: "Operator", machineSpeed: 110, goodQty: 7 };
  app.appendTimeIntervals("submission", log, [
    { start: "08:00", end: "08:05", code: "A", minutes: 5, productName: "Part A", partNo: "A1", machineSpeed: 110 },
    { start: "08:05", end: "08:10", code: "B", minutes: 5, productName: "Part B", partNo: "B1", machineSpeed: 90 },
  ]);
  const headers = Array.from(vm.runInContext("TIME_INTERVAL_HEADERS", app));
  const speed = headers.indexOf("machineSpeed");
  const product = headers.indexOf("productName");
  const good = headers.indexOf("goodQty");
  assert.equal(saved[0][good], 7);
  assert.equal(saved[1][good], "");
  assert.equal(saved[1][product], "Part B");
  assert.equal(saved[1][speed], 90);
  // Dates and clock times are written as text, so Sheets cannot turn them into Date cells.
  assert.deepEqual(formats[0], [1, headers.length, "@"]);
  assert.ok(formats.some(([col, , f]) => col === speed + 1 && f === "0.##"), "speed stays a number");
});

test("repair rewrites Date cells in the time record file as the old tab's text", () => {
  const app = backend();
  const headers = ["submissionId", "productionDate", "startTime", "goodQty"];
  let written, zone;
  const range = (values) => ({ getDisplayValues: () => values, getValues: () => values, setNumberFormat: () => {}, setValues: (v) => { written = v; } });
  const moved = vm.runInContext("new Date(Date.UTC(2026, 11, 12))", app);
  const later = vm.runInContext("new Date(Date.UTC(2026, 11, 14))", app);
  const sheet = {
    getLastRow: () => 3, getLastColumn: () => 4,
    getRange: (row, col, rows) => row === 1 ? range([headers]) : rows ? range([["s1", moved, moved, 12], ["s2", later, later, 5]]) : range([]),
  };
  const backup = { getLastRow: () => 2, getDataRange: () => range([headers, ["s1", "2026-12-12", "08:00", "12"]]) };
  const book = { getSpreadsheetTimeZone: () => "Asia/Bangkok", setSpreadsheetTimeZone: (z) => { zone = z; }, getSheetByName: (n) => n === "time_sheet_entries" ? sheet : null };
  app.getWorkbook = () => ({ getSheetByName: (n) => n === "time_sheet_entries (ย้ายแล้ว / moved)" ? backup : null });
  vm.runInContext("Utilities = { formatDate: (d, z, f) => f + '|' + d.toISOString().slice(0, 10) }", app);
  const fixed = app.repairTimeSheetBookText_(book);
  assert.equal(fixed.time_sheet_entries, 2);
  assert.equal(written[0].join(","), "s1,2026-12-12,08:00,12", "moved rows take the old tab's text");
  assert.equal(written[1].join(","), "s2,yyyy-MM-dd|2026-12-14,HH:mm|2026-12-14,5", "rows added later are formatted per column");
  assert.equal(zone, "Asia/Bangkok");
});

test("shift activity returns every machine's rows for one shift from both sheets", () => {
  const app = backend();
  const sheet = (headers, rows) => ({
    getLastRow: () => rows.length + 1, getLastColumn: () => headers.length,
    getRange: (row) => ({ getDisplayValues: () => row === 1 ? [headers] : rows }),
  });
  const blocks = sheet(["submissionId", "productionDate", "shift", "machineName"], [["b1", "2026-12-14", "day", "M1"], ["b2", "2026-12-14", "night", "M2"]]);
  const intervals = sheet(["submissionId", "productionDate", "shift", "machineName"], [["i1", "2026-12-14", "day", "M3"], ["i2", "2026-12-13", "day", "M4"]]);
  app.timeSheetSheet_ = (name) => name === "บันทึกช่วงเวลา" ? blocks : intervals;
  const ans = app.getShiftActivity_({ date: "2026-12-14", shift: "day" });
  assert.equal(ans.blocks.map((r) => r.machineName).join(","), "M1");
  assert.equal(ans.intervals.map((r) => r.machineName).join(","), "M3");
  assert.throws(() => app.getShiftActivity_({ date: "", shift: "day" }));
});

test("a short machine name finds its longer tab instead of making a new one", () => {
  const app = backend();
  const tab = (name) => ({ getName: () => name });
  const sheets = ["SW4 NMS/CU BOX", "SW5 CU COVER", "SW6 Door NLC", "SW6 NLC", "SW7 LC/NLC BOX", "SW1 spot"].map(tab);
  const book = { getSheetByName: (n) => sheets.find((s) => s.getName() === n) || null, getSheets: () => sheets };
  app.findMachineById = () => null;
  assert.equal(app.findOeeMachineSheet(book, "SW5 CU", "").getName(), "SW5 CU COVER");
  assert.equal(app.findOeeMachineSheet(book, "SW4 NMS", "").getName(), "SW4 NMS/CU BOX");
  assert.equal(app.findOeeMachineSheet(book, "SW6 NLC", "").getName(), "SW6 Door NLC"); // its own tab, not the mistaken "SW6 NLC" tab
  assert.equal(app.findOeeMachineSheet(book, "", "sw6-nlc").getName(), "SW6 Door NLC");
  assert.equal(app.findOeeMachineSheet(book, "SW1# spot", "").getName(), "SW1 spot");
  assert.equal(app.findOeeMachineSheet(book, "SW6", ""), null); // two tabs start with SW6: not guessed
});
