import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function backend() {
  const context = vm.createContext({
    LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) },
    Utilities: { getUuid: () => "generated", formatDate: (d) => d.toISOString().slice(0, 10) },
    console,
  });
  vm.runInContext(readFileSync(new URL("../google-sheet/Code.gs", import.meta.url), "utf8"), context);
  vm.runInContext(readFileSync(new URL("../google-sheet/ProductNames.gs", import.meta.url), "utf8"), context);
  vm.runInContext(readFileSync(new URL("../google-sheet/OeeSlotHistory.gs", import.meta.url), "utf8"), context);
  return context;
}

const key = (app, extra) => app.buildDuplicateOeeLogKey({ date: "2026-12-12", shift: "夜", machineName: "1# OCP-80T", partNo: "P1", step: "-", ...extra });
const tabValues = (extra = {}) => ({ productName: "ARC PLATE", normalMinutes: 600, goodQty: 5000, ngQty: 0, testQty: 0, machineSpeed: 100, cavityQty: 1,
  changeoverMinutes: 0, inspectionMinutes: 0, equipmentRepairMinutes: 0, moldRepairMinutes: 0, materialChangeMinutes: 0, emergencyStopMinutes: 0, meetingMinutes: 0, plannedStopMinutes: 0, ...extra });
const logOf = (extra = {}) => ({ id: "L1", productName: "ARC PLATE", ...tabValues(), workMinutes: 600, minutesPerSlot: 5, newModelMinutes: 0, ...extra });

test("first sync only records the tab, it never changes logs", () => {
  const app = backend();
  const plan = app.planMachineSheetSync_({}, null, [{ row: 2, key: key(app), log: logOf() }]);
  assert.equal(plan.updates.length + plan.removals.length, 0);
});

test("a row removed from the tab removes its log; a log that never had a tab row stays", () => {
  const app = backend();
  const gone = key(app), never = key(app, { partNo: "OLD" });
  const plan = app.planMachineSheetSync_({}, [gone], [{ row: 2, key: gone, log: logOf() }, { row: 3, key: never, log: logOf({ id: "L2" }) }]);
  assert.equal(plan.removals.map((e) => e.log.id).join(), "L1");
  assert.equal(plan.updates.length, 0);
});

test("an edited quantity or minute in the tab updates the log and its work minutes", () => {
  const app = backend();
  const k = key(app);
  const plan = app.planMachineSheetSync_({ [k]: tabValues({ goodQty: 4800, ngQty: 12, equipmentRepairMinutes: 30 }) }, [k], [{ row: 5, key: k, log: logOf() }]);
  assert.equal(plan.updates.length, 1);
  const u = plan.updates[0];
  assert.equal(u.row, 5);
  assert.equal(u.log.goodQty, 4800);
  assert.equal(u.log.ngQty, 12);
  assert.equal(u.log.equipmentRepairMinutes, 30);
  assert.equal(u.log.workMinutes, 630);
  assert.equal(u.log.timeSlots, 126);
  assert.equal([...u.changed].sort().join(), "equipmentRepairMinutes,goodQty,ngQty");
});

test("unchanged rows and ambiguous duplicate logs are left alone", () => {
  const app = backend();
  const k = key(app);
  assert.equal(app.planMachineSheetSync_({ [k]: tabValues() }, [k], [{ row: 2, key: k, log: logOf() }]).updates.length, 0);
  assert.equal(app.planMachineSheetSync_({ [k]: tabValues({ goodQty: 1 }) }, [k], [{ row: 2, key: k, log: logOf() }, { row: 3, key: k, log: logOf({ id: "L2" }) }]).updates.length, 0);
});

test("tab rows are read by key and the same job twice is summed", () => {
  const app = backend();
  const layout = { date: 2, shift: 3, productName: 4, partNo: 5, hasStep: false, normalSlot: 7, downtimeStart: 8, goodQty: 25, ngQty: 26, testQty: 27, theoreticalImpulse: 30, cavityQty: 31 };
  const row = (part, good) => { const r = Array(31).fill(""); r[1] = "2026-12-12"; r[2] = "夜"; r[3] = "ARC PLATE"; r[4] = part; r[6] = 300; r[9] = 15; r[24] = good; r[29] = 100; r[30] = 1; return r; };
  const data = [row("P1", 3000), row("P1", 2000), row("", 9), row("P2", 7)];
  const sheet = { getLastRow: () => 3 + data.length, getRange: () => ({ getValues: () => data }) };
  const tab = app.readMachineTabRows_(sheet, layout, { name: "1# OCP-80T" });
  assert.deepEqual(Object.keys(tab).length, 2);
  assert.equal(tab[key(app)].goodQty, 5000);
  assert.equal(tab[key(app)].normalMinutes, 600);
  assert.equal(tab[key(app)].equipmentRepairMinutes, 30);
});

test("part specs return the latest speed and cavity per Part No. from the machine tab", () => {
  const app = backend();
  const layout = { date: 2, shift: 3, productName: 4, partNo: 5, hasStep: false, theoreticalImpulse: 30, cavityQty: 31 };
  const row = (date, part, speed, cavity) => { const r = Array(31).fill(""); r[1] = date; r[3] = "ARC"; r[4] = part; r[29] = speed; r[30] = cavity; return r; };
  const data = [row("2026-11-05", "P1", 110, 8), row("2026-10-01", "P1", 90, 4), row("2026-12-01", "P2", 0, 2), row("2026-12-02", "P3", 50, 1)];
  app.getWorkbook = () => ({});
  app.findOeeMachineSheet = () => ({ getLastRow: () => 3 + data.length, getRange: () => ({ getValues: () => data }) });
  app.getOeeLayout = () => layout;
  const parts = app.getMachinePartSpecs_({ machineName: "1# OCP-80T" });
  const p1 = parts.find((p) => p.partNo === "P1");
  assert.equal(parts.length, 2);
  assert.equal(p1.machineSpeed, 110);
  assert.equal(p1.cavityQty, 8);
  assert.equal(p1.lastDate, "2026-11-05");
});

test("a speed fixed in the machine tab is copied to the 2-hour time records and their targets", () => {
  const app = backend();
  const tab = { [app.buildDuplicateOeeLogKey({ date: "2026-12-14", shift: "白", machineName: "12# 200T", partNo: "NVE96543", step: "3" })]: tabValues({ machineSpeed: 3, cavityQty: 1 }) };
  const headers = ["submissionId", "productionDate", "shift", "machineId", "machineName", "block", "startTime", "endTime", "activityCode", "activityLabel", "minutes",
    "productName", "partNo", "step", "machineSpeed", "cavityQty", "goodQty", "ngQty", "testQty", "speedTargetQty"];
  const row = (extra) => headers.map((h) => String(({ productionDate: "2026-12-14", shift: "day", machineName: "12# 200T", activityCode: "A", minutes: "120",
    partNo: "NVE96543", step: "3", machineSpeed: "0.3", cavityQty: "1", speedTargetQty: "36", ...extra })[h] ?? ""));
  const rows = [row(), row({ activityCode: "C", minutes: "20", speedTargetQty: "" }), row({ shift: "night" }), row({ partNo: "OTHER" }), row({ machineName: "11# 200T" }), row({ machineSpeed: "3", speedTargetQty: "360" })];
  const changes = app.planTimeRecordSpeedSync_(tab, headers, rows, "12# 200T", true);
  assert.equal(JSON.stringify(changes), JSON.stringify([
    { row: 2, values: { machineSpeed: 3, speedTargetQty: 360 } },
    { row: 3, values: { machineSpeed: 3 } },
  ]));
});

test("part specs list every Step + Tooling No. pair from history and the registered molds", () => {
  const app = backend();
  const layout = { date: 2, shift: 3, productName: 4, partNo: 5, step: 6, hasStep: true, toolingNo: 7, theoreticalImpulse: 30, cavityQty: 31 };
  const row = (date, step, tool, speed) => { const r = Array(31).fill(""); r[1] = date; r[3] = "Gland plate"; r[4] = "BRU53717"; r[5] = step; r[6] = tool; r[29] = speed; r[30] = 1; return r; };
  const data = [row("2026-12-01", "2/3", "D25.TL.072", 3), row("2026-12-10", "2/3", "D25.TL.072", 3.2), row("2026-12-05", "1/3", "D25.TL.071", 4), row("2026-12-14", "2/3", "", 0.3)];
  const parts = app.buildMachinePartSpecs_(data, layout, app.getToolingRegistryByPart_());
  assert.equal(parts.length, 1);
  const p = parts[0];
  assert.equal(p.step, "2/3");
  assert.equal(p.lastDate, "2026-12-14");
  assert.deepEqual([...p.combos].map((c) => `${c.step}|${c.toolingNo}|${c.machineSpeed}|${c.count}`), ["2/3||0.3|1", "2/3|D25.TL.072|3.2|2", "1/3|D25.TL.071|4|1"]);
  assert.deepEqual([...p.registeredTooling].sort(), ["D25.TL.071", "D25.TL.072", "D25.TL.073"]);
});
