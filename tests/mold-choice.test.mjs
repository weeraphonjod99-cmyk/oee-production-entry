import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = (f) => readFileSync(new URL(`../google-sheet/${f}`, import.meta.url), "utf8");
const code = read("Code.gs");
const take = (name) => code.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}\\n`))[0];
const plain = (v) => JSON.parse(JSON.stringify(v));

function fakeSheet(rows, columns) {
  const log = [];
  return {
    rows, log,
    getLastRow: () => rows.length, getLastColumn: () => Math.max(...rows.map((r) => r.length)), getMaxColumns: () => columns,
    insertColumnsAfter(at, n) { columns += n; log.push("insert"); }, clearContents() { log.push("clear"); rows.length = 0; },
    getRange(r, c, nr, nc) {
      assert.ok(c + nc - 1 <= columns, "range outside the sheet");
      return {
        getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => rows[r - 1 + i]?.[c - 1 + j] ?? "")),
        setValues(v) { log.push(`set ${r},${c}`); v.forEach((row, i) => row.forEach((x, j) => { (rows[r - 1 + i] = rows[r - 1 + i] || [])[c - 1 + j] = x; })); },
      };
    },
  };
}

test("a new last column only gets its header; the rows are not rewritten", () => {
  const app = vm.createContext({}); vm.runInContext(take("migrateHeaders"), app);
  const sheet = fakeSheet([["id", "qty"], ["a", 1], ["b", 2]], 2);
  app.migrateHeaders(sheet, ["id", "qty", "toolingNo"]);
  assert.deepEqual(plain(sheet.rows), [["id", "qty", "toolingNo"], ["a", 1], ["b", 2]]);
  assert.deepEqual(sheet.log, ["insert", "set 1,3"]);
  app.migrateHeaders(sheet, ["id", "qty", "toolingNo"]);
  assert.equal(sheet.log.length, 2);
});

test("a changed header order still rebuilds the sheet", () => {
  const app = vm.createContext({}); vm.runInContext(take("migrateHeaders"), app);
  const sheet = fakeSheet([["qty", "id"], [1, "a"]], 5);
  app.migrateHeaders(sheet, ["id", "qty", "toolingNo"]);
  assert.deepEqual(plain(sheet.rows), [["id", "qty", "toolingNo"], ["a", 1, ""]]);
});

test("block rows keep their mold in the last column", () => {
  const app = vm.createContext({ sheet: null });
  vm.runInContext(code.match(/const SHIFT_BLOCK_HEADERS = [\s\S]*?\n};\n/)[0] + read("OrderOutput.gs") + take("appendShiftBlockRows_"), app);
  let saved; const range = { setNumberFormat() { return this; }, setValues(v) { saved = v; } };
  app.ensureShiftBlockSheet_ = () => ({ getLastRow: () => 1, getRange: () => range });
  app.appendShiftBlockRows_("s1", { toolingNo: " D23.TL.137 ", submittedAt: "t", cavityQty: 2 }, [{ code: "A", minutes: 120, machineSpeed: 110, goodQty: 1, ngQty: 0, testQty: 0 }]);
  const H = vm.runInContext("SHIFT_BLOCK_HEADERS", app);
  assert.equal(saved[0].length, H.length);
  assert.equal(saved[0][H.indexOf("toolingNo")], "D23.TL.137");
  assert.equal(saved[0][H.indexOf("submittedAt")], "t");
});

test("a mold registered for two parts is offered for each", () => {
  const app = vm.createContext({}); vm.runInContext(take("toolingPartKey_") + take("getToolingRegistryByPart_"), app);
  app.toolingRegistryRows_ = () => [{ toolingNo: "COS", partNo: "48187055AA&48187255AA" }, { toolingNo: "D21.TL.38", partNo: "51207070" }, { toolingNo: "Z", partNo: "SB-068-1/2" }];
  const r = plain(app.getToolingRegistryByPart_());
  assert.deepEqual(r["48187255aa"], ["COS"]); assert.deepEqual(r["48187055aa"], ["COS"]); assert.deepEqual(r["51207070"], ["D21.TL.38"]);
  assert.equal(r["2"], undefined);
});
