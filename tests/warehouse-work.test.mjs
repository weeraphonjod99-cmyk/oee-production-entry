import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

export function backend(clock = "2026-12-28T09:00:00") {
  const sheets = {};
  const make = () => {
    const rows = [];
    return {
      rows, setFrozenRows() {}, getMaxRows: () => 5000, getMaxColumns: () => 40, getLastRow: () => rows.length,
      getRange: (r, c, nr = 1, nc = 1) => ({
        setValues(v) { v.forEach((row, i) => { const t = rows[r - 1 + i] ||= []; row.forEach((x, j) => { t[c - 1 + j] = x; }); }); return this; },
        getDisplayValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String(rows[r - 1 + i]?.[c - 1 + j] ?? ""))),
        setNumberFormat() { return this; }, setFontWeight() { return this; },
      }),
    };
  };
  let id = 0;
  const b = { now: clock };
  const ctx = vm.createContext({
    console, ensureSheetSize() {}, SpreadsheetApp: { flush() {} },
    getWorkbook: () => ({ getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = make()) }),
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { getUuid: () => `${String(++id).padStart(8, "0")}-aaaa-bbbb-cccc-000000000000`, formatDate: () => b.now },
  });
  for (const f of ["SpareParts.gs", "PartTags.gs", "OrderOutput.gs", "WarehouseWork.gs"]) vm.runInContext(readFileSync(new URL(`../google-sheet/${f}`, import.meta.url), "utf8"), ctx);
  const run = (code, arg) => { ctx.arg = arg; return JSON.parse(JSON.stringify(vm.runInContext(code, ctx))); };
  b.get = (p = {}) => run("getWarehouseWork_(arg)", p);
  let req = 0;
  b.post = (action, payload) => run(`warehouseWorkAction_(${JSON.stringify(action)}, arg)`, { by: "หัวหน้า (1)", requestId: `r${++req}`, ...payload });
  return b;
}
const A = "สมชาย (69001)", B = "สมหญิง (69002)", C = "ผู้ตรวจ (69003)";
const job = { type: "pack", partNo: "BRU30889", customer: "ACME", qtyPlan: "1,000", dueAt: "2026-12-28T12:00" };

test("a job from opening to the second person's check", () => {
  const b = backend();
  let d = b.post("saveWhJob", { job });
  assert.equal(d.jobs[0].id, "W261228-001"); assert.equal(d.jobs[0].qtyPlan, 1000);
  d = b.post("startWhWork", { jobId: "W261228-001", people: [A, B, "สมชาย ใจดี (69001)"] });
  assert.equal(d.jobs[0].running, true); assert.deepEqual(d.logs[0].people, [A, B]);
  b.now = "2026-12-28T10:30:00";
  const logId = d.logs[0].id;
  assert.throws(() => b.post("finishWhWork", { logId, goodQty: 900, close: true }), /differs from the plan/);
  assert.equal(b.get().logs[0].status, "running");
  d = b.post("finishWhWork", { logId, goodQty: "1,000", boxes: 10, breakMin: 10, close: true });
  assert.deepEqual([d.logs[0].minutes, d.logs[0].headcount, d.logs[0].goodQty, d.jobs[0].status, d.jobs[0].needCheck], [80, 2, 1000, "done", true]);
  const check = { id: "W261228-001", pass: true, qty: 1000 };
  assert.throws(() => b.post("checkWhJob", { ...check, by: "สมชาย ใจดี (69001)" }), /must not be one of/);
  assert.throws(() => b.post("checkWhJob", { ...check, by: C, qty: "" }), /counted quantity/);
  assert.throws(() => b.post("checkWhJob", { ...check, by: C, qty: 990 }), /count differs/);
  assert.equal(b.post("checkWhJob", { ...check, by: C }).jobs[0].status, "checked");
  assert.throws(() => b.post("voidWhLog", { logId, reason: "x" }), /has been checked/);
  assert.throws(() => b.post("startWhWork", { jobId: "W261228-001", people: [A] }), /already closed/);
});

test("sent back: the job opens again and more work is added to it", () => {
  const b = backend();
  let d = b.post("addWhPast", { job, people: [A], startAt: "2026-12-28T08:00", endAt: "2026-12-28T09:00", goodQty: 1000, close: true });
  assert.equal(d.jobs[0].status, "done");
  assert.throws(() => b.post("checkWhJob", { id: d.jobs[0].id, by: C, pass: false }), /reason/);
  d = b.post("checkWhJob", { id: d.jobs[0].id, by: C, pass: false, note: "ขาด 1 กล่อง" });
  assert.deepEqual([d.jobs[0].status, d.jobs[0].finishedAt], ["open", ""]); assert.match(d.jobs[0].checkNote, /ขาด 1 กล่อง/);
  d = b.post("voidWhLog", { logId: d.logs[0].id, reason: "ยอดผิด" });
  assert.deepEqual([d.jobs[0].good, d.logs.length], [0, 0]);
  assert.equal(b.post("cancelWhJob", { id: d.jobs[0].id, reason: "ลูกค้ายกเลิก" }).jobs.length, 0);
});

test("a person is on one job at a time; retries add nothing", () => {
  const b = backend();
  b.post("startWhWork", { job, people: [A], requestId: "same" });
  assert.equal(b.post("startWhWork", { job, people: [A], requestId: "same" }).jobs.length, 1);
  assert.throws(() => b.post("startWhWork", { job: { type: "ship", docNo: "INV-1" }, people: [B, A] }), /Already on another job.*สมชาย/);
  assert.equal(b.get().jobs.length, 1, "a refused start leaves no job behind");
  const past = { job, people: [A], startAt: "2026-12-28T08:00", endAt: "2026-12-28T09:00", goodQty: 5 };
  b.post("addWhPast", past); // ends when the running round starts
  assert.throws(() => b.post("addWhPast", { ...past, startAt: "2026-12-28T08:30", endAt: "2026-12-28T08:40" }), /Already on another job/);
  assert.throws(() => b.post("addWhPast", { ...past, people: [B], endAt: "2026-12-28T09:30" }), /in the future/);
  assert.throws(() => b.post("addWhPast", { ...past, people: [B], startAt: "2026-12-27T08:00", endAt: "2026-12-28T08:00" }), /16 hours/);
  assert.throws(() => b.post("addWhPast", { ...past, people: [B], goodQty: "1.5" }), /whole number/);
  assert.throws(() => b.post("addWhPast", { ...past, people: [] }), /who does the work/);
});

test("night work belongs to the day it started; dates limit the answer but open jobs always show", () => {
  const b = backend("2026-12-28T07:30:00");
  let d = b.post("addWhPast", { job: { type: "count", note: "โซน A" }, people: [A], startAt: "2026-12-28T01:00", endAt: "2026-12-28T02:00", close: true });
  assert.deepEqual([d.logs[0].workDate, d.logs[0].shift], ["2026-12-27", "N"]);
  b.post("saveWhJob", { job });
  d = b.get({ from: "2026-12-01", to: "2026-12-02" });
  assert.deepEqual([d.jobs.length, d.jobs[0].type, d.logs.length], [1, "pack", 0]);
  assert.equal(b.get({ from: "2026-12-27", to: "2026-12-27" }).jobs.length, 2);
});

test("editing: only the copy just seen, and the type stays once work has started", () => {
  const b = backend(), first = b.post("saveWhJob", { job }).jobs[0];
  b.now = "2026-12-28T09:05:00";
  const edit = { ...job, id: first.id, seenUpdatedAt: first.updatedAt };
  assert.equal(b.post("saveWhJob", { job: { ...edit, lot: "L1" } }).jobs[0].lot, "L1");
  assert.throws(() => b.post("saveWhJob", { job: edit }), /just changed/);
  b.post("startWhWork", { jobId: first.id, people: [A] });
  assert.throws(() => b.post("saveWhJob", { job: { ...edit, type: "ship", seenUpdatedAt: b.get().jobs[0].updatedAt } }), /type cannot change/);
  assert.throws(() => b.post("cancelWhJob", { id: first.id, reason: "x" }), /close it instead/);
  assert.throws(() => b.post("saveWhJob", { job: { type: "pack" } }), /Enter a part no/);
});
