import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function fakeSheet() {
  const rows = [];
  return {
    rows,
    getLastRow: () => rows.length,
    getMaxRows: () => Math.max(1000, rows.length),
    getRange(r, c, nr = 1, nc = 1) {
      return {
        setValues(v) { v.forEach((row, i) => { rows[r - 1 + i] = rows[r - 1 + i] || []; row.forEach((x, j) => { rows[r - 1 + i][c - 1 + j] = x; }); }); return this; },
        getDisplayValues() { return Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String((rows[r - 1 + i] || [])[c - 1 + j] ?? ""))); },
        setNumberFormat() { return this; }, setFontWeight() { return this; },
      };
    },
    setFrozenRows() {},
  };
}

function backend() {
  const sheets = {};
  let n = 0;
  const context = vm.createContext({
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { formatDate: (d) => new Date(d).toISOString().slice(0, 19), getUuid: () => `id-${String(++n).padStart(4, "0")}-xxxxxxxx` },
    ensureSheetSize() {},
    getWorkbook: () => ({
      getSheetByName: (name) => sheets[name] || null,
      insertSheet: (name) => (sheets[name] = fakeSheet()),
    }),
  });
  vm.runInContext(readFileSync(new URL("../google-sheet/SpareParts.gs", import.meta.url), "utf8"), context);
  context.sheets = sheets;
  return context;
}

const punch = { code: "pn-6x40", name: "Punch Ø6 x 40", category: "die", minStock: 5, maxStock: 20, unitCost: 350, stock: 8, usedFor: "D25.TL.072" };

test("new part keeps opening stock as a count move; code is upper-cased", () => {
  const app = backend();
  const part = app.saveSparePart_({ part: punch, by: "ช่าง A" });
  assert.equal(part.code, "PN-6X40");
  assert.equal(part.stock, 8);
  const data = app.getSpareParts_({});
  assert.equal(data.parts.length, 1);
  assert.equal(data.moves.length, 1);
  assert.equal(data.moves[0].type, "count");
  assert.equal(data.moves[0].stockAfter, 8);
});

test("editing a part never changes its stock and duplicate codes are refused", () => {
  const app = backend();
  const part = app.saveSparePart_({ part: punch, by: "A" });
  const edited = app.saveSparePart_({ part: { ...punch, id: part.id, name: "Punch 6x40 SKH51", stock: 999 }, by: "B" });
  assert.equal(edited.stock, 8);
  assert.equal(edited.name, "Punch 6x40 SKH51");
  assert.throws(() => app.saveSparePart_({ part: { ...punch, name: "copy" }, by: "A" }), /ซ้ำ|already used/);
  assert.throws(() => app.saveSparePart_({ part: { ...punch, code: "X", minStock: 10, maxStock: 2 }, by: "A" }), /Max stock/);
});

test("receive, issue and count update stock and log each move", () => {
  const app = backend();
  const part = app.saveSparePart_({ part: punch, by: "A" });
  let r = app.moveSparePart_({ move: { type: "in", partId: part.id, qty: 10, unitCost: 400, by: "A", refNo: "PO-1" } });
  assert.equal(r.part.stock, 18);
  assert.equal(r.part.unitCost, 400);
  r = app.moveSparePart_({ move: { type: "out", partId: part.id, qty: 3, by: "B", refType: "die", refNo: "D25.TL.072", reason: "แตก / Broken", date: "2026-12-16" } });
  assert.equal(r.part.stock, 15);
  assert.equal(r.move.date, "2026-12-16");
  assert.throws(() => app.moveSparePart_({ move: { type: "out", partId: part.id, qty: 99, by: "B", refNo: "X" } }), /Not enough stock/);
  assert.throws(() => app.moveSparePart_({ move: { type: "out", partId: part.id, qty: 1, by: "B" } }), /die or machine/);
  assert.throws(() => app.moveSparePart_({ move: { type: "in", partId: part.id, qty: 0, by: "B" } }), /more than 0/);
  r = app.moveSparePart_({ move: { type: "count", partId: part.id, qty: 12, by: "C" } });
  assert.equal(r.part.stock, 12);
  assert.equal(r.move.qty, -3);
  const data = app.getSpareParts_({});
  assert.equal(data.parts[0].stock, 12);
  assert.deepEqual(data.moves.map((m) => m.type), ["count", "in", "out", "count"]);
});

test("import adds new codes, updates existing ones and reports bad rows", () => {
  const app = backend();
  app.saveSparePart_({ part: punch, by: "A" });
  const r = app.importSpareParts_({ by: "A", rows: [
    { code: "PN-6X40", name: "Punch renamed", stock: 50 },
    { code: "SP-01", name: "Spring 20x50", category: "die", stock: 4 },
    { code: "", name: "no code" },
  ] });
  assert.equal(r.added, 1);
  assert.equal(r.updated, 1);
  assert.equal(r.errorCount, 1);
  const parts = app.getSpareParts_({}).parts;
  assert.equal(parts.find((p) => p.code === "PN-6X40").stock, 8);
  assert.equal(parts.find((p) => p.code === "PN-6X40").name, "Punch renamed");
  assert.equal(parts.find((p) => p.code === "SP-01").stock, 4);
});
