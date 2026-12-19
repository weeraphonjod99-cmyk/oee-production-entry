import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// Minimal in-memory sheet so saveRepairRecord_ can be exercised end to end.
function fakeSheet() {
  const rows = [];
  const sheet = {
    rows,
    getLastRow: () => rows.length,
    getMaxRows: () => Math.max(1000, rows.length),
    getMaxColumns: () => 40,
    insertRowsAfter() {}, insertColumnsAfter() {},
    getRange(r, c, nr = 1, nc = 1) {
      return {
        setValues(v) { v.forEach((row, i) => { rows[r - 1 + i] = rows[r - 1 + i] || []; row.forEach((x, j) => { rows[r - 1 + i][c - 1 + j] = x; }); }); return this; },
        getDisplayValues() { return Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String((rows[r - 1 + i] || [])[c - 1 + j] ?? ""))); },
        setNumberFormat() { return this; }, setFontWeight() { return this; },
      };
    },
    setFrozenRows() {},
  };
  return sheet;
}

function backend() {
  const sheet = fakeSheet();
  const files = [];
  const context = vm.createContext({
    sheet, files,
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => "folder", setProperty() {} }) },
    DriveApp: {
      Access: { ANYONE_WITH_LINK: 1 }, Permission: { VIEW: 1 },
      getFolderById: () => ({ createFile: (blob) => { const id = "file" + (files.length + 1); files.push(blob); return { getId: () => id, setSharing() {} }; } }),
    },
    Utilities: { base64Decode: () => [1, 2, 3], newBlob: (b, t, n) => ({ t, n }), formatDate: () => "2026-12-14T10:00:00" },
    ensureSheetSize() {},
    formatRecordDate: (v) => String(v).slice(0, 10),
    toOriginalShift: (v) => (/night|夜/.test(String(v)) ? "夜" : "白"),
  });
  vm.runInContext(readFileSync(new URL("../google-sheet/RepairRecords.gs", import.meta.url), "utf8"), context);
  sheet.rows.push(vm.runInContext("REPAIR_HEADERS_.slice()", context));
  context.repairSheet_ = () => sheet;
  context.timeSheetBook_ = () => ({ getSheetByName: (n) => (n === vm.runInContext("REPAIR_SHEET_NAME_", context) ? sheet : null) });
  context.timeSheetSheet_ = () => null;
  context.SHIFT_BLOCK_SHEET = "บันทึกช่วงเวลา";
  return context;
}

const base = {
  id: "abcd1234-0000", type: "mold", productionDate: "2026-12-14", shift: "day", machineName: "13# 110T",
  partNo: "SB-070D-1", problem: "ครีบ / burr", repairItems: ["ขัดหน้าแม่พิมพ์", " ", "เปลี่ยนสปริง"],
  startTime: "10:15", endTime: "11:05", status: "done", repairer: "ช่าง A",
  photos: [{ name: "a.jpg", data: "data:image/jpeg;base64,/9j/AAAA" }],
};

test("repair minutes handle midnight and open repairs", () => {
  const app = backend();
  assert.equal(app.repairMinutes_("10:15", "11:05"), "50");
  assert.equal(app.repairMinutes_("23:30", "00:20"), "50");
  assert.equal(app.repairMinutes_("10:00", ""), "");
});

test("validation requires the key fields", () => {
  const app = backend();
  assert.throws(() => app.validateRepairRecord_({ ...base, problem: "" }), /Problem/);
  assert.throws(() => app.validateRepairRecord_({ ...base, partNo: "" }), /Part No/);
  assert.throws(() => app.validateRepairRecord_({ ...base, endTime: "" }), /end/);
  assert.doesNotThrow(() => app.validateRepairRecord_({ ...base, type: "machine", partNo: "", status: "open", endTime: "" }));
  assert.throws(() => app.validateRepairRecord_({ ...base, photos: [{ data: "data:image/png;base64,AAAA" }] }), /photo/);
  assert.throws(() => app.validateRepairRecord_({ ...base, startTime: "25:00" }), /start/);
});

test("saving creates a row, uploads photos, and a second save updates the same row", () => {
  const app = backend();
  const first = app.saveRepairRecord_({ record: base });
  assert.equal(app.sheet.rows.length, 2);
  assert.equal(first.minutes, 50);
  assert.equal(JSON.stringify(first.photoIds), JSON.stringify(["file1"]));
  assert.equal(JSON.stringify(first.repairItems), JSON.stringify(["ขัดหน้าแม่พิมพ์", "เปลี่ยนสปริง"]));
  const second = app.saveRepairRecord_({ record: { ...base, endTime: "11:35", photos: [{ name: "b.jpg", data: "data:image/jpeg;base64,/9j/BBBB" }] } });
  assert.equal(app.sheet.rows.length, 2);
  assert.equal(second.minutes, 80);
  assert.equal(JSON.stringify(second.photoIds), JSON.stringify(["file1", "file2"]));
  const list = app.getRepairRecords_({ machine: "13# 110t", date: "2026-12-14", shift: "day" });
  assert.equal(list.length, 1);
  assert.equal(list[0].signature, undefined);
  assert.equal(app.getRepairRecords_({ machine: "13# 110T", date: "2026-12-14", shift: "night" }).length, 0);
});

test("report index counts repairs per shift", () => {
  const app = backend();
  app.saveRepairRecord_({ record: { ...base, photos: [] } });
  app.saveRepairRecord_({ record: { ...base, id: "abcd1234-0001", type: "machine", status: "open", endTime: "", photos: [] } });
  const shifts = app.getShiftReportIndex_({ machine: "13# 110T", from: "2026-12-01", to: "2026-12-31" });
  assert.equal(shifts.length, 1);
  assert.equal(shifts[0].repairs, 2);
  assert.equal(shifts[0].openRepairs, 1);
  assert.equal(shifts[0].repairMinutes, 50);
});

test("a Drive error still saves the record and reports the photo problem", () => {
  const app = backend();
  app.PropertiesService = { getScriptProperties: () => ({ getProperty: () => null, setProperty() {} }) };
  app.DriveApp.createFolder = () => { throw new Error("You do not have permission to call DriveApp.createFolder"); };
  const saved = app.saveRepairRecord_({ record: base });
  assert.match(saved.photoError, /permission/);
  assert.equal(saved.photoIds.length, 0);
  assert.equal(app.sheet.rows.length, 2, "the record row is written");
});

test("without Drive permission the photos go to the photo sheet, with no Drive call", () => {
  const app = backend();
  let driveCalls = 0, stored = null;
  app.DriveApp.getFolderById = () => { driveCalls++; throw new Error("should not be called"); };
  app.ScriptApp = { AuthMode: { FULL: "FULL" }, AuthorizationStatus: { REQUIRED: "REQUIRED" }, getAuthorizationInfo: () => ({ getAuthorizationStatus: () => "REQUIRED" }) };
  app.saveSortingPhotos_ = (payload, first) => { stored = { n: payload.photos.length, first }; return payload.photos.map((_, i) => "sp-abcdefgh" + i); };
  const saved = app.saveRepairRecord_({ record: base });
  assert.equal(driveCalls, 0);
  assert.equal(saved.photoError || "", "");
  assert.equal(stored.n, base.photos.length);
  assert.equal(stored.first.submissionId, saved.id);
  assert.match(stored.first.sortingGroup, /^repair-/);
  assert.equal(saved.photoIds.join(","), base.photos.map((_, i) => "sp-abcdefgh" + i).join(","));
  assert.equal(app.sheet.rows.length, 2, "the record row is written");
});

test("report index lists shifts from production logs even without time sheet rows", () => {
  const app = backend();
  app.getProductionDaily_ = () => ({
    machines: ["7# GTX-300T", "13# 110T"], parts: [["BRU53717", "Gland plate"], ["P2", ""]],
    rows: [["2026-12-13", "d", 1, 0, 1583, 2, 0, 660, 595, 0], ["2026-12-13", "d", 1, 1, 100, 0, 0, 60, 50, 0], ["2026-12-13", "n", 0, 0, 999, 0, 0, 600, 595, 0]],
  });
  const shifts = app.getShiftReportIndex_({ machine: "13# 110T", from: "2026-12-01", to: "2026-12-31" });
  assert.equal(shifts.length, 1);
  assert.equal(shifts[0].source, "log");
  assert.equal(shifts[0].good, 1683);
  assert.equal(shifts[0].runMinutes, 645);
  assert.equal([...shifts[0].parts].join(), "BRU53717,P2");
});

test("mold repairs in the repair shop are kept apart from the machine shift reports", () => {
  const app = backend();
  const shop = { ...base, id: "abcd1234-0100", place: "shop", shift: "", machineName: "", toolingNo: "D25.TL.072", repairLocation: "พื้นที่ช่าง / Technician area",
    productionDate: "2026-12-14", startTime: "15:00", endDate: "2026-12-15", endTime: "09:30", photos: [] };
  assert.throws(() => app.validateRepairRecord_({ ...shop, toolingNo: "" }), /Mold No/);
  assert.throws(() => app.validateRepairRecord_({ ...shop, endDate: "2026-12-13" }), /finish date/);
  const saved = app.saveRepairRecord_({ record: shop });
  assert.equal(saved.place, "shop");
  assert.equal(saved.repairLocation, "พื้นที่ช่าง / Technician area", "where the repair was done is kept");
  assert.equal(saved.minutes, 18 * 60 + 30, "minutes run over two days");
  // a machine-shift repair on the same day is still a normal record
  app.saveRepairRecord_({ record: { ...base, photos: [] } });
  const shopList = app.getRepairRecords_({ place: "shop", from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual([...shopList].map((r) => r.id), ["abcd1234-0100"]);
  const machineList = app.getRepairRecords_({ machine: "13# 110T", from: "2026-12-01", to: "2026-12-31" });
  assert.deepEqual([...machineList].map((r) => r.id), ["abcd1234-0000"]);
  const shifts = app.getShiftReportIndex_({ machine: "13# 110T", from: "2026-12-01", to: "2026-12-31" });
  assert.equal(shifts[0].repairs, 1);
  // an unfinished shop repair received before the range still shows with open=1
  app.saveRepairRecord_({ record: { ...shop, id: "abcd1234-0101", productionDate: "2026-11-20", status: "open", endDate: "", endTime: "" } });
  assert.equal(app.getRepairRecords_({ place: "shop", from: "2026-12-01", to: "2026-12-31" }).length, 1);
  assert.equal(app.getRepairRecords_({ place: "shop", from: "2026-12-01", to: "2026-12-31", open: "1" }).length, 2);
});
