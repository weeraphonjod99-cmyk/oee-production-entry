// Machine and mold repair records (docs/repair-entry.html), and the index of past shift reports.
//
// Each repair is one row in the tab "บันทึกการซ่อม / Repair records" of the time-record spreadsheet
// (the same file as the 2-hour time sheet). Photos are saved as JPEG files in a Drive folder
// "JRTL-PS · รูปการซ่อม / Repair photos" that anyone with the link can view, so the web pages and the
// printed shift report can show them; the row keeps their file ids. The repairer's signature is a
// small PNG kept in the row itself.
//
// GET  ?action=repairRecords&machine=&date=&shift=        repairs of one machine and shift
// GET  ?action=repairRecords&machine=&from=&to=           repairs of one machine in a date range
// GET  ?action=shiftReportIndex&machine=&from=&to=        which shifts have time records / repairs
// POST {action:"saveRepairRecord", payload:{record}}      create, or update by id (adds photos)
//
// Every save also writes a one-page PDF report of the repair to the Drive folder
// "JRTL-PS · ใบรายงานการซ่อม PDF / Repair report PDFs" (anyone with the link can view); the row keeps
// its file id in "pdfId". Saving the same repair again replaces its PDF. A failed PDF never fails the save.

const REPAIR_SHEET_NAME_ = "บันทึกการซ่อม / Repair records";
const REPAIR_PHOTO_FOLDER_PROP_ = "REPAIR_PHOTO_FOLDER_ID";
const REPAIR_PHOTO_FOLDER_NAME_ = "JRTL-PS · รูปการซ่อม / Repair photos";
const REPAIR_MAX_PHOTOS_ = 6;
const REPAIR_HEADERS_ = [
  "id", "type", "productionDate", "shift", "machineName", "partNo", "productName", "step", "toolingNo",
  "reportedBy", "problem", "repairItems", "cause", "partsUsed", "startTime", "endTime", "minutes",
  "status", "repairer", "signature", "checkedBy", "note", "photoIds", "createdAt", "updatedAt", "pdfId",
];
const REPAIR_PDF_FOLDER_PROP_ = "REPAIR_PDF_FOLDER_ID";
const REPAIR_PDF_FOLDER_NAME_ = "JRTL-PS · ใบรายงานการซ่อม PDF / Repair report PDFs";

function repairSheet_() {
  const book = timeSheetBook_(true);
  let sheet = book.getSheetByName(REPAIR_SHEET_NAME_);
  if (!sheet) {
    sheet = book.insertSheet(REPAIR_SHEET_NAME_);
    sheet.getRange(1, 1, 1, REPAIR_HEADERS_.length).setValues([REPAIR_HEADERS_]).setFontWeight("bold");
    sheet.getRange(2, 1, sheet.getMaxRows() - 1, REPAIR_HEADERS_.length).setNumberFormat("@");
    sheet.setFrozenRows(1);
  }
  // Sheets made before a column was added get the column and its header.
  if (sheet.getMaxColumns() < REPAIR_HEADERS_.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), REPAIR_HEADERS_.length - sheet.getMaxColumns());
  const head = sheet.getRange(1, 1, 1, REPAIR_HEADERS_.length).getDisplayValues()[0];
  REPAIR_HEADERS_.forEach(function (h, i) { if (!head[i]) sheet.getRange(1, i + 1).setValue(h).setFontWeight("bold"); });
  return sheet;
}

function repairText_(value, max, label, required) {
  const text = String(value == null ? "" : value).trim();
  if (required && !text) throw new Error("กรุณาระบุ " + label + " / " + label + " is required");
  if (text.length > max) throw new Error(label + " ยาวเกินไป / " + label + " is too long");
  return text;
}

function repairClock_(value, label, required) {
  const text = String(value == null ? "" : value).trim();
  if (!text && !required) return "";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(text)) throw new Error("เวลา" + label + "ไม่ถูกต้อง / Invalid " + label + " time");
  return text;
}

// Minutes from start to end; an end earlier than the start means the repair ran past midnight.
function repairMinutes_(start, end) {
  if (!start || !end) return "";
  const a = Number(start.slice(0, 2)) * 60 + Number(start.slice(3));
  let b = Number(end.slice(0, 2)) * 60 + Number(end.slice(3));
  if (b < a) b += 1440;
  return String(b - a);
}

function validateRepairRecord_(raw) {
  const r = raw || {};
  const out = {};
  out.id = String(r.id || "");
  if (!/^[A-Za-z0-9-]{8,80}$/.test(out.id)) throw new Error("Invalid id");
  out.type = r.type === "mold" ? "mold" : r.type === "machine" ? "machine" : "";
  if (!out.type) throw new Error("ประเภทการซ่อมไม่ถูกต้อง / Invalid repair type");
  out.productionDate = String(r.productionDate || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(out.productionDate)) throw new Error("วันที่ไม่ถูกต้อง / Invalid date");
  out.shift = r.shift === "night" ? "night" : r.shift === "day" ? "day" : "";
  if (!out.shift) throw new Error("กะไม่ถูกต้อง / Invalid shift");
  out.machineName = repairText_(r.machineName, 120, "เครื่องจักร / Machine", true);
  out.partNo = repairText_(r.partNo, 120, "Part No.", out.type === "mold");
  out.productName = repairText_(r.productName, 200, "ชื่องาน / Part name", false);
  out.step = repairText_(r.step, 40, "Step", false);
  out.toolingNo = repairText_(r.toolingNo, 120, "เลขแม่พิมพ์ / Mold No.", false);
  out.reportedBy = repairText_(r.reportedBy, 120, "ผู้แจ้ง / Reported by", false);
  out.problem = repairText_(r.problem, 2000, "อาการเสีย / Problem", true);
  const items = Array.isArray(r.repairItems) ? r.repairItems : String(r.repairItems || "").split("\n");
  out.repairItems = items.map(function (x) { return String(x || "").trim(); }).filter(String).slice(0, 30).join("\n");
  if (out.repairItems.length > 4000) throw new Error("รายการซ่อมยาวเกินไป / Repair items are too long");
  out.cause = repairText_(r.cause, 2000, "สาเหตุ / Cause", false);
  out.partsUsed = repairText_(r.partsUsed, 2000, "อะไหล่ที่ใช้ / Parts used", false);
  out.startTime = repairClock_(r.startTime, "เริ่ม / start", true);
  out.status = r.status === "done" ? "done" : "open";
  out.endTime = repairClock_(r.endTime, "เสร็จ / end", out.status === "done");
  out.minutes = repairMinutes_(out.startTime, out.endTime);
  out.repairer = repairText_(r.repairer, 120, "ผู้ซ่อม / Repairer", true);
  out.signature = String(r.signature || "");
  if (out.signature && (out.signature.length > 45000 || !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(out.signature))) {
    throw new Error("ลายเซ็นไม่ถูกต้อง / Invalid signature");
  }
  out.checkedBy = repairText_(r.checkedBy, 120, "ผู้ตรวจรับ / Checked by", false);
  out.note = repairText_(r.note, 2000, "หมายเหตุ / Note", false);
  const photos = Array.isArray(r.photos) ? r.photos : [];
  if (photos.length > REPAIR_MAX_PHOTOS_) throw new Error("แนบรูปได้สูงสุด " + REPAIR_MAX_PHOTOS_ + " รูป / At most " + REPAIR_MAX_PHOTOS_ + " photos");
  out.photos = photos.map(function (p) {
    if (!p || typeof p.data !== "string" || p.data.length > 400000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(p.data)) {
      throw new Error("ข้อมูลรูปไม่ถูกต้อง / Invalid photo");
    }
    return { name: String(p.name || "photo").slice(0, 120), data: p.data };
  });
  return out;
}

function repairPhotoFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty(REPAIR_PHOTO_FOLDER_PROP_);
  if (id) { try { return DriveApp.getFolderById(id); } catch (ignore) {} }
  const folder = DriveApp.createFolder(REPAIR_PHOTO_FOLDER_NAME_);
  props.setProperty(REPAIR_PHOTO_FOLDER_PROP_, folder.getId());
  return folder;
}

function saveRepairPhotos_(record) {
  if (!record.photos.length) return [];
  const folder = repairPhotoFolder_();
  return record.photos.map(function (p, i) {
    const bytes = Utilities.base64Decode(p.data.slice(p.data.indexOf(",") + 1));
    const name = [record.productionDate, record.machineName, record.type, record.id.slice(0, 8), i + 1].join("_").replace(/[\\/:*?"<>|#]+/g, "-") + ".jpg";
    const file = folder.createFile(Utilities.newBlob(bytes, "image/jpeg", name));
    try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (ignore) {}
    return file.getId();
  });
}

function repairRowToRecord_(row) {
  const r = {};
  REPAIR_HEADERS_.forEach(function (h, i) { r[h] = row[i] == null ? "" : String(row[i]); });
  r.photoIds = r.photoIds ? r.photoIds.split("\n").filter(String) : [];
  r.repairItems = r.repairItems ? r.repairItems.split("\n") : [];
  r.minutes = r.minutes === "" ? null : Number(r.minutes);
  return r;
}

function saveRepairRecord_(payload) {
  const record = validateRepairRecord_(payload && payload.record);
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sheet = repairSheet_();
    const last = sheet.getLastRow();
    const ids = last > 1 ? sheet.getRange(2, 1, last - 1, 1).getDisplayValues().map(function (x) { return x[0]; }) : [];
    const at = ids.indexOf(record.id);
    const old = at >= 0 ? repairRowToRecord_(sheet.getRange(at + 2, 1, 1, REPAIR_HEADERS_.length).getDisplayValues()[0]) : null;
    if (old && old.photoIds.length + record.photos.length > REPAIR_MAX_PHOTOS_) {
      throw new Error("แนบรูปได้สูงสุด " + REPAIR_MAX_PHOTOS_ + " รูปต่อรายการ / At most " + REPAIR_MAX_PHOTOS_ + " photos per repair");
    }
    const photoIds = (old ? old.photoIds : []).concat(saveRepairPhotos_(record));
    const now = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd'T'HH:mm:ss");
    const row = REPAIR_HEADERS_.map(function (h) {
      if (h === "photoIds") return photoIds.join("\n");
      if (h === "createdAt") return old ? old.createdAt : now;
      if (h === "updatedAt") return now;
      if (h === "signature" && !record.signature && old) return old.signature;
      if (h === "pdfId") return old ? old.pdfId : "";
      return record[h] == null ? "" : String(record[h]);
    });
    const target = at >= 0 ? at + 2 : last + 1;
    ensureSheetSize(sheet, target, REPAIR_HEADERS_.length);
    const range = sheet.getRange(target, 1, 1, REPAIR_HEADERS_.length);
    range.setNumberFormat("@");
    range.setValues([row]);
    const saved = repairRowToRecord_(row);
    try {
      const pdfId = writeRepairPdf_(saved);
      if (old && old.pdfId && old.pdfId !== pdfId) { try { DriveApp.getFileById(old.pdfId).setTrashed(true); } catch (ignore) {} }
      saved.pdfId = pdfId;
      sheet.getRange(target, REPAIR_HEADERS_.indexOf("pdfId") + 1).setValue(pdfId);
    } catch (error) {
      saved.pdfError = String(error && error.message || error);
    }
    return saved;
  } finally {
    lock.releaseLock();
  }
}

function readRepairRecords_(filter) {
  const book = timeSheetBook_(false);
  const sheet = book && book.getSheetByName(REPAIR_SHEET_NAME_);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const width = Math.min(REPAIR_HEADERS_.length, sheet.getMaxColumns());
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, width).getDisplayValues();
  const machine = String(filter.machine || "").trim().toLowerCase();
  return rows.map(repairRowToRecord_).filter(function (r) {
    if (!r.id) return false;
    if (machine && r.machineName.trim().toLowerCase() !== machine) return false;
    if (filter.date && r.productionDate !== filter.date) return false;
    if (filter.shift && r.shift !== filter.shift) return false;
    if (filter.from && r.productionDate < filter.from) return false;
    if (filter.to && r.productionDate > filter.to) return false;
    if (filter.type && r.type !== filter.type) return false;
    return true;
  });
}

function getRepairRecords_(params) {
  const p = params || {};
  const date = /^\d{4}-\d{2}-\d{2}$/.test(p.date || "") ? p.date : "";
  const from = /^\d{4}-\d{2}-\d{2}$/.test(p.from || "") ? p.from : "";
  const to = /^\d{4}-\d{2}-\d{2}$/.test(p.to || "") ? p.to : "";
  if (!date && !(from && to)) throw new Error("ต้องระบุวันที่ / A date or a date range is required");
  const shift = p.shift === "day" || p.shift === "night" ? p.shift : "";
  const records = readRepairRecords_({ machine: p.machine, date: date, shift: shift, from: from, to: to, type: p.type })
    .map(function (r) { if (p.signatures !== "1") delete r.signature; return r; });
  records.sort(function (a, b) { return (a.productionDate + a.startTime).localeCompare(b.productionDate + b.startTime); });
  return records.slice(-1000);
}

// Which shifts of one machine have 2-hour time records or repairs, for the report archive page.
function getShiftReportIndex_(params) {
  const p = params || {};
  const machine = String(p.machine || "").trim().toLowerCase();
  const from = String(p.from || ""), to = String(p.to || "");
  if (!machine || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    throw new Error("ต้องระบุเครื่องและช่วงวันที่ / Machine and date range are required");
  }
  const map = {};
  const slot = function (date, shift) {
    const key = date + "|" + shift;
    if (!map[key]) map[key] = { date: date, shift: shift, minutes: 0, runMinutes: 0, good: 0, ng: 0, entries: 0, users: {}, repairs: 0, repairMinutes: 0, openRepairs: 0 };
    return map[key];
  };
  const sheet = timeSheetSheet_(SHIFT_BLOCK_SHEET);
  if (sheet && sheet.getLastRow() > 1) {
    const width = sheet.getLastColumn();
    const head = sheet.getRange(1, 1, 1, width).getDisplayValues()[0];
    const col = function (name) { return head.indexOf(name); };
    const c = { date: col("productionDate"), shift: col("shift"), machine: col("machineName"), code: col("activityCode"), minutes: col("minutes"), good: col("goodQty"), ng: col("ngQty"), user: col("entryUser") };
    sheet.getRange(2, 1, sheet.getLastRow() - 1, width).getDisplayValues().forEach(function (row) {
      if (String(row[c.machine] || "").trim().toLowerCase() !== machine) return;
      const date = formatRecordDate(row[c.date]);
      if (!date || date < from || date > to) return;
      const s = slot(date, toOriginalShift(row[c.shift]) === toOriginalShift("night") ? "night" : "day");
      const m = Number(row[c.minutes]) || 0;
      s.entries++; s.minutes += m;
      if (row[c.code] === "A") s.runMinutes += m;
      s.good += Number(row[c.good]) || 0; s.ng += Number(row[c.ng]) || 0;
      if (c.user >= 0 && row[c.user]) s.users[row[c.user]] = true;
    });
  }
  readRepairRecords_({ machine: machine, from: from, to: to }).forEach(function (r) {
    const s = slot(r.productionDate, r.shift);
    s.repairs++; s.repairMinutes += Number(r.minutes) || 0;
    if (r.status !== "done") s.openRepairs++;
  });
  return Object.keys(map).sort().reverse().map(function (k) {
    const s = map[k];
    s.users = Object.keys(s.users);
    return s;
  });
}

// ---------- PDF report ----------
function repairPdfFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty(REPAIR_PDF_FOLDER_PROP_);
  if (id) { try { return DriveApp.getFolderById(id); } catch (ignore) {} }
  const folder = DriveApp.createFolder(REPAIR_PDF_FOLDER_NAME_);
  props.setProperty(REPAIR_PDF_FOLDER_PROP_, folder.getId());
  return folder;
}

function repairPdfEsc_(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
  });
}

function repairPdfDuration_(minutes) {
  if (minutes === null || minutes === "" || isNaN(Number(minutes))) return "—";
  const m = Number(minutes);
  return m < 60 ? m + " นาที / min" : Math.floor(m / 60) + " ชม. / h " + (m % 60) + " นาที / min";
}

// Photos as data URIs so the PDF does not depend on Drive sharing.
function repairPdfPhoto_(id) {
  try {
    const blob = DriveApp.getFileById(id).getBlob();
    return "data:" + blob.getContentType() + ";base64," + Utilities.base64Encode(blob.getBytes());
  } catch (ignore) { return ""; }
}

function repairPdfHtml_(r) {
  const e = repairPdfEsc_;
  const mold = r.type === "mold";
  const title = mold ? "ใบรายงานการซ่อมแม่พิมพ์ / Mold Repair Report" : "ใบรายงานการซ่อมเครื่องจักร / Machine Repair Report";
  const shift = r.shift === "night" ? "กลางคืน / Night 20:00–08:00" : "กลางวัน / Day 08:00–20:00";
  const status = r.status === "done" ? "ซ่อมเสร็จ / Done" : "ยังไม่เสร็จ / Not finished";
  const row = function (label, value) { return "<tr><th>" + label + "</th><td>" + (value === "" || value == null ? "—" : value) + "</td></tr>"; };
  const items = (r.repairItems || []).filter(String);
  const photos = (r.photoIds || []).map(repairPdfPhoto_).filter(String);
  const printed = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm");
  return '<!doctype html><html><head><meta charset="utf-8"><style>' +
    "@page{size:A4;margin:14mm}body{font-family:'Sarabun','Tahoma',sans-serif;font-size:11pt;color:#111}" +
    "h1{font-size:16pt;margin:0 0 2px;color:#0f2a44}.sub{color:#555;font-size:9pt;margin:0 0 10px}" +
    "h2{font-size:11.5pt;background:#e8eef5;color:#0f2a44;padding:4px 8px;margin:12px 0 4px}" +
    "table{width:100%;border-collapse:collapse}th,td{border:1px solid #9aa8b8;padding:5px 7px;text-align:left;vertical-align:top}" +
    "th{width:34%;background:#f4f7fa;font-weight:bold}ol{margin:0;padding-left:20px}.pre{white-space:pre-wrap}" +
    ".photos img{width:31%;height:auto;margin:0 1% 6px 0;border:1px solid #9aa8b8}" +
    ".sign td{height:70px;text-align:center;vertical-align:bottom;width:50%}.sign img{max-height:60px;max-width:220px}" +
    ".foot{margin-top:10px;color:#666;font-size:8.5pt}</style></head><body>" +
    "<h1>" + title + "</h1><p class='sub'>JRTL Production System (JRTL-PS) · เลขที่ / No. " + e(r.id.slice(0, 8).toUpperCase()) + "</p>" +
    "<h2>1 · ข้อมูลงาน / Job</h2><table>" +
    row("เครื่องจักร / Machine", e(r.machineName)) +
    row("วันที่ผลิต / Production date", e(r.productionDate)) +
    row("กะ / Shift", shift) +
    row("ผู้แจ้งซ่อม / Reported by", e(r.reportedBy)) +
    (mold || r.partNo ? row("Part No.", e(r.partNo)) + row("ชื่องาน / Part name", e(r.productName)) + row("Step", e(r.step)) + row("เลขแม่พิมพ์ / Mold No.", e(r.toolingNo)) : "") +
    "</table><h2>2 · อาการและการซ่อม / Problem and repair</h2><table>" +
    row("อาการเสีย / Problem", "<div class='pre'>" + e(r.problem) + "</div>") +
    row("รายการซ่อม / Repair items", items.length ? "<ol>" + items.map(function (x) { return "<li>" + e(x) + "</li>"; }).join("") + "</ol>" : "") +
    row("สาเหตุ / Cause", r.cause ? "<div class='pre'>" + e(r.cause) + "</div>" : "") +
    row("อะไหล่ที่ใช้ / Parts used", r.partsUsed ? "<div class='pre'>" + e(r.partsUsed) + "</div>" : "") +
    "</table><h2>3 · เวลาซ่อม / Repair time</h2><table>" +
    row("เริ่มซ่อม / Start", e(r.startTime)) +
    row("ซ่อมเสร็จ / Finish", e(r.endTime)) +
    row("รวมเวลา / Duration", repairPdfDuration_(r.minutes)) +
    row("สถานะ / Status", status) +
    "</table>" +
    (photos.length ? "<h2>4 · รูปถ่าย / Photos</h2><div class='photos'>" + photos.map(function (src) { return "<img src='" + src + "'>"; }).join("") + "</div>" : "") +
    "<h2>" + (photos.length ? "5" : "4") + " · ลงชื่อ / Sign-off</h2><table class='sign'><tr>" +
    "<td>" + (r.signature ? "<img src='" + r.signature + "'><br>" : "<br><br>") + "ผู้ซ่อม / Repaired by: <b>" + e(r.repairer) + "</b></td>" +
    "<td><br><br>ผู้ตรวจรับ / Checked by: <b>" + (r.checkedBy ? e(r.checkedBy) : "........................") + "</b></td></tr></table>" +
    (r.note ? "<h2>หมายเหตุ / Note</h2><div class='pre'>" + e(r.note) + "</div>" : "") +
    "<p class='foot'>บันทึกเมื่อ / Saved " + e(r.updatedAt) + " · พิมพ์เมื่อ / Generated " + printed + "</p></body></html>";
}

// Creates the PDF for one saved repair and returns its Drive file id.
function writeRepairPdf_(record) {
  const name = ["ใบซ่อม", record.type === "mold" ? "แม่พิมพ์" : "เครื่องจักร", record.productionDate, record.machineName, record.id.slice(0, 8)]
    .join("_").replace(/[\\/:*?"<>|#]+/g, "-") + ".pdf";
  const pdf = Utilities.newBlob(repairPdfHtml_(record), "text/html", "repair.html").getAs("application/pdf").setName(name);
  const file = repairPdfFolder_().createFile(pdf);
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (ignore) {}
  return file.getId();
}
