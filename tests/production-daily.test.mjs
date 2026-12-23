import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import vm from "node:vm";

// Loads Code.gs (for dedupeKpiLogs) and ProductionAnalytics.gs with an in-memory cache.
function backend(logs) {
  const store = {};
  let reads = 0;
  const context = vm.createContext({
    console,
    CacheService: { getScriptCache: () => ({
      get: (k) => store[k] ?? null,
      getAll: (keys) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]])),
      putAll: (v) => Object.assign(store, v),
    }) },
    Utilities: {
      formatDate: () => "2026-12-14",
      newBlob: (data) => ({ data, getBytes: () => Buffer.from(data), getDataAsString: () => Buffer.from(data).toString() }),
      gzip: (blob) => ({ getBytes: () => gzipSync(Buffer.from(blob.data)) }),
      ungzip: (blob) => ({ getDataAsString: () => gunzipSync(Buffer.from(blob.data)).toString() }),
      base64Encode: (b) => Buffer.from(b).toString("base64"),
      base64Decode: (s) => Buffer.from(s, "base64"),
    },
  });
  vm.runInContext(readFileSync("google-sheet/Code.gs", "utf8"), context);
  vm.runInContext(readFileSync("google-sheet/ProductionAnalytics.gs", "utf8"), context);
  context.getLogsCached_ = () => { reads++; return logs; };
  return { context, store, reads: () => reads };
}

const log = (o) => ({ machineId: "m1", machineName: "M1", productName: "Part A", partNo: "A", step: "-", workMinutes: 600, normalMinutes: 500, machineSpeed: 1, cavityQty: 1, goodQty: 90, ngQty: 10, testQty: 0, shift: "白", ...o });

test("adds up logs per date, shift, machine and part; drops duplicates and future dates", () => {
  const logs = [
    log({ id: "1", date: "2026-12-13" }),
    log({ id: "1b", date: "2026-12-13", goodQty: 90 }), // same key: counted once
    log({ id: "2", date: "2026-12-13", partNo: "B", productName: "Part B", goodQty: 50, ngQty: 0 }),
    log({ id: "3", date: "2026-12-13", shift: "夜", shiftStartAt: "2026-12-13T20:00:00", goodQty: 40, ngQty: 5 }),
    log({ id: "4", date: "2027-07-03", goodQty: 999 }),
  ];
  const { context } = backend(logs);
  const out = JSON.parse(JSON.stringify(context.getProductionDaily_({})));
  assert.deepEqual(out.machines, ["M1"]);
  assert.deepEqual(out.parts, [["A", "Part A"], ["B", "Part B"]]);
  assert.equal(out.rows.length, 3);
  assert.deepEqual(out.rows[0].slice(0, 6), ["2026-12-13", "d", 0, 0, 90, 10]);
  assert.deepEqual(out.rows[2].slice(0, 6), ["2026-12-13", "n", 0, 0, 40, 5]);
  assert.equal(out.rows.reduce((s, r) => s + r[4], 0), 180);
});

test("serves the cached summary and filters by date range", () => {
  const b = backend([log({ id: "1", date: "2026-12-01" }), log({ id: "2", date: "2026-12-10" })]);
  b.context.getProductionDaily_({});
  assert.equal(b.reads(), 1);
  const ranged = b.context.getProductionDaily_({ from: "2026-12-05", to: "2026-12-31" });
  assert.equal(b.reads(), 1, "second call uses the cache");
  assert.equal(ranged.rows.length, 1);
  assert.equal(ranged.rows[0][0], "2026-12-10");
  b.context.getProductionDaily_({ refresh: "1" });
  assert.equal(b.reads(), 2, "refresh=1 rebuilds");
});

test("people rows: each sender's output, and a target from the log row's rate × their run minutes", () => {
  const { context } = backend([]);
  const summary = { machines: ["SW7 LC/NLC BOX"], parts: [["BRU30888", "Box"]], rows: [["2026-12-13", "d", 0, 0, 600, 0, 0, 600, 480, 960]] };
  const H = ["productionDate", "shift", "machineName", "partNo", "activityCode", "minutes", "goodQty", "ngQty", "entryUser"];
  const v = (o) => H.map((h) => o[h] ?? "");
  const rows = [
    v({ productionDate: "2026-12-13", shift: "白", machineName: "SW7 LC 600", partNo: "bru-30888", activityCode: "A", minutes: 120, goodQty: 300, ngQty: 2, entryUser: "Ann" }),
    v({ productionDate: "2026-12-13", shift: "白", machineName: "SW7 LC 600", partNo: "BRU30888", activityCode: "B", minutes: 30, entryUser: "Ann" }),
    v({ productionDate: "2026-12-13", shift: "白", machineName: "SW7 LC 600", partNo: "BRU30888", activityCode: "A", minutes: 60, goodQty: 100, entryUser: "Bo" }),
    v({ productionDate: "2026-12-13", shift: "夜", machineName: "SW7 LC 600", partNo: "BRU30888", activityCode: "A", minutes: 60, goodQty: 100, entryUser: "Bo" }), // no night log row
  ];
  const out = JSON.parse(JSON.stringify(context.productionPeople_(summary, H, rows, "2026-12-14")));
  assert.deepEqual(out.people, ["Ann", "Bo"]);
  assert.deepEqual(out.peopleRows, [["2026-12-13", "d", 0, 0, 0, 302, 120, 240], ["2026-12-13", "d", 0, 0, 1, 100, 60, 120]]);
});
