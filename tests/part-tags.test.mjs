import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function backend() {
  const sheets = {};
  const make = () => {
    const rows = [];
    return {
      rows, setFrozenRows() {}, getMaxRows: () => 5000, getMaxColumns: () => 40,
      getLastRow: () => rows.length,
      deleteRows: (r, n) => rows.splice(r - 1, n),
      getRange: (r, c, nr = 1, nc = 1) => ({
        setValues(v) { v.forEach((row, i) => { const t = rows[r - 1 + i] ||= []; row.forEach((x, j) => { t[c - 1 + j] = x; }); }); return this; },
        getDisplayValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String(rows[r - 1 + i]?.[c - 1 + j] ?? ""))),
        setNumberFormat() { return this; }, setFontWeight() { return this; },
      }),
    };
  };
  let id = 0;
  const ctx = vm.createContext({
    console, sheets, ensureSheetSize() {},
    getWorkbook: () => ({ getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = make()) }),
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { getUuid: () => `${String(++id).padStart(8, "0")}-aaaa-bbbb-cccc-000000000000`, formatDate: (_, __, f) => f === "yyMMdd" ? "261224" : "2026-12-24T10:00:0" + (id % 10) },
  });
  for (const f of ["SpareParts.gs", "PartTags.gs"]) vm.runInContext(readFileSync(new URL(`../google-sheet/${f}`, import.meta.url), "utf8"), ctx);
  ctx.run = (code, arg) => { ctx.arg = arg; return JSON.parse(JSON.stringify(vm.runInContext(code, ctx) ?? null)); };
  return ctx;
}
const JPG = "data:image/jpeg;base64,AAAA";
const template = { id: "TRACK-A", partNo: "TM-1", productName: "OUTER", form: "tracking", packQty: 30, perPage: 3, topRows: "batch", columns: "batch,order", blankRows: 5, photo: "p1", rows: [{ process: "stamping", machine: "8#" }, { process: "Inspection" }] };
const tag = { ...template, templateId: "TRACK-A", productionDate: "2026-12-24", shift: "D", machine: "8# GTX", step: "stamping", orderNo: "MO-1" };

test("templates: import once, read back, edit keeps the picture and replaces the lines", () => {
  const b = backend();
  assert.deepEqual(b.run("importPartTagTemplates_(arg)", { by: "x", photos: { p1: JPG }, templates: [template, { ...template, id: "TRACK-B", partNo: "TM-2" }] }), { added: 2, skipped: 0 });
  assert.deepEqual(b.run("importPartTagTemplates_(arg)", { by: "x", photos: { p1: JPG }, templates: [template] }), { added: 0, skipped: 1 });
  let list = b.run("getPartTagTemplates_()");
  assert.equal(list.length, 2);
  assert.deepEqual(list[0].rows.map((r) => r.process), ["stamping", "Inspection"]);
  assert.equal(list[0].photoId, list[1].photoId);
  assert.equal(b.run("getPartTagPhoto_(arg)", { id: list[0].photoId }), JPG);
  b.run("savePartTagTemplate_(arg)", { by: "y", template: { ...list[0], packQty: "50", rows: [{ process: "stamping 1/2" }, { process: "stamping 2/2" }, { process: "Welding" }] } });
  list = b.run("getPartTagTemplates_()");
  assert.deepEqual(list.map((t) => t.rows.map((r) => r.process)), [["stamping 1/2", "stamping 2/2", "Welding"], ["stamping", "Inspection"]]);
  assert.equal(list[0].packQty, "50"); assert.ok(list[0].photoId);
  assert.throws(() => b.run("savePartTagTemplate_(arg)", { by: "y", template: { ...template, id: "nope" } }), /not found/);
  assert.throws(() => b.run("savePartTagTemplate_(arg)", { by: "", template }), /name is required/);
});

test("tags: one row each, a retry adds nothing, blank quantity stays blank", () => {
  const b = backend();
  const a = b.run("createPartTags_(arg)", { by: "x", requestId: "r1", qtys: [30, 30, ""], tag });
  assert.deepEqual(a.map((t) => [t.id, t.qty, t.no, t.total]), [["T261224-001-01", "30", "1", "3"], ["T261224-001-02", "30", "2", "3"], ["T261224-001-03", "", "3", "3"]].map((r) => [r[0], r[1], +r[2], +r[3]]));
  assert.deepEqual(b.run("createPartTags_(arg)", { by: "x", requestId: "r1", qtys: [30, 30, ""], tag }).map((t) => t.id), a.map((t) => t.id));
  assert.equal(b.run("createPartTags_(arg)", { by: "x", requestId: "r2", qtys: [5], tag })[0].id, "T261224-002-01");
  assert.equal(b.run("getPartTags_({})").length, 4);
  assert.equal(b.run("getPartTags_({q:'002'})").length, 1);
  assert.deepEqual(b.run("getPartTags_({set:'T261224-001'})").map((t) => [t.id, t.tag.partNo]), a.map((t) => [t.id, "TM-1"]));
  assert.equal(b.run("getPartTag_({id:'t261224-001-02'})").tag.rows[0].machine, "8#");
  assert.equal(b.run("getPartTag_({id:'T1'})"), null);
  for (const q of [[-1], ["1.5"], ["abc"], [], Array(201).fill(1)]) assert.throws(() => b.run("createPartTags_(arg)", { by: "x", requestId: "z", qtys: q, tag }));
});

test("update: later steps are saved, a stale copy and a cancelled tag are refused", () => {
  const b = backend();
  const [t] = b.run("createPartTags_(arg)", { by: "x", requestId: "r1", qtys: [30], tag });
  const rows = [{ process: "stamping" }, { process: "Inspection", inspector: "Somchai" }];
  const u = b.run("updatePartTag_(arg)", { by: "y", id: t.id, qty: "29", seenUpdatedAt: "", tag: { ...tag, rows } });
  assert.equal(u.qty, "29"); assert.equal(u.tag.rows[1].inspector, "Somchai"); assert.equal(u.createdBy, "x");
  assert.throws(() => b.run("updatePartTag_(arg)", { by: "z", id: t.id, qty: "1", seenUpdatedAt: "", tag }), /reopen/);
  assert.equal(b.run("updatePartTag_(arg)", { by: "y", id: t.id, void: true }).status, "void");
  assert.throws(() => b.run("updatePartTag_(arg)", { by: "z", id: t.id, qty: "1", seenUpdatedAt: "2026", tag }), /cancelled/);
});
