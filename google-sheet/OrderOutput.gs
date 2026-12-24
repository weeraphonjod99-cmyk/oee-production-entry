// Output that employees entered for each production order (MO), from the 2-hour time records. Read only.
// → { rows: [[mo, date, "d"|"n", machine, part, good, ng, trial]] }, kept for one minute.
function getOrderOutput_() {
  const cache = CacheService.getScriptCache(), key = "order-output-v1";
  const hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const sheet = timeSheetSheet_(SHIFT_BLOCK_SHEET);
  let rows = [];
  if (sheet && sheet.getLastRow() > 1 && sheet.getLastColumn() >= SHIFT_BLOCK_HEADERS.indexOf("moNo") + 1) {
    rows = orderOutputRows_(sheet.getRange(1, 1, sheet.getLastRow(), SHIFT_BLOCK_HEADERS.length).getValues());
  }
  const result = { rows: rows, at: new Date().toISOString() };
  try { cache.put(key, JSON.stringify(result), 60); } catch (error) {}
  return result;
}

function orderOutputRows_(values) {
  const col = {}; values[0].forEach(function(h, i) { col[h] = i; });
  if (col.moNo === undefined) return [];
  const map = {};
  values.slice(1).forEach(function(v) {
    const mo = cleanMoNo_(v[col.moNo]), good = Number(v[col.goodQty]) || 0, ng = Number(v[col.ngQty]) || 0, trial = Number(v[col.testQty]) || 0;
    if (!mo || !(good || ng || trial)) return;
    const head = [mo, formatRecordDate(v[col.productionDate]), toOriginalShift(v[col.shift]) === "夜" ? "n" : "d", String(v[col.machineName] || "").trim(), String(v[col.partNo] || "").trim()];
    const id = head.join("|"), row = map[id] || (map[id] = head.concat([0, 0, 0]));
    row[5] += good; row[6] += ng; row[7] += trial;
  });
  return Object.keys(map).map(function(id) { return map[id]; });
}

function cleanMoNo_(value) {
  return String(value == null ? "" : value).replace(/\s+/g, "").toUpperCase().slice(0, 40);
}

// The order a sent round was entered for ("" when none).
function submissionMoNo_(id) {
  const sheet = timeSheetSheet_(SHIFT_BLOCK_SHEET), at = SHIFT_BLOCK_HEADERS.indexOf("moNo") + 1;
  if (!id || !sheet || sheet.getLastRow() < 2 || sheet.getLastColumn() < at) return "";
  const n = sheet.getLastRow() - 1, ids = sheet.getRange(2, 1, n, 1).getDisplayValues(), mos = sheet.getRange(2, at, n, 1).getDisplayValues();
  for (let i = 0; i < n; i += 1) if (String(ids[i][0]) === String(id) && mos[i][0]) return cleanMoNo_(mos[i][0]);
  return "";
}
