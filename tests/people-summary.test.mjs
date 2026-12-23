import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const context = vm.createContext({ console });
vm.runInContext(readFileSync("google-sheet/SortingReports.gs", "utf8"), context);
const slim = (raw, fields, photo) => JSON.parse(JSON.stringify(vm.runInContext("slimPeopleRows_", context)(raw, vm.runInContext(fields, context), photo)));

test("people rows keep only the listed fields, never the certificates or the picture data", () => {
  const rows = slim([null, { id: "7", thaiName: "ก", section: "Press", photoData: "data:image/png;base64,AAAA", certifications: [{ file: "x".repeat(5000) }], phone: "08" }], "PEOPLE_SUMMARY_FIELDS_", true);
  assert.deepEqual(rows, [{ id: "7", thaiName: "ก", section: "Press", _key: "1", hasPhoto: true }]);
});

test("former rows take their key as id and keep the resignation dates", () => {
  const rows = slim({ "55": { section: "Welding", resignationDate: "2026-01-02", archived: true, resignationReason: "x" } }, "PEOPLE_FORMER_FIELDS_", false);
  assert.deepEqual(rows, [{ section: "Welding", resignationDate: "2026-01-02", archived: true, id: "55" }]);
});
