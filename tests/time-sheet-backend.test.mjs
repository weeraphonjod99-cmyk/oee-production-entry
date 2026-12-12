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
  app.ensureSheet = () => ({ getDataRange: () => ({ getValues: () => [["id"], ["old"]] }) });
  app.buildDuplicateOeeLogKey = () => "same";
  app.rowToObject = () => existing;
  app.timeIntervalSubmissionExists = () => false;
  app.writeSerializedLogRow = (_sheet, _row, log) => calls.writes.push({ ...log });
  app.updateFormattedOeeRow = () => ({ sheetName: "machine", row: 4 });
  app.appendSubmitHistory = (log) => calls.history.push({ ...log });
  app.updateProductionOrderProgressFromLog = () => null;
  app.appendTimeIntervals = (id, log, rows) => calls.intervals.push({ id, log, rows });
  const payload = {
    id: "new-submission", date: "2026-12-12", shift: "day", machineName: "CNC-C1", partNo: "P1", step: "-",
    goodQty: 5, ngQty: 2, testQty: 1, workMinutes: 20, normalMinutes: 10, equipmentRepairMinutes: 10,
    minutesPerSlot: 5, buttonDetails: "new interval", note: "second note",
    timeIntervals: [{ start: "10:00", end: "10:10", code: "D", minutes: 10 }],
  };
  const result = app.appendLog(payload);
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
