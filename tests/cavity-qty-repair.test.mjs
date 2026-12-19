import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function backend() {
  const context = vm.createContext({ console: { warn() {}, log() {} }, LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) }, Utilities: { formatDate: () => "" } });
  for (const f of ["Code.gs", "OeeSlotHistory.gs", "CavityQtyRepair.gs"]) vm.runInContext(readFileSync(new URL(`../google-sheet/${f}`, import.meta.url), "utf8"), context);
  return context;
}

function sheet(rows) {
  const grid = rows.map((r) => r.slice());
  const s = {
    grid, appended: [],
    getLastRow: () => grid.length, getLastColumn: () => Math.max(...grid.map((r) => r.length)),
    getDataRange: () => s.getRange(1, 1, grid.length, s.getLastColumn()),
    appendRow(r) { grid.push(r); s.appended.push(r); },
    getRange(r, c, nr = 1, nc = 1) {
      return {
        getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => grid[r - 1 + i]?.[c - 1 + j] ?? "")),
        getDisplayValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String(grid[r - 1 + i]?.[c - 1 + j] ?? ""))),
        setValue(v) { grid[r - 1][c - 1] = v; },
      };
    },
  };
  return s;
}

function setup(app) {
  const TH = vm.runInContext("TIME_INTERVAL_HEADERS", app), BH = vm.runInContext("SHIFT_BLOCK_HEADERS", app);
  const row = (H, o) => H.map((k) => o[k] ?? "");
  const base = { productionDate: "2026-12-18", shift: "day", machineId: "m2", machineName: "2# MHS-80T", partNo: "W1", step: "-" };
  const time = sheet([TH,
    row(TH, { ...base, submissionId: "s1", activityCode: "A", minutes: 85, cavityQty: 8, goodQty: 11000, ngQty: 20, submittedAt: "2026-12-18 17:01" }),
    row(TH, { ...base, submissionId: "s1", activityCode: "C", minutes: 15, cavityQty: 8 }),
    row(TH, { ...base, submissionId: "s2", activityCode: "A", minutes: 150, cavityQty: 8, goodQty: 14757, ngQty: 36, submittedAt: "2026-12-19 10:00" }),
    row(TH, { ...base, submissionId: "s3", partNo: "P1", activityCode: "A", minutes: 60, cavityQty: 1, goodQty: 500, submittedAt: "2026-12-18 10:00" }),
  ]);
  const blocks = sheet([BH,
    row(BH, { ...base, submissionId: "s1", activityCode: "A", goodQty: 11000, ngQty: 20 }),
    row(BH, { ...base, submissionId: "s1", activityCode: "C", goodQty: 0 }),
  ]);
  const ledger = sheet([vm.runInContext("CAVITY_REPAIR_HEADERS", app)]);
  const log = { date: "2026-12-18", shift: "白", machineName: "2# MHS-80T", partNo: "W1", step: "-", goodQty: 25757, ngQty: 56 };
  const calls = { logs: [], oee: [], shots: [] };
  app.timeSheetSheet_ = (name) => name === vm.runInContext("SHIFT_BLOCK_SHEET", app) ? blocks : time;
  app.ensureSheet = (name) => name === "cavity_qty_repair" ? ledger : {};
  app.formatRecordDate = (v) => String(v);
  app.findDuplicateOeeLogRow_ = () => ({ row: 5, log: { ...log } });
  app.writeSerializedLogRow = (_s, row, l) => calls.logs.push({ row, good: l.goodQty });
  app.updateFormattedOeeRow = (l) => calls.oee.push(l.goodQty);
  app.refreshOeeSlotHistory_ = () => true;
  app.recordToolingShots_ = (id, l) => calls.shots.push([id, l.goodQty, l.cavityQty]);
  return { time, blocks, ledger, calls };
}

test("preview lists rounds with cavity above 1 sent before the cutoff, changes nothing", () => {
  const app = backend(); const { time, calls } = setup(app);
  const r = app.repairCavityQuantitiesAction_({ before: "2026-12-19T09:00" });
  assert.equal(r.rounds, 1);
  assert.match(r.items[0], /^s1 \| 2026-12-18 \| day \| 2# MHS-80T \| W1 \| - \| cav 8 \| 11000 → 88000/);
  assert.equal(time.grid[1][17], 11000);
  assert.equal(calls.logs.length, 0);
});

test("apply multiplies good once everywhere; a second run skips the round", () => {
  const app = backend(); const { time, blocks, ledger, calls } = setup(app);
  const r = app.repairCavityQuantitiesAction_({ before: "2026-12-19T09:00", apply: "1" });
  assert.equal(r.applied, 1);
  const TH = vm.runInContext("TIME_INTERVAL_HEADERS", app), BH = vm.runInContext("SHIFT_BLOCK_HEADERS", app);
  assert.equal(time.grid[1][TH.indexOf("goodQty")], 88000);
  assert.equal(time.grid[1][TH.indexOf("ngQty")], 20, "NG stays as typed");
  assert.equal(blocks.grid[1][BH.indexOf("goodQty")], 88000);
  assert.deepEqual(calls.logs, [{ row: 5, good: 25757 + 77000 }]);
  assert.deepEqual(calls.oee, [102757]);
  assert.deepEqual(calls.shots, [["s1", 88000, 8]]);
  assert.equal(ledger.appended.length, 1);
  const again = app.repairCavityQuantitiesAction_({ before: "2026-12-19T09:00", apply: "1" });
  assert.equal(again.rounds, 0);
  assert.equal(again.skippedDone, 1);
  assert.throws(() => app.repairCavityQuantitiesAction_({}));
  assert.equal(app.repairCavityQuantitiesAction_({ before: "2026-12-19T09:00", ids: "other" }).rounds, 0, "ids limits the rounds");
});

test("setGood corrects one round only when it reads the expected value", () => {
  const app = backend(); const { time, blocks, calls } = setup(app);
  const TH = vm.runInContext("TIME_INTERVAL_HEADERS", app), BH = vm.runInContext("SHIFT_BLOCK_HEADERS", app);
  assert.equal(app.repairCavityQuantitiesAction_({ ids: "s1", setGood: "5500", current: "999" }).written, false);
  const r = app.repairCavityQuantitiesAction_({ ids: "s1", setGood: "5500", current: "11000" });
  assert.equal(r.written, true);
  assert.equal(time.grid[1][TH.indexOf("goodQty")], 5500);
  assert.equal(blocks.grid[1][BH.indexOf("goodQty")], 5500);
  assert.deepEqual(calls.logs, [{ row: 5, good: 25757 - 5500 }]);
});
