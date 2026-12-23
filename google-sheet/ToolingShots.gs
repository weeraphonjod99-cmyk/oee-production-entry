// Shots per mold (Tooling No.) from production submissions, for the die maintenance page.
// One row per time-sheet submission that names a Tooling No.: shots = pieces ÷ cavity (pieces per stroke).
// GET ?action=toolingShots[&from=YYYY-MM-DD&to=YYYY-MM-DD]  -> { shots: [...] }
const TOOLING_SHOT_SHEET = "tooling_shots";
const TOOLING_SHOT_HEADERS = [
  "submissionId", "productionDate", "shift", "machineId", "machineName", "partNo", "step", "toolingNo",
  "goodQty", "ngQty", "testQty", "cavityQty", "shots", "entryUser", "submittedAt",
];

function toolingShotsFor_(log) {
  const pieces = nonNegativeNumber(log.goodQty) + nonNegativeNumber(log.ngQty) + nonNegativeNumber(log.testQty);
  const cavity = Math.max(1, Math.round(nonNegativeNumber(log.cavityQty)) || 1);
  return pieces > 0 ? Math.ceil(pieces / cavity) : 0;
}

// The mold recorded for one sent round ("" when none).
function submissionToolingNo_(submissionId) {
  const sheet = getWorkbook().getSheetByName(TOOLING_SHOT_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return "";
  const width = TOOLING_SHOT_HEADERS.indexOf("toolingNo") + 1;
  const row = sheet.getRange(2, 1, sheet.getLastRow() - 1, width).getDisplayValues().find(function (r) { return r[0] === submissionId; });
  return row ? String(row[width - 1] || "").trim() : "";
}

// Create, replace or remove the row of one submission. Never throws: a counting problem must not
// stop a production entry from being saved.
// toolingCleared: the employee removed the mold on purpose (a job without one).
// keepOld: an edit of a sent submission keeps the Tooling No. and cavity already recorded when the edit leaves them empty.
function recordToolingShots_(submissionId, log, keepOld) {
  try {
    const id = String(submissionId || "").trim();
    if (!id) return;
    const sheet = ensureSheet(TOOLING_SHOT_SHEET, TOOLING_SHOT_HEADERS);
    const last = sheet.getLastRow();
    const ids = last > 1 ? sheet.getRange(2, 1, last - 1, 1).getDisplayValues().map(function (r) { return r[0]; }) : [];
    const at = ids.indexOf(id);
    if (keepOld && at >= 0) {
      const old = sheet.getRange(at + 2, 1, 1, TOOLING_SHOT_HEADERS.length).getDisplayValues()[0];
      log = Object.assign({}, log, {
        toolingNo: String(log.toolingNo || "").trim() || log.toolingCleared ? log.toolingNo : old[TOOLING_SHOT_HEADERS.indexOf("toolingNo")],
        cavityQty: nonNegativeNumber(log.cavityQty) || old[TOOLING_SHOT_HEADERS.indexOf("cavityQty")],
      });
    }
    const toolingNo = String(log.toolingNo || "").trim();
    const shots = toolingShotsFor_(log);
    if (!toolingNo || !shots) {
      if (at >= 0) sheet.deleteRow(at + 2);
      return;
    }
    const row = [
      id, formatRecordDate(log.date) || "", isNightShift(log.shift) ? "night" : "day",
      String(log.machineId || ""), String(log.machineName || ""), String(log.partNo || ""), String(log.step || "-"), toolingNo,
      nonNegativeNumber(log.goodQty), nonNegativeNumber(log.ngQty), nonNegativeNumber(log.testQty),
      Math.max(1, Math.round(nonNegativeNumber(log.cavityQty)) || 1), shots,
      String(log.entryUser || log.userName || ""), String(log.submittedAt || dateTimeBangkok(new Date())),
    ];
    const target = at >= 0 ? at + 2 : last + 1;
    const range = sheet.getRange(target, 1, 1, TOOLING_SHOT_HEADERS.length);
    range.setNumberFormat("@");
    range.setValues([row.map(String)]);
  } catch (error) {
    console.error("recordToolingShots_ failed: " + error);
  }
}

// An admin cleared a shift report: its shots go too.
function deleteToolingShotsForShift_(target) {
  try {
    const sheet = getWorkbook().getSheetByName(TOOLING_SHOT_SHEET);
    if (!sheet || sheet.getLastRow() < 2) return 0;
    const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, TOOLING_SHOT_HEADERS.length).getDisplayValues();
    const remove = [];
    rows.forEach(function (r, i) {
      const record = { productionDate: r[1], shift: r[2], machineId: r[3], machineName: r[4] };
      if (matchesMachineShiftReport_(record, target)) remove.push(i + 2);
    });
    remove.reverse().forEach(function (row) { sheet.deleteRow(row); });
    return remove.length;
  } catch (error) {
    console.error("deleteToolingShotsForShift_ failed: " + error);
    return 0;
  }
}

function getToolingShots_(params) {
  const p = params || {};
  const from = /^\d{4}-\d{2}-\d{2}$/.test(p.from || "") ? p.from : "";
  const to = /^\d{4}-\d{2}-\d{2}$/.test(p.to || "") ? p.to : "";
  const sheet = getWorkbook().getSheetByName(TOOLING_SHOT_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, TOOLING_SHOT_HEADERS.length).getDisplayValues()
    .map(function (r) {
      const o = {};
      TOOLING_SHOT_HEADERS.forEach(function (h, i) { o[h] = r[i]; });
      ["goodQty", "ngQty", "testQty", "cavityQty", "shots"].forEach(function (k) { o[k] = Number(o[k]) || 0; });
      return o;
    })
    .filter(function (o) { return o.submissionId && o.toolingNo && (!from || o.productionDate >= from) && (!to || o.productionDate <= to); });
}
