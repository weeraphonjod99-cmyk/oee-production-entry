// Part tags (docs/part-tags.js): the paper tag that travels with a box or pallet of parts.
//
// Four tabs in the main workbook (all can be edited by hand; the page reads them live):
//   "ใบแท็ก-แบบ / Tag templates"    one row per tag form (part, form type, pieces per tag, tags per A4 …)
//   "ใบแท็ก-ขั้นตอน / Tag steps"      the lines printed on each form; "↑" = the cell is joined with the one above
//   "ใบแท็ก-ที่สร้าง / Tags made"      one row per printed tag; `id` is the number behind the QR code
//   "ใบแท็ก-รูป / Tag photos"        part pictures (small JPEG text)
//
// GET  ?action=partTagTemplates                 templates with their steps
// GET  ?action=partTagPhoto&id=                 one picture
// GET  ?action=partTag&id=                      one tag (what a scanned QR opens)
// GET  ?action=partTags[&date=&q=&limit=]       newest tags first (&set= : every tag of one set, with its contents)
// POST createPartTags       {tag, qtys:[…], by, requestId}   one row per quantity; the same requestId never adds twice
// POST updatePartTag        {id, tag, qty, by}               corrections and later steps (or {id, void:true, by})
// POST savePartTagTemplate  {template, photo?, by}
// POST importPartTagTemplates {templates, photos, by}        adds templates whose id is not in the sheet yet

const PART_TAG_TEMPLATE_SHEET_ = "ใบแท็ก-แบบ / Tag templates";
const PART_TAG_STEP_SHEET_ = "ใบแท็ก-ขั้นตอน / Tag steps";
const PART_TAG_MADE_SHEET_ = "ใบแท็ก-ที่สร้าง / Tags made";
const PART_TAG_PHOTO_SHEET_ = "ใบแท็ก-รูป / Tag photos";
const PART_TAG_TEMPLATE_HEADERS_ = [
  "id", "active", "group", "partNo", "productName", "label", "form", "packQty", "perPage", "topRows", "columns", "shiftLabel",
  "blankRows", "note", "remark", "photoId", "lastOrderNo", "sourceFile", "updatedAt", "updatedBy",
];
const PART_TAG_ROW_FIELDS_ = ["process", "sub", "name", "part", "order", "batch", "date", "machine", "qty", "shift", "operator", "inspector"];
const PART_TAG_STEP_HEADERS_ = ["id", "partNo", "no"].concat(PART_TAG_ROW_FIELDS_);
const PART_TAG_MADE_HEADERS_ = [
  "id", "setId", "no", "total", "status", "createdAt", "createdBy", "partNo", "productName", "step", "productionDate", "shift",
  "machine", "operator", "qty", "orderNo", "materialBatch", "templateId", "submissionId", "updatedAt", "updatedBy", "requestId", "data",
];
const PART_TAG_PHOTO_HEADERS_ = ["id", "data", "at", "by"];
const PART_TAG_MAX_ = 200;
const PART_TAG_CELL_MAX_ = 45000;

function partTagSheet_(kind) {
  if (kind === "steps") return spareSheet_(PART_TAG_STEP_SHEET_, PART_TAG_STEP_HEADERS_);
  if (kind === "made") return spareSheet_(PART_TAG_MADE_SHEET_, PART_TAG_MADE_HEADERS_);
  if (kind === "photos") return spareSheet_(PART_TAG_PHOTO_SHEET_, PART_TAG_PHOTO_HEADERS_);
  return spareSheet_(PART_TAG_TEMPLATE_SHEET_, PART_TAG_TEMPLATE_HEADERS_);
}
function partTagBy_(payload) {
  const by = spareText_(payload && payload.by, 120);
  if (!by) throw new Error("กรุณาใส่ชื่อผู้ทำแท็ก / Your name is required");
  return by;
}
function partTagInt_(value, min, max, fallback) {
  const n = Math.round(Number(value));
  return isFinite(n) && String(value).trim() !== "" ? Math.max(min, Math.min(max, n)) : fallback;
}
// A quantity is a number or empty: an empty one stays empty on the tag (filled in by hand), never 0.
function partTagQty_(value) {
  const text = String(value == null ? "" : value).replace(/,/g, "").trim();
  if (!text) return "";
  if (!/^\d+$/.test(text) || Number(text) > 9999999) throw new Error("จำนวนต้องเป็นเลขจำนวนเต็ม / Quantity must be a whole number");
  return String(Number(text));
}
function partTagWrite_(sheet, headers, start, objects) {
  if (!objects.length) return;
  ensureSheetSize(sheet, start + objects.length - 1, headers.length);
  sheet.getRange(start, 1, objects.length, headers.length).setNumberFormat("@").setValues(objects.map(function(o) {
    return headers.map(function(h) { return o[h] == null ? "" : String(o[h]); });
  }));
}
function partTagCleanRow_(row) {
  const out = {};
  PART_TAG_ROW_FIELDS_.forEach(function(k) { out[k] = spareText_(row && row[k], 200); });
  return out;
}
function partTagCleanTemplate_(t) {
  t = t || {};
  const partNo = spareText_(t.partNo, 80), productName = spareText_(t.productName, 160);
  if (!partNo) throw new Error("กรุณาใส่ Part No. / Part No. is required");
  const rows = (Array.isArray(t.rows) ? t.rows : []).slice(0, 20).map(partTagCleanRow_);
  if (!rows.length) throw new Error("ต้องมีอย่างน้อย 1 ขั้นตอน / At least one step is required");
  const has = function(v) { return ["batch", "order"].indexOf(v) >= 0; };
  return {
    active: t.active === false || t.active === "false" ? "false" : "true",
    group: spareText_(t.group, 60), partNo: partNo, productName: productName, label: spareText_(t.label, 60),
    form: t.form === "flow" ? "flow" : "tracking", packQty: partTagQty_(t.packQty), perPage: partTagInt_(t.perPage, 1, 4, 3),
    topRows: String(t.topRows || "").split(",").filter(has).join(","),
    columns: String(t.columns || "").split(",").filter(has).join(","),
    shiftLabel: spareText_(t.shiftLabel, 20) || "Shift D/N", blankRows: partTagInt_(t.blankRows, 0, 12, 0),
    note: spareText_(t.note, 200), remark: spareText_(t.remark, 200), lastOrderNo: spareText_(t.lastOrderNo, 60),
    sourceFile: spareText_(t.sourceFile, 160), rows: rows,
  };
}
function partTagTemplateOut_(r, rows) {
  const out = {};
  PART_TAG_TEMPLATE_HEADERS_.forEach(function(h) { out[h] = r[h]; });
  out.active = r.active !== "false";
  out.perPage = partTagInt_(r.perPage, 1, 4, 3);
  out.blankRows = partTagInt_(r.blankRows, 0, 12, 0);
  out.rows = rows || [];
  return out;
}

function getPartTagTemplates_() {
  const steps = {};
  spareRows_(partTagSheet_("steps"), PART_TAG_STEP_HEADERS_).forEach(function(r) {
    const row = {};
    PART_TAG_ROW_FIELDS_.forEach(function(k) { row[k] = r[k]; });
    (steps[r.id] = steps[r.id] || []).push({ no: Number(r.no) || 0, at: r._row, row: row });
  });
  return spareRows_(partTagSheet_("templates"), PART_TAG_TEMPLATE_HEADERS_).map(function(r) {
    const rows = (steps[r.id] || []).sort(function(a, b) { return a.no - b.no || a.at - b.at; }).map(function(x) { return x.row; });
    return partTagTemplateOut_(r, rows);
  });
}

function getPartTagPhoto_(params) {
  const id = String(params && params.id || "");
  if (!id) return "";
  const sheet = partTagSheet_("photos"), last = sheet.getLastRow();
  if (last < 2) return "";
  const ids = sheet.getRange(2, 1, last - 1, 1).getDisplayValues();
  for (let i = 0; i < ids.length; i++) if (ids[i][0] === id) return sheet.getRange(i + 2, 2, 1, 1).getDisplayValues()[0][0];
  return "";
}
function partTagPhotoRow_(data, by, now) {
  if (typeof data !== "string" || data.length > PART_TAG_CELL_MAX_ || !SPARE_JPEG_RE_.test(data)) throw new Error("ข้อมูลรูปไม่ถูกต้อง / Invalid photo");
  return { id: "TP-" + Utilities.getUuid().replace(/-/g, "").slice(0, 12), data: data, at: now, by: by };
}

function partTagStepRows_(id, t) {
  return t.rows.map(function(row, i) { return Object.assign({ id: id, partNo: t.partNo, no: i + 1 }, row); });
}
function savePartTagTemplate_(payload) {
  payload = payload || {};
  const by = partTagBy_(payload), now = spareNow_(), clean = partTagCleanTemplate_(payload.template);
  const wanted = spareText_(payload.template.id, 80);
  return spareWithLock_(function() {
    const sheet = partTagSheet_("templates");
    const rows = spareRows_(sheet, PART_TAG_TEMPLATE_HEADERS_);
    const old = wanted ? rows.filter(function(r) { return r.id === wanted; })[0] : null;
    if (wanted && !old) throw new Error("ไม่พบแบบใบแท็กนี้ / Tag form not found");
    const id = old ? old.id : "TT-" + Utilities.getUuid().replace(/-/g, "").slice(0, 10);
    const record = Object.assign({}, clean, { id: id, photoId: old ? old.photoId : "", updatedAt: now, updatedBy: by });
    if (payload.photo) {
      const photo = partTagPhotoRow_(payload.photo, by, now), photos = partTagSheet_("photos");
      partTagWrite_(photos, PART_TAG_PHOTO_HEADERS_, photos.getLastRow() + 1, [photo]);
      record.photoId = photo.id;
    }
    const steps = partTagSheet_("steps");
    // The new lines go in before the old ones go out, so a failure never leaves the form without lines.
    const gone = old ? spareRows_(steps, PART_TAG_STEP_HEADERS_).filter(function(r) { return r.id === id; }).map(function(r) { return r._row; }) : [];
    partTagWrite_(steps, PART_TAG_STEP_HEADERS_, steps.getLastRow() + 1, partTagStepRows_(id, clean));
    gone.reverse().forEach(function(row) { steps.deleteRows(row, 1); });
    partTagWrite_(sheet, PART_TAG_TEMPLATE_HEADERS_, old ? old._row : sheet.getLastRow() + 1, [record]);
    return partTagTemplateOut_(record, clean.rows);
  });
}

function importPartTagTemplates_(payload) {
  payload = payload || {};
  const by = partTagBy_(payload), now = spareNow_(), list = Array.isArray(payload.templates) ? payload.templates.slice(0, 300) : [];
  return spareWithLock_(function() {
    const sheet = partTagSheet_("templates"), steps = partTagSheet_("steps"), have = {}, photoRows = {}, add = [], lines = [];
    spareRows_(sheet, PART_TAG_TEMPLATE_HEADERS_).forEach(function(r) { have[r.id] = true; });
    let skipped = 0;
    list.forEach(function(t) {
      const id = spareText_(t && t.id, 80);
      if (!id) throw new Error("Template id is missing");
      if (have[id]) { skipped++; return; }
      have[id] = true;
      const clean = partTagCleanTemplate_(t), key = String(t.photo || "");
      if (key && !photoRows[key]) photoRows[key] = partTagPhotoRow_((payload.photos || {})[key], by, now);
      add.push(Object.assign({}, clean, { id: id, photoId: key ? photoRows[key].id : "", updatedAt: now, updatedBy: by }));
      partTagStepRows_(id, clean).forEach(function(r) { lines.push(r); });
    });
    if (add.length) {
      const photos = partTagSheet_("photos");
      partTagWrite_(photos, PART_TAG_PHOTO_HEADERS_, photos.getLastRow() + 1, Object.keys(photoRows).map(function(k) { return photoRows[k]; }));
      partTagWrite_(steps, PART_TAG_STEP_HEADERS_, steps.getLastRow() + 1, lines);
      partTagWrite_(sheet, PART_TAG_TEMPLATE_HEADERS_, sheet.getLastRow() + 1, add);
    }
    return { added: add.length, skipped: skipped };
  });
}

// What is printed on a tag, kept whole so a scanned or reprinted tag looks the same after its form changes.
function partTagCleanTag_(tag) {
  tag = tag || {};
  const form = partTagCleanTemplate_(tag);
  const date = String(tag.productionDate || "");
  if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("วันที่ไม่ถูกต้อง / Invalid date");
  return {
    templateId: spareText_(tag.templateId, 80), productionDate: date, shift: spareText_(tag.shift, 20), machine: spareText_(tag.machine, 80),
    operator: spareText_(tag.operator, 120), step: spareText_(tag.step, 120), orderNo: spareText_(tag.orderNo, 60),
    materialBatch: spareText_(tag.materialBatch, 120), submissionId: spareText_(tag.submissionId, 80),
    activeRow: partTagInt_(tag.activeRow, 0, 19, 0), photoId: spareText_(tag.photoId, 40), model: tag.model === "new" || tag.model === "mass" ? tag.model : "",
    form: form.form, group: form.group, partNo: form.partNo, productName: form.productName, label: form.label, perPage: form.perPage,
    topRows: form.topRows, columns: form.columns, shiftLabel: form.shiftLabel, blankRows: form.blankRows, note: form.note, rows: form.rows,
  };
}
function partTagRecord_(clean) {
  const data = JSON.stringify(clean);
  if (data.length > PART_TAG_CELL_MAX_) throw new Error("ข้อมูลใบแท็กยาวเกินไป / The tag holds too much text");
  return {
    partNo: clean.partNo, productName: clean.productName, step: clean.step, productionDate: clean.productionDate, shift: clean.shift,
    machine: clean.machine, operator: clean.operator, orderNo: clean.orderNo, materialBatch: clean.materialBatch,
    templateId: clean.templateId, submissionId: clean.submissionId, data: data,
  };
}
function partTagOut_(r, full) {
  const out = {};
  PART_TAG_MADE_HEADERS_.forEach(function(h) { if (h !== "data" && h !== "requestId") out[h] = r[h]; });
  if (full) { try { out.tag = JSON.parse(r.data); } catch (error) { out.tag = null; } }
  return out;
}

function createPartTags_(payload) {
  payload = payload || {};
  const by = partTagBy_(payload), requestId = spareText_(payload.requestId, 60);
  if (!requestId) throw new Error("requestId is missing");
  const qtys = (Array.isArray(payload.qtys) ? payload.qtys : []).map(partTagQty_);
  if (!qtys.length || qtys.length > PART_TAG_MAX_) throw new Error("ทำได้ครั้งละ 1–" + PART_TAG_MAX_ + " ใบ / 1 to " + PART_TAG_MAX_ + " tags at a time");
  const record = partTagRecord_(partTagCleanTag_(payload.tag));
  return spareWithLock_(function() {
    const sheet = partTagSheet_("made"), last = sheet.getLastRow();
    const requestCol = PART_TAG_MADE_HEADERS_.indexOf("requestId") + 1;
    if (last >= 2) {
      const from = Math.max(2, last - 999);
      const seen = sheet.getRange(from, requestCol, last - from + 1, 1).getDisplayValues();
      if (seen.some(function(r) { return r[0] === requestId; })) {
        return partTagRowsFrom_(sheet, from).filter(function(r) { return r.requestId === requestId; }).map(function(r) { return partTagOut_(r, false); });
      }
    }
    const day = "T" + Utilities.formatDate(new Date(), "Asia/Bangkok", "yyMMdd") + "-";
    let n = 0;
    if (last >= 2) sheet.getRange(2, 2, last - 1, 1).getDisplayValues().forEach(function(r) {
      if (r[0].indexOf(day) === 0) n = Math.max(n, Number(r[0].slice(day.length)) || 0);
    });
    const setId = day + ("00" + (n + 1)).slice(n + 1 > 999 ? -4 : -3), now = spareNow_();
    const rows = qtys.map(function(qty, i) {
      return Object.assign({}, record, {
        id: setId + "-" + (i + 1 < 10 ? "0" : "") + (i + 1), setId: setId, no: i + 1, total: qtys.length, status: "active",
        createdAt: now, createdBy: by, updatedAt: "", updatedBy: "", qty: qty, requestId: requestId,
      });
    });
    partTagWrite_(sheet, PART_TAG_MADE_HEADERS_, last + 1, rows);
    return rows.map(function(r) { return partTagOut_(r, false); });
  });
}
function partTagRowsFrom_(sheet, from) {
  const last = sheet.getLastRow();
  if (last < from) return [];
  return sheet.getRange(from, 1, last - from + 1, PART_TAG_MADE_HEADERS_.length).getDisplayValues().map(function(row, i) {
    const o = { _row: from + i };
    PART_TAG_MADE_HEADERS_.forEach(function(h, j) { o[h] = row[j]; });
    return o;
  });
}
function partTagFind_(sheet, id) {
  const last = sheet.getLastRow();
  if (!id || last < 2) return null;
  const ids = sheet.getRange(2, 1, last - 1, 1).getDisplayValues();
  for (let i = ids.length - 1; i >= 0; i--) if (ids[i][0] === id) {
    const row = sheet.getRange(i + 2, 1, 1, PART_TAG_MADE_HEADERS_.length).getDisplayValues()[0], o = { _row: i + 2 };
    PART_TAG_MADE_HEADERS_.forEach(function(h, j) { o[h] = row[j]; });
    return o;
  }
  return null;
}
function getPartTag_(params) {
  const r = partTagFind_(partTagSheet_("made"), spareText_(params && params.id, 40).toUpperCase());
  return r ? partTagOut_(r, true) : null;
}
function getPartTags_(params) {
  params = params || {};
  const limit = partTagInt_(params.limit, 1, 500, 100), date = String(params.date || ""), q = String(params.q || "").toUpperCase().trim();
  const sheet = partTagSheet_("made"), set = spareText_(params.set, 40);
  if (set) return partTagRowsFrom_(sheet, 2).filter(function(r) { return r.setId === set; }).map(function(r) { return partTagOut_(r, true); });
  const rows = partTagRowsFrom_(sheet, Math.max(2, sheet.getLastRow() - 2999));
  return rows.reverse().filter(function(r) {
    if (!r.id || (date && r.productionDate !== date)) return false;
    return !q || [r.id, r.partNo, r.productName, r.machine, r.orderNo, r.materialBatch].join(" ").toUpperCase().indexOf(q) >= 0;
  }).slice(0, limit).map(function(r) { return partTagOut_(r, false); });
}

function updatePartTag_(payload) {
  payload = payload || {};
  const by = partTagBy_(payload), now = spareNow_(), id = spareText_(payload.id, 40);
  const record = payload.void ? null : partTagRecord_(partTagCleanTag_(payload.tag));
  const qty = payload.void ? "" : partTagQty_(payload.qty);
  return spareWithLock_(function() {
    const sheet = partTagSheet_("made"), old = partTagFind_(sheet, id);
    if (!old) throw new Error("ไม่พบใบแท็กนี้ / Tag not found");
    if (old.status === "void") throw new Error("ใบแท็กนี้ถูกยกเลิกแล้ว / This tag is cancelled");
    // Two people with the same tag open: the second one must see the first one's change before saving.
    if (!payload.void && String(payload.seenUpdatedAt || "") !== old.updatedAt) throw new Error("มีคนแก้ไขใบแท็กนี้ก่อนหน้า กรุณาเปิดใหม่ / This tag was just changed by someone else, please reopen it");
    const next = Object.assign({}, old, payload.void ? { status: "void" } : Object.assign(record, { qty: qty }), { updatedAt: now, updatedBy: by });
    partTagWrite_(sheet, PART_TAG_MADE_HEADERS_, old._row, [next]);
    return partTagOut_(next, true);
  });
}
