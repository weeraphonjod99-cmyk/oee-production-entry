import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// A machine without an OEE tab gets one copied from a similar machine, emptied of data.
test("a missing machine tab is made from the closest machine's tab", () => {
  const app = vm.createContext({});
  for (const f of ["Code.gs", "OeeSheetSetup.gs"]) vm.runInContext(readFileSync(new URL(`../google-sheet/${f}`, import.meta.url), "utf8"), app);
  const log = [];
  const mkSheet = (name, last, step) => ({
    name, last, step, getName() { return this.name; }, getLastRow() { return this.last; }, getLastColumn: () => 5, getIndex: () => 3,
    copyTo() { const c = mkSheet(name + " copy", last, step); log.push(["copy", name]); return c; },
    setName(n) { this.name = n; return this; },
    deleteRows(a, n) { log.push(["deleteRows", a, n]); this.last = a - 1; },
    getRange(r, c, nr, nc) {
      return {
        getFormulas: () => [["=ROW()", "", "", "=A4*2", ""]],
        clearContent: () => log.push(["clear", r, c]),
        createTextFinder: (t) => ({ matchEntireCell: () => ({ replaceAllWith: (w) => log.push(["replace", t, w]) }) }),
      };
    },
  });
  const sheets = [mkSheet("1# OCP-80T", 40, true), mkSheet("SW7 LC/NLC BOX", 30, false), mkSheet("Notes", 10, false)];
  const book = { getSheets: () => sheets, setActiveSheet() {}, moveActiveSheet: (i) => log.push(["move", i]) };
  app.getMachineMap = () => ({ "1# ocp-80t": {}, "sw7 lc/nlc box": {} });
  app.getMachines = () => [{ id: "sw6-nlc", name: "SW6 NLC", hasStep: false }];
  app.getOeeLayout = (s) => ({ hasStep: s.step, partNo: 3, date: 2 });
  app.console = { log() {} };
  const sheet = app.createOeeMachineSheet_(book, "SW6 NLC", "sw6-nlc");
  assert.equal(sheet.getName(), "SW6 NLC");
  assert.deepEqual(log[0], ["copy", "SW7 LC/NLC BOX"], "same layout and SW prefix wins");
  assert.ok(log.some((x) => x[0] === "deleteRows" && x[1] === 5 && x[2] === 26), "data rows after the first are removed");
  assert.deepEqual(log.filter((x) => x[0] === "clear").map((x) => x[2]), [2, 3, 5], "first row keeps only formulas");
  assert.ok(log.some((x) => x[0] === "replace" && x[2] === "SW6 NLC"));
  assert.equal(app.createOeeMachineSheet_(book, "Unknown", ""), null, "only listed machines get a tab");
});
