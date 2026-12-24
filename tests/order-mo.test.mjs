import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const code = read("google-sheet/Code.gs"), orders = read("google-sheet/OrderOutput.gs");
const take = (name) => code.match(new RegExp(`function ${name}\\([\\s\\S]*?\\n}\\n`))[0];
const plain = (v) => JSON.parse(JSON.stringify(v));
const headers = code.match(/const SHIFT_BLOCK_HEADERS = [\s\S]*?\n};\n/)[0];

test("block rows keep their order in the last column; none stays empty", () => {
  const app = vm.createContext({}); vm.runInContext(headers + orders + take("appendShiftBlockRows_"), app);
  let saved; const range = { setNumberFormat() { return this; }, setValues(v) { saved = v; } };
  app.ensureShiftBlockSheet_ = () => ({ getLastRow: () => 1, getRange: () => range });
  const H = vm.runInContext("SHIFT_BLOCK_HEADERS", app), row = [{ code: "A", minutes: 120, machineSpeed: 110, goodQty: 1, ngQty: 0, testQty: 0 }];
  assert.deepEqual(plain(H.slice(-3)), ["toolingNo", "moNo", "materialCode"]);
  app.appendShiftBlockRows_("s1", { moNo: " mo-20261217-005258 ", materialCode: "5001cy00030 " }, row);
  assert.equal(saved[0].length, H.length); assert.deepEqual(plain(saved[0].slice(-2)), ["MO-20261217-005258", "5001CY00030"]);
  app.appendShiftBlockRows_("s2", {}, row); assert.deepEqual(plain(saved[0].slice(-2)), ["", ""]);
});

test("output is added up per order, day, shift, machine and part", () => {
  const app = vm.createContext({ formatRecordDate: String, toOriginalShift: (s) => s === "night" ? "夜" : "白" }); vm.runInContext(headers + orders, app);
  const h = ["productionDate", "shift", "machineName", "partNo", "goodQty", "ngQty", "testQty", "moNo"];
  assert.deepEqual(plain(app.orderOutputRows_([h, ["2026-12-23", "day", "10#", "P", 700, 3, 0, "MO-1"], ["2026-12-23", "day", "10#", "P", 720, 0, 1, "MO-1"], ["2026-12-23", "night", "10#", "P", 5, 0, 0, "MO-1"], ["2026-12-23", "day", "10#", "P", 9, 0, 0, ""], ["2026-12-23", "day", "10#", "P", 0, 0, 0, "MO-1"]])),
    [["MO-1", "2026-12-23", "d", "10#", "P", 1420, 3, 1], ["MO-1", "2026-12-23", "n", "10#", "P", 5, 0, 0]]);
  assert.deepEqual(plain(app.orderOutputRows_([h.slice(0, 7), ["2026-12-23", "day", "10#", "P", 700, 3, 0]])), []);
});

test("orders are matched to a part, this machine's line first", async () => {
  const win = {}, list = [
    { mo: "MO-20261203-004481", day: "2026-12-03", doc: "Approved", dept: "Painting Production Line", code: "5", name: "Coat", spec: "75170145", qty: 250, rep: 199 },
    { mo: "MO-20261120-003838", day: "2026-11-20", doc: "Approved", dept: "Electrical Stamping Production Line", code: "5", name: "Stamp", spec: "75170145", qty: 100, rep: 100 },
    { mo: "MO-20261217-005258", day: "2026-12-17", doc: "Approved", dept: "Electrical Stamping Production Line", code: "5", name: "Stamp", spec: "75170145-AA", qty: 3000, rep: 700 },
    { mo: "MO-20261217-000001", day: "2026-12-17", doc: "Approved", dept: "Electrical Stamping Production Line", code: "6", name: "Other", spec: "BRU1", qty: 10, rep: 0 },
  ];
  vm.runInNewContext(read("docs/mo-orders.js"), { window: win, caches: { open: async () => ({ match: async () => ({ json: async () => ({ at: "2026-12-24T00:00:00Z", orders: list }) }) }) }, localStorage: { getItem: () => String(Date.now()), setItem() {} } });
  await win.JRTL_MO.load();
  assert.deepEqual(plain(win.JRTL_MO.forPart("75170145", "10# OCP-260 T").map((o) => o.mo.slice(-4))), ["5258", "3838", "4481"]);
  assert.equal(win.JRTL_MO.get(" mo-20261217-005258").left, 2300);
  assert.equal(win.JRTL_MO.brief("MO-1"), "");
  assert.deepEqual(plain(win.JRTL_MO.codes("75170145", "10# OCP-260 T").map((o) => o.code)), ["5", "6"]);
  assert.equal(win.JRTL_MO.forCode("5")[0].mo, "MO-20261217-005258");
});

test("the light order list leaves out closed orders", () => {
  const { light } = vm.runInNewContext(`${read("docs/kingdee-worker.js")};({ light })`);
  const o = { mo: "a", day: "", doc: "", dept: "", code: "", name: "", spec: "", qty: 1, rep: 0 };
  assert.deepEqual(plain(light({ at: "t", orders: [{ ...o, task: "Start", mats: [1] }, { ...o, task: "Complete" }] })), { at: "t", orders: [o] });
});
