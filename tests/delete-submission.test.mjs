import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// An administrator deletes one sent round: its rows go, and the shift total for that Part No. drops by it.
function backend() {
  const context = vm.createContext({ LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) }, Utilities: { getUuid: () => "x" } });
  for (const f of ["Code.gs", "ProductNames.gs", "OeeSlotHistory.gs", "TimeSheetCorrections.gs"]) vm.runInContext(readFileSync(new URL(`../google-sheet/${f}`, import.meta.url), "utf8"), context);
  return context;
}
const H = ["submissionId", "productionDate", "shift", "machineId", "machineName", "productName", "partNo", "step", "entryUser", "startTime", "endTime", "activityCode", "minutes", "detail", "submittedAt", "machineSpeed", "cavityQty", "goodQty", "ngQty", "testQty"];
const iv = (id, s, e, code, min, good) => H.map((h) => ({ submissionId: id, productionDate: "2026-12-17", shift: "day", machineName: "2# MHS-80T", partNo: "P1", step: "-", startTime: s, endTime: e, activityCode: code, minutes: min, goodQty: good, ngQty: 0, testQty: 0 }[h] ?? ""));

function setup(app, rows) {
  const deleted = [], writes = [], calls = {};
  const interval = { getDataRange: () => ({ getValues: () => [H, ...rows] }), deleteRow: (r) => deleted.push(r) };
  const logHeaders = ["date", "shift", "machineName", "partNo", "step", "goodQty", "ngQty", "testQty", "workMinutes", "normalMinutes", "inspectionMinutes"];
  const log = ["2026-12-17", "day", "2# MHS-80T", "P1", "-", 1000, 0, 0, 600, 590, 10];
  const logSheet = { getDataRange: () => ({ getValues: () => [logHeaders, log] }), deleteRow: (r) => (calls.logDeleted = r) };
  app.requireDieSyncUser_ = (t) => ({ username: "boss", role: t === "admin" ? "admin" : "user" });
  app.ensureSheet = (name) => (name === app.LOG_SHEET_NAME_FOR_TEST ? logSheet : name === "time_sheet_entries" ? interval : logSheet);
  app.LOG_SHEET_NAME_FOR_TEST = vm.runInContext("LOG_SHEET", app);
  app.writeSerializedLogRow = (_s, row, l) => writes.push({ row, ...l });
  app.updateFormattedOeeRow = (l) => { calls.oee = { ...l }; return { row: 9 }; };
  app.deleteOeeRowForLog_ = () => { calls.oeeDeleted = true; return true; };
  app.appendSubmitHistory = (l, action) => (calls.history = action);
  app.deleteShiftBlockRowsBySubmission_ = (id) => { calls.blocks = id; return 2; };
  app.recordToolingShots_ = (id, l) => (calls.shots = [id, l.toolingNo]);
  return { deleted, writes, calls };
}

test("only an administrator can delete a sent round", () => {
  const app = backend(); setup(app, [iv("a", "08:00", "10:00", "A", 120, 400)]);
  assert.throws(() => app.deleteTimeSheetSubmission_({ token: "user", id: "a" }), /administrator/);
});

test("deleting one round subtracts it and keeps the other rounds of the part", () => {
  const app = backend();
  const { deleted, writes, calls } = setup(app, [iv("a", "08:00", "10:00", "A", 120, 300), iv("b", "17:30", "19:50", "A", 140, 700), iv("b", "19:50", "20:00", "C", 10, 700)]);
  const r = app.deleteTimeSheetSubmission_({ token: "admin", id: "b" });
  assert.deepEqual([...deleted], [4, 3], "both rows of round b, bottom-up");
  assert.equal(writes[0].goodQty, 300);
  assert.equal(writes[0].workMinutes, 450);
  assert.equal(writes[0].normalMinutes, 450);
  assert.equal(writes[0].inspectionMinutes, 0);
  assert.equal(calls.oee.goodQty, 300, "the OEE row is rewritten");
  assert.equal(calls.blocks, "b"); assert.equal(calls.shots[0], "b");
  assert.equal(r.logRow, "updated"); assert.equal(calls.logDeleted, undefined);
});

test("deleting the only round of a part removes its total rows", () => {
  const app = backend();
  const { calls } = setup(app, [iv("b", "17:30", "20:00", "A", 150, 1000)]);
  const r = app.deleteTimeSheetSubmission_({ token: "admin", id: "b" });
  assert.equal(calls.logDeleted, 2); assert.equal(calls.oeeDeleted, true); assert.equal(r.logRow, "deleted");
});

test("a round finds its shift total when the total keeps another spelling of the Part No.", () => {
  const app = backend();
  vm.runInContext(readFileSync(new URL("../google-sheet/PartSpellingCleanup.gs", import.meta.url), "utf8"), app);
  app.canonicalizeSubmissionParts_ = (p) => p;
  app.formatLegacyDate = (d) => d; // keep dates as text in the test
  assert.equal(app.samePartLoosely_("0135-080005", "0135-0800005"), true);
  assert.equal(app.samePartLoosely_("0135-080005", "0135-080006"), false);
  const headers = ["date", "shift", "machineName", "partNo", "step", "goodQty"];
  const logs = [headers, ["2026-12-17", "day", "CNC-C5", "0135-0800005", "-", 336], ["2026-12-17", "night", "CNC-C5", "0135-0800005", "-", 240]];
  const first = { productionDate: "2026-12-17", shift: "night", machineName: "CNC-C5", partNo: "0135-080005", step: "-" };
  const found = app.findSubmissionLog_(logs, first);
  assert.equal(found.row, 3);
  assert.equal(found.log.goodQty, 240);
  assert.equal(app.findSubmissionLog_(logs, { ...first, partNo: "9999" }).row, -1);
});

test("an edit that changes the Part No. moves the round to the new part's total", () => {
  const app = backend();
  vm.runInContext(readFileSync(new URL("../google-sheet/PartSpellingCleanup.gs", import.meta.url), "utf8"), app);
  const rows = [iv("r1", "22:00", "00:00", "A", 120, 0)].map((r) => { r[2] = "night"; r[14] = "v1"; return r; });
  app.submissionOrder_ = () => ({ moNo: "MO-1", materialCode: "5001CY00030" }); // a page without the order field keeps the round's order
  app.ensureSheet = () => ({ getDataRange: () => ({ getValues: () => [H, ...rows] }), getRange: () => ({ getDisplayValue: () => "v1" }) });
  const calls = [];
  app.removeSubmissionRows_ = (id, by) => calls.push(["remove", id, by]);
  app.appendLog = (p) => { calls.push(["append", p.id, p.partNo, p.goodQty]); return { partNo: p.partNo }; };
  const edit = { id: "r1", entryUser: "นายจีรพล (69128)", date: "2026-12-17", shift: "night", machineName: "2# MHS-80T", machineId: "",
    partNo: "P2", step: "-", goodQty: 120, ngQty: 0, testQty: 0, expectedSubmittedAt: "v1", blockRows: [],
    timeIntervals: [{ start: "22:00", end: "00:00", code: "A", minutes: 120, partNo: "P2" }] };
  const out = app.updateTimeSheetSubmission_(edit);
  assert.deepEqual(J(calls), [["remove", "r1", "นายจีรพล (69128)"], ["append", "r1", "P2", 120]]);
  assert.equal(edit.moNo, "MO-1"); assert.equal(edit.materialCode, "5001CY00030");
  assert.equal(out.partNo, "P2");
});
function J(x) { return JSON.parse(JSON.stringify(x)); }
