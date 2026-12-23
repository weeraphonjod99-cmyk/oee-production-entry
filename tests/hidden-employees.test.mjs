import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function backend(role = "admin") {
  const rows = [], removed = [];
  const sheet = {
    getLastRow: () => rows.length, setFrozenRows() {},
    getRange: (r, c, nr = 1, nc = 1) => ({
      setValues(v) { v.forEach((row, i) => { rows[r - 1 + i] = rows[r - 1 + i] || []; row.forEach((x, j) => { rows[r - 1 + i][c - 1 + j] = x; }); }); return this; },
      getDisplayValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String(rows[r - 1 + i]?.[c - 1 + j] ?? ""))),
      setNumberFormat() { return this; }, setFontWeight() { return this; },
    }),
  };
  let made = false;
  const db = { "/employees.json": [{ id: "1", thaiName: "ก", section: "Sorting Section" }, { id: "2", thaiName: "ข", section: "Sorting Section" }, { id: "3", thaiName: "ค", section: "Press" }], "/deletedEmployeeIds.json": { a: "3" } };
  const context = vm.createContext({ console,
    timeSheetBook_: () => ({ getSheetByName: () => (made ? sheet : null), insertSheet: () => { made = true; return sheet; } }),
    requireDieSyncUser_: (t) => { if (t !== "ok") throw Error("SYNC_LOGIN_REQUIRED"); return { username: "boss", role }; },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: () => null, put() {}, removeAll: (k) => removed.push(...k) }) },
    Utilities: { formatDate: () => "2026-12-23 14:00:00" }, ensureSheetSize() {}, cacheGetLarge_: () => null, cachePutLarge_() {},
    UrlFetchApp: { fetch: (u) => ({ getResponseCode: () => 200, getContentText: () => JSON.stringify(db[u.slice(u.lastIndexOf("/"))] ?? null) }) },
  });
  for (const f of ["SortingReports", "HiddenEmployees"]) vm.runInContext(readFileSync(`google-sheet/${f}.gs`, "utf8"), context);
  return { context, rows, removed };
}
const ids = (list) => [...list].map((p) => p.id).join();

test("a deleted person leaves every list, and comes back when restored", () => {
  const { context: c, rows, removed } = backend();
  assert.equal(ids(c.getStaffRoster_({}).people), "1,2");
  c.setEmployeeHidden_({ token: "ok", id: "1", name: "ก", department: "Sorting Section", hidden: true });
  c.setEmployeeHidden_({ token: "ok", id: "1", name: "ก", hidden: true });
  assert.equal(rows.length, 2);
  assert.ok(removed.includes("staff_roster_v1"));
  assert.equal(ids(c.getStaffRoster_({}).people), "2"); assert.equal(ids(c.getSortingRoster_({}).people), "2");
  const summary = c.getPeopleSummary_({});
  assert.equal([...summary.deleted].join(), "3,1"); assert.equal(summary.hidden[0].deletedBy, "boss");
  assert.equal(c.setEmployeeHidden_({ token: "ok", id: "1", hidden: false }).length, 0);
  assert.equal(ids(c.getStaffRoster_({}).people), "1,2");
  assert.equal(rows[1][6], "boss");
});

test("only a signed-in administrator can delete", () => {
  assert.throws(() => backend("production").context.setEmployeeHidden_({ token: "ok", id: "1", hidden: true }), /Administrators only/);
  assert.throws(() => backend().context.setEmployeeHidden_({ token: "", id: "1", hidden: true }), /SYNC_LOGIN_REQUIRED/);
  assert.throws(() => backend().context.setEmployeeHidden_({ token: "ok", id: "1" }), /Invalid/);
});
