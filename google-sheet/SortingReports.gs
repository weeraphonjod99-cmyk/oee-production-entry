// Sorting department (แผนกคัดงาน): 2-hour block reports sent from sorting-entry.html (QR at each sorting group).
// One sheet row per part in a block. Re-sending a block with the same submissionId replaces its rows (edit).
const SORTING_SHEET = "sorting_blocks";
const SORTING_HEADERS = [
  "submissionId", "productionDate", "shift", "sortingGroup", "block", "startTime", "endTime",
  "partNo", "productName", "sortedQty", "goodQty", "ngQty", "ngReason", "workers", "minutes",
  "problem", "employeeId", "employeeName", "submittedAt", "updatedAt", "note", "photoIds", "madeDate",
];
const SORTING_MAX_PHOTOS_ = 6;
const SORTING_NUMBER_HEADERS_ = { sortedQty: true, goodQty: true, ngQty: true, workers: true, minutes: true };

function sortingText_(value, max) {
  return String(value == null ? "" : value).replace(/\s+/g, " ").trim().slice(0, max || 200);
}

// Date the parts were made (stamped / welded) — YYYY-MM-DD or blank.
function sortingMadeDate_(value, row) {
  const t = String(value == null ? "" : value).trim();
  if (!t) return "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t) || isNaN(new Date(t + "T00:00:00Z").getTime())) throw new Error("แถว " + row + ": วันที่ผลิตงานไม่ถูกต้อง / Row " + row + ": invalid production date");
  return t;
}

function sortingNumber_(value, label) {
  if (value === "" || value == null) return 0;
  const n = Number(String(value).replace(/,/g, ""));
  if (!Number.isFinite(n) || n < 0 || n > 10000000) throw new Error("จำนวนไม่ถูกต้อง / Invalid number: " + label);
  return Math.round(n);
}

// Checks a block payload and returns the rows to write.
function validateSortingBlock_(p) {
  p = p || {};
  const submissionId = sortingText_(p.submissionId, 80);
  const date = sortingText_(p.date, 10);
  const shift = sortingText_(p.shift, 10);
  const group = sortingText_(p.group, 60);
  const block = sortingText_(p.block, 20);
  const m = block.match(/^(\d{2}:\d{2})\s*[–-]\s*(\d{2}:\d{2})$/);
  const employeeName = sortingText_(p.employeeName, 100);
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(submissionId)) throw new Error("submissionId ไม่ถูกต้อง / Invalid submissionId");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("วันที่ไม่ถูกต้อง / Invalid date");
  if (shift !== "day" && shift !== "night") throw new Error("กะไม่ถูกต้อง / Invalid shift");
  if (!group) throw new Error("ไม่ระบุกลุ่มคัดงาน / Sorting group is required");
  if (!m) throw new Error("ช่วงเวลาไม่ถูกต้อง / Invalid block");
  // The time range can be edited (a block that started late or ran long); minutes follow it, up to 12 hours.
  const toMin = function(t) { const x = t.split(":"); return +x[0] * 60 + +x[1]; };
  if (+m[1].slice(0, 2) > 23 || +m[2].slice(0, 2) > 23 || +m[1].slice(3) > 59 || +m[2].slice(3) > 59) throw new Error("ช่วงเวลาไม่ถูกต้อง / Invalid block");
  const span = (toMin(m[2]) - toMin(m[1]) + 1440) % 1440;
  if (!span) throw new Error("เวลาเริ่มและเวลาจบต้องไม่เท่ากัน / Start and end time must differ");
  if (employeeName.length < 2) throw new Error("กรุณาลงชื่อผู้รายงานก่อน / Sign in before reporting");
  const raw = Array.isArray(p.rows) ? p.rows : [];
  if (!raw.length || raw.length > 30) throw new Error("ต้องมีงานอย่างน้อย 1 รายการ / At least one part is required");
  const problem = sortingText_(p.problem, 500);
  const note = sortingText_(p.note, 500);
  const keep = (Array.isArray(p.keepPhotoIds) ? p.keepPhotoIds : []).map(function(id) { return String(id || "").trim(); })
    .filter(function(id) { return /^[A-Za-z0-9_-]{10,120}$/.test(id); });
  const photos = Array.isArray(p.photos) ? p.photos : [];
  if (keep.length + photos.length > SORTING_MAX_PHOTOS_) throw new Error("แนบรูปได้สูงสุด " + SORTING_MAX_PHOTOS_ + " รูปต่อช่วง / At most " + SORTING_MAX_PHOTOS_ + " photos per block");
  photos.forEach(function(ph) {
    if (!ph || typeof ph.data !== "string" || ph.data.length > 400000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(ph.data)) throw new Error("ข้อมูลรูปไม่ถูกต้อง / Invalid photo");
  });
  return raw.map(function(r, i) {
    const partNo = sortingText_(r && r.partNo, 100);
    if (!partNo) throw new Error("แถว " + (i + 1) + ": ไม่ระบุ Part No. / Row " + (i + 1) + ": Part No. is required");
    const ng = sortingNumber_(r.ngQty, "NG");
    let sorted = sortingNumber_(r.sortedQty, "sorted");
    let good = r.goodQty === "" || r.goodQty == null ? Math.max(0, sorted - ng) : sortingNumber_(r.goodQty, "good");
    if (!sorted) sorted = good + ng;
    if (good + ng > sorted) throw new Error("แถว " + (i + 1) + ": ดี + NG มากกว่าจำนวนที่คัด / Row " + (i + 1) + ": good + NG is more than sorted");
    // Each part row may carry its own time inside the block (like the press report); minutes follow it.
    let start = m[1], end = m[2], minutes = span;
    const rs = String(r.start || ""), re = String(r.end || "");
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(rs) && /^([01]\d|2[0-3]):[0-5]\d$/.test(re) && rs !== re) {
      const a = (toMin(rs) - toMin(m[1]) + 1440) % 1440, z = (toMin(re) - toMin(m[1]) + 1440) % 1440;
      if (!(a < span && z > a && z <= span)) throw new Error("แถว " + (i + 1) + ": เวลาต้องอยู่ในช่วง " + m[1] + "–" + m[2] + " / Row " + (i + 1) + ": time must be inside the block");
      start = rs; end = re; minutes = z - a;
    }
    return {
      submissionId: submissionId, productionDate: date, shift: shift, sortingGroup: group, block: m[1] + "–" + m[2],
      startTime: start, endTime: end, partNo: partNo, productName: sortingText_(r.productName, 150), madeDate: sortingMadeDate_(r.madeDate, i + 1),
      sortedQty: sorted, goodQty: good, ngQty: ng, ngReason: sortingText_(r.ngReason, 200),
      workers: sortingNumber_(r.workers, "workers"), minutes: Math.min(720, sortingNumber_(r.minutes == null || r.minutes === "" ? minutes : r.minutes, "minutes")),
      problem: problem, note: note, photoIds: keep.join("\n"), employeeId: sortingText_(p.employeeId, 40), employeeName: employeeName,
    };
  });
}

// Block photos are kept as data in Google Sheets: a separate spreadsheet "JRTL-PS Sorting Photos"
// (so the main workbook stays light), sheet "sorting_photos", one row per photo. A JPEG data URL is split over
// cells of at most 45,000 characters (a cell holds 50,000). Ids start with "sp-"; older photos are Drive file ids.
const SORTING_PHOTO_BOOK_PROP_ = "SORTING_PHOTO_BOOK_ID";
const SORTING_PHOTO_SHEET_ = "sorting_photos";
const SORTING_PHOTO_CHUNK_ = 45000;
const SORTING_PHOTO_HEADERS_ = ["photoId", "submissionId", "productionDate", "shift", "sortingGroup", "block", "createdAt", "employeeName", "chars", "parts", "data"];

function sortingPhotoSheet_(create) {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty(SORTING_PHOTO_BOOK_PROP_);
  let book = null;
  if (id) { try { book = SpreadsheetApp.openById(id); } catch (ignore) {} }
  if (!book) {
    if (!create) return null;
    book = SpreadsheetApp.create("JRTL-PS Sorting Photos / รูปงานคัด");
    props.setProperty(SORTING_PHOTO_BOOK_PROP_, book.getId());
  }
  let sheet = book.getSheetByName(SORTING_PHOTO_SHEET_);
  if (!sheet) {
    sheet = book.getSheets()[0];
    sheet.setName(SORTING_PHOTO_SHEET_);
    sheet.getRange(1, 1, 1, SORTING_PHOTO_HEADERS_.length).setValues([SORTING_PHOTO_HEADERS_]).setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function saveSortingPhotos_(payload, first) {
  const photos = Array.isArray(payload.photos) ? payload.photos : [];
  if (!photos.length) return [];
  const sheet = sortingPhotoSheet_(true);
  const now = new Date().toISOString();
  const rows = photos.map(function(ph) {
    const parts = [];
    for (let i = 0; i < ph.data.length; i += SORTING_PHOTO_CHUNK_) parts.push(ph.data.slice(i, i + SORTING_PHOTO_CHUNK_));
    const id = "sp-" + Utilities.getUuid().replace(/-/g, "").slice(0, 20);
    return [id, first.submissionId, first.productionDate, first.shift, first.sortingGroup, first.block, now, first.employeeName, ph.data.length, parts.length].concat(parts);
  });
  const width = rows.reduce(function(n, r) { return Math.max(n, r.length); }, 0);
  const values = rows.map(function(r) { while (r.length < width) r.push(""); return r; });
  sheet.getRange(sheet.getLastRow() + 1, 1, values.length, width).setNumberFormat("@").setValues(values);
  return rows.map(function(r) { return r[0]; });
}

// GET ?action=sortingPhoto&ids=sp-a,sp-b → { photos: { "sp-a": "data:image/jpeg;base64,…" } }
function getSortingPhotos_(params) {
  const want = String((params && (params.ids || params.id)) || "").split(",").map(function(x) { return x.trim(); })
    .filter(function(x) { return /^sp-[A-Za-z0-9]{8,40}$/.test(x); }).slice(0, 12);
  const out = {};
  if (!want.length) return { photos: out };
  const sheet = sortingPhotoSheet_(false);
  if (!sheet || sheet.getLastRow() < 2) return { photos: out };
  const ids = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getValues();
  const dataCol = SORTING_PHOTO_HEADERS_.indexOf("data") + 1, partsCol = SORTING_PHOTO_HEADERS_.indexOf("parts") + 1;
  ids.forEach(function(r, i) {
    const id = String(r[0]);
    if (want.indexOf(id) < 0 || out[id]) return;
    const row = i + 2, parts = Number(sheet.getRange(row, partsCol).getValue()) || 1;
    out[id] = sheet.getRange(row, dataCol, 1, parts).getValues()[0].join("");
  });
  return { photos: out };
}

function saveSortingBlock_(payload) {
  const rows = validateSortingBlock_(payload);
  // Photos are written before taking the lock (they go to their own spreadsheet).
  const added = saveSortingPhotos_(payload || {}, rows[0]);
  if (added.length) {
    const ids = (rows[0].photoIds ? rows[0].photoIds.split("\n") : []).concat(added).join("\n");
    rows.forEach(function(r) { r.photoIds = ids; });
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(45000);
  try {
    const sheet = ensureSheet(SORTING_SHEET, SORTING_HEADERS);
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
    const now = new Date().toISOString();
    let submittedAt = now;
    const last = sheet.getLastRow();
    if (last > 1) {
      // Editing a block: keep its first send time and replace its rows.
      const idCol = headers.indexOf("submissionId") + 1, atCol = headers.indexOf("submittedAt") + 1;
      const ids = sheet.getRange(2, idCol, last - 1, 1).getValues();
      const at = atCol > 0 ? sheet.getRange(2, atCol, last - 1, 1).getDisplayValues() : [];
      // A report belongs to the person who sent it: someone else's report is never replaced (an older page
      // that still sends one id per group and slot gets this message instead of overwriting a colleague).
      const empCol = headers.indexOf("employeeId") + 1, nameCol = headers.indexOf("employeeName") + 1;
      const emp = empCol > 0 ? sheet.getRange(2, empCol, last - 1, 1).getDisplayValues() : [];
      const names = nameCol > 0 ? sheet.getRange(2, nameCol, last - 1, 1).getDisplayValues() : [];
      const me = sortingOeePerson_(rows[0]);
      for (let i = 0; i < ids.length; i++) {
        if (String(ids[i][0]) !== rows[0].submissionId) continue;
        const owner = sortingOeePerson_({ employeeId: emp[i] && emp[i][0], employeeName: names[i] && names[i][0] });
        if (owner !== me && owner !== "n:") {
          throw new Error("ช่วงนี้เป็นรายงานของ " + (names[i] && names[i][0]) + " — กรุณารีเฟรชหน้า (Ctrl+F5) แล้วส่งเป็นรายงานของคุณเอง / This slot is "
            + (names[i] && names[i][0]) + "'s report — refresh the page and send it as your own report");
        }
      }
      for (let i = ids.length - 1; i >= 0; i--) {
        if (String(ids[i][0]) === rows[0].submissionId) {
          if (at[i] && at[i][0]) submittedAt = at[i][0];
          sheet.deleteRow(i + 2);
        }
      }
    }
    const values = rows.map(function(r) {
      r.submittedAt = submittedAt;
      r.updatedAt = now;
      return headers.map(function(h) { return r[h] == null ? "" : r[h]; });
    });
    // Plain text cells, so dates and times stay as typed (no locale conversion).
    sheet.getRange(sheet.getLastRow() + 1, 1, values.length, headers.length).setNumberFormat("@").setValues(values);
    // Copy the person's rows of the shift into the Sorting_OEE tab (the report above is saved either way).
    let oeeSync;
    try {
      const sync = syncSortingOee_(rows[0].productionDate, rows[0].shift, sortingOeePerson_(rows[0]), true);
      oeeSync = { ok: sync.ok, error: sync.error || "" };
    } catch (err) {
      oeeSync = { ok: false, error: String(err && err.message || err) };
    }
    return { oeeSync: oeeSync, submissionId: rows[0].submissionId, rows: rows.length, submittedAt: submittedAt, updatedAt: now, photoIds: rows[0].photoIds ? rows[0].photoIds.split("\n") : [] };
  } finally {
    lock.releaseLock();
  }
}

// GET ?action=sortingBlocks&date=YYYY-MM-DD&shift=day|night[&group=Sorting 1]
function getSortingBlocks_(params) {
  const date = sortingText_(params.date, 10), shift = sortingText_(params.shift, 10), group = sortingText_(params.group, 60).toLowerCase();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || (shift !== "day" && shift !== "night")) throw new Error("Production date and shift are required");
  const sheet = getWorkbook().getSheetByName(SORTING_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const values = sheet.getDataRange().getDisplayValues();
  const headers = values[0];
  return values.slice(1).map(function(row) {
    const o = {};
    headers.forEach(function(h, i) { if (h) o[h] = SORTING_NUMBER_HEADERS_[h] ? Number(String(row[i]).replace(/,/g, "")) || 0 : row[i]; });
    return o;
  }).filter(function(o) {
    return formatRecordDate(o.productionDate) === date && o.shift === shift && (!group || String(o.sortingGroup).toLowerCase() === group);
  });
}

// GET ?action=sortingRoster: Sorting Section staff from the Production People Management System (Firebase),
// without people who resigned there (formerEmployees). The full employee file is ~8 MB, so the small roster
// is built here and cached for 5 minutes, so new hires and resignations show within 5 minutes.
const SORTING_PEOPLE_DB_ = "https://wachirawit-c8582-default-rtdb.asia-southeast1.firebasedatabase.app/ppms";
function getSortingRoster_(params) {
  const cache = CacheService.getScriptCache(), key = "sorting_roster_v1";
  if (!(params && String(params.force || "") === "1")) {
    const hit = cache.get(key);
    if (hit) return JSON.parse(hit);
  }
  const fetchJson = function(path) {
    const res = UrlFetchApp.fetch(SORTING_PEOPLE_DB_ + path, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error("People system HTTP " + res.getResponseCode());
    return JSON.parse(res.getContentText() || "null");
  };
  const rows = function(raw) {
    if (Array.isArray(raw)) return raw.filter(function(x) { return x && typeof x === "object"; });
    return Object.keys(raw || {}).map(function(k) { const v = raw[k]; if (v && typeof v === "object" && v.id == null) v.id = k; return v; }).filter(function(x) { return x && typeof x === "object"; });
  };
  const roster = buildSortingRoster_(rows(fetchJson("/employees.json")), rows(fetchJson("/formerEmployees.json")), peopleDeletedIds_(fetchJson("/deletedEmployeeIds.json")));
  const result = { people: roster, fetchedAt: new Date().toISOString() };
  try { cache.put(key, JSON.stringify(result), 300); } catch (ignore) {}
  return result;
}

function buildSortingRoster_(employees, former, deletedIds) {
  const gone = {};
  (Array.isArray(deletedIds) ? deletedIds : Object.keys(deletedIds || {}).map(function(k) { return deletedIds[k]; })).forEach(function(id) { gone[String(id)] = true; });
  (former || []).forEach(function(f) {
    if (f && (f.archived === true || String(f.archived) === "true" || /resign/i.test(String(f.employmentStatus || f.archiveReason || "")))) gone[String(f.id)] = true;
  });
  return (employees || []).filter(function(e) {
    return e && e.id != null && !gone[String(e.id)] && /sorting|คัดแยก|คัดงาน/i.test(String(e.section || e.department || ""));
  }).map(function(e) {
    return {
      id: String(e.id), name: sortingText_(e.thaiName || e.name, 100), englishName: sortingText_(e.thaiName ? e.name : "", 100),
      nickname: sortingText_(e.nickname, 40), group: sortingText_(e.sortingGroup, 40) || "Sorting",
      position: sortingText_(e.position, 60), photoUrl: /^https:\/\//.test(String(e.photoUrl || "")) ? String(e.photoUrl).slice(0, 300) : "",
    };
  }).sort(function(a, b) { return a.group.localeCompare(b.group) || (/leader/i.test(b.position) - /leader/i.test(a.position)) || a.name.localeCompare(b.name); });
}

// End of shift: the leader closes the shift and saves its report. One row per date + shift + group in
// "sorting_shift_reports"; saving again replaces it. Totals are worked out here from sorting_blocks, so the
// saved report matches what was sent.
const SORTING_REPORT_SHEET = "sorting_shift_reports";
const SORTING_REPORT_HEADERS = [
  "reportId", "productionDate", "shift", "sortingGroup", "blocksSent", "missingBlocks", "sortedQty", "goodQty",
  "ngQty", "ngPercent", "parts", "ngReasons", "reporters", "note", "closedById", "closedByName", "closedAt",
];

function sortingReportId_(date, shift, group) {
  return "srr-" + date.replace(/-/g, "") + "-" + shift + "-" + group.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function saveSortingShiftReport_(p) {
  p = p || {};
  const date = sortingText_(p.date, 10), shift = sortingText_(p.shift, 10), group = sortingText_(p.group, 60);
  const name = sortingText_(p.employeeName, 100);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("วันที่ไม่ถูกต้อง / Invalid date");
  if (shift !== "day" && shift !== "night") throw new Error("กะไม่ถูกต้อง / Invalid shift");
  if (!group) throw new Error("ไม่ระบุกลุ่มคัดงาน / Sorting group is required");
  if (name.length < 2) throw new Error("กรุณาลงชื่อผู้รายงานก่อน / Sign in before reporting");
  const rows = getSortingBlocks_({ date: date, shift: shift, group: group });
  if (!rows.length) throw new Error("กะนี้ยังไม่มีรายงานที่ส่ง / Nothing has been sent for this shift");
  const sum = function(k) { return rows.reduce(function(a, r) { return a + (Number(r[k]) || 0); }, 0); };
  const sorted = sum("sortedQty"), good = sum("goodQty"), ng = sum("ngQty");
  const slots = sortingSlots_(shift);
  const labels = slots.map(function(x) { return x.label; });
  const sentBlocks = {};
  rows.forEach(function(r) { const i = sortingSlotOf_(r.block, shift); if (i >= 0) sentBlocks[labels[i]] = true; });
  const parts = {}, reasons = {}, people = {};
  rows.forEach(function(r) {
    parts[r.partNo] = (parts[r.partNo] || 0) + (Number(r.sortedQty) || 0);
    if (Number(r.ngQty) > 0) { const k = sortingText_(r.ngReason, 100) || "ไม่ระบุ"; reasons[k] = (reasons[k] || 0) + Number(r.ngQty); }
    people[r.employeeName + (r.employeeId ? " (" + r.employeeId + ")" : "")] = true;
  });
  const list = function(o) { return Object.keys(o).sort(function(a, b) { return o[b] - o[a]; }).map(function(k) { return k + " " + o[k]; }).join(", "); };
  const report = {
    reportId: sortingReportId_(date, shift, group), productionDate: date, shift: shift, sortingGroup: group,
    blocksSent: labels.filter(function(l) { return sentBlocks[l]; }).length,
    missingBlocks: labels.filter(function(l) { return !sentBlocks[l]; }).join(", "),
    sortedQty: sorted, goodQty: good, ngQty: ng, ngPercent: sorted ? Math.round(ng / sorted * 1000) / 10 : 0,
    parts: list(parts), ngReasons: list(reasons), reporters: Object.keys(people).join(", "),
    note: sortingText_(p.note, 500), closedById: sortingText_(p.employeeId, 40), closedByName: name,
    closedAt: new Date().toISOString(),
  };
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sheet = ensureSheet(SORTING_REPORT_SHEET, SORTING_REPORT_HEADERS);
    const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
    const last = sheet.getLastRow();
    if (last > 1) {
      const ids = sheet.getRange(2, headers.indexOf("reportId") + 1, last - 1, 1).getValues();
      for (let i = ids.length - 1; i >= 0; i--) if (String(ids[i][0]) === report.reportId) sheet.deleteRow(i + 2);
    }
    sheet.getRange(sheet.getLastRow() + 1, 1, 1, headers.length).setNumberFormat("@")
      .setValues([headers.map(function(h) { return report[h] == null ? "" : report[h]; })]);
  } finally {
    lock.releaseLock();
  }
  return report;
}

function getSortingShiftReport_(params) {
  const date = sortingText_(params.date, 10), shift = sortingText_(params.shift, 10), group = sortingText_(params.group, 60);
  if (!group) return null;
  const sheet = getWorkbook().getSheetByName(SORTING_REPORT_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return null;
  const values = sheet.getDataRange().getDisplayValues(), headers = values[0], id = sortingReportId_(date, shift, group);
  const row = values.slice(1).filter(function(r) { return r[headers.indexOf("reportId")] === id; })[0];
  if (!row) return null;
  const o = {};
  headers.forEach(function(h, i) { if (h) o[h] = row[i]; });
  return o;
}

// Report slots, the same as docs/shift-slots.js: day 08:00–10:00, 10:00–12:00, 13:00–15:00, 15:00–17:00, 17:30–20:00;
// night 20:00–22:00, 22:00–00:00, 01:00–03:00, 03:00–05:00, 05:30–08:00. A slot also owns the break before it.
function sortingSlots_(shift) {
  const def = shift === "night" ? [[1200, 1320], [1320, 1440], [1500, 1620], [1620, 1740], [1770, 1920]]
    : [[480, 600], [600, 720], [780, 900], [900, 1020], [1050, 1200]];
  const clock = function(m) { const x = m % 1440, h = Math.floor(x / 60), n = x % 60; return (h < 10 ? "0" : "") + h + ":" + (n < 10 ? "0" : "") + n; };
  return def.map(function(d, i) { return { from: d[0], to: d[1], binFrom: i ? def[i - 1][1] : d[0], label: clock(d[0]) + "–" + clock(d[1]) }; });
}

// Slot of a block label ("HH:MM–HH:MM", older 2-hour blocks too): the slot holding the middle of its time.
function sortingSlotOf_(block, shift) {
  const m = String(block || "").match(/^(\d{2}):(\d{2})\s*[–-]\s*(\d{2}):(\d{2})$/);
  if (!m) return -1;
  const night = shift === "night";
  let f = +m[1] * 60 + +m[2], t = +m[3] * 60 + +m[4];
  if (night && f < 480) f += 1440;
  if (night && t <= 480) t += 1440;
  if (t <= f) t += 1440;
  const mid = Math.floor((f + t) / 2);
  const slots = sortingSlots_(shift);
  for (let i = 0; i < slots.length; i++) if (mid >= slots[i].binFrom && mid < slots[i].to) return i;
  return -1;
}

// GET ?action=staffRoster: every current employee of the Production People Management System (all sections)
// with their ID and photo, so pages can show who reported (the time sheet keeps the typed name only).
// Cached for 5 minutes like the sorting roster.
function getStaffRoster_(params) {
  const key = "staff_roster_v1";
  if (!(params && String(params.force || "") === "1")) {
    const hit = cacheGetLarge_(key);
    if (hit) return JSON.parse(hit);
  }
  const fetchJson = function(path) {
    const res = UrlFetchApp.fetch(SORTING_PEOPLE_DB_ + path, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error("People system HTTP " + res.getResponseCode());
    return JSON.parse(res.getContentText() || "null");
  };
  const rows = function(raw) {
    if (Array.isArray(raw)) return raw.filter(function(x) { return x && typeof x === "object"; });
    return Object.keys(raw || {}).map(function(k) { const v = raw[k]; if (v && typeof v === "object" && v.id == null) v.id = k; return v; }).filter(function(x) { return x && typeof x === "object"; });
  };
  const people = buildStaffRoster_(rows(fetchJson("/employees.json")), rows(fetchJson("/formerEmployees.json")), peopleDeletedIds_(fetchJson("/deletedEmployeeIds.json")));
  const result = { people: people, fetchedAt: new Date().toISOString() };
  try { cachePutLarge_(key, JSON.stringify(result), 300); } catch (ignore) {}
  return result;
}

function buildStaffRoster_(employees, former, deletedIds) {
  const gone = {};
  (Array.isArray(deletedIds) ? deletedIds : Object.keys(deletedIds || {}).map(function(k) { return deletedIds[k]; })).forEach(function(id) { gone[String(id)] = true; });
  (former || []).forEach(function(f) {
    if (f && (f.archived === true || String(f.archived) === "true" || /resign/i.test(String(f.employmentStatus || f.archiveReason || "")))) gone[String(f.id)] = true;
  });
  return (employees || []).filter(function(e) { return e && e.id != null && !gone[String(e.id)]; }).map(function(e) {
    return {
      id: String(e.id), name: sortingText_(e.thaiName || e.name, 100), englishName: sortingText_(e.thaiName ? e.name : "", 100),
      nickname: sortingText_(e.nickname, 40), section: sortingText_(e.section || e.department, 60),
      photoUrl: /^https:\/\//.test(String(e.photoUrl || "")) ? String(e.photoUrl).slice(0, 300) : "",
    };
  });
}

// GET ?action=peopleSummary: the few fields the Employees page and the Manpower panel need. The people system's own
// files are about 10 MB (certificates and photos inside the rows); this answer is under 100 KB.
// photo is a link; hasPhoto marks people whose picture is stored in the row (docs/employee-directory.js loads it when shown).
const PEOPLE_SUMMARY_FIELDS_ = ["id", "employeeId", "employeeCode", "empId", "thaiName", "name", "fullName", "employeeName", "englishName",
  "position", "jobTitle", "title", "department", "section", "division", "departmentName", "startDate", "photoUrl", "imageUrl", "picture"];
const PEOPLE_FORMER_FIELDS_ = ["id", "employeeId", "employeeCode", "empId", "department", "section", "division", "departmentName", "startDate",
  "resignationDate", "resignedAt", "archived", "employmentStatus", "archiveReason"];

function slimPeopleRows_(raw, fields, withPhoto) {
  const isList = Array.isArray(raw);
  return Object.keys(raw || {}).map(function(key) {
    const row = raw[key];
    if (!row || typeof row !== "object") return null;
    const out = {};
    fields.forEach(function(field) {
      const value = row[field];
      if (value == null || value === "") return;
      if (/^(photoUrl|imageUrl|picture)$/.test(field) && (/^data:/i.test(String(value)) || String(value).length > 2000)) return;
      out[field] = value;
    });
    if (out.id == null && !isList) out.id = key;
    if (withPhoto) { out._key = key; if (row.photoData) out.hasPhoto = true; }
    return out;
  }).filter(Boolean);
}

function getPeopleSummary_(params) {
  const key = "people_summary_v1";
  if (!(params && String(params.force || "") === "1")) {
    const hit = cacheGetLarge_(key);
    if (hit) return hit;
  }
  const read = function(path) {
    const res = UrlFetchApp.fetch(SORTING_PEOPLE_DB_ + path, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error("People system HTTP " + res.getResponseCode());
    return JSON.parse(res.getContentText() || "null");
  };
  const hidden = hiddenEmployeeRows_(hiddenEmployeeSheet_(false));
  const result = {
    employees: slimPeopleRows_(read("/employees.json"), PEOPLE_SUMMARY_FIELDS_, true),
    deleted: peopleDeletedIds_(read("/deletedEmployeeIds.json"), hidden),
    hidden: publicHiddenEmployees_(hidden),
    former: slimPeopleRows_(read("/formerEmployees.json"), PEOPLE_FORMER_FIELDS_, false),
    formerHistory: slimPeopleRows_(read("/formerEmployeeHistory.json"), PEOPLE_FORMER_FIELDS_, false),
    fetchedAt: new Date().toISOString(),
  };
  cachePutLarge_(key, result, 300);
  return result;
}
