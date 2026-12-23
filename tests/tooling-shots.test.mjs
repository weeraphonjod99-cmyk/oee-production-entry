import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function fakeSheet() {
  const rows = [];
  return {
    rows,
    getLastRow: () => rows.length,
    deleteRow(r) { rows.splice(r - 1, 1); },
    getRange(r, c, nr = 1, nc = 1) {
      return {
        setValues(v) { v.forEach((row, i) => { rows[r - 1 + i] = rows[r - 1 + i] || []; row.forEach((x, j) => { rows[r - 1 + i][c - 1 + j] = x; }); }); return this; },
        getDisplayValues() { return Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String((rows[r - 1 + i] || [])[c - 1 + j] ?? ""))); },
        setNumberFormat() { return this; },
      };
    },
  };
}

function backend() {
  const sheet = fakeSheet();
  const context = vm.createContext({
    console,
    nonNegativeNumber: (v) => Math.max(Number(v) || 0, 0),
    formatRecordDate: (v) => String(v || "").slice(0, 10),
    toOriginalShift: (v) => (/night|夜/.test(String(v)) ? "夜" : "白"),
    isNightShift: (v) => /night|夜/.test(String(v)),
    dateTimeBangkok: () => "2026-12-14 10:00:00",
  });
  vm.runInContext(readFileSync(new URL("../google-sheet/ToolingShots.gs", import.meta.url), "utf8"), context);
  vm.runInContext(readFileSync(new URL("../google-sheet/Code.gs", import.meta.url), "utf8").match(/function matchesMachineShiftReport_[\s\S]*?\n}\n/)[0], context);
  context.ensureSheet = (name, headers) => { if (!sheet.rows.length) sheet.rows.push(headers.slice()); return sheet; };
  context.getWorkbook = () => ({ getSheetByName: () => sheet });
  return { app: context, sheet };
}

const log = { date: "2026-12-14", shift: "day", machineId: "m11", machineName: "11# 200T", partNo: "BRU53717", step: "2/3", toolingNo: "D25.TL.072", goodQty: 598, ngQty: 2, testQty: 1, cavityQty: 2, entryUser: "A" };

test("a submission records shots = pieces ÷ cavity, rounded up", () => {
  const { app } = backend();
  app.recordToolingShots_("s1", log);
  const rows = app.getToolingShots_({});
  assert.equal(rows.length, 1);
  assert.equal(rows[0].shots, 301);
  assert.equal(rows[0].toolingNo, "D25.TL.072");
  assert.equal(rows[0].shift, "day");
});

test("the same submission id is replaced, not counted twice", () => {
  const { app } = backend();
  app.recordToolingShots_("s1", log);
  app.recordToolingShots_("s1", { ...log, goodQty: 100, ngQty: 0, testQty: 0 });
  const rows = app.getToolingShots_({});
  assert.equal(rows.length, 1);
  assert.equal(rows[0].shots, 50);
});

test("an edit keeps the recorded tooling and cavity when it sends none", () => {
  const { app } = backend();
  app.recordToolingShots_("s1", log);
  app.recordToolingShots_("s1", { ...log, toolingNo: "", cavityQty: "", goodQty: 40, ngQty: 0, testQty: 0 }, true);
  const [row] = app.getToolingShots_({});
  assert.equal(row.toolingNo, "D25.TL.072");
  assert.equal(row.shots, 20);
});

test("no tooling or no pieces records nothing; date filter works; shift clear removes rows", () => {
  const { app } = backend();
  app.recordToolingShots_("s0", { ...log, toolingNo: "" });
  app.recordToolingShots_("s1", log);
  app.recordToolingShots_("s2", { ...log, date: "2026-12-15", shift: "night" });
  app.recordToolingShots_("s1b", { ...log, goodQty: 0, ngQty: 0, testQty: 0 });
  assert.equal(app.getToolingShots_({}).length, 2);
  assert.equal(app.getToolingShots_({ from: "2026-12-15" }).length, 1);
  assert.equal(app.deleteToolingShotsForShift_({ machineId: "m11", machineName: "11# 200T", date: "2026-12-14", shift: "day" }), 1);
  assert.deepEqual([...app.getToolingShots_({})].map((r) => r.submissionId), ["s2"]);
});

test("a sheet error never breaks the save", () => {
  const { app } = backend();
  app.ensureSheet = () => { throw new Error("boom"); };
  const errors = [];
  app.console = { error: (m) => errors.push(m) };
  assert.doesNotThrow(() => app.recordToolingShots_("s1", log));
});

test("an edit that removes the mold on purpose stops counting it", () => {
  const { app, sheet } = backend();
  app.recordToolingShots_("s1", log);
  assert.equal(sheet.rows.length, 2);
  app.recordToolingShots_("s1", { ...log, toolingNo: "", toolingCleared: true }, true);
  assert.equal(sheet.rows.length, 1);
});
