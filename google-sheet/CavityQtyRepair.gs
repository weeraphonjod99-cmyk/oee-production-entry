// Good quantities are typed as the press counter (strokes) and saved as pieces = strokes × cavity.
// Rounds sent before the web page did that hold the typed strokes. This repair multiplies their good
// quantity by the round's cavity, in the time sheet, the 2-hour block rows, the shift total, the OEE row,
// the slot history and the die shot count. NG and trial stay as typed (counted piece by piece).
//
// GET ?action=repairCavityQuantities&before=YYYY-MM-DDTHH:mm[&date=YYYY-MM-DD][&to=YYYY-MM-DD][&ids=a,b][&apply=1]
// Preview by default. ids limits the repair to the listed rounds (some operators already typed pieces). Only rounds sent before `before` are touched, and each round only once (ledger sheet).
const CAVITY_REPAIR_SHEET = "cavity_qty_repair";
const CAVITY_REPAIR_HEADERS = ["submissionId", "productionDate", "shift", "machineName", "partNo", "step", "cavityQty", "goodBefore", "goodAfter", "appliedAt"];

function cavityRepairStamp_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, "Asia/Bangkok", "yyyy-MM-dd'T'HH:mm");
  return String(v || "").trim().replace(" ", "T").slice(0, 16);
}

function repairCavityQuantitiesAction_(params) {
  const before = cavityRepairStamp_(params.before);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(before)) throw new Error("before=YYYY-MM-DDTHH:mm is required");
  const from = String(params.date || "").trim(), to = String(params.to || from).trim();
  const apply = String(params.apply || "") === "1";
  const only = String(params.ids || "").split(",").map(function(x) { return x.trim(); }).filter(Boolean);
  const onlySet = {}; only.forEach(function(x) { onlySet[x] = true; });
  const timeSheet = timeSheetSheet_(TIME_INTERVAL_SHEET);
  const result = { apply: apply, before: before, rounds: 0, applied: 0, skippedDone: 0, items: [], problems: [] };
  if (!timeSheet || timeSheet.getLastRow() < 2) return result;
  const ledger = ensureSheet(CAVITY_REPAIR_SHEET, CAVITY_REPAIR_HEADERS);
  const done = {};
  if (ledger.getLastRow() > 1) ledger.getRange(2, 1, ledger.getLastRow() - 1, 1).getDisplayValues().forEach(function(r) { done[r[0]] = true; });

  const values = timeSheet.getDataRange().getValues();
  const h = values[0].map(String);
  const seen = {}, rounds = [];
  for (let i = 1; i < values.length; i++) {
    const e = rowToObject(h, values[i]), id = String(e.submissionId || "").trim();
    if (!id || seen[id]) continue;
    seen[id] = true; // the first row of a round holds its cavity and totals
    const cavity = Math.round(Number(e.cavityQty || 0));
    const good = Number(e.goodQty || 0);
    const date = formatRecordDate(e.productionDate);
    if (cavity <= 1 || !(good > 0)) continue;
    if ((from && date < from) || (to && date > to)) continue;
    if (cavityRepairStamp_(e.submittedAt) >= before) continue;
    if (only.length && !onlySet[id]) continue;
    if (done[id]) { result.skippedDone++; continue; }
    rounds.push({ id: id, row: i + 1, entry: e, date: date, cavity: cavity, good: good });
  }
  result.rounds = rounds.length;
  rounds.forEach(function(r) {
    result.items.push([r.id, r.date, toOriginalShift(r.entry.shift) === "夜" ? "night" : "day", r.entry.machineName, r.entry.partNo, String(r.entry.step || "-"), "cav " + r.cavity, r.good + " → " + r.good * r.cavity].join(" | "));
  });
  if (!apply || !rounds.length) return result;

  const lock = LockService.getScriptLock(); lock.waitLock(90000);
  try {
    const logSheet = ensureSheet(LOG_SHEET, LOG_HEADERS);
    const goodCol = h.indexOf("goodQty") + 1;
    const blockSheet = timeSheetSheet_(SHIFT_BLOCK_SHEET);
    const blockValues = blockSheet && blockSheet.getLastRow() > 1 ? blockSheet.getRange(1, 1, blockSheet.getLastRow(), blockSheet.getLastColumn()).getValues() : [[]];
    const bh = blockValues[0].map(String), bId = bh.indexOf("submissionId"), bGood = bh.indexOf("goodQty");
    rounds.forEach(function(r) {
      const e = r.entry, newGood = r.good * r.cavity, delta = newGood - r.good;
      const key = buildDuplicateOeeLogKey({ date: e.productionDate, shift: e.shift, machineName: e.machineName, partNo: e.partNo, step: e.step });
      const found = findDuplicateOeeLogRow_(logSheet, key);
      if (!found) { result.problems.push(r.id + ": ไม่พบยอดรวมของรอบ / shift total not found"); return; }
      // Time sheet (first row of the round) and the round's 2-hour block rows.
      timeSheet.getRange(r.row, goodCol).setValue(newGood);
      if (bId >= 0 && bGood >= 0) for (let i = 1; i < blockValues.length; i++) {
        if (String(blockValues[i][bId]) !== r.id) continue;
        const g = Number(blockValues[i][bGood] || 0);
        if (g > 0) blockSheet.getRange(i + 1, bGood + 1).setValue(g * r.cavity);
      }
      // Shift total and its OEE row.
      const log = found.log;
      log.goodQty = Number(log.goodQty || 0) + delta;
      log.updatedAt = new Date().toISOString();
      writeSerializedLogRow(logSheet, found.row, log);
      updateFormattedOeeRow(log);
      refreshOeeSlotHistory_(log);
      recordToolingShots_(r.id, { date: e.productionDate, shift: e.shift, machineId: e.machineId, machineName: e.machineName, partNo: e.partNo, step: e.step, goodQty: newGood, ngQty: e.ngQty, testQty: e.testQty, cavityQty: r.cavity, toolingNo: "" }, true);
      ledger.appendRow([r.id, r.date, String(e.shift || ""), String(e.machineName || ""), String(e.partNo || ""), String(e.step || "-"), r.cavity, r.good, newGood, new Date().toISOString()]);
      result.applied++;
    });
  } finally {
    lock.releaseLock();
  }
  return result;
}
