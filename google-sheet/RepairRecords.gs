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
// GET  ?action=repairRecords&place=shop&from=&to=[&open=1] mold repairs done in the mold repair shop
//      (not part of any machine's shift report; open=1 also returns unfinished ones from before the range)
//
// Mold repairs made in the repair shop (place "shop") are kept apart from the machines: the machine and
// shift are optional, the repair can run over several days (productionDate = date received, endDate =
// date finished), and they are left out of the machine shift reports and the report archive.
// GET  ?action=shiftReportIndex&machine=&from=&to=        which shifts have time records / repairs
// POST {action:"saveRepairRecord", payload:{record}}      create, or update by id (adds photos)

const REPAIR_SHEET_NAME_ = "บันทึกการซ่อม / Repair records";
const REPAIR_PHOTO_FOLDER_PROP_ = "REPAIR_PHOTO_FOLDER_ID";
const REPAIR_PHOTO_FOLDER_NAME_ = "JRTL-PS · รูปการซ่อม / Repair photos";
const REPAIR_MAX_PHOTOS_ = 6;
const REPAIR_HEADERS_ = [
  "id", "type", "productionDate", "shift", "machineName", "partNo", "productName", "step", "toolingNo",
  "reportedBy", "problem", "repairItems", "cause", "partsUsed", "startTime", "endTime", "minutes",
  "status", "repairer", "signature", "checkedBy", "note", "photoIds", "createdAt", "updatedAt",
  "place", "endDate", "repairLocation",
];

function repairSheet_() {
  const book = timeSheetBook_(true);
  let sheet = book.getSheetByName(REPAIR_SHEET_NAME_);
  if (!sheet) {
    sheet = book.insertSheet(REPAIR_SHEET_NAME_);
    sheet.getRange(1, 1, 1, REPAIR_HEADERS_.length).setValues([REPAIR_HEADERS_]).setFontWeight("bold");
    sheet.getRange(2, 1, sheet.getMaxRows() - 1, REPAIR_HEADERS_.length).setNumberFormat("@");
    sheet.setFrozenRows(1);
  }
  // Older sheets were made before the "place", "endDate" and "repairLocation" columns: add the missing headers.
  const width = REPAIR_HEADERS_.length;
  const head = sheet.getRange(1, 1, 1, width).getDisplayValues()[0];
  if (head[width - 1] !== REPAIR_HEADERS_[width - 1]) {
    ensureSheetSize(sheet, 1, width);
    sheet.getRange(1, 1, 1, width).setValues([REPAIR_HEADERS_]).setFontWeight("bold");
  }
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

// Shop repairs can take several days: count from date + time received to date + time finished.
function repairShopMinutes_(fromDate, start, toDate, end) {
  const day = function (d) { return Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / 60000; };
  const a = day(fromDate) + Number(start.slice(0, 2)) * 60 + Number(start.slice(3));
  const b = day(toDate) + Number(end.slice(0, 2)) * 60 + Number(end.slice(3));
  if (b < a) throw new Error("เวลาซ่อมเสร็จต้องหลังเวลาเริ่ม / The finish must be after the start");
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
  out.place = out.type === "mold" && r.place === "shop" ? "shop" : "";
  const shop = out.place === "shop";
  out.shift = r.shift === "night" ? "night" : r.shift === "day" ? "day" : "";
  if (!out.shift && !shop) throw new Error("กะไม่ถูกต้อง / Invalid shift");
  out.machineName = repairText_(r.machineName, 120, "เครื่องจักร / Machine", !shop);
  out.partNo = repairText_(r.partNo, 120, "Part No.", out.type === "mold");
  out.productName = repairText_(r.productName, 200, "ชื่องาน / Part name", false);
  out.step = repairText_(r.step, 40, "Step", false);
  out.toolingNo = repairText_(r.toolingNo, 120, "เลขแม่พิมพ์ / Mold No.", shop);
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
  out.endDate = "";
  if (shop) {
    out.endDate = String(r.endDate || "");
    if (out.endDate && !/^\d{4}-\d{2}-\d{2}$/.test(out.endDate)) throw new Error("วันที่ซ่อมเสร็จไม่ถูกต้อง / Invalid finish date");
    if (!out.endDate && out.endTime) out.endDate = out.productionDate;
    if (out.endDate && out.endDate < out.productionDate) throw new Error("วันที่ซ่อมเสร็จต้องไม่ก่อนวันที่รับซ่อม / The finish date cannot be before the date received");
  }
  out.minutes = shop && out.endDate && out.endTime ? repairShopMinutes_(out.productionDate, out.startTime, out.endDate, out.endTime) : repairMinutes_(out.startTime, out.endTime);
  out.repairer = repairText_(r.repairer, 120, "ผู้ซ่อม / Repairer", true);
  out.signature = String(r.signature || "");
  if (out.signature && (out.signature.length > 45000 || !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(out.signature))) {
    throw new Error("ลายเซ็นไม่ถูกต้อง / Invalid signature");
  }
  // Where the repair was done: at a machine (its name) or in the technicians' area.
  out.repairLocation = repairText_(r.repairLocation, 120, "สถานที่ซ่อม / Repair location", false);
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

// Run once from the Apps Script editor (▶): asks the owner for Google Drive permission and creates the
// photo folder. Until then repair records save without their photos.
function setupRepairPhotos() {
  const folder = repairPhotoFolder_();
  console.log("Repair photo folder: " + folder.getUrl());
  return folder.getUrl();
}

// True when the owner still has to grant a scope (Google Drive) in the Apps Script editor.
// A web app call that touches DriveApp without that grant fails in a way a try/catch does not stop,
// so photos are skipped before any Drive call.
function repairDriveNeedsAuthorization_() {
  try {
    if (typeof ScriptApp === "undefined" || !ScriptApp.getAuthorizationInfo) return false;
    const info = ScriptApp.getAuthorizationInfo(ScriptApp.AuthMode.FULL);
    return info.getAuthorizationStatus() === ScriptApp.AuthorizationStatus.REQUIRED;
  } catch (error) {
    return false;
  }
}

function saveRepairPhotos_(record) {
  if (!record.photos.length) return [];
  // Without Google Drive permission the photos go to the photo spreadsheet (ids "sp-…", the same store as
  // the sorting photos); pages show them through docs/sheet-photos.js.
  if (repairDriveNeedsAuthorization_()) {
    return saveSortingPhotos_({ photos: record.photos }, {
      submissionId: record.id, productionDate: record.productionDate, shift: record.shift || "",
      sortingGroup: "repair-" + record.type, block: record.machineName || record.toolingNo || "", employeeName: record.repairer || "",
    });
  }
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
    // A photo problem (for example Drive not yet authorised) must not lose the record itself:
    // save the record, report the photo error, and let the page keep the photos to send again.
    let newPhotoIds = [], photoError = "";
    try { newPhotoIds = saveRepairPhotos_(record); } catch (error) { photoError = String(error && error.message || error); console.error("Repair photos failed: " + photoError); }
    const photoIds = (old ? old.photoIds : []).concat(newPhotoIds);
    const now = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd'T'HH:mm:ss");
    const row = REPAIR_HEADERS_.map(function (h) {
      if (h === "photoIds") return photoIds.join("\n");
      if (h === "createdAt") return old ? old.createdAt : now;
      if (h === "updatedAt") return now;
      if (h === "signature" && !record.signature && old) return old.signature;
      return record[h] == null ? "" : String(record[h]);
    });
    const target = at >= 0 ? at + 2 : last + 1;
    ensureSheetSize(sheet, target, REPAIR_HEADERS_.length);
    const range = sheet.getRange(target, 1, 1, REPAIR_HEADERS_.length);
    range.setNumberFormat("@");
    range.setValues([row]);
    const saved = repairRowToRecord_(row);
    if (photoError) saved.photoError = photoError;
    return saved;
  } finally {
    lock.releaseLock();
  }
}

function readRepairRecords_(filter) {
  const book = timeSheetBook_(false);
  const sheet = book && book.getSheetByName(REPAIR_SHEET_NAME_);
  if (!sheet || sheet.getLastRow() < 2) return [];
  // A sheet not yet saved to since a column was added can be narrower than the headers.
  const cols = Math.min(REPAIR_HEADERS_.length, sheet.getMaxColumns());
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, cols).getDisplayValues();
  const machine = String(filter.machine || "").trim().toLowerCase();
  return rows.map(repairRowToRecord_).filter(function (r) {
    if (!r.id) return false;
    if (machine && r.machineName.trim().toLowerCase() !== machine) return false;
    if (filter.date && r.productionDate !== filter.date) return false;
    if (filter.shift && r.shift !== filter.shift) return false;
    if (filter.from && r.productionDate < filter.from && !(filter.open && r.status !== "done")) return false;
    if (filter.to && r.productionDate > filter.to) return false;
    if (filter.type && r.type !== filter.type) return false;
    if (filter.place === "shop" && r.place !== "shop") return false;
    if (filter.place !== "shop" && r.place === "shop") return false;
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
  const place = p.place === "shop" ? "shop" : "";
  const records = readRepairRecords_({ machine: p.machine, date: date, shift: shift, from: from, to: to, type: p.type, place: place, open: place === "shop" && p.open === "1" })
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
  // Every production record counts, not only the 2-hour time sheet: shifts entered another way
  // (employee entry, machine tab) come from the production log summary (refreshed every 10 min).
  try {
    const daily = getProductionDaily_({ from: from, to: to });
    const mIdx = (daily.machines || []).findIndex(function (n) { return String(n).trim().toLowerCase() === machine; });
    if (mIdx >= 0) {
      const logs = {};
      daily.rows.forEach(function (r) {
        if (r[2] !== mIdx) return;
        const key = r[0] + "|" + (r[1] === "n" ? "night" : "day");
        const l = logs[key] || (logs[key] = { date: r[0], shift: r[1] === "n" ? "night" : "day", good: 0, ng: 0, minutes: 0, runMinutes: 0, parts: {} });
        l.good += Number(r[4]) || 0; l.ng += Number(r[5]) || 0; l.minutes += Number(r[7]) || 0; l.runMinutes += Number(r[8]) || 0;
        const part = daily.parts[r[3]]; if (part && part[0]) l.parts[part[0]] = true;
      });
      Object.keys(logs).forEach(function (key) {
        const l = logs[key], s = slot(l.date, l.shift);
        s.logGood = l.good; s.logNg = l.ng; s.parts = Object.keys(l.parts);
        if (!s.entries) { s.good = l.good; s.ng = l.ng; s.minutes = l.minutes; s.runMinutes = l.runMinutes; s.source = "log"; }
      });
    }
  } catch (error) { console.error("shiftReportIndex production logs: " + error); }
  readRepairRecords_({ machine: machine, from: from, to: to }).forEach(function (r) {
    const s = slot(r.productionDate, r.shift);
    s.repairs++; s.repairMinutes += Number(r.minutes) || 0;
    if (r.status !== "done") s.openRepairs++;
  });
  return Object.keys(map).sort().reverse().map(function (k) {
    const s = map[k];
    s.users = Object.keys(s.users);
    if (!s.source) s.source = s.entries ? "timesheet" : "repair";
    return s;
  });
}
