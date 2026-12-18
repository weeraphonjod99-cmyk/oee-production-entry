// Sorting department reports (sorting-entry.html) copied into the workbook's "Sorting_OEE" tab, in the same
// layout the office already fills in by hand: one row per person, sorting table and Part No. over a continuous
// time range (slots next to each other, or split only by a break, are joined). The formula columns of the tab
// (%OK, %NG, the NG code columns...) are left to their own formulas.
//
// Rows written here carry a cell note on their Employee ID cell ("JRTL-PS sorting date|shift|person"), so a
// resend rewrites that person's rows of the shift in place instead of adding them again, and rows typed by
// hand are never touched.
const SORTING_OEE_SHEET_ = "Sorting_OEE";
const SORTING_OEE_TAG_ = "JRTL-PS sorting ";
// Breaks of each shift (minutes on the shift line; night times after midnight + 1440).
const SORTING_OEE_BREAKS_ = { day: [[720, 780], [1020, 1050]], night: [[1440, 1500], [1740, 1770]] };

function sortingOeeHeader_(text) {
  return String(text == null ? "" : text).replace(/\s+/g, " ").trim();
}

// Finds the tab's header row and its columns by their names. ok is false (and nothing is written) when a
// column the copy needs is missing.
function sortingOeeLayout_(sheet) {
  const width = sheet.getLastColumn();
  const top = sheet.getRange(1, 1, Math.min(8, Math.max(1, sheet.getLastRow())), width).getDisplayValues();
  let hr = -1;
  for (let i = 0; i < top.length; i++) if (top[i].some(function(c) { return /part\s*no/i.test(c); })) { hr = i; break; }
  if (hr < 0) return { ok: false, error: "ไม่พบแถวหัวตาราง (Part No.) / Header row not found" };
  const h = top[hr].map(sortingOeeHeader_);
  const find = function(re, not) {
    for (let i = 0; i < h.length; i++) if (re.test(h[i]) && !(not && not.test(h[i]))) return i;
    return -1;
  };
  const col = {
    date: find(/วันที่เริ่มกะ|work date/i),
    shift: find(/^กะ|shift/i, /วันที่/),
    employeeId: find(/รหัสพนักงาน|employee id/i),
    name: find(/ชื่อ|name/i, /รหัส|part/i),
    start: find(/เริ่ม|start/i, /วันที่|date/i),
    end: find(/จบ|\bend\b/i),
    table: find(/โต๊ะ|table/i),
    productionDate: find(/production date/i),
    partNo: find(/part\s*no/i),
    ok: find(/^ok\b|^ok\s*\(/i),
    ng: find(/^ng\b|^ng\s*\(/i),
    ngCode: find(/รหัสปัญหา\s*ng|\(a\s*-\s*t\)/i),
    stop: find(/หยุด|stop/i),
    breakMin: find(/^พัก|break/i),
    test: find(/ทดสอบ|test/i),
    note: find(/หมายเหตุ|remark|note/i),
  };
  const need = ["date", "shift", "employeeId", "start", "end", "table", "partNo", "ok", "ng"];
  const missing = need.filter(function(k) { return col[k] < 0; });
  // NG code columns: "Q เจียร์กินเนื้อ (ชิ้น)" → code Q.
  const codes = [];
  h.forEach(function(x) {
    const m = x.match(/^([A-T])\s+(.+?)\s*(\((ชิ้น|pcs)[^)]*\))?$/i);
    if (m && !/^ok|^ng/i.test(x)) codes.push({ code: m[1].toUpperCase(), name: m[2].trim() });
  });
  const headers = {};
  Object.keys(col).forEach(function(k) { headers[k] = col[k] < 0 ? "" : h[col[k]]; });
  return {
    ok: !missing.length, error: missing.length ? "ไม่พบคอลัมน์ / Missing columns: " + missing.join(", ") : "",
    headerRow: hr + 1, firstDataRow: hr + 2, width: width, col: col, headers: headers, codes: codes,
  };
}

function sortingOeeSheet_() {
  return getWorkbook().getSheetByName(SORTING_OEE_SHEET_);
}

// NG codes for the sorting entry's NG reason list (A–T from the tab's code columns), cached for 6 hours.
function getSortingNgCodes_() {
  const cache = CacheService.getScriptCache();
  const hit = cache.get("sortingNgCodes");
  if (hit) return JSON.parse(hit);
  const sheet = sortingOeeSheet_();
  const codes = sheet ? sortingOeeLayout_(sheet).codes || [] : [];
  cache.put("sortingNgCodes", JSON.stringify(codes), 21600);
  return codes;
}

const sortingOeePerson_ = function(r) {
  return String(r.employeeId || "").trim().toLowerCase() || "n:" + String(r.employeeName || "").trim().toLowerCase();
};

function sortingOeeMin_(t, shift) {
  const m = String(t || "").match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  let v = +m[1] * 60 + +m[2];
  if (shift === "night" && v < 480) v += 1440;
  return v;
}

// One person's rows of a shift, joined into continuous runs of the same table and Part No.
// The parts' own production date (stamped / welded) as YYYY-MM-DD, or "" when not given.
function sortingOeeMadeDate_(v) {
  const m = String(v == null ? "" : v).trim().match(/^(\d{4}-\d{2}-\d{2})|^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return "";
  return m[1] || (m[4] + "-" + ("0" + m[3]).slice(-2) + "-" + ("0" + m[2]).slice(-2));
}

function sortingOeeRuns_(rows, shift, codes) {
  const known = {};
  (codes || []).forEach(function(c) { known[c.code] = c.name; });
  const list = rows.map(function(r) {
    return { r: r, from: sortingOeeMin_(r.startTime, shift), to: sortingOeeMin_(r.endTime, shift) };
  }).filter(function(x) { return x.from !== null && x.to !== null; });
  list.forEach(function(x) { if (x.to <= x.from) x.to += 1440; });
  list.sort(function(a, b) { return a.from - b.from; });
  const breaks = SORTING_OEE_BREAKS_[shift] || [];
  // A gap that is exactly one break (or nothing) joins two rows; the break minutes are counted.
  const gapBreak = function(a, b) {
    if (a === b) return 0;
    for (let i = 0; i < breaks.length; i++) if (breaks[i][0] === a && breaks[i][1] === b) return b - a;
    return -1;
  };
  const runs = [];
  list.forEach(function(x) {
    const r = x.r, last = runs[runs.length - 1];
    const same = last && String(last.table).toLowerCase() === String(r.sortingGroup).toLowerCase()
      && String(last.partNo).replace(/\s+/g, "").toLowerCase() === String(r.partNo).replace(/\s+/g, "").toLowerCase()
      && last.madeDate === sortingOeeMadeDate_(r.madeDate);
    const gap = last ? gapBreak(last.to, x.from) : -1;
    let run = last;
    if (!same || gap < 0) {
      run = { table: r.sortingGroup, partNo: r.partNo, madeDate: sortingOeeMadeDate_(r.madeDate), from: x.from, to: x.to, ok: 0, ng: 0, breakMin: 0, codes: {}, notes: [],
        employeeId: r.employeeId, employeeName: r.employeeName };
      runs.push(run);
    } else {
      run.breakMin += gap;
      run.to = x.to;
    }
    run.ok += Number(r.goodQty) || 0;
    run.ng += Number(r.ngQty) || 0;
    const ng = Number(r.ngQty) || 0, reason = String(r.ngReason || "").trim();
    if (ng > 0) {
      // "K", "K ครีบ", "K - ครีบ" or the code's name → that code; any other reason goes to the note.
      const m = reason.match(/^([A-T])(\s|[-–.:)]|$)/i);
      let code = m ? m[1].toUpperCase() : "";
      if (!code) Object.keys(known).forEach(function(c) { if (!code && known[c] && reason && reason.indexOf(known[c]) >= 0) code = c; });
      if (code) run.codes[code] = (run.codes[code] || 0) + ng;
      else run.notes.push("NG " + ng + (reason ? " " + reason : ""));
    }
    [r.problem, r.note].forEach(function(t) { t = String(t || "").trim(); if (t && run.notes.indexOf(t) < 0) run.notes.push(t); });
  });
  const clock = function(v) { v = ((v % 1440) + 1440) % 1440; return ("0" + Math.floor(v / 60)).slice(-2) + ":" + ("0" + v % 60).slice(-2); };
  return runs.map(function(x) {
    return {
      start: clock(x.from), end: clock(x.to), table: x.table, partNo: x.partNo, madeDate: x.madeDate, ok: x.ok, ng: x.ng, breakMin: x.breakMin,
      ngCode: Object.keys(x.codes).map(function(c) { return c + "/" + x.codes[c]; }).join(","), note: x.notes.join("; "),
      employeeId: x.employeeId, employeeName: x.employeeName,
    };
  });
}

// Writes (apply) or previews the Sorting_OEE rows of one shift: everyone, or one person (personKey).
// Returns what it did; never throws for a layout problem (the sorting report itself is already saved).
function syncSortingOee_(date, shift, personKey, apply) {
  const sheet = sortingOeeSheet_();
  if (!sheet) return { ok: false, error: "ไม่พบแท็บ " + SORTING_OEE_SHEET_ + " / Tab not found" };
  const layout = sortingOeeLayout_(sheet);
  if (!layout.ok) return { ok: false, error: layout.error, layout: layout };
  const col = layout.col, first = layout.firstDataRow;
  const rows = getSortingBlocks_({ date: date, shift: shift });
  const people = {};
  rows.forEach(function(r) { const k = sortingOeePerson_(r); if (!personKey || k === personKey) (people[k] = people[k] || []).push(r); });

  const last = sheet.getLastRow();
  const n = Math.max(0, last - first + 1);
  const ids = n ? sheet.getRange(first, col.employeeId + 1, n, 1) : null;
  const notes = ids ? ids.getNotes() : [];
  const idValues = ids ? ids.getDisplayValues() : [];
  const dates = n ? sheet.getRange(first, col.date + 1, n, 1).getDisplayValues() : [];
  const parts = n ? sheet.getRange(first, col.partNo + 1, n, 1).getDisplayValues() : [];
  const shiftText = shift === "night" ? "ดึก" : "เช้า";
  const result = { ok: true, apply: !!apply, sheet: SORTING_OEE_SHEET_, layout: { headerRow: layout.headerRow, headers: layout.headers, codes: layout.codes.length }, people: [] };

  // Last row holding an entry (rows below may already hold formulas only).
  let lastFilled = first - 1;
  for (let i = n - 1; i >= 0; i--) if (String(idValues[i][0]).trim() || String(parts[i][0]).trim()) { lastFilled = first + i; break; }

  const toDelete = [];
  Object.keys(people).forEach(function(key) {
    const tag = SORTING_OEE_TAG_ + date + "|" + shift + "|" + key;
    const runs = sortingOeeRuns_(people[key], shift, layout.codes);
    const mine = [];
    for (let i = 0; i < n; i++) if (String(notes[i][0]) === tag) mine.push(first + i);
    const empId = String(people[key][0].employeeId || "").trim();
    // Rows typed by hand for the same person and date: listed so a double entry can be checked.
    const typed = [];
    for (let i = 0; i < n; i++) {
      if (String(notes[i][0]).indexOf(SORTING_OEE_TAG_) === 0) continue;
      if (empId && String(idValues[i][0]).trim().toLowerCase() === empId.toLowerCase() && sortingOeeSameDate_(dates[i][0], date)) typed.push(first + i);
    }
    result.people.push({ employeeId: empId, employeeName: people[key][0].employeeName, rows: runs, existingRows: mine, typedRowsSameDay: typed });
    if (!apply) return;
    runs.forEach(function(run, k) {
      let row = mine[k];
      if (!row) {
        row = lastFilled + 1;
        sortingOeePrepareRow_(sheet, layout, row, lastFilled);
        lastFilled = row;
      }
      const values = {};
      values[col.date] = date;
      values[col.shift] = shiftText;
      values[col.employeeId] = run.employeeId || run.employeeName;
      if (col.name >= 0) values[col.name] = run.employeeName;
      values[col.start] = run.start;
      values[col.end] = run.end;
      values[col.table] = run.table;
      if (col.productionDate >= 0) values[col.productionDate] = run.madeDate || "-";
      values[col.partNo] = run.partNo;
      values[col.ok] = run.ok;
      values[col.ng] = run.ng;
      if (col.ngCode >= 0) values[col.ngCode] = run.ngCode;
      if (col.breakMin >= 0) values[col.breakMin] = run.breakMin || "";
      if (col.note >= 0) values[col.note] = run.note;
      sortingOeeWriteRow_(sheet, row, values);
      sheet.getRange(row, col.employeeId + 1).setNote(tag);
    });
    for (let k = runs.length; k < mine.length; k++) toDelete.push(mine[k]);
  });
  // Rows of a person whose report now has fewer runs.
  toDelete.sort(function(a, b) { return b - a; }).forEach(function(r) { sheet.deleteRow(r); });
  result.deleted = toDelete.length;
  return result;
}

function sortingOeeSameDate_(cell, date) {
  const s = String(cell || "").trim();
  if (s === date) return true;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return !!m && (m[3] + "-" + ("0" + m[2]).slice(-2) + "-" + ("0" + m[1]).slice(-2)) === date;
}

// A new row under the last entry: rows below that already hold the formulas are used as they are; past the
// end of the formulas, the last entry's row is copied (formulas, formats, lists) and its typed cells cleared.
function sortingOeePrepareRow_(sheet, layout, row, lastFilled) {
  if (row <= sheet.getLastRow()) return;
  if (row > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 1);
  if (lastFilled < layout.firstDataRow) return;
  const width = layout.width;
  sheet.getRange(lastFilled, 1, 1, width).copyTo(sheet.getRange(row, 1, 1, width));
  const formulas = sheet.getRange(row, 1, 1, width).getFormulas()[0];
  formulas.forEach(function(f, c) { if (!f) sheet.getRange(row, c + 1).clearContent(); });
  sheet.getRange(row, layout.col.employeeId + 1).clearNote();
}

// Writes the typed columns of one row in a single call; cells holding a formula keep it.
function sortingOeeWriteRow_(sheet, row, values) {
  const keys = Object.keys(values).map(Number);
  const lo = Math.min.apply(null, keys), hi = Math.max.apply(null, keys);
  const range = sheet.getRange(row, lo + 1, 1, hi - lo + 1);
  const formulas = range.getFormulas()[0];
  const current = range.getValues()[0];
  const out = current.map(function(v, i) {
    const c = lo + i;
    if (formulas[i]) return formulas[i];
    return Object.prototype.hasOwnProperty.call(values, c) ? values[c] : v;
  });
  range.setValues([out]);
}

// GET ?action=syncSortingOee&date=YYYY-MM-DD[&to=YYYY-MM-DD][&shift=day|night][&apply=1]
// Preview (default) or write the Sorting_OEE rows of the sorting reports already sent, for a date or range.
function syncSortingOeeAction_(params) {
  const from = String(params.date || "").trim(), to = String(params.to || from).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) throw new Error("date (and to) are required");
  const shifts = params.shift === "day" || params.shift === "night" ? [params.shift] : ["day", "night"];
  const apply = String(params.apply || "") === "1";
  const out = [];
  const lock = LockService.getScriptLock();
  if (apply) lock.waitLock(90000);
  try {
    for (let d = new Date(from + "T00:00:00Z"), i = 0; i < 62 && d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1), i++) {
      const date = d.toISOString().slice(0, 10);
      shifts.forEach(function(s) { out.push(Object.assign({ date: date, shift: s }, syncSortingOee_(date, s, "", apply))); });
    }
  } finally {
    if (apply) lock.releaseLock();
  }
  return out;
}
