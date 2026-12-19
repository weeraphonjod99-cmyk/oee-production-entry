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

// Apply runs hold the script lock from before the first read, so two runs never multiply the same round twice.
// setGood=N&current=M&ids=<one id> corrects one round whose good reads M to N everywhere (same places).
function repairCavityQuantitiesAction_(params) {
  const writes = String(params.apply || "") === "1" || String(params.setGood || "") !== "";
  if (!writes) return repairCavityQuantitiesCore_(params);
  const lock = LockService.getScriptLock(); lock.waitLock(90000);
  try { return repairCavityQuantitiesCore_(params); } finally { lock.releaseLock(); }
}

function repairCavityQuantitiesCore_(params) {
  if (String(params.setGood || "") !== "") return setRoundGood_(params);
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
  const goodCol = h.indexOf("goodQty") + 1;
  rounds.forEach(function(r) {
    const problem = writeRoundGood_(timeSheet, goodCol, r, r.good * r.cavity);
    if (problem) { result.problems.push(problem); return; }
    ledger.appendRow([r.id, r.date, String(r.entry.shift || ""), String(r.entry.machineName || ""), String(r.entry.partNo || ""), String(r.entry.step || "-"), r.cavity, r.good, r.good * r.cavity, new Date().toISOString()]);
    result.applied++;
  });
  return result;
}

// Sets one round's good quantity to newGood in the time sheet, its block rows (scaled), the shift total, the OEE
// row, the slot history and the die shots. Returns a problem text, or "" when written.
function writeRoundGood_(timeSheet, goodCol, r, newGood) {
  const e = r.entry, delta = newGood - r.good, scale = r.good > 0 ? newGood / r.good : 0;
  const logSheet = ensureSheet(LOG_SHEET, LOG_HEADERS);
  const key = buildDuplicateOeeLogKey({ date: e.productionDate, shift: e.shift, machineName: e.machineName, partNo: e.partNo, step: e.step });
  const found = findDuplicateOeeLogRow_(logSheet, key);
  if (!found) return r.id + ": ไม่พบยอดรวมของรอบ / shift total not found";
  timeSheet.getRange(r.row, goodCol).setValue(newGood);
  const blockSheet = timeSheetSheet_(SHIFT_BLOCK_SHEET);
  const blockValues = blockSheet && blockSheet.getLastRow() > 1 ? blockSheet.getRange(1, 1, blockSheet.getLastRow(), blockSheet.getLastColumn()).getValues() : [[]];
  const bh = blockValues[0].map(String), bId = bh.indexOf("submissionId"), bGood = bh.indexOf("goodQty");
  if (bId >= 0 && bGood >= 0) for (let i = 1; i < blockValues.length; i++) {
    if (String(blockValues[i][bId]) !== r.id) continue;
    const g = Number(blockValues[i][bGood] || 0);
    if (g > 0) blockSheet.getRange(i + 1, bGood + 1).setValue(Math.round(g * scale));
  }
  const log = found.log;
  log.goodQty = Number(log.goodQty || 0) + delta;
  log.updatedAt = new Date().toISOString();
  writeSerializedLogRow(logSheet, found.row, log);
  updateFormattedOeeRow(log);
  refreshOeeSlotHistory_(log);
  recordToolingShots_(r.id, { date: e.productionDate, shift: e.shift, machineId: e.machineId, machineName: e.machineName, partNo: e.partNo, step: e.step, goodQty: newGood, ngQty: e.ngQty, testQty: e.testQty, cavityQty: Math.round(Number(e.cavityQty || 0)) || 1, toolingNo: "" }, true);
  return "";
}

function setRoundGood_(params) {
  const id = String(params.ids || "").trim(), newGood = Number(params.setGood), current = Number(params.current);
  if (!id || id.indexOf(",") >= 0 || !(newGood >= 0) || !(current >= 0)) throw new Error("one id, setGood and current are required");
  const timeSheet = timeSheetSheet_(TIME_INTERVAL_SHEET);
  const values = timeSheet.getDataRange().getValues(), h = values[0].map(String);
  for (let i = 1; i < values.length; i++) {
    const e = rowToObject(h, values[i]);
    if (String(e.submissionId || "").trim() !== id) continue;
    const good = Number(e.goodQty || 0);
    if (good !== current) return { id: id, written: false, problem: "good is " + good + ", not " + current };
    const problem = writeRoundGood_(timeSheet, h.indexOf("goodQty") + 1, { id: id, row: i + 1, entry: e, good: good }, newGood);
    if (!problem) ensureSheet(CAVITY_REPAIR_SHEET, CAVITY_REPAIR_HEADERS).appendRow([id, formatRecordDate(e.productionDate), String(e.shift || ""), String(e.machineName || ""), String(e.partNo || ""), String(e.step || "-"), "correction", good, newGood, new Date().toISOString()]);
    return { id: id, written: !problem, from: good, to: newGood, problem: problem };
  }
  return { id: id, written: false, problem: "round not found" };
}
