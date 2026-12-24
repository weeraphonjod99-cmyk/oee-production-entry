// Spare parts store (docs/spare-parts.js): spare parts for dies, presses and other equipment.
//
// Two tabs in the main workbook:
//   "อะไหล่ / Spare parts"            one row per part (code, name, stock, min/max, cost, location…)
//   "อะไหล่เข้า-ออก / Spare part moves" one row per receive / issue / stock count
// Stock is only changed by a move, so every change has a date, a person and a reason. Editing a
// part changes its details, never its stock (except the opening stock of a new part, which is
// written as a count move).
//
// GET  ?action=spareParts[&days=]                       parts + moves of the last `days` (default 365)
// POST {action:"saveSparePart",   payload:{part, by}}   create, or update by id
// POST {action:"moveSparePart",   payload:{move}}       move.type in | out | count
// POST {action:"importSpareParts", payload:{rows, by[, openingDate]}}  add or update many parts by code
// POST {action:"saveSparePartPhotos", payload:{partId, add:[{name,data}], remove:[fileId], by}}
//      photos are JPEG files in the Drive folder "JRTL-PS · รูปอะไหล่ / Spare part photos" (view with link)
// POST {action:"importSpareMoves", payload:{moves, by}} past receives / issues, skipping ids already in
// POST {action:"createSparePOs" | "setSparePOStatus"}    purchase orders (see the end of this file)

const SPARE_PART_SHEET_ = "อะไหล่ / Spare parts";
const SPARE_MOVE_SHEET_ = "อะไหล่เข้า-ออก / Spare part moves";
const SPARE_PART_HEADERS_ = [
  "id", "code", "name", "category", "spec", "unit", "location", "stock", "minStock", "maxStock",
  "unitCost", "supplier", "leadDays", "usedFor", "note", "active", "createdAt", "updatedAt", "updatedBy", "photoIds",
  "issueLimit", "limitPeriod",
];
// Issue limit: at most issueLimit per person (employee ID in the move's "name (ID)") in one day, week or month.
const SPARE_LIMIT_PERIODS_ = ["day", "week", "month"];
const SPARE_MOVE_HEADERS_ = [
  "id", "at", "date", "type", "partId", "code", "name", "qty", "stockBefore", "stockAfter",
  "refType", "refNo", "reason", "by", "note", "unitCost", "location",
];
const SPARE_CATEGORIES_ = ["die", "machine", "electrical", "fluid", "lube", "consumable", "tool", "safety", "other"];
const SPARE_MOVE_TYPES_ = ["in", "out", "count"];
const SPARE_REF_TYPES_ = ["die", "machine", "other", ""];
const SPARE_REF_REQUIRED_ = ["die"]; // only die parts must name the die; anything else says what it is for

function spareSheet_(name, headers) {
  const book = getWorkbook();
  let sheet = book.getSheetByName(name);
  if (!sheet) {
    sheet = book.insertSheet(name);
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight("bold");
    sheet.getRange(2, 1, sheet.getMaxRows() - 1, headers.length).setNumberFormat("@");
    sheet.setFrozenRows(1);
  }
  // Sheets made before a column was added: write the full header row again.
  ensureSheetSize(sheet, 1, headers.length);
  const head = sheet.getRange(1, 1, 1, headers.length).getDisplayValues()[0];
  if (head[headers.length - 1] !== headers[headers.length - 1]) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight("bold");
  }
  return sheet;
}
function sparePartSheet_() { return spareSheet_(SPARE_PART_SHEET_, SPARE_PART_HEADERS_); }
function spareMoveSheet_() { return spareSheet_(SPARE_MOVE_SHEET_, SPARE_MOVE_HEADERS_); }

function spareRows_(sheet, headers) {
  const last = sheet.getLastRow();
  if (last < 2) return [];
  return sheet.getRange(2, 1, last - 1, headers.length).getDisplayValues().map(function(row, i) {
    const o = { _row: i + 2 };
    headers.forEach(function(h, j) { o[h] = row[j]; });
    return o;
  }).filter(function(o) { return o.id; });
}

function spareText_(value, max) {
  return String(value == null ? "" : value).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}
function spareNum_(value, label, opts) {
  const text = String(value == null ? "" : value).replace(/,/g, "").trim();
  if (!text) return opts && opts.blank !== undefined ? opts.blank : 0;
  const n = Number(text);
  if (!isFinite(n)) throw new Error(label + " ต้องเป็นตัวเลข / must be a number");
  if (n < 0) throw new Error(label + " ต้องไม่ติดลบ / must not be negative");
  return Math.round(n * 1000) / 1000;
}
function spareNow_() { return Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd'T'HH:mm:ss"); }
function spareId_() { return Utilities.getUuid().slice(0, 13); }
function spareCode_(code) { return spareText_(code, 120).toUpperCase(); }

function sparePartOut_(r) {
  return {
    id: r.id, code: r.code, name: r.name, category: r.category, spec: r.spec, unit: r.unit, location: r.location,
    stock: Number(r.stock || 0), minStock: Number(r.minStock || 0), maxStock: Number(r.maxStock || 0),
    unitCost: Number(r.unitCost || 0), supplier: r.supplier, leadDays: Number(r.leadDays || 0), usedFor: r.usedFor,
    note: r.note, active: r.active !== "false", createdAt: r.createdAt, updatedAt: r.updatedAt, updatedBy: r.updatedBy,
    photoIds: String(r.photoIds || "").split("\n").filter(String),
    issueLimit: Number(r.issueLimit || 0), limitPeriod: SPARE_LIMIT_PERIODS_.indexOf(String(r.limitPeriod)) >= 0 ? String(r.limitPeriod) : "day",
  };
}
function spareMoveOut_(r) {
  return {
    id: r.id, at: r.at, date: r.date, type: r.type, partId: r.partId, code: r.code, name: r.name,
    qty: Number(r.qty || 0), stockBefore: Number(r.stockBefore || 0), stockAfter: Number(r.stockAfter || 0),
    refType: r.refType, refNo: r.refNo, reason: r.reason, by: r.by, note: r.note, unitCost: Number(r.unitCost || 0),
    location: r.location || "",
  };
}

function getSpareParts_(params) {
  const days = Math.max(1, Math.min(3660, Number(params && params.days) || 365));
  const from = Utilities.formatDate(new Date(Date.now() - days * 86400000), "Asia/Bangkok", "yyyy-MM-dd");
  const parts = spareRows_(sparePartSheet_(), SPARE_PART_HEADERS_).map(sparePartOut_);
  const moves = spareRows_(spareMoveSheet_(), SPARE_MOVE_HEADERS_)
    .filter(function(m) { return String(m.date) >= from; })
    .map(spareMoveOut_);
  return { parts: parts, moves: moves, pos: getSparePOs_(from), requests: getSpareRequests_(from), categories: SPARE_CATEGORIES_, from: from, geo: spareGeoPublic_() };
}

// Cleans a part sent by the page. `old` is the stored part when updating.
function spareCleanPart_(p, old) {
  p = p || {};
  const code = spareCode_(p.code);
  const name = spareText_(p.name, 200);
  if (!code) throw new Error("กรุณาใส่รหัสอะไหล่ / Part code is required");
  if (!name) throw new Error("กรุณาใส่ชื่ออะไหล่ / Part name is required");
  const category = SPARE_CATEGORIES_.indexOf(String(p.category)) >= 0 ? String(p.category) : "other";
  const minStock = spareNum_(p.minStock, "จุดสั่งซื้อ / Min stock");
  const maxStock = spareNum_(p.maxStock, "สต็อกสูงสุด / Max stock");
  if (maxStock && maxStock < minStock) throw new Error("สต็อกสูงสุดต้องไม่น้อยกว่าจุดสั่งซื้อ / Max stock must be at least min stock");
  return {
    code: code, name: name, category: category,
    spec: spareText_(p.spec, 300), unit: spareText_(p.unit, 20) || "ชิ้น / pcs", location: spareText_(p.location, 80),
    minStock: minStock, maxStock: maxStock,
    unitCost: spareNum_(p.unitCost, "ราคาต่อหน่วย / Unit cost"), supplier: spareText_(p.supplier, 120),
    leadDays: spareNum_(p.leadDays, "ระยะเวลาสั่งซื้อ / Lead time"), usedFor: spareText_(p.usedFor, 500),
    note: spareText_(p.note, 1000), active: p.active === false || p.active === "false" ? "false" : "true",
    stock: old ? Number(old.stock || 0) : spareNum_(p.stock, "สต็อกเริ่มต้น / Opening stock"),
    // Not sent (CSV import, older pages): keep what the part had.
    issueLimit: p.issueLimit == null || p.issueLimit === "" ? Number(old && old.issueLimit || 0) : spareNum_(p.issueLimit, "ขีดจำกัดการเบิก / Issue limit"),
    limitPeriod: SPARE_LIMIT_PERIODS_.indexOf(String(p.limitPeriod)) >= 0 ? String(p.limitPeriod) : (old && SPARE_LIMIT_PERIODS_.indexOf(String(old.limitPeriod)) >= 0 ? String(old.limitPeriod) : "day"),
  };
}

function spareWritePart_(sheet, row, part) {
  sheet.getRange(row, 1, 1, SPARE_PART_HEADERS_.length).setValues([SPARE_PART_HEADERS_.map(function(h) {
    return part[h] == null ? "" : String(part[h]);
  })]);
}
function spareAppendMove_(sheet, move) {
  const row = sheet.getLastRow() + 1;
  ensureSheetSize(sheet, row, SPARE_MOVE_HEADERS_.length);
  sheet.getRange(row, 1, 1, SPARE_MOVE_HEADERS_.length).setValues([SPARE_MOVE_HEADERS_.map(function(h) {
    return move[h] == null ? "" : String(move[h]);
  })]);
}

function spareWithLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try { return fn(); } finally { lock.releaseLock(); }
}

// Adds a part or updates one, under the lock. Returns the stored part. Used by save and import.
// With `batch`, new rows and moves are collected in batch.parts / batch.moves and written at the end
// in one call each (an import of thousands of parts would be too slow row by row).
function spareUpsert_(sheet, moves, rows, input, by, now, batch) {
  const id = spareText_(input.id, 40);
  const old = id ? (batch ? batch.byId[id] : rows.filter(function(r) { return r.id === id; })[0]) : null;
  if (id && !old) throw new Error("ไม่พบอะไหล่นี้ / Part not found: " + id);
  const clean = spareCleanPart_(input, old);
  const clash = batch ? batch.byCode[clean.code] : rows.filter(function(r) { return r.code.toUpperCase() === clean.code; })[0];
  if (clash && (!old || clash.id !== old.id)) throw new Error("รหัสอะไหล่ซ้ำ / Part code already used: " + clean.code);
  const part = Object.assign({}, clean, {
    id: old ? old.id : spareId_(), createdAt: old ? old.createdAt : now, updatedAt: now, updatedBy: by,
    photoIds: old ? old.photoIds || "" : "",
  });
  if (old) {
    part._row = old._row;
    if (batch && old._new) batch.parts[old._index] = part; else spareWritePart_(sheet, old._row, part);
    if (batch) delete batch.byCode[String(old.code).toUpperCase()];
    Object.assign(old, part);
  } else if (batch) {
    part._new = true;
    part._index = batch.parts.length;
    batch.parts.push(part);
    rows.push(part);
  } else {
    part._row = sheet.getLastRow() + 1;
    ensureSheetSize(sheet, part._row, SPARE_PART_HEADERS_.length);
    spareWritePart_(sheet, part._row, part);
    rows.push(part);
  }
  const stored = old || part;
  if (batch) { batch.byId[stored.id] = stored; batch.byCode[stored.code] = stored; }
  if (!old && part.stock > 0) {
    const move = {
      id: spareId_(), at: now, date: (batch && batch.openingDate) || now.slice(0, 10), type: "count", partId: part.id, code: part.code, name: part.name,
      qty: part.stock, stockBefore: 0, stockAfter: part.stock, refType: "", refNo: "",
      reason: "สต็อกเริ่มต้น / Opening stock", by: by, note: "", unitCost: part.unitCost,
    };
    if (batch) batch.moves.push(move); else spareAppendMove_(moves, move);
  }
  return stored;
}

function spareRowsOf_(list, headers) {
  return list.map(function(o) { return headers.map(function(h) { return o[h] == null ? "" : String(o[h]); }); });
}
function spareAppendRows_(sheet, headers, list) {
  if (!list.length) return;
  const first = sheet.getLastRow() + 1;
  ensureSheetSize(sheet, first + list.length - 1, headers.length);
  sheet.getRange(first, 1, list.length, headers.length).setValues(spareRowsOf_(list, headers));
}
function spareBatch_(rows) {
  const batch = { parts: [], moves: [], byId: {}, byCode: {} };
  rows.forEach(function(r) { batch.byId[r.id] = r; batch.byCode[String(r.code).toUpperCase()] = r; });
  return batch;
}

function saveSparePart_(payload) {
  payload = payload || {};
  const by = spareText_(payload.by, 120);
  if (!by) throw new Error("กรุณาใส่ชื่อผู้บันทึก / Your name is required");
  return spareWithLock_(function() {
    const sheet = sparePartSheet_();
    const rows = spareRows_(sheet, SPARE_PART_HEADERS_);
    return sparePartOut_(spareUpsert_(sheet, spareMoveSheet_(), rows, payload.part || {}, by, spareNow_()));
  });
}

function importSpareParts_(payload) {
  payload = payload || {};
  const by = spareText_(payload.by, 120);
  if (!by) throw new Error("กรุณาใส่ชื่อผู้บันทึก / Your name is required");
  const input = Array.isArray(payload.rows) ? payload.rows : [];
  if (!input.length) throw new Error("ไม่มีรายการให้นำเข้า / Nothing to import");
  if (input.length > 5000) throw new Error("นำเข้าได้ครั้งละไม่เกิน 5000 รายการ / At most 5000 rows per import");
  return spareWithLock_(function() {
    const sheet = sparePartSheet_(), moves = spareMoveSheet_();
    const rows = spareRows_(sheet, SPARE_PART_HEADERS_);
    const batch = spareBatch_(rows);
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(payload.openingDate || ""))) batch.openingDate = String(payload.openingDate);
    const now = spareNow_();
    let added = 0, updated = 0;
    const errors = [];
    input.forEach(function(p, i) {
      try {
        const old = batch.byCode[spareCode_(p && p.code)];
        spareUpsert_(sheet, moves, rows, Object.assign({}, p, { id: old ? old.id : "" }), by, now, batch);
        if (old) updated++; else added++;
      } catch (e) {
        errors.push({ row: i + 1, code: p && p.code, error: String(e && e.message || e) });
      }
    });
    spareAppendRows_(sheet, SPARE_PART_HEADERS_, batch.parts);
    spareAppendRows_(moves, SPARE_MOVE_HEADERS_, batch.moves);
    return { added: added, updated: updated, errors: errors.slice(0, 50), errorCount: errors.length };
  });
}

// Past receives and issues from another record (e.g. the old Excel stock book), in date order.
// Each move names its part by code and has its own id; ids already in the moves tab are skipped, so
// the same file can be sent again. An issue larger than the stock first writes a count move that
// raises the stock to the issued qty (the old record was short), so the stock never goes below 0.
function importSpareMoves_(payload) {
  payload = payload || {};
  const by = spareText_(payload.by, 120);
  if (!by) throw new Error("กรุณาใส่ชื่อผู้บันทึก / Your name is required");
  const input = (Array.isArray(payload.moves) ? payload.moves : []).map(function(m, i) { return { m: m || {}, i: i }; })
    .sort(function(a, b) {
      const da = String(a.m.date || ""), db = String(b.m.date || "");
      if (da !== db) return da < db ? -1 : 1;
      const ta = a.m.type === "in" ? 0 : 1, tb = b.m.type === "in" ? 0 : 1;
      return ta - tb || a.i - b.i;
    });
  if (input.length > 10000) throw new Error("นำเข้าได้ครั้งละไม่เกิน 10000 รายการ / At most 10000 moves per import");
  return spareWithLock_(function() {
    const sheet = sparePartSheet_(), moveSheet = spareMoveSheet_();
    const rows = spareRows_(sheet, SPARE_PART_HEADERS_);
    const byCode = {};
    rows.forEach(function(r) { byCode[String(r.code).toUpperCase()] = r; });
    const seen = {};
    spareRows_(moveSheet, SPARE_MOVE_HEADERS_).forEach(function(m) { seen[m.id] = true; });
    const now = spareNow_();
    const out = [], touched = {}, errors = [], shortParts = [];
    let skipped = 0;
    input.forEach(function(item) {
      const m = item.m, i = item.i;
      try {
        const id = spareText_(m.id, 40);
        if (!id) throw new Error("ไม่มีรหัสรายการ / Move id is required");
        if (seen[id]) { skipped++; return; }
        const type = String(m.type || "");
        if (type !== "in" && type !== "out") throw new Error("ประเภทรายการไม่ถูกต้อง / Unknown move type");
        const part = byCode[spareCode_(m.code)];
        if (!part) throw new Error("ไม่พบรหัสอะไหล่ / Unknown part code: " + m.code);
        const qty = spareNum_(m.qty, "จำนวน / Quantity");
        if (!(qty > 0)) throw new Error("จำนวนต้องมากกว่า 0 / Quantity must be more than 0");
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(m.date || "")) ? String(m.date) : now.slice(0, 10);
        const who = spareText_(m.by, 120) || by;
        let stock = Number(part.stock || 0);
        let unitCost = Number(part.unitCost || 0);
        if (type === "out" && qty > stock) {
          out.push({ id: id + "-fix", at: now, date: date, type: "count", partId: part.id, code: part.code, name: part.name,
            qty: Math.round((qty - stock) * 1000) / 1000, stockBefore: stock, stockAfter: qty, refType: "", refNo: "",
            reason: "ปรับยอด: ข้อมูลเดิมเบิกเกินยอด / Correction: old record issued more than its stock", by: by,
            note: "ควรตรวจนับใหม่ / Please recount", unitCost: unitCost });
          shortParts.push(part.code);
          stock = qty;
        }
        if (type === "in" && String(m.unitCost == null ? "" : m.unitCost).trim() !== "") unitCost = spareNum_(m.unitCost, "ราคาต่อหน่วย / Unit cost");
        const after = Math.round((type === "in" ? stock + qty : stock - qty) * 1000) / 1000;
        out.push({ id: id, at: now, date: date, type: type, partId: part.id, code: part.code, name: part.name, qty: qty,
          stockBefore: stock, stockAfter: after, refType: type === "out" ? (SPARE_REF_TYPES_.indexOf(String(m.refType || "")) >= 0 ? String(m.refType || "") : "other") : "",
          refNo: spareText_(m.refNo, 120), reason: spareText_(m.reason, 200), by: who, note: spareText_(m.note, 1000), unitCost: unitCost });
        seen[id] = true;
        part.stock = after;
        part.unitCost = unitCost;
        part.updatedAt = now;
        part.updatedBy = by;
        touched[part.id] = part;
      } catch (e) {
        errors.push({ row: i + 1, code: m && m.code, error: String(e && e.message || e) });
      }
    });
    Object.keys(touched).forEach(function(k) { spareWritePart_(sheet, touched[k]._row, touched[k]); });
    spareAppendRows_(moveSheet, SPARE_MOVE_HEADERS_, out);
    return { imported: out.length - shortParts.length, corrections: shortParts.length, shortParts: shortParts.slice(0, 200),
      skipped: skipped, errors: errors.slice(0, 50), errorCount: errors.length };
  });
}

// reqId: the request being handed out (fulfilSpareRequest_); its own hold does not count against it.
function moveSparePart_(payload, reqId) {
  const m = (payload && payload.move) || {};
  const type = String(m.type || "");
  if (SPARE_MOVE_TYPES_.indexOf(type) < 0) throw new Error("ประเภทรายการไม่ถูกต้อง / Unknown move type");
  const by = spareText_(m.by, 120);
  if (!by) throw new Error("กรุณาใส่ชื่อผู้บันทึก / Your name is required");
  const qty = spareNum_(m.qty, "จำนวน / Quantity");
  if (type !== "count" && !(qty > 0)) throw new Error("จำนวนต้องมากกว่า 0 / Quantity must be more than 0");
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(m.date || "")) ? String(m.date) : "";
  const refType = SPARE_REF_TYPES_.indexOf(String(m.refType || "")) >= 0 ? String(m.refType || "") : "other";
  const refNo = spareText_(m.refNo, 120);

  const location = spareGeoGate_(m);
  return spareWithLock_(function() {
    const sheet = sparePartSheet_();
    const rows = spareRows_(sheet, SPARE_PART_HEADERS_);
    const part = rows.filter(function(r) { return r.id === String(m.partId || ""); })[0];
    if (!part) throw new Error("ไม่พบอะไหล่นี้ / Part not found");
    if (part.active === "false") throw new Error("อะไหล่นี้ถูกปิดใช้งาน / This part is inactive");
    // Die and machine parts must say what they are for; consumables, oil, PPE, tools and the rest need not.
    if (type === "out" && !refNo && SPARE_REF_REQUIRED_.indexOf(part.category) >= 0) throw new Error("กรุณาระบุแม่พิมพ์/เครื่องที่ใช้ / Say which die or machine it is for");
    const before = Number(part.stock || 0);
    let after = before;
    if (type === "in") after = before + qty;
    if (type === "out") {
      if (qty > before) throw new Error("สต็อกไม่พอ มีอยู่ " + before + " / Not enough stock, only " + before + " left");
      const held = spareReserved_(spareRows_(spareReqSheet_(), SPARE_REQ_HEADERS_), reqId).all[part.id] || 0;
      const free = Math.max(0, Math.round((before - held) * 1000) / 1000);
      if (qty > free) throw new Error("มีคนจองไว้ " + held + " เบิกได้อีก " + free + " (ถ้าเป็นของคนที่จอง ให้สแกน QR ใบขอเบิก) / " + held + " reserved, " + free + " free (for the person who reserved, scan the request QR)");
      after = before - qty;
    }
    if (type === "count") after = qty;
    after = Math.round(after * 1000) / 1000;
    const now = spareNow_();
    let note = spareText_(m.note, 1000);
    if (type === "out") {
      const over = spareLimitCheck_(part, by, date || now.slice(0, 10), qty);
      if (over) {
        const approvedBy = spareText_(m.approvedBy, 120);
        if (!approvedBy) throw new Error(over.message);
        note = spareText_((note ? note + " · " : "") + "อนุมัติเกินขีดจำกัดโดย / Over-limit approved by: " + approvedBy, 1000);
      }
    }
    let unitCost = Number(part.unitCost || 0);
    if (type === "in" && String(m.unitCost == null ? "" : m.unitCost).trim() !== "") {
      unitCost = spareNum_(m.unitCost, "ราคาต่อหน่วย / Unit cost");
      part.unitCost = unitCost;
    }
    part.stock = after;
    part.updatedAt = now;
    part.updatedBy = by;
    spareWritePart_(sheet, part._row, part);
    const move = {
      id: spareId_(), at: now, date: date || now.slice(0, 10), type: type, partId: part.id, code: part.code, name: part.name,
      qty: type === "count" ? Math.round((after - before) * 1000) / 1000 : qty, stockBefore: before, stockAfter: after,
      refType: type === "out" ? (refNo ? refType : "other") : "", refNo: type === "out" ? refNo : spareText_(m.refNo, 120),
      reason: spareText_(m.reason, 200), by: by, note: note, unitCost: unitCost, location: location,
    };
    spareAppendMove_(spareMoveSheet_(), move);
    return { part: sparePartOut_(part), move: spareMoveOut_(move) };
  });
}

// ---------- photos ----------
const SPARE_PHOTO_FOLDER_PROP_ = "SPARE_PART_PHOTO_FOLDER_ID";
const SPARE_PHOTO_FOLDER_NAME_ = "JRTL-PS · รูปอะไหล่ / Spare part photos";
const SPARE_MAX_PHOTOS_ = 6;

// Photos kept in the sheet: one row per piece, because a cell holds at most 50,000 characters.
const SPARE_PHOTO_DATA_SHEET_ = "รูปอะไหล่ / Spare part photos";
const SPARE_PHOTO_DATA_HEADERS_ = ["photoId", "partId", "kind", "seq", "data", "at", "by"];
const SPARE_PHOTO_PREFIX_ = "sheet-";
const SPARE_PHOTO_CHUNK_ = 45000;
const SPARE_SHEET_PHOTO_MAX_ = 200000;

function spareDriveReady_() {
  return !(typeof repairDriveNeedsAuthorization_ === "function" && repairDriveNeedsAuthorization_());
}
function spareIsSheetPhoto_(id) { return String(id).indexOf(SPARE_PHOTO_PREFIX_) === 0; }
function sparePhotoDataSheet_() { return spareSheet_(SPARE_PHOTO_DATA_SHEET_, SPARE_PHOTO_DATA_HEADERS_); }
const SPARE_JPEG_RE_ = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;

function spareSavePhotoData_(partId, photo, by) {
  const id = SPARE_PHOTO_PREFIX_ + Utilities.getUuid().replace(/-/g, "").slice(0, 16);
  const at = spareNow_();
  const rows = [];
  const thumb = typeof photo.thumb === "string" && photo.thumb.length <= SPARE_PHOTO_CHUNK_ && SPARE_JPEG_RE_.test(photo.thumb) ? photo.thumb : "";
  if (thumb) rows.push([id, partId, "thumb", "0", thumb, at, by]);
  for (let i = 0, k = 0; i < photo.data.length; i += SPARE_PHOTO_CHUNK_, k++) {
    rows.push([id, partId, "full", String(k), photo.data.slice(i, i + SPARE_PHOTO_CHUNK_), at, by]);
  }
  const sheet = sparePhotoDataSheet_();
  const start = sheet.getLastRow() + 1;
  ensureSheetSize(sheet, start + rows.length - 1, SPARE_PHOTO_DATA_HEADERS_.length);
  sheet.getRange(start, 1, rows.length, SPARE_PHOTO_DATA_HEADERS_.length).setNumberFormat("@").setValues(rows);
  return id;
}

function spareDeletePhotoData_(ids) {
  const sheet = sparePhotoDataSheet_();
  const last = sheet.getLastRow();
  if (last < 2) return;
  const col = sheet.getRange(2, 1, last - 1, 1).getDisplayValues();
  for (let i = col.length - 1; i >= 0; i--) {
    if (ids.indexOf(col[i][0]) < 0) continue;
    let j = i;
    while (j > 0 && ids.indexOf(col[j - 1][0]) >= 0) j--;
    sheet.deleteRows(j + 2, i - j + 1);
    i = j;
  }
}

// GET sparePartPhotos&ids=a,b&kind=thumb|full → { photos: { id: dataURL } } for photos kept in the sheet.
// A photo saved without a thumbnail answers its full picture for kind=thumb too.
function getSparePartPhotos_(params) {
  params = params || {};
  const want = String(params.ids || "").split(",").map(function(x) { return x.trim(); }).filter(spareIsSheetPhoto_).slice(0, 60);
  const kind = params.kind === "full" ? "full" : "thumb";
  const out = {};
  if (!want.length) return { photos: out, driveReady: spareDriveReady_() };
  const sheet = sparePhotoDataSheet_();
  const last = sheet.getLastRow();
  if (last < 2) return { photos: out, driveReady: spareDriveReady_() };
  // Read the id columns first, then only the picture cells that were asked for.
  const keys = sheet.getRange(2, 1, last - 1, 4).getDisplayValues();
  const parts = {};
  keys.forEach(function(r, i) {
    if (want.indexOf(r[0]) < 0) return;
    const p = parts[r[0]] || (parts[r[0]] = { thumb: 0, full: [] });
    if (r[2] === "thumb") p.thumb = i + 2;
    else p.full[Number(r[3]) || 0] = i + 2;
  });
  const cell = function(row) { return sheet.getRange(row, 5).getDisplayValue(); };
  Object.keys(parts).forEach(function(id) {
    const p = parts[id];
    out[id] = kind === "thumb" && p.thumb ? cell(p.thumb) : p.full.map(cell).join("");
  });
  return { photos: out, driveReady: spareDriveReady_() };
}

function sparePhotoFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty(SPARE_PHOTO_FOLDER_PROP_);
  if (id) { try { return DriveApp.getFolderById(id); } catch (ignore) {} }
  const folder = DriveApp.createFolder(SPARE_PHOTO_FOLDER_NAME_);
  props.setProperty(SPARE_PHOTO_FOLDER_PROP_, folder.getId());
  return folder;
}

// Adds and removes photos of one part. Removed files go to the Drive trash (restorable for 30 days).
function saveSparePartPhotos_(payload) {
  payload = payload || {};
  const by = spareText_(payload.by, 120);
  if (!by) throw new Error("กรุณาใส่ชื่อผู้บันทึก / Your name is required");
  const add = Array.isArray(payload.add) ? payload.add : [];
  const remove = (Array.isArray(payload.remove) ? payload.remove : []).map(String);
  add.forEach(function(p) {
    if (!p || typeof p.data !== "string" || p.data.length > 400000 || !SPARE_JPEG_RE_.test(p.data)) {
      throw new Error("ข้อมูลรูปไม่ถูกต้อง / Invalid photo");
    }
  });
  // Until the owner allows Google Drive for the script, photos are kept in a sheet tab instead.
  const useDrive = add.length > 0 && spareDriveReady_();
  return spareWithLock_(function() {
    const sheet = sparePartSheet_();
    const rows = spareRows_(sheet, SPARE_PART_HEADERS_);
    const part = rows.filter(function(r) { return r.id === String(payload.partId || ""); })[0];
    if (!part) throw new Error("ไม่พบอะไหล่นี้ / Part not found");
    let ids = String(part.photoIds || "").split("\n").filter(String);
    const gone = ids.filter(function(id) { return remove.indexOf(id) >= 0; });
    ids = ids.filter(function(id) { return remove.indexOf(id) < 0; });
    if (ids.length + add.length > SPARE_MAX_PHOTOS_) throw new Error("ใส่รูปได้สูงสุด " + SPARE_MAX_PHOTOS_ + " รูปต่อรายการ / At most " + SPARE_MAX_PHOTOS_ + " photos per part");
    if (add.length && !useDrive) {
      add.forEach(function(p) { if (p.data.length > SPARE_SHEET_PHOTO_MAX_) throw new Error("รูปใหญ่เกินไป / Photo too large"); });
      add.forEach(function(p) { ids.push(spareSavePhotoData_(part.id, p, by)); });
    } else if (add.length) {
      const folder = sparePhotoFolder_();
      add.forEach(function(p, i) {
        const bytes = Utilities.base64Decode(p.data.slice(p.data.indexOf(",") + 1));
        const name = (part.code + "_" + Date.now() + "_" + (i + 1)).replace(/[\\/:*?"<>|#]+/g, "-") + ".jpg";
        const file = folder.createFile(Utilities.newBlob(bytes, "image/jpeg", name));
        try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (ignore) {}
        ids.push(file.getId());
      });
    }
    const goneSheet = gone.filter(spareIsSheetPhoto_);
    if (goneSheet.length) spareDeletePhotoData_(goneSheet);
    gone.filter(function(id) { return !spareIsSheetPhoto_(id); }).forEach(function(id) {
      if (!spareDriveReady_()) return;
      try { DriveApp.getFileById(id).setTrashed(true); } catch (ignore) {}
    });
    part.photoIds = ids.join("\n");
    part.updatedAt = spareNow_();
    part.updatedBy = by;
    spareWritePart_(sheet, part._row, part);
    return sparePartOut_(part);
  });
}

// ---------- purchase orders ----------
// "ใบสั่งซื้ออะไหล่ / Spare part POs": one row per purchase order, its lines kept as JSON in one cell.
// Goods are received with an "in" move whose refNo is the PO number, so the page works out what
// has arrived from the moves. Status: open → closed (all received, or closed by hand) or cancelled.
// POST {action:"createSparePOs", payload:{orders:[{supplier, lines:[{partId, qty, unitCost}], note}], date, needBy, note, by}}
// POST {action:"setSparePOStatus", payload:{id, status, by}}
const SPARE_PO_SHEET_ = "ใบสั่งซื้ออะไหล่ / Spare part POs";
const SPARE_PO_HEADERS_ = ["id", "poNo", "date", "supplier", "status", "lines", "total", "note", "needBy", "createdAt", "createdBy", "updatedAt", "updatedBy"];
const SPARE_PO_STATUSES_ = ["open", "closed", "cancelled"];

function sparePOSheet_() { return spareSheet_(SPARE_PO_SHEET_, SPARE_PO_HEADERS_); }

function sparePOOut_(r) {
  let lines = [];
  try { lines = JSON.parse(r.lines || "[]"); } catch (ignore) {}
  return {
    id: r.id, poNo: r.poNo, date: r.date, supplier: r.supplier, status: r.status || "open", lines: lines,
    total: Number(r.total || 0), note: r.note, needBy: r.needBy,
    createdAt: r.createdAt, createdBy: r.createdBy, updatedAt: r.updatedAt, updatedBy: r.updatedBy,
  };
}

// Open POs always, plus every PO dated from `from`.
function getSparePOs_(from) {
  return spareRows_(sparePOSheet_(), SPARE_PO_HEADERS_)
    .filter(function(r) { return r.status === "open" || String(r.date) >= from; })
    .map(sparePOOut_);
}

function spareDate_(value, fallback) {
  const s = String(value || "");
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : fallback;
}

function createSparePOs_(payload) {
  payload = payload || {};
  const by = spareText_(payload.by, 120);
  if (!by) throw new Error("กรุณาใส่ชื่อผู้บันทึก / Your name is required");
  const orders = Array.isArray(payload.orders) ? payload.orders : [];
  if (!orders.length) throw new Error("ยังไม่ได้เลือกรายการ / No parts chosen");
  if (orders.length > 50) throw new Error("ออกได้ครั้งละไม่เกิน 50 ใบ / At most 50 purchase orders at once");
  const now = spareNow_();
  const date = spareDate_(payload.date, now.slice(0, 10));
  const needBy = spareDate_(payload.needBy, "");
  return spareWithLock_(function() {
    const parts = {};
    spareRows_(sparePartSheet_(), SPARE_PART_HEADERS_).forEach(function(p) { parts[p.id] = p; });
    const sheet = sparePOSheet_();
    const existing = spareRows_(sheet, SPARE_PO_HEADERS_);
    const prefix = "PO-" + date.slice(2, 4) + date.slice(5, 7) + "-";
    let seq = 0;
    existing.forEach(function(r) {
      if (String(r.poNo).indexOf(prefix) === 0) seq = Math.max(seq, Number(String(r.poNo).slice(prefix.length)) || 0);
    });
    const made = orders.map(function(o, k) {
      const lines = (Array.isArray(o && o.lines) ? o.lines : []).map(function(l) {
        const p = parts[String(l && l.partId)];
        if (!p) throw new Error("ไม่พบอะไหล่นี้ / Part not found");
        const qty = spareNum_(l.qty, "จำนวน / Quantity");
        if (!(qty > 0)) throw new Error("จำนวนต้องมากกว่า 0 / Quantity must be more than 0: " + p.code);
        const unitCost = l.unitCost === "" || l.unitCost == null ? Number(p.unitCost || 0) : spareNum_(l.unitCost, "ราคาต่อหน่วย / Unit cost");
        return { partId: p.id, code: p.code, name: p.name, spec: p.spec, unit: p.unit, qty: qty, unitCost: unitCost, amount: Math.round(qty * unitCost * 100) / 100 };
      });
      if (!lines.length) throw new Error("ใบสั่งซื้อต้องมีอย่างน้อย 1 รายการ / A purchase order needs at least one line");
      if (lines.length > 200) throw new Error("ไม่เกิน 200 รายการต่อใบ / At most 200 lines per purchase order");
      const total = Math.round(lines.reduce(function(s, l) { return s + l.amount; }, 0) * 100) / 100;
      return {
        id: spareId_(), poNo: prefix + String(seq + k + 1).padStart(3, "0"), date: date,
        supplier: spareText_(o.supplier, 120), status: "open", lines: JSON.stringify(lines), total: total,
        note: spareText_(o.note || payload.note, 1000), needBy: needBy,
        createdAt: now, createdBy: by, updatedAt: now, updatedBy: by,
      };
    });
    spareAppendRows_(sheet, SPARE_PO_HEADERS_, made);
    return made.map(sparePOOut_);
  });
}

function setSparePOStatus_(payload) {
  payload = payload || {};
  const by = spareText_(payload.by, 120);
  if (!by) throw new Error("กรุณาใส่ชื่อผู้บันทึก / Your name is required");
  const status = String(payload.status || "");
  if (SPARE_PO_STATUSES_.indexOf(status) < 0) throw new Error("สถานะไม่ถูกต้อง / Invalid status");
  return spareWithLock_(function() {
    const sheet = sparePOSheet_();
    const r = spareRows_(sheet, SPARE_PO_HEADERS_).filter(function(x) { return x.id === String(payload.id || ""); })[0];
    if (!r) throw new Error("ไม่พบใบสั่งซื้อนี้ / Purchase order not found");
    r.status = status; r.updatedAt = spareNow_(); r.updatedBy = by;
    sheet.getRange(r._row, 1, 1, SPARE_PO_HEADERS_.length).setValues(spareRowsOf_([r], SPARE_PO_HEADERS_));
    return sparePOOut_(r);
  });
}

// ---------- store staff ----------
// People who may take parts from the store but are not in the people system's list (other departments, the
// general store's own list). The self-service page and the scan form accept an ID from either list. Imported from
// the store's Excel employee list; one row per employee ID, sending the same ID again updates it.
const SPARE_STAFF_SHEET_ = "รายชื่อผู้เบิกคลัง / Store staff";
const SPARE_STAFF_HEADERS_ = ["id", "name", "section", "position", "source", "updatedAt", "updatedBy"];
function spareStaffSheet_() { return spareSheet_(SPARE_STAFF_SHEET_, SPARE_STAFF_HEADERS_); }

function getSpareStaff_() {
  const book = getWorkbook();
  if (!book.getSheetByName(SPARE_STAFF_SHEET_)) return { people: [] };
  return { people: spareRows_(spareStaffSheet_(), SPARE_STAFF_HEADERS_).filter(function(r) { return r.id; })
    .map(function(r) { return { id: r.id, name: r.name, section: r.section }; }) };
}

function importSpareStaff_(payload) {
  payload = payload || {};
  const by = spareText_(payload.by, 120);
  if (!by) throw new Error("กรุณาใส่ชื่อผู้บันทึก / Your name is required");
  const input = Array.isArray(payload.rows) ? payload.rows : [];
  if (!input.length) throw new Error("ไม่มีรายการให้นำเข้า / Nothing to import");
  if (input.length > 5000) throw new Error("นำเข้าได้ครั้งละไม่เกิน 5000 รายการ / At most 5000 rows per import");
  return spareWithLock_(function() {
    const sheet = spareStaffSheet_();
    const rows = spareRows_(sheet, SPARE_STAFF_HEADERS_);
    const byId = {};
    rows.forEach(function(r) { byId[r.id] = r; });
    const now = spareNow_();
    let added = 0, updated = 0, skipped = 0;
    input.forEach(function(p) {
      const id = spareText_(p && p.id, 20).replace(/\s+/g, "");
      const name = spareText_(p && p.name, 120);
      if (!/^[0-9A-Za-z-]{2,20}$/.test(id) || !name) { skipped++; return; }
      const row = { id: id, name: name, section: spareText_(p.section, 80), position: spareText_(p.position, 120),
        source: spareText_(p.source, 80), updatedAt: now, updatedBy: by };
      if (byId[id]) { Object.assign(byId[id], row); updated++; } else { byId[id] = row; rows.push(row); added++; }
    });
    if (rows.length) {
      ensureSheetSize(sheet, rows.length + 1, SPARE_STAFF_HEADERS_.length);
      sheet.getRange(2, 1, rows.length, SPARE_STAFF_HEADERS_.length).setValues(spareRowsOf_(rows, SPARE_STAFF_HEADERS_));
    }
    return { added: added, updated: updated, skipped: skipped, total: rows.length };
  });
}

// ---------- issue limits ----------
// Employee ID of a move's "by" ("name (ID)"), or "" when the move names no employee (then no limit applies).
function spareLimitPerson_(by) {
  const m = /\(([0-9A-Za-z-]{2,20})\)\s*$/.exec(String(by || ""));
  return m ? m[1].toUpperCase() : "";
}
// First and last date (yyyy-MM-dd) of the day, the Monday-to-Sunday week or the month holding `date`.
function spareLimitWindow_(date, period) {
  if (period === "month") {
    const y = +date.slice(0, 4), mo = +date.slice(5, 7);
    const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    return [date.slice(0, 8) + "01", date.slice(0, 8) + String(last).padStart(2, "0")];
  }
  if (period === "week") {
    const d = new Date(date + "T00:00:00Z"), back = (d.getUTCDay() + 6) % 7;
    const from = new Date(d.getTime() - back * 86400000), to = new Date(from.getTime() + 6 * 86400000);
    return [from.toISOString().slice(0, 10), to.toISOString().slice(0, 10)];
  }
  return [date, date];
}
const SPARE_PERIOD_WORDS_ = { day: ["วัน", "day"], week: ["สัปดาห์", "week"], month: ["เดือน", "month"] };
// null when the issue fits the part's limit, else { limit, used, left, message }.
function spareLimitCheck_(part, by, date, qty) {
  const limit = Number(part.issueLimit || 0), person = spareLimitPerson_(by);
  if (!(limit > 0) || !person) return null;
  const period = SPARE_LIMIT_PERIODS_.indexOf(String(part.limitPeriod)) >= 0 ? String(part.limitPeriod) : "day";
  const win = spareLimitWindow_(date, period);
  let used = 0;
  spareRows_(spareMoveSheet_(), SPARE_MOVE_HEADERS_).forEach(function(m) {
    if (m.type === "out" && m.partId === part.id && m.date >= win[0] && m.date <= win[1] && spareLimitPerson_(m.by) === person) used += Number(m.qty || 0);
  });
  used = Math.round(used * 1000) / 1000;
  if (used + qty <= limit + 1e-9) return null;
  const left = Math.max(0, Math.round((limit - used) * 1000) / 1000), w = SPARE_PERIOD_WORDS_[period];
  return { limit: limit, used: used, left: left,
    message: "เกินขีดจำกัดการเบิก " + part.code + ": " + limit + " ต่อ" + w[0] + " เบิกไปแล้ว " + used + " เบิกได้อีก " + left +
      " / Over the issue limit for " + part.code + ": " + limit + " per " + w[1] + ", already taken " + used + ", " + left + " left" };
}

// Same limit for many parts at once (the parts shown in Stock). issueLimit 0 removes the limit.
function setSpareLimits_(payload) {
  payload = payload || {};
  const by = spareText_(payload.by, 120);
  if (!by) throw new Error("กรุณาใส่ชื่อผู้บันทึก / Your name is required");
  const ids = Array.isArray(payload.ids) ? payload.ids.map(String) : [];
  if (!ids.length) throw new Error("ไม่มีรายการ / No parts chosen");
  if (ids.length > 5000) throw new Error("ครั้งละไม่เกิน 5000 รายการ / At most 5000 parts at a time");
  const limit = spareNum_(payload.issueLimit, "ขีดจำกัดการเบิก / Issue limit");
  const period = SPARE_LIMIT_PERIODS_.indexOf(String(payload.limitPeriod)) >= 0 ? String(payload.limitPeriod) : "day";
  return spareWithLock_(function() {
    const sheet = sparePartSheet_();
    const rows = spareRows_(sheet, SPARE_PART_HEADERS_);
    const want = {};
    ids.forEach(function(id) { want[id] = true; });
    const now = spareNow_();
    let changed = 0;
    rows.forEach(function(r) {
      if (!want[r.id]) return;
      r.issueLimit = limit; r.limitPeriod = period; r.updatedAt = now; r.updatedBy = by; changed++;
    });
    if (rows.length) sheet.getRange(2, 1, rows.length, SPARE_PART_HEADERS_.length).setValues(spareRowsOf_(rows, SPARE_PART_HEADERS_));
    return { changed: changed, parts: rows.filter(function(r) { return want[r.id]; }).map(sparePartOut_) };
  });
}

// ---------- issue area (GPS) ----------
// When on, stock can only be changed (issue, receive, count) from inside a circle around the factory, so a part's
// QR label taken home cannot be used to empty the stock. The page sends the phone's position (lat, lng, accuracy);
// computers at the store without GPS can be trusted once by an administrator. The settings and the centre are kept in
// script properties: the centre is only sent to administrators, and only a signed-in administrator can change anything.
const SPARE_GEO_PROP_ = "SPARE_GEOFENCE";
function spareGeo_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(SPARE_GEO_PROP_) || "{}") || {}; } catch (e) { return {}; }
}
function spareGeoSave_(g) { PropertiesService.getScriptProperties().setProperty(SPARE_GEO_PROP_, JSON.stringify(g)); }
function spareGeoPublic_() {
  const g = spareGeo_();
  return { on: !!g.on && isFinite(g.lat) && isFinite(g.lng), radius: Number(g.radius || 0), updatedAt: g.updatedAt || "", updatedBy: g.updatedBy || "" };
}
function spareHash_(text) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, "jrtl-spare|" + String(text));
  return bytes.map(function(b) { return ((b < 0 ? b + 256 : b).toString(16)).padStart(2, "0"); }).join("");
}
// The administrator behind a sign-in token (Code.gs: signed with the account's password hash, valid 7 days).
function spareAdmin_(payload) {
  const user = requireDieSyncUser_(payload && payload.token);
  if (user.role !== "admin") throw new Error("เฉพาะผู้ดูแลระบบเท่านั้น / Administrators only");
  return spareText_(user.displayName || user.username, 120);
}
// Metres between two points.
function spareDistance_(lat1, lng1, lat2, lng2) {
  const r = 6371000, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * r * Math.asin(Math.min(1, Math.sqrt(a)));
}
// Checks a position against the area. Accuracy (metres) up to 150 is allowed for, so a weak GPS fix at the gate passes.
function spareGeoWhere_(g, lat, lng, acc) {
  lat = Number(lat); lng = Number(lng); acc = Math.max(0, Number(acc) || 0);
  if (!isFinite(lat) || !isFinite(lng) || (lat === 0 && lng === 0)) return { known: false };
  const distance = Math.round(spareDistance_(Number(g.lat), Number(g.lng), lat, lng));
  return { known: true, distance: distance, accuracy: Math.round(acc), inside: distance - Math.min(acc, 150) <= Number(g.radius || 0) };
}
// Throws when the move may not be made from where it was sent; else returns what to keep in the move's location column.
function spareGeoGate_(m) {
  const g = spareGeo_();
  if (!g.on || !isFinite(g.lat) || !isFinite(g.lng)) return "";
  const token = String(m.device || "");
  if (token) {
    const t = (g.trusted || []).filter(function(x) { return x.hash === spareHash_(token); })[0];
    if (t) return "เครื่องที่อนุญาต / Trusted device: " + t.label;
  }
  const w = spareGeoWhere_(g, m.lat, m.lng, m.acc);
  if (!w.known) throw new Error("ต้องเปิดตำแหน่ง (GPS) และอนุญาตให้เว็บนี้ใช้ตำแหน่ง จึงจะเบิกได้ / Turn on location (GPS) and allow this site to use it to take parts");
  if (!w.inside) throw new Error("อยู่นอกพื้นที่โรงงาน ห่าง " + w.distance + " ม. (ให้ห่างได้ไม่เกิน " + g.radius + " ม.) / Outside the factory area: " + w.distance + " m away (limit " + g.radius + " m)");
  return Number(m.lat).toFixed(6) + "," + Number(m.lng).toFixed(6) + " ±" + w.accuracy + "m · " + w.distance + "m";
}
// GET ?action=spareGeoCheck&lat&lng&acc: is this position inside? (distance only; the centre is not given)
function spareGeoCheck_(params) {
  const g = spareGeo_();
  if (!g.on) return { on: false, inside: true };
  const w = spareGeoWhere_(g, params && params.lat, params && params.lng, params && params.acc);
  return { on: true, radius: Number(g.radius || 0), known: w.known, inside: !!w.inside, distance: w.known ? w.distance : null };
}
// POST setSpareGeofence { token, on, lat, lng, radius } or { token, readOnly: true }: administrators only.
// Returns the settings with the centre.
function setSpareGeofence_(payload) {
  payload = payload || {};
  const by = spareAdmin_(payload);
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const g = spareGeo_();
    if (payload.readOnly) return spareGeoAdmin_(g);
    const lat = Number(payload.lat), lng = Number(payload.lng), radius = Number(payload.radius);
    const on = payload.on === true || payload.on === "true";
    if (on || String(payload.lat || "") !== "") {
      if (!(lat >= -90 && lat <= 90) || !(lng >= -180 && lng <= 180) || (lat === 0 && lng === 0)) throw new Error("พิกัดไม่ถูกต้อง / The position is not valid");
      g.lat = lat; g.lng = lng;
    }
    if (!(radius >= 30 && radius <= 5000)) throw new Error("รัศมีต้องอยู่ระหว่าง 30–5000 เมตร / The radius must be 30 to 5000 m");
    g.radius = Math.round(radius); g.on = on; g.updatedAt = spareNow_(); g.updatedBy = by;
    spareGeoSave_(g);
    return spareGeoAdmin_(g);
  } finally { lock.releaseLock(); }
}
function spareGeoAdmin_(g) {
  return { on: !!g.on, lat: g.lat, lng: g.lng, radius: Number(g.radius || 0), updatedAt: g.updatedAt || "", updatedBy: g.updatedBy || "",
    trusted: (g.trusted || []).map(function(t) { return { id: t.id, label: t.label, at: t.at, by: t.by }; }) };
}
// POST trustSpareDevice { token, label } → { token }: this computer may change stock without GPS. remove: id drops one.
// Administrators only; the token returned belongs to the computer.
function trustSpareDevice_(payload) {
  payload = payload || {};
  const by = spareAdmin_(payload);
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const g = spareGeo_();
    g.trusted = g.trusted || [];
    if (payload.remove) { g.trusted = g.trusted.filter(function(t) { return t.id !== String(payload.remove); }); spareGeoSave_(g); return { removed: true, settings: spareGeoAdmin_(g) }; }
    if (g.trusted.length >= 50) throw new Error("อนุญาตได้ไม่เกิน 50 เครื่อง / At most 50 trusted devices");
    const token = Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "");
    g.trusted.push({ id: spareId_(), hash: spareHash_(token), label: spareText_(payload.label, 60) || "PC", at: spareNow_(), by: by });
    spareGeoSave_(g);
    return { token: token, settings: spareGeoAdmin_(g) };
  } finally { lock.releaseLock(); }
}

// ---------- issue requests (self-service → QR → store hands out) ----------
// On the self-service page an employee asks for parts: that makes a request and a QR code, and no stock moves.
// At the store an admin scans the QR, takes a photo of the hand-over and confirms: then each line is issued
// (an "out" move by the employee, with the request number in the note) and the request is done.
// A request holds its parts for SPARE_HOLD_MIN_ minutes: nobody else can ask for or take them. Not collected in that
// time, it is cancelled ("expired") and the parts are free again. Reads show that at once; the row is written with the
// next change. Staff who opened the request in time get SPARE_HOLD_GRACE_ minutes to finish the hand-over.
const SPARE_HOLD_MIN_ = 30, SPARE_HOLD_GRACE_ = 10;
const SPARE_REQ_SHEET_ = "คำขอเบิก / Issue requests";
const SPARE_REQ_HEADERS_ = ["id", "no", "at", "date", "by", "lines", "refType", "refNo", "reason", "note", "status",
  "doneAt", "doneBy", "photoId", "result", "location"];
function spareReqSheet_() { return spareSheet_(SPARE_REQ_SHEET_, SPARE_REQ_HEADERS_); }
function spareReqAgeSec_(r) { return (Date.parse(spareNow_().slice(0, 19) + "Z") - Date.parse(String(r.at).slice(0, 19) + "Z")) / 1000; }
function spareReqLate_(r) { return r.status === "open" && !(spareReqAgeSec_(r) < SPARE_HOLD_MIN_ * 60); }
// Cancels the open requests whose time is up (inside the lock).
function spareReqExpire_(sheet, reqs) {
  reqs.forEach(function(r) {
    if (!spareReqLate_(r)) return;
    r.status = "expired"; r.doneAt = spareNow_(); r.doneBy = "อัตโนมัติ / Automatic";
    spareReqWrite_(sheet, r);
  });
  return reqs;
}
function spareReqOut_(r) {
  let lines = [];
  try { lines = JSON.parse(r.lines || "[]"); } catch (e) {}
  return { id: r.id, no: r.no, at: r.at, date: r.date, by: r.by, lines: lines, refType: r.refType, refNo: r.refNo, reason: r.reason,
    leftSec: r.status === "open" ? Math.max(0, Math.round(SPARE_HOLD_MIN_ * 60 - spareReqAgeSec_(r))) : 0,
    note: r.note, status: spareReqLate_(r) ? "expired" : r.status, doneAt: r.doneAt, doneBy: r.doneBy, photoId: r.photoId, result: r.result, location: r.location };
}
function spareReqWrite_(sheet, r) {
  sheet.getRange(r._row, 1, 1, SPARE_REQ_HEADERS_.length).setValues([SPARE_REQ_HEADERS_.map(function(h) { return r[h] == null ? "" : String(r[h]); })]);
}
function getSpareRequests_(from) {
  return spareRows_(spareReqSheet_(), SPARE_REQ_HEADERS_)
    .filter(function(r) { return r.status === "open" || String(r.date) >= from; })
    .map(spareReqOut_);
}
// GET spareRequest&id= (id or number) → { request }
function getSpareRequest_(params) {
  const key = String(params && params.id || "").trim().toUpperCase();
  const r = spareRows_(spareReqSheet_(), SPARE_REQ_HEADERS_).filter(function(x) { return x.id.toUpperCase() === key || String(x.no).toUpperCase() === key; })[0];
  if (!r) throw new Error("ไม่พบคำขอเบิกนี้ / Request not found");
  return { request: spareReqOut_(r) };
}
// What requests already hold of each part, in total and per person: open ones, and ones being handed out right now.
function spareReserved_(reqs, exceptId) {
  const all = {}, mine = {};
  reqs.forEach(function(r) {
    if (r.id === exceptId || spareReqLate_(r)) return;
    if (r.status !== "open" && !(r.status === "working" && spareReqAgeSec_(r) < (SPARE_HOLD_MIN_ + SPARE_HOLD_GRACE_) * 60)) return;
    const who = spareLimitPerson_(r.by) || r.by;
    spareReqOut_(r).lines.forEach(function(l) {
      all[l.partId] = (all[l.partId] || 0) + Number(l.qty || 0);
      const k = who + "|" + l.partId; mine[k] = (mine[k] || 0) + Number(l.qty || 0);
    });
  });
  return { all: all, mine: mine };
}

// POST createSpareRequest { lines:[{partId, qty}], refType, refNo, reason, note, by: "name (ID)" } → { request }
function createSpareRequest_(payload) {
  payload = payload || {};
  const by = spareText_(payload.by, 120);
  if (!spareLimitPerson_(by)) throw new Error("กรุณาเข้าสู่ระบบด้วยรหัสพนักงาน / Sign in with your employee ID");
  const want = (Array.isArray(payload.lines) ? payload.lines : []).slice(0, 50);
  if (!want.length) throw new Error("ยังไม่มีรายการที่จะเบิก / Nothing to take");
  const refType = SPARE_REF_TYPES_.indexOf(String(payload.refType || "")) >= 0 ? String(payload.refType || "") : "other";
  const refNo = spareText_(payload.refNo, 120);
  const location = spareGeoGate_(payload);
  return spareWithLock_(function() {
    const parts = spareRows_(sparePartSheet_(), SPARE_PART_HEADERS_);
    const sheet = spareReqSheet_(), reqs = spareReqExpire_(sheet, spareRows_(sheet, SPARE_REQ_HEADERS_)), held = spareReserved_(reqs);
    const who = spareLimitPerson_(by), date = spareDate_(payload.date, Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd"));
    const lines = want.map(function(w) {
      const part = parts.filter(function(r) { return r.id === String(w && w.partId || ""); })[0];
      if (!part || part.active === "false") throw new Error("ไม่พบอะไหล่นี้ / Part not found");
      const qty = spareNum_(w.qty, "จำนวน / Quantity");
      if (!(qty > 0)) throw new Error("จำนวนต้องมากกว่า 0 / Quantity must be more than 0");
      const free = Math.round((Number(part.stock || 0) - (held.all[part.id] || 0)) * 1000) / 1000;
      if (qty > free + 1e-9) throw new Error("สต็อกไม่พอ " + part.code + " เหลือให้เบิก " + Math.max(0, free) + " / Not enough stock for " + part.code + ": " + Math.max(0, free) + " free");
      if (!refNo && SPARE_REF_REQUIRED_.indexOf(part.category) >= 0) throw new Error("กรุณาระบุแม่พิมพ์/เครื่องที่ใช้ / Say which die or machine it is for");
      const over = spareLimitCheck_(part, by, date, qty + (held.mine[who + "|" + part.id] || 0));
      if (over) throw new Error(over.message);
      return { partId: part.id, code: part.code, name: part.name, unit: part.unit, location: part.location, qty: qty };
    });
    if (!spareText_(payload.reason, 200) && lines.some(function(l) { const part = parts.filter(function(r) { return r.id === l.partId; })[0]; return SPARE_REF_REQUIRED_.indexOf(part.category) < 0; })) {
      throw new Error("กรุณาบอกว่าเบิกไปทำอะไร / Say what it is for");
    }
    const day = date.slice(2).replace(/-/g, ""), seq = reqs.filter(function(r) { return String(r.no).indexOf("R" + day + "-") === 0; }).length + 1;
    const r = { id: spareId_(), no: "R" + day + "-" + ("00" + seq).slice(-3), at: spareNow_(), date: date, by: by, lines: JSON.stringify(lines),
      refType: refNo ? refType : "other", refNo: refNo, reason: spareText_(payload.reason, 200), note: spareText_(payload.note, 500), status: "open",
      doneAt: "", doneBy: "", photoId: "", result: "", location: location };
    r._row = sheet.getLastRow() + 1;
    ensureSheetSize(sheet, r._row, SPARE_REQ_HEADERS_.length);
    spareReqWrite_(sheet, r);
    return { request: spareReqOut_(r) };
  });
}

// POST cancelSpareRequest { id, by }
function cancelSpareRequest_(payload) {
  payload = payload || {};
  const by = spareText_(payload.by, 120);
  if (!by) throw new Error("กรุณาใส่ชื่อผู้บันทึก / Your name is required");
  return spareWithLock_(function() {
    const sheet = spareReqSheet_();
    const r = spareRows_(sheet, SPARE_REQ_HEADERS_).filter(function(x) { return x.id === String(payload.id || ""); })[0];
    if (!r) throw new Error("ไม่พบคำขอเบิกนี้ / Request not found");
    spareReqExpire_(sheet, [r]);
    if (r.status !== "open") throw new Error("คำขอนี้ปิดไปแล้ว / This request is already closed");
    r.status = "cancelled"; r.doneAt = spareNow_(); r.doneBy = by;
    spareReqWrite_(sheet, r);
    return { request: spareReqOut_(r) };
  });
}

// A photo of something other than a part (a hand-over): kept like part photos, in Drive or in the photo tab.
function spareStorePhoto_(owner, stem, photo, by) {
  if (!photo || typeof photo.data !== "string" || photo.data.length > 400000 || !SPARE_JPEG_RE_.test(photo.data)) throw new Error("ข้อมูลรูปไม่ถูกต้อง / Invalid photo");
  if (!spareDriveReady_()) {
    if (photo.data.length > SPARE_SHEET_PHOTO_MAX_) throw new Error("รูปใหญ่เกินไป / Photo too large");
    return spareSavePhotoData_(owner, photo, by);
  }
  const bytes = Utilities.base64Decode(photo.data.slice(photo.data.indexOf(",") + 1));
  const file = sparePhotoFolder_().createFile(Utilities.newBlob(bytes, "image/jpeg", (stem + "_" + Date.now()).replace(/[\\/:*?"<>|#]+/g, "-") + ".jpg"));
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (ignore) {}
  return file.getId();
}

// POST fulfilSpareRequest { id, by, photo:{name,data,thumb}, qty:{partId: qty}, (place) } → { request, parts, moves }
// inTime: the staff opened the request before its time was up. The photo of the hand-over is required. qty may give less than asked (0 leaves a line out).
function fulfilSpareRequest_(payload) {
  payload = payload || {};
  const by = spareText_(payload.by, 120);
  if (!by) throw new Error("กรุณาใส่ชื่อผู้บันทึก / Your name is required");
  if (!payload.photo) throw new Error("กรุณาถ่ายรูปตอนจ่ายของ / Take a photo of the hand-over");
  spareGeoGate_(payload);
  // Claim the request first, so two people cannot hand the same request out twice.
  const r = spareWithLock_(function() {
    const sheet = spareReqSheet_();
    const x = spareRows_(sheet, SPARE_REQ_HEADERS_).filter(function(y) { return y.id === String(payload.id || ""); })[0];
    if (!x) throw new Error("ไม่พบคำขอเบิกนี้ / Request not found");
    const grace = payload.inTime === true && spareReqAgeSec_(x) < (SPARE_HOLD_MIN_ + SPARE_HOLD_GRACE_) * 60;
    if (x.status === "expired" && grace) { x.status = "open"; x.doneAt = ""; x.doneBy = ""; }
    if (!grace) spareReqExpire_(sheet, [x]);
    if (x.status === "expired") throw new Error("คำขอนี้หมดเวลา " + SPARE_HOLD_MIN_ + " นาที ถูกยกเลิกแล้ว ให้พนักงานขอใหม่ / This request passed its " + SPARE_HOLD_MIN_ + " minutes and was cancelled: ask again");
    if (x.status !== "open") throw new Error(x.status === "done" ? "คำขอนี้จ่ายของไปแล้ว " + x.doneAt.replace("T", " ").slice(0, 16) + " โดย " + x.doneBy + " / Already handed out" : "คำขอนี้ถูกยกเลิกหรือกำลังจ่ายอยู่ / This request is cancelled or being handed out");
    x.status = "working"; spareReqWrite_(sheet, x);
    return x;
  });
  const req = spareReqOut_(r), qtys = payload.qty || {}, parts = [], moves = [], failed = [];
  let photoId = "";
  try { photoId = spareStorePhoto_("req-" + req.id, req.no, payload.photo, by); }
  catch (e) { spareWithLock_(function() { r.status = "open"; spareReqWrite_(spareReqSheet_(), r); }); throw e; }
  const place = { device: payload.device, lat: payload.lat, lng: payload.lng, acc: payload.acc };
  req.lines.forEach(function(l) {
    const qty = qtys[l.partId] == null ? Number(l.qty) : Math.min(Number(l.qty), spareNum_(qtys[l.partId], "จำนวน / Quantity"));
    l.given = 0;
    if (!(qty > 0)) return;
    try {
      const ans = moveSparePart_({ move: Object.assign({ type: "out", partId: l.partId, qty: qty, refType: req.refType, refNo: req.refNo, reason: req.reason, by: req.by,
        note: ["คำขอ / Request " + req.no, "จ่ายโดย / Handed out by " + by, req.note].filter(String).join(" · ") }, place) }, req.id);
      l.given = qty; parts.push(ans.part); moves.push(ans.move);
    } catch (e) { failed.push(l.code + ": " + e.message); }
  });
  return spareWithLock_(function() {
    const sheet = spareReqSheet_();
    if (!moves.length) { r.status = "open"; spareReqWrite_(sheet, r); throw new Error("จ่ายของไม่ได้ / Nothing was handed out: " + failed.join("; ")); }
    r.status = "done"; r.doneAt = spareNow_(); r.doneBy = by; r.photoId = photoId; r.lines = JSON.stringify(req.lines); r.result = failed.join("; ");
    spareReqWrite_(sheet, r);
    return { request: spareReqOut_(r), parts: parts, moves: moves };
  });
}

// ---------- what the self-service page may see ----------
// The full store (stock, moves, purchase orders, everyone's requests) is for administrators only: Code.gs checks the
// admin token before getSpareParts_. The self-service page reads only this catalog and the asking person's own requests.
// GET spareCatalog → { parts:[{id, code, name, spec, category, unit, location, photoIds, issueLimit, limitPeriod, free}], often:[partId], geo }
// `free` is what can still be asked for (stock less what requests hold); the page shows only whether it is there.
function getSpareCatalog_() {
  const reqs = spareRows_(spareReqSheet_(), SPARE_REQ_HEADERS_), held = spareReserved_(reqs);
  const from = Utilities.formatDate(new Date(Date.now() - 90 * 86400000), "Asia/Bangkok", "yyyy-MM-dd").slice(0, 10);
  const times = {};
  spareRows_(spareMoveSheet_(), SPARE_MOVE_HEADERS_).forEach(function(m) { if (m.type === "out" && String(m.date) >= from) times[m.partId] = (times[m.partId] || 0) + 1; });
  const parts = spareRows_(sparePartSheet_(), SPARE_PART_HEADERS_).filter(function(r) { return r.active !== "false"; }).map(function(r) {
    const p = sparePartOut_(r);
    return { id: p.id, code: p.code, name: p.name, spec: p.spec, category: p.category, unit: p.unit, location: p.location, photoIds: p.photoIds,
      issueLimit: p.issueLimit, limitPeriod: p.limitPeriod, usedFor: p.usedFor, active: true, free: Math.max(0, Math.round((p.stock - (held.all[p.id] || 0)) * 1000) / 1000) };
  });
  const often = Object.keys(times).sort(function(a, b) { return times[b] - times[a]; }).slice(0, 24);
  return { parts: parts, often: often, geo: spareGeoPublic_() };
}
// GET spareMine&emp=ID → { requests: this person's open requests, used: { partId: taken + held in the limit's period } }
function getSpareMine_(params) {
  const emp = spareText_(params && params.emp, 20).toUpperCase();
  if (!/^[0-9A-Z-]{2,20}$/.test(emp)) throw new Error("รหัสพนักงานไม่ถูกต้อง / The employee ID is not valid");
  const reqs = spareRows_(spareReqSheet_(), SPARE_REQ_HEADERS_), held = spareReserved_(reqs);
  const requests = reqs.map(spareReqOut_).filter(function(r) { return r.status === "open" && spareLimitPerson_(r.by) === emp; });
  const today = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd").slice(0, 10), used = {};
  const limited = spareRows_(sparePartSheet_(), SPARE_PART_HEADERS_).filter(function(r) { return Number(r.issueLimit || 0) > 0; });
  if (limited.length) {
    const moves = spareRows_(spareMoveSheet_(), SPARE_MOVE_HEADERS_).filter(function(m) { return m.type === "out" && spareLimitPerson_(m.by) === emp; });
    limited.forEach(function(part) {
      const period = SPARE_LIMIT_PERIODS_.indexOf(String(part.limitPeriod)) >= 0 ? String(part.limitPeriod) : "day", win = spareLimitWindow_(today, period);
      let n = held.mine[emp + "|" + part.id] || 0;
      moves.forEach(function(m) { if (m.partId === part.id && m.date >= win[0] && m.date <= win[1]) n += Number(m.qty || 0); });
      if (n) used[part.id] = Math.round(n * 1000) / 1000;
    });
  }
  return { requests: requests, used: used };
}
