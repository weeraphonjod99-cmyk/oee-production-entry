// People an administrator took off this system's employee list (Employees page, "ลบ / Delete").
// The people system itself is never changed: its list is still read as before, and the IDs kept here are added to its
// own deleted IDs, so the person is gone from the directory, the manpower figures, sign-in and the reporter lookups.
// Tab "พนักงานที่ลบ / Deleted employees" of the time-record spreadsheet keeps who did it and when; restoring fills restoredAt.
//
// POST {action:"setEmployeeHidden", payload:{token, id, name, department, hidden: true|false}} → { hidden: [row, …] }

const HIDDEN_EMPLOYEE_SHEET_ = "พนักงานที่ลบ / Deleted employees";
const HIDDEN_EMPLOYEE_HEADERS_ = ["id", "name", "department", "deletedAt", "deletedBy", "restoredAt", "restoredBy"];
const PEOPLE_CACHE_KEYS_ = ["people_summary_v1", "staff_roster_v1", "sorting_roster_v1"];

function hiddenEmployeeSheet_(create) {
  const book = timeSheetBook_(create);
  if (!book) return null;
  let sheet = book.getSheetByName(HIDDEN_EMPLOYEE_SHEET_);
  if (!sheet && create) {
    sheet = book.insertSheet(HIDDEN_EMPLOYEE_SHEET_);
    sheet.getRange(1, 1, 1, HIDDEN_EMPLOYEE_HEADERS_.length).setValues([HIDDEN_EMPLOYEE_HEADERS_]).setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// Rows still deleted, each with its sheet row number.
function hiddenEmployeeRows_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, HIDDEN_EMPLOYEE_HEADERS_.length).getDisplayValues().map(function(row, i) {
    const out = { row: i + 2 };
    HIDDEN_EMPLOYEE_HEADERS_.forEach(function(h, c) { out[h] = row[c]; });
    return out;
  }).filter(function(r) { return r.id && !r.restoredAt; });
}

function publicHiddenEmployees_(rows) {
  return rows.map(function(r) { return { id: r.id, name: r.name, department: r.department, deletedAt: r.deletedAt, deletedBy: r.deletedBy }; });
}

// The people system's deleted IDs (list or keyed object) plus the ones deleted here.
function peopleDeletedIds_(raw, hidden) {
  const own = Array.isArray(raw) ? raw : Object.keys(raw || {}).map(function(k) { return raw[k]; });
  return own.concat((hidden || hiddenEmployeeRows_(hiddenEmployeeSheet_(false))).map(function(r) { return r.id; }));
}

function setEmployeeHidden_(payload) {
  const user = requireDieSyncUser_(payload.token);
  if (user.role !== "admin") throw new Error("เฉพาะผู้ดูแลระบบเท่านั้น / Administrators only");
  const text = function(value, max) { return String(value == null ? "" : value).trim().slice(0, max); };
  const id = text(payload.id, 60);
  if (!id) throw new Error("ไม่ระบุรหัสพนักงาน / Employee ID is required");
  if (typeof payload.hidden !== "boolean") throw new Error("คำสั่งไม่ถูกต้อง / Invalid request");
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sheet = hiddenEmployeeSheet_(true);
    const mine = hiddenEmployeeRows_(sheet).filter(function(r) { return r.id === id; });
    const now = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd HH:mm:ss");
    if (payload.hidden && !mine.length) {
      const at = sheet.getLastRow() + 1;
      ensureSheetSize(sheet, at, HIDDEN_EMPLOYEE_HEADERS_.length);
      sheet.getRange(at, 1, 1, HIDDEN_EMPLOYEE_HEADERS_.length).setNumberFormat("@")
        .setValues([[id, text(payload.name, 120), text(payload.department, 120), now, user.username, "", ""]]);
    }
    if (!payload.hidden) mine.forEach(function(r) { sheet.getRange(r.row, 6, 1, 2).setNumberFormat("@").setValues([[now, user.username]]); });
    CacheService.getScriptCache().removeAll(PEOPLE_CACHE_KEYS_);
    return publicHiddenEmployees_(hiddenEmployeeRows_(sheet));
  } finally {
    lock.releaseLock();
  }
}
