// Photos of a machine stop on the 2-hour time sheet: codes D (machine repair), E (mold repair), G (unplanned stop).
// The pictures are JPEG files in the owner's Google Drive folder "JRTL-PS · รูปเครื่องหยุด / Machine stop photos"
// (view with link). Until the owner allows Google Drive for this script (run setupStopPhotos once in the Apps Script
// editor) they are kept in the photo spreadsheet instead, with ids "sp-…"; setupStopPhotos then moves them to the folder.
// Tab "รูปเครื่องหยุด / Stop photos" of the time-record spreadsheet lists every photo with its machine, time and link.
//
// POST {action:"saveStopPhoto", payload:{key, data, submissionId, productionDate, shift, machineId, machineName,
//       block, startTime, endTime, code, partNo, detail, employeeName}}   key: the page's own id; a resend is ignored
// GET  ?action=stopPhotos&date=YYYY-MM-DD&shift=day|night[&machineId=][&machineName=]   → { photos: [row, …] }

const STOP_PHOTO_CODES_ = { D: "ซ่อมเครื่อง", E: "ซ่อมแม่พิมพ์", G: "หยุดไม่ทราบสาเหตุ" };
const STOP_PHOTO_FOLDER_PROP_ = "STOP_PHOTO_FOLDER_ID";
const STOP_PHOTO_FOLDER_NAME_ = "JRTL-PS · รูปเครื่องหยุด / Machine stop photos";
const STOP_PHOTO_SHEET_ = "รูปเครื่องหยุด / Stop photos";
const STOP_PHOTO_MAX_ = 6;
const STOP_PHOTO_HEADERS_ = [
  "key", "photoId", "submissionId", "productionDate", "shift", "machineId", "machineName", "block",
  "startTime", "endTime", "code", "partNo", "detail", "employeeName", "link", "createdAt",
];

function stopPhotoSheet_(create) {
  const book = timeSheetBook_(create);
  if (!book) return null;
  let sheet = book.getSheetByName(STOP_PHOTO_SHEET_);
  if (!sheet && create) {
    sheet = book.insertSheet(STOP_PHOTO_SHEET_);
    sheet.getRange(1, 1, 1, STOP_PHOTO_HEADERS_.length).setValues([STOP_PHOTO_HEADERS_]).setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function stopPhotoRows_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, STOP_PHOTO_HEADERS_.length).getDisplayValues().map(function(row) {
    const out = {};
    STOP_PHOTO_HEADERS_.forEach(function(h, i) { out[h] = row[i]; });
    return out;
  });
}

function validateStopPhoto_(p) {
  const text = function(value, max) { return String(value == null ? "" : value).trim().slice(0, max); };
  const out = {
    key: text(p.key, 60), submissionId: text(p.submissionId, 80), productionDate: text(p.productionDate, 10), shift: text(p.shift, 10),
    machineId: text(p.machineId, 80), machineName: text(p.machineName, 120), block: text(p.block, 20),
    startTime: text(p.startTime, 5), endTime: text(p.endTime, 5), code: text(p.code, 1).toUpperCase(),
    partNo: text(p.partNo, 100), detail: text(p.detail, 500), employeeName: text(p.employeeName, 120), data: p.data,
  };
  if (!/^[A-Za-z0-9-]{8,60}$/.test(out.key) || !out.submissionId || !out.machineName) throw new Error("ข้อมูลรูปไม่ครบ / Photo details are missing");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(out.productionDate) || (out.shift !== "day" && out.shift !== "night")) throw new Error("วันที่หรือกะไม่ถูกต้อง / Invalid date or shift");
  if (!/^\d{2}:\d{2}$/.test(out.startTime) || !/^\d{2}:\d{2}$/.test(out.endTime)) throw new Error("เวลาไม่ถูกต้อง / Invalid time");
  if (!Object.prototype.hasOwnProperty.call(STOP_PHOTO_CODES_, out.code)) throw new Error("แนบรูปได้เฉพาะรหัส D, E, G / Photos are for codes D, E and G only");
  if (typeof out.data !== "string" || out.data.length > 400000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(out.data)) throw new Error("ข้อมูลรูปไม่ถูกต้อง / Invalid photo");
  return out;
}

function stopPhotoFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty(STOP_PHOTO_FOLDER_PROP_);
  if (id) { try { return DriveApp.getFolderById(id); } catch (ignore) {} }
  const folder = DriveApp.createFolder(STOP_PHOTO_FOLDER_NAME_);
  props.setProperty(STOP_PHOTO_FOLDER_PROP_, folder.getId());
  return folder;
}

function stopPhotoToDrive_(folder, p) {
  const name = [p.productionDate, p.startTime.replace(":", ""), p.machineName, p.code + " " + (STOP_PHOTO_CODES_[p.code] || ""), p.key.slice(0, 8)]
    .join("_").replace(/[\\/:*?"<>|#]+/g, "-") + ".jpg";
  const file = folder.createFile(Utilities.newBlob(Utilities.base64Decode(p.data.slice(p.data.indexOf(",") + 1)), "image/jpeg", name));
  file.setDescription([p.machineName, p.productionDate + " " + p.startTime + "–" + p.endTime, p.code + " " + (STOP_PHOTO_CODES_[p.code] || ""), p.partNo, p.detail, p.employeeName].filter(String).join(" · "));
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (ignore) {}
  return file.getId();
}

const stopPhotoLink_ = function(id) { return String(id).indexOf("sp-") === 0 ? "" : "https://drive.google.com/file/d/" + id + "/view"; };

function saveStopPhoto_(payload) {
  const p = validateStopPhoto_(payload || {});
  const lock = LockService.getScriptLock();
  const before = function() {
    const rows = stopPhotoRows_(stopPhotoSheet_(true));
    const same = rows.filter(function(r) { return r.key === p.key; })[0];
    if (!same && rows.filter(function(r) { return r.submissionId === p.submissionId && r.code === p.code && r.startTime === p.startTime; }).length >= STOP_PHOTO_MAX_) {
      throw new Error("แนบรูปได้สูงสุด " + STOP_PHOTO_MAX_ + " รูปต่อรายการ / At most " + STOP_PHOTO_MAX_ + " photos per record");
    }
    return same;
  };
  const already = before();
  if (already) return already;
  // The Drive upload takes seconds, so it runs outside the lock: other machines can save their output meanwhile.
  const useDrive = !repairDriveNeedsAuthorization_();
  let photoId = useDrive ? stopPhotoToDrive_(stopPhotoFolder_(), p) : "";
  lock.waitLock(30000);
  try {
    let same = null, full = null;
    try { same = before(); } catch (error) { full = error; }
    // The same photo (or the last free place) was taken while this one was uploading: drop this copy.
    if (same || full) {
      if (useDrive) { try { DriveApp.getFileById(photoId).setTrashed(true); } catch (ignore) {} }
      if (full) throw full;
      return same;
    }
    if (!useDrive) photoId = saveSortingPhotos_({ photos: [{ data: p.data }] }, { submissionId: p.submissionId, productionDate: p.productionDate, shift: p.shift, sortingGroup: "stop-" + p.code, block: p.machineName, employeeName: p.employeeName })[0];
    const saved = Object.assign({}, p, { photoId: photoId, link: stopPhotoLink_(photoId), createdAt: Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm:ss") });
    delete saved.data;
    const sheet = stopPhotoSheet_(true), at = sheet.getLastRow() + 1;
    ensureSheetSize(sheet, at, STOP_PHOTO_HEADERS_.length);
    sheet.getRange(at, 1, 1, STOP_PHOTO_HEADERS_.length).setNumberFormat("@").setValues([STOP_PHOTO_HEADERS_.map(function(h) { return saved[h] == null ? "" : String(saved[h]); })]);
    return saved;
  } finally {
    lock.releaseLock();
  }
}

function getStopPhotos_(params) {
  const date = String(params.date || ""), shift = String(params.shift || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || (shift !== "day" && shift !== "night")) throw new Error("Production date and shift are required");
  const id = String(params.machineId || "").trim(), name = String(params.machineName || "").trim().toLowerCase();
  const rows = cachedRead_("stop_photos_" + date + "_" + shift, 300, function() {
    return stopPhotoRows_(stopPhotoSheet_(false)).filter(function(r) { return r.productionDate === date && r.shift === shift; });
  });
  return rows.filter(function(r) { return (!id && !name) || (id && r.machineId === id) || (name && r.machineName.trim().toLowerCase() === name); });
}

// Run once from the Apps Script editor (▶): asks the owner for Google Drive permission, creates the folder, and moves
// the photos taken before that into it. Run it again if it stops before the end; moved photos are skipped.
function setupStopPhotos() {
  const folder = stopPhotoFolder_(), started = Date.now();
  const sheet = stopPhotoSheet_(true), rows = stopPhotoRows_(sheet);
  const idCol = STOP_PHOTO_HEADERS_.indexOf("photoId") + 1, linkCol = STOP_PHOTO_HEADERS_.indexOf("link") + 1;
  let moved = 0;
  rows.forEach(function(r, i) {
    if (r.photoId.indexOf("sp-") !== 0 || Date.now() - started > 270000) return;
    const data = getSortingPhotos_({ ids: r.photoId }).photos[r.photoId];
    if (!data) return;
    const id = stopPhotoToDrive_(folder, Object.assign({}, r, { data: data }));
    sheet.getRange(i + 2, idCol).setValue(id);
    sheet.getRange(i + 2, linkCol).setValue(stopPhotoLink_(id));
    moved++;
  });
  bumpDataCacheVersion_();
  console.log("Moved " + moved + " photo(s). Folder: " + folder.getUrl());
  return folder.getUrl();
}
