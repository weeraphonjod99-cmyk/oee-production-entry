import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const app = vm.createContext({ console });
vm.runInContext(readFileSync(new URL("../google-sheet/PartSpellingCleanup.gs", import.meta.url), "utf8"), app);
const plain = (v) => JSON.parse(JSON.stringify(v));
const rows = (n, r) => Array.from({ length: n }, () => ({ ...r }));

test("spellings follow the most-used history; a rare short Part No. becomes the usual one for its mold", () => {
  const plans = plain(app.planPartSpellingFixes_([
    { id: "8", rows: [
      ...rows(5, { partNo: "TM-860A-1", productName: "OUTER", toolingNo: "Q24.TS.020" }),
      { partNo: "TM-860", productName: "OUTER", toolingNo: "Q.24TS.020" },
      ...rows(3, { partNo: "BRU53717", productName: "Gland plate", toolingNo: "D25.TL.071" }),
      ...rows(4, { partNo: "SB-092C-1", productName: "A", toolingNo: "" }),
      ...rows(4, { partNo: "SB-092C-1-1-4", productName: "B", toolingNo: "" }),
    ] },
    { id: "1rw", rows: [
      { partNo: "Bru53717", productName: "gland  plate", toolingNo: "D25.TL.071" },
      ...rows(2, { partNo: "7000", productName: "X", toolingNo: "T-1" }),
      ...rows(2, { partNo: "7000-AA", productName: "Y", toolingNo: "T-1" }),
    ] },
  ]));
  assert.deepEqual(plans["8"], { part: { "TM-860": "TM-860A-1" }, tool: { "Q.24TS.020": "Q24.TS.020" }, name: {} });
  assert.deepEqual(plans["1rw"], { part: { Bru53717: "BRU53717" }, tool: {}, name: { "BRU53717\u0001gland  plate": "Gland plate" } });
  assert.deepEqual(plain(app.applyPartSpellingPlan_(plans["8"], { partNo: "TM-860", productName: "OUTER", toolingNo: "Q.24TS.020" })), { partNo: "TM-860A-1", toolingNo: "Q24.TS.020" });
  assert.deepEqual(plain(app.applyPartSpellingPlan_(plans["1rw"], { partNo: "Bru53717", productName: "gland  plate" })), { partNo: "BRU53717", productName: "Gland plate" });
});

test("a new submission takes the machine's usual spelling", () => {
  const history = [
    ...rows(5, { partNo: "TM-860A-1", productName: "OUTER", toolingNo: "Q24.TS.020" }),
    ...rows(2, { partNo: "TM-867A-1", productName: "ACTUATOR CUP", toolingNo: "24-TER021" }),
  ];
  const out = plain(app.canonicalizeSubmissionPartsFromRows_({ partNo: "TM-860", productName: "outer", toolingNo: "Q.24TS.020", goodQty: 5 }, history));
  assert.deepEqual(out, { partNo: "TM-860A-1", productName: "OUTER", toolingNo: "Q24.TS.020", goodQty: 5 });
  const fresh = plain(app.canonicalizeSubmissionPartsFromRows_({ partNo: "NEW-1", productName: "New", toolingNo: "Z-9" }, history));
  assert.deepEqual(fresh, { partNo: "NEW-1", productName: "New", toolingNo: "Z-9" });
});
