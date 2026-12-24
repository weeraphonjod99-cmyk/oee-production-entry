// Reads the Kingdee files that the factory's warehouse app (jrh91234/pda-location-scan) also uses. The Material
// Planner publishes them about every 10 minutes: production orders with their materials, production reports with
// QC and warehouse receipts, and stock on hand. ~24 MB of text, so it is read here, off the page, and only the
// part the page needs is sent back. Read only.
"use strict";
const SOURCES = ["https://raw.githubusercontent.com/somrudeebanthao09/OnHand-Inventory-Planner/main/", "https://somrudeebanthao09.github.io/OnHand-Inventory-Planner/"];
const text = (v) => String(v ?? "").trim(), number = (v) => { const n = Number(v); return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0; };

// → { at, orders: [{ mo, day, doc, task, dept, code, name, spec, qty, rep, qc, scrap, wh, lots, mats }], whs: [name],
//     stock: [[code, whIndex, bin, lot, qty, unit, status]], items: { code: [name, spec] } }
// lots: [[document, lot, approved, reported, qc, scrap, received, time]]; mats: [[code, unit, needed, issued]]
function compact(issue, exec, onhand) {
  const ix = {}; (issue.fields || []).forEach((f, i) => { ix[f] = i; });
  for (const f of ["moNumber", "docStatus", "taskStatus", "productCode", "orderQty", "materialCode", "demandQty", "ppbomIssuedQty", "directTransferQty"]) if (ix[f] === undefined) throw new Error(`Missing column ${f}`);
  if (!Array.isArray(issue.rows) || !exec.executionByMo || !Array.isArray(onhand.inventory)) throw new Error("Unknown file layout");
  const items = {}, whs = [], whAt = new Map(), stock = [];
  const item = (code, name, spec) => { if (!code) return; const t = items[code] || (items[code] = ["", ""]); if (!t[0]) t[0] = text(name); if (!t[1]) t[1] = text(spec); };
  for (const r of onhand.inventory) {
    const code = text(r.partCode || r.materialCode), qty = number(r.onHandQty ?? r.onHand), wh = text(r.warehouse); if (!code) continue;
    item(code, r.partName || r.materialName, r.specification); if (!(qty > 0)) continue;
    if (!whAt.has(wh)) { whAt.set(wh, whs.length); whs.push(wh); }
    stock.push([code, whAt.get(wh), text(r.storage), text(r.lotNumber), qty, text(r.unit), text(r.status)]);
  }
  const orders = new Map(), reports = exec.executionByMo;
  for (const r of issue.rows) {
    const mo = text(r[ix.moNumber]); if (!mo) continue;
    let o = orders.get(mo);
    if (!o) {
      const x = reports[mo] || {}, d = /(\d{4})(\d\d)(\d\d)/.exec(mo), code = text(r[ix.productCode]);
      item(code, r[ix.productName], x.specification);
      o = { mo, day: d ? `${d[1]}-${d[2]}-${d[3]}` : "", doc: text(r[ix.docStatus]), task: text(r[ix.taskStatus]), dept: text(r[ix.department]), code, name: text(r[ix.productName]), spec: text(x.specification), qty: number(r[ix.orderQty]),
        rep: number(x.reportQty), qc: number(x.qcConformingQty), scrap: number(x.qcScrapQty), wh: number(x.warehouseReceivedQty), mats: [],
        lots: (x.reportLots || []).map((l) => [text(l.docNo), text(l.lotNumber), text(l.status) === "Approved" ? 1 : 0, number(l.reportQty), number(l.qcQty), number(l.scrapQty), number(l.receiptQty), text(l.createdAt).slice(0, 16)]) };
      orders.set(mo, o);
    }
    const m = text(r[ix.materialCode]); item(m, r[ix.materialName], r[ix.specification]);
    // Issued with the order's own issue slip or by direct transfer, whichever Kingdee shows as more (as in the warehouse app).
    if (m) o.mats.push([m, text(r[ix.unit]), number(r[ix.demandQty]), Math.max(number(r[ix.ppbomIssuedQty]), number(r[ix.directTransferQty]))]);
  }
  const list = [...orders.values()];
  for (const o of list) if (!o.spec) o.spec = items[o.code]?.[1] || "";
  const at = [issue.snapshotAt, exec.snapshotAt, onhand.snapshotAt].map(text).filter(Boolean).sort()[0] || "";
  return { at, orders: list.sort((a, b) => a.mo < b.mo ? 1 : -1), whs, stock, items };
}

// Only what choosing an order needs (mo-orders.js): the orders that are not closed, without stock and materials.
const light = (d) => ({ at: d.at, orders: d.orders.filter((o) => o.task !== "Complete").map(({ mo, day, doc, dept, code, name, spec, qty, rep }) => ({ mo, day, doc, dept, code, name, spec, qty, rep })) });
async function loadLight(known) {
  const files = await Promise.all(["ProductionMaterialIssueSeed.js", "ProductionExecutionSeed.js"].map(file));
  const mark = files.map(stamp).join("|"); if (mark === known) return { same: true };
  return { data: { ...light(compact(...files.map(parse), { inventory: [] })), mark } };
}

async function file(name) {
  let last;
  for (const base of SOURCES) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 60000);
    try {
      const res = await fetch(base + name, { cache: "no-cache", signal: ctl.signal }); if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (e) { last = e; } finally { clearTimeout(timer); }
  }
  throw last;
}
const parse = (t) => JSON.parse(t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1));
const stamp = (t) => /"snapshotAt"\s*:\s*"([^"]+)"/.exec(t.slice(0, 2000))?.[1] || String(t.length);
let seen = "";
async function load(known) {
  const files = await Promise.all(["ProductionMaterialIssueSeed.js", "ProductionExecutionSeed.js", "OnHandSeed.js"].map(file));
  // "2|": the copy with the materials of closed orders; an older copy on the device is replaced.
  const mark = "2|" + files.map(stamp).join("|"); if (mark === (seen || known)) { seen = mark; return { same: true }; }
  const data = compact(...files.map(parse)); data.mark = seen = mark;
  return { data };
}
if (typeof self !== "undefined") self.onmessage = (e) => (e.data.light ? loadLight : load)(e.data.known).then((r) => self.postMessage(r), (x) => self.postMessage({ error: String(x?.message || x) }));
