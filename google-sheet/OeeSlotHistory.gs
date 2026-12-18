// Slot history on each machine's OEE tab: five text columns at the end of the tab ("ประวัติช่วง 1–5 / Slot
// history 1–5") show, on the shift's row, what the web time sheet recorded in each report slot (time, code,
// minutes, good / NG). They are history only: no formula reads them. The first time a tab gets them, the
// formula copies of the minutes (V–AD style, "normalMinutes" + 8) are hidden; they keep working.
const OEE_SLOT_HISTORY_COUNT_ = 5;
const OEE_SLOT_HISTORY_SLOTS_ = {
  day: [["08:00", "10:00"], ["10:00", "12:00"], ["13:00", "15:00"], ["15:00", "17:00"], ["17:30", "20:00"]],
  night: [["20:00", "22:00"], ["22:00", "00:00"], ["01:00", "03:00"], ["03:00", "05:00"], ["05:30", "08:00"]],
};

function oeeSlotHistoryHeader_(i) {
  const d = OEE_SLOT_HISTORY_SLOTS_.day[i], n = OEE_SLOT_HISTORY_SLOTS_.night[i];
  return "ประวัติช่วง " + (i + 1) + " / Slot history " + (i + 1) + "\n" + d[0] + "–" + d[1] + " · " + n[0] + "–" + n[1];
}

// First column of the slot history on a tab (adds the five columns, and hides the minute formulas, when missing).
function ensureOeeSlotHistoryColumns_(sheet, layout, create) {
  const width = sheet.getLastColumn();
  const headers = sheet.getRange(OEE_HEADER_ROW, 1, 1, width).getDisplayValues()[0];
  const at = headers.findIndex(function(h) { return /^ประวัติช่วง 1 \/ Slot history 1/.test(String(h)); });
  if (at >= 0) return at + 1;
  if (!create) return 0;
  const first = width + 1;
  if (sheet.getMaxColumns() < first + OEE_SLOT_HISTORY_COUNT_ - 1) sheet.insertColumnsAfter(sheet.getMaxColumns(), first + OEE_SLOT_HISTORY_COUNT_ - 1 - sheet.getMaxColumns());
  const titles = [];
  for (let i = 0; i < OEE_SLOT_HISTORY_COUNT_; i++) titles.push(oeeSlotHistoryHeader_(i));
  sheet.getRange(OEE_HEADER_ROW, first, 1, OEE_SLOT_HISTORY_COUNT_).setValues([titles])
    .setFontWeight("bold").setWrap(true).setBackground("#e8f0fe").setVerticalAlignment("middle");
  sheet.getRange(OEE_FIRST_DATA_ROW, first, Math.max(1, sheet.getMaxRows() - OEE_FIRST_DATA_ROW + 1), OEE_SLOT_HISTORY_COUNT_).setNumberFormat("@");
  sheet.setColumnWidths(first, OEE_SLOT_HISTORY_COUNT_, 260);
  try { sheet.hideColumns(layout.normalMinutes, 9); } catch (ignore) {}
  return first;
}

const oeeSlotClock_ = function(t) { const m = String(t || "").match(/(\d{1,2}):(\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const oeeSlotOnShift_ = function(min, shift) { return min === null ? null : shift === "night" && min < 480 ? min + 1440 : min; };

// Slot index (0–4) of a block row: its block label's start, else its own start time.
function oeeSlotIndex_(row, shift) {
  const slots = OEE_SLOT_HISTORY_SLOTS_[shift];
  const start = oeeSlotOnShift_(oeeSlotClock_(String(row.block || "").split(/[–-]/)[0]) ?? oeeSlotClock_(row.startTime), shift);
  if (start === null) return -1;
  let index = 0;
  for (let i = 0; i < slots.length; i++) if (start >= oeeSlotOnShift_(oeeSlotClock_(slots[i][0]), shift)) index = i;
  return index;
}

function oeeSlotText_(rows) {
  const fmt = function(v) { return String(Number(v) || 0); };
  return rows.map(function(r) {
    const code = String(r.activityCode || "").trim().toUpperCase();
    const label = r.activityLabel || (typeof SHIFT_BLOCK_CODE_LABELS !== "undefined" && SHIFT_BLOCK_CODE_LABELS[code]) || "";
    let text = r.startTime + "–" + r.endTime + " " + code + (label ? " " + label : "") + " " + fmt(r.minutes) + " นาที/min";
    if (code === "A") text += " · ดี/Good " + fmt(r.goodQty) + " · NG " + fmt(r.ngQty) + (Number(r.testQty) > 0 ? " · ทดลอง/Trial " + fmt(r.testQty) : "");
    if (String(r.detail || "").trim()) text += " (" + String(r.detail).trim() + ")";
    return text;
  }).join("\n");
}

// Block rows (shift block sheet) of one date, shift and machine; read once per call.
function oeeSlotBlockRows_(date, shift, machineName, machineId) {
  const sheet = timeSheetSheet_(SHIFT_BLOCK_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const width = Math.min(sheet.getLastColumn(), SHIFT_BLOCK_HEADERS.length);
  const values = sheet.getRange(1, 1, sheet.getLastRow(), width).getDisplayValues();
  const h = values[0], key = function(v) { return String(v || "").trim().toLowerCase(); };
  const wantShift = toOriginalShift(shift);
  return values.slice(1).map(function(row) { const o = {}; h.forEach(function(name, i) { o[name] = row[i]; }); return o; })
    .filter(function(o) {
      return formatRecordDate(o.productionDate) === date && toOriginalShift(o.shift) === wantShift
        && ((machineId && String(o.machineId) === String(machineId)) || key(o.machineName) === key(machineName));
    });
}

// Rewrites the slot history of the OEE row of one log (date, shift, machine, Part No., Step). Never throws.
const oeeSlotPartKey_ = function(v) { return String(v || "").toUpperCase().replace(/[^0-9A-Z\u0E00-\u0E7F]/g, ""); };
const oeeSlotStepKey_ = function(v) { return String(v == null || v === "" ? "-" : v).trim().toLowerCase(); };

// Same part, allowing for how people retype it in the sheet: punctuation, one digit, a prefix such as "NMS/",
// or a bracketed note.
function oeeSlotPartsMatch_(a, b) {
  // "BRU30888(3-4-5)": the bracket names the steps, not another part.
  const x = oeeSlotPartKey_(String(a || "").replace(/\([^)]*\)/g, "")), y = oeeSlotPartKey_(String(b || "").replace(/\([^)]*\)/g, ""));
  if (!x || !y) return false;
  if (x === y || (typeof samePartLoosely_ === "function" && samePartLoosely_(a, b))) return true;
  const short = x.length < y.length ? x : y, long = x.length < y.length ? y : x;
  return short.length >= 6 && long.indexOf(short) >= 0;
}

// The OEE row (index into rows) a typed Part No. and Step belong to: the exact row, else the one loose match
// (preferring the same step). -1 when none or ambiguous, so history never lands on a guessed row.
function oeeSlotRowFor_(rows, partNo, step, hasStep) {
  const want = hasStep ? oeeSlotStepKey_(step) : "-";
  for (let i = 0; i < rows.length; i++) if (oeeSlotPartKey_(rows[i].partNo) === oeeSlotPartKey_(partNo) && rows[i].step === want) return i;
  const loose = [];
  rows.forEach(function(r, i) { if (oeeSlotPartsMatch_(r.partNo, partNo)) loose.push(i); });
  if (loose.length === 1) return loose[0];
  const sameStep = loose.filter(function(i) { return rows[i].step === want; });
  return sameStep.length === 1 ? sameStep[0] : -1;
}

// Rewrites the slot history of the OEE row of one log (date, shift, machine, Part No., Step). Never throws.
// cache (optional) keeps each tab's rows between calls of one backfill.
function refreshOeeSlotHistory_(log, blockRows, cache) {
  try {
    const book = getWorkbook();
    const sheet = findOeeMachineSheet(book, log.machineName, log.machineId);
    if (!sheet || sheet.getLastRow() < OEE_FIRST_DATA_ROW) return false;
    const tabKey = sheet.getName();
    let tab = cache && cache[tabKey];
    if (!tab) {
      const layout = getOeeLayout(sheet);
      const width = layout.hasStep ? layout.step : layout.partNo;
      tab = { layout: layout, values: sheet.getRange(OEE_FIRST_DATA_ROW, 1, sheet.getLastRow() - OEE_FIRST_DATA_ROW + 1, width).getValues() };
      if (cache) cache[tabKey] = tab;
    }
    const layout = tab.layout;
    const date = formatRecordDate(log.date), shift = toOriginalShift(log.shift) === "夜" ? "night" : "day";
    const shiftKey = buildDuplicateOeeLogKey({ date: log.date, shift: log.shift, machineName: log.machineName, partNo: "", step: "-" });
    const rows = [];
    tab.values.forEach(function(c, i) {
      const k = buildDuplicateOeeLogKey({ date: c[layout.date - 1], shift: c[layout.shift - 1], machineName: log.machineName, partNo: "", step: "-" });
      if (k === shiftKey && String(c[layout.partNo - 1] || "").trim()) rows.push({ row: OEE_FIRST_DATA_ROW + i, partNo: c[layout.partNo - 1], step: layout.hasStep ? oeeSlotStepKey_(c[layout.step - 1]) : "-" });
    });
    const target = oeeSlotRowFor_(rows, log.partNo, log.step, layout.hasStep);
    if (target < 0) return false;
    const all = blockRows || oeeSlotBlockRows_(date, shift, log.machineName, log.machineId);
    // Every round whose Part No. and Step belong to this OEE row (a round's rows all share one part).
    const ids = {};
    all.forEach(function(r) { if (String(r.partNo || "").trim() && oeeSlotRowFor_(rows, r.partNo, r.step, layout.hasStep) === target) ids[r.submissionId] = true; });
    const mine = all.filter(function(r) { return ids[r.submissionId]; });
    const slots = [];
    for (let i = 0; i < OEE_SLOT_HISTORY_COUNT_; i++) slots.push([]);
    mine.forEach(function(r) { const i = oeeSlotIndex_(r, shift); if (i >= 0) slots[i].push(r); });
    const texts = slots.map(function(list) {
      list.sort(function(a, b) { return oeeSlotOnShift_(oeeSlotClock_(a.startTime), shift) - oeeSlotOnShift_(oeeSlotClock_(b.startTime), shift); });
      return oeeSlotText_(list);
    });
    if (!tab.first) tab.first = ensureOeeSlotHistoryColumns_(sheet, layout, true);
    sheet.getRange(rows[target].row, tab.first, 1, OEE_SLOT_HISTORY_COUNT_).setNumberFormat("@").setValues([texts]);
    return true;
  } catch (error) {
    console.warn("Slot history not written: " + (error && error.message || error));
    return false;
  }
}

// GET ?action=backfillOeeSlotHistory&date=YYYY-MM-DD[&to=YYYY-MM-DD][&apply=1]
// Preview (default) or write the slot history of the OEE rows already saved in that range.
function backfillOeeSlotHistoryAction_(params) {
  const from = String(params.date || "").trim(), to = String(params.to || from).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) throw new Error("date (and to) are required");
  const apply = String(params.apply || "") === "1";
  const sheet = timeSheetSheet_(SHIFT_BLOCK_SHEET);
  // tabs=1: every machine tab gets the five columns and hides its minute formula copies, history or not.
  const tabs = String(params.tabs || "") === "1" ? ensureOeeSlotHistoryOnAllTabs_(apply) : undefined;
  if (!sheet || sheet.getLastRow() < 2) return { apply: apply, rows: 0, tabs: tabs };
  const width = Math.min(sheet.getLastColumn(), SHIFT_BLOCK_HEADERS.length);
  const values = sheet.getRange(1, 1, sheet.getLastRow(), width).getDisplayValues();
  const h = values[0];
  const groups = {};
  values.slice(1).forEach(function(row) {
    const o = {}; h.forEach(function(name, i) { o[name] = row[i]; });
    const date = formatRecordDate(o.productionDate);
    if (!date || date < from || date > to) return;
    const shift = toOriginalShift(o.shift) === "夜" ? "night" : "day";
    const k = [date, shift, String(o.machineName).trim().toLowerCase()].join("|");
    (groups[k] = groups[k] || { date: date, shift: shift, machineName: String(o.machineName).trim(), machineId: o.machineId, rows: [] }).rows.push(o);
  });
  const result = { apply: apply, from: from, to: to, groups: 0, rows: 0, written: 0, tabs: tabs };
  const onlyMachine = String(params.machine || "").trim().toLowerCase();
  const cache = {};

  Object.keys(groups).forEach(function(k) {
    const g = groups[k];
    if (onlyMachine && g.machineName.toLowerCase() !== onlyMachine) return;
    result.groups++;
    const logs = {};
    g.rows.forEach(function(r) { if (String(r.partNo || "").trim()) logs[String(r.partNo).trim().toUpperCase() + "|" + String(r.step || "-").trim()] = { date: g.date, shift: g.shift, machineName: g.machineName, machineId: g.machineId, partNo: String(r.partNo).trim(), step: String(r.step || "-").trim() || "-" }; });
    Object.keys(logs).forEach(function(lk) {
      result.rows++;
      if (!apply) return;
      if (refreshOeeSlotHistory_(logs[lk], g.rows, cache)) result.written++;
      else (result.missed = result.missed || []).push([g.date, g.shift, g.machineName, logs[lk].partNo, logs[lk].step].join(" | "));
    });
  });
  return result;
}

// Every machine OEE tab: adds the slot history columns (and hides V–AD) where missing.
function ensureOeeSlotHistoryOnAllTabs_(apply) {
  const out = { total: 0, missing: 0, added: 0, names: [], errors: [] };
  getWorkbook().getSheets().forEach(function(sheet) {
    try {
      if (!isOeeDataSheet(sheet) || !isOeeSlotHistoryTab_(sheet)) return;
      out.total++;
      const layout = getOeeLayout(sheet);
      if (ensureOeeSlotHistoryColumns_(sheet, layout, false)) return;
      out.missing++; out.names.push(sheet.getName());
      if (apply && ensureOeeSlotHistoryColumns_(sheet, layout, true)) out.added++;
    } catch (error) {
      out.errors.push(sheet.getName() + ": " + (error && error.message || error));
    }
  });
  return out;
}

// A machine tab: not a log sheet, and its header row has Part No. where the layout expects it.
function isOeeSlotHistoryTab_(sheet) {
  const name = String(sheet.getName()).trim();
  if (name === LOG_SHEET || name === SUBMIT_HISTORY_SHEET || name.charAt(0) === "_") return false;
  const layout = getOeeLayout(sheet);
  const headers = sheet.getRange(OEE_HEADER_ROW, 1, 1, Math.min(sheet.getLastColumn(), 90)).getDisplayValues()[0];
  return /part/i.test(String(headers[layout.partNo - 1] || "")) && String(headers[layout.normalMinutes - 1] || "").trim() !== "";
}
