import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const { compact } = vm.runInNewContext(`${fs.readFileSync(new URL("../docs/kingdee-worker.js", import.meta.url), "utf8")};({ compact })`);
const plain = (v) => JSON.parse(JSON.stringify(v));
const fields = ["moNumber", "docStatus", "department", "productCode", "productName", "taskStatus", "materialCode", "materialName", "specification", "unit", "orderQty", "demandQty", "ppbomIssuedQty", "directTransferQty"];
const issue = { snapshotAt: "2026-12-24T06:20:00Z", fields, rows: [
  ["MO-20261224-000001", "Approved", "Stamping", "P1", "Plate", "Start", "M1", "Coil", "2.0mm", "KG", 100, 50, 10, 30],
  ["MO-20261224-000001", "Approved", "Stamping", "P1", "Plate", "Start", "M2", "Nut", "", "EA", 100, 100, 100, 0],
  ["MO-20261223-000009", "Approved", "Welding", "P2", "Box", "Complete", "P1", "Plate", "", "EA", 5, 5, 5, 0],
] };
const exec = { snapshotAt: "2026-12-24T06:10:00Z", executionByMo: { "MO-20261224-000001": { specification: "BRU1", reportQty: 40, qcConformingQty: 38, qcScrapQty: 2, warehouseReceivedQty: 20, reportLots: [{ docNo: "R1", lotNumber: "L1", status: "Approved", reportQty: 40, qcQty: 38, scrapQty: 2, receiptQty: 20, createdAt: "2026-12-24 12:37:17" }] } } };
const onhand = { snapshotAt: "2026-12-24T06:20:00Z", inventory: [
  { partCode: "P2", partName: "Box", specification: "NVE2", warehouse: "W1", storage: "A-01", lotNumber: "L9", onHandQty: 7, unit: "EA", status: "Available" },
  { partCode: "M1", partName: "Coil", specification: "2.0mm", warehouse: "W1", storage: "", lotNumber: "L8", onHandQty: 0, unit: "KG", status: "Available" },
] };

test("orders carry their report, receipt and material numbers", () => {
  const d = plain(compact(issue, exec, onhand));
  assert.equal(d.at, "2026-12-24T06:10:00Z", "the oldest of the three files is the time shown");
  assert.deepEqual(d.orders.map((o) => o.mo), ["MO-20261224-000001", "MO-20261223-000009"]);
  const [a, b] = d.orders;
  assert.deepEqual([a.day, a.spec, a.qty, a.rep, a.qc, a.scrap, a.wh], ["2026-12-24", "BRU1", 100, 40, 38, 2, 20]);
  assert.deepEqual(a.mats, [["M1", "KG", 50, 30], ["M2", "EA", 100, 100]]);
  assert.deepEqual(a.lots, [["R1", "L1", 1, 40, 38, 2, 20, "2026-12-24 12:37"]]);
  assert.equal(b.spec, "NVE2"); assert.equal(b.rep, 0); assert.deepEqual(b.mats, [["P1", "EA", 5, 5]], "closed orders keep what was issued");
  assert.deepEqual(d.stock, [["P2", 0, "A-01", "L9", 7, "EA", "Available"]]);
});

test("a changed file layout is an error, not wrong numbers", () => {
  assert.throws(() => compact({ ...issue, fields: fields.map((f) => f === "demandQty" ? "need" : f) }, exec, onhand), /demandQty/);
  assert.throws(() => compact(issue, {}, onhand), /layout/);
});

test("good pieces leave out the NG, whichever way the report counts it", () => {
  const src = fs.readFileSync(new URL("../docs/production-orders.js", import.meta.url), "utf8");
  const orderGood = vm.runInNewContext(`${src.match(/const goodOf = .*\n/)[0]}${src.match(/function orderGood\(o\) .*\n/)[0]};orderGood`);
  const lot = (rep, qc, ng) => ["", "", 1, rep, qc, ng, 0, ""];
  assert.equal(orderGood({ rep: 200, qc: 195, scrap: 10, lots: [lot(100, 100, 5), lot(100, 95, 5)] }), 190);
  assert.equal(orderGood({ rep: 21, qc: 21, scrap: 21, lots: [lot(21, 21, 21)] }), 0);
  assert.equal(orderGood({ rep: 50, qc: 40, scrap: 0, lots: [] }), 40);
});
