// Sorting department (แผนกคัดงาน): 2-hour block reports sent from sorting-entry.html (QR at each sorting group).
// One sheet row per part in a block. Re-sending a block with the same submissionId replaces its rows (edit).
const SORTING_SHEET = "sorting_blocks";
const SORTING_HEADERS = [
  "submissionId", "productionDate", "shift", "sortingGroup", "block", "startTime", "endTime",
  "partNo", "productName", "sortedQty", "goodQty", "ngQty", "ngReason", "workers", "minutes",
  "problem", "employeeId", "employeeName", "submittedAt", "updatedAt",
];
const SORTING_NUMBER_HEADERS_ = { sortedQty: true, goodQty: true, ngQty: true, workers: true, minutes: true };

function sortingText_(value, max) {
  return String(value == null ? "" : value).replace(/\s+/g, " ").trim().slice(0, max || 200);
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
  if (employeeName.length < 2) throw new Error("กรุณาลงชื่อผู้รายงานก่อน / Sign in before reporting");
  const raw = Array.isArray(p.rows) ? p.rows : [];
  if (!raw.length || raw.length > 30) throw new Error("ต้องมีงานอย่างน้อย 1 รายการ / At least one part is required");
  const problem = sortingText_(p.problem, 500);
  return raw.map(function(r, i) {
    const partNo = sortingText_(r && r.partNo, 100);
    if (!partNo) throw new Error("แถว " + (i + 1) + ": ไม่ระบุ Part No. / Row " + (i + 1) + ": Part No. is required");
    const ng = sortingNumber_(r.ngQty, "NG");
    let sorted = sortingNumber_(r.sortedQty, "sorted");
    let good = r.goodQty === "" || r.goodQty == null ? Math.max(0, sorted - ng) : sortingNumber_(r.goodQty, "good");
    if (!sorted) sorted = good + ng;
    if (good + ng > sorted) throw new Error("แถว " + (i + 1) + ": ดี + NG มากกว่าจำนวนที่คัด / Row " + (i + 1) + ": good + NG is more than sorted");
    return {
      submissionId: submissionId, productionDate: date, shift: shift, sortingGroup: group, block: m[1] + "–" + m[2],
      startTime: m[1], endTime: m[2], partNo: partNo, productName: sortingText_(r.productName, 150),
      sortedQty: sorted, goodQty: good, ngQty: ng, ngReason: sortingText_(r.ngReason, 200),
      workers: sortingNumber_(r.workers, "workers"), minutes: Math.min(120, sortingNumber_(r.minutes == null || r.minutes === "" ? 120 : r.minutes, "minutes")),
      problem: problem, employeeId: sortingText_(p.employeeId, 40), employeeName: employeeName,
    };
  });
}

function saveSortingBlock_(payload) {
  const rows = validateSortingBlock_(payload);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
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
    return { submissionId: rows[0].submissionId, rows: rows.length, submittedAt: submittedAt, updatedAt: now };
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
// is built here and cached for 30 minutes.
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
  const roster = buildSortingRoster_(rows(fetchJson("/employees.json")), rows(fetchJson("/formerEmployees.json")), fetchJson("/deletedEmployeeIds.json"));
  const result = { people: roster, fetchedAt: new Date().toISOString() };
  try { cache.put(key, JSON.stringify(result), 1800); } catch (ignore) {}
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
