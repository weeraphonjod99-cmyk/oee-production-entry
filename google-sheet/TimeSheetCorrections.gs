// Edit a sent round. When the edit changes the round's Part No. or Step, the round is taken off the old
// part's total and sent again under the same ID, so it adds to the new part's total (made if needed).
function updateTimeSheetSubmission_(p) {
  p = withProductName_(p || {});
  // A page opened before the order (MO) or material code field existed does not send it: the round keeps its own.
  if (p.moNo === undefined || p.materialCode === undefined) {
    var kept = submissionOrder_(String(p.id || '').trim());
    if (p.moNo === undefined) p.moNo = kept.moNo;
    if (p.materialCode === undefined) p.materialCode = kept.materialCode;
  }
  var r = updateTimeSheetSubmissionInPlace_(p);
  if (r && r.movedRound) return appendLog(Object.assign({}, p, { id: String(p.id || '').trim() }), true);
  return r;
}

function updateTimeSheetSubmissionInPlace_(p) {
  var id = String(p.id || '').trim();
  if (!id || !String(p.entryUser || '').trim()) throw new Error('Missing submission or employee');
  var next = validateTimeIntervals(p.timeIntervals);
  if (!next.length) throw new Error('At least one time interval is required');
  var nextBlocks = validateShiftBlockRows_(p.blockRows);
  var base = p.shift === 'night' ? 1200 : 480;
  var spans = next.map(function(x) {
    var a = x.start.split(':').map(Number), b = x.end.split(':').map(Number);
    var from = a[0] * 60 + a[1], to = b[0] * 60 + b[1];
    if (p.shift === 'night' && from < 480) from += 1440;
    if (p.shift === 'night' && to <= 480) to += 1440;
    if (from < base || to > base + 720 || to - from !== x.minutes) throw new Error('ช่วงเวลาไม่ตรงกับวันที่และกะ');
    return { from: from, to: to };
  }).sort(function(a, b) { return a.from - b.from; });
  for (var k = 1; k < spans.length; k++) if (spans[k].from < spans[k - 1].to) throw new Error('ช่วงเวลาทับกัน');
  var lock = LockService.getScriptLock(); lock.waitLock(90000); // slot ends are busy: queue up to 90 s
  try {
    var timeSheet = ensureSheet(TIME_INTERVAL_SHEET, TIME_INTERVAL_HEADERS);
    var data = timeSheet.getDataRange().getValues(), old = [];
    for (var i = 1; i < data.length; i++) if (String(data[i][0]) === id) old.push({ row: i + 1, entry: rowToObject(TIME_INTERVAL_HEADERS, data[i]) });
    if (!old.length) throw new Error('ไม่พบรายการที่ส่งแล้ว กรุณาโหลดหน้าใหม่');
    var first = old[0].entry;
    var expectedVersion = String(p.expectedSubmittedAt || '');
    var rawVersion = String(first.submittedAt || '');
    var displayVersion = String(timeSheet.getRange(old[0].row, TIME_INTERVAL_HEADERS.indexOf('submittedAt') + 1).getDisplayValue() || '');
    if (expectedVersion !== rawVersion && expectedVersion !== displayVersion) throw new Error('ข้อมูลถูกแก้ไขไปแล้ว กรุณาโหลดหน้าใหม่ก่อนแก้ไขซ้ำ');
    if (String(first.productionDate) !== String(p.date) || toOriginalShift(first.shift) !== toOriginalShift(p.shift) || String(first.machineId) !== String(p.machineId) || String(first.machineName) !== String(p.machineName)) throw new Error('ไม่สามารถย้ายรายการข้ามเครื่อง วันที่ หรือกะได้');
    // A Part No. spelled differently from the sent round (case, spaces, a short form such as TM-860 for TM-860A-1)
    // is the same part: the sent round keeps its own spelling.
    var firstKey = partSpellingKey_(first.partNo);
    var samePart = function(v) { var k = partSpellingKey_(v); return !!k && (k === firstKey || firstKey.indexOf(k) === 0 || k.indexOf(firstKey) === 0); };
    if (samePart(p.partNo)) p.partNo = String(first.partNo);
    next.forEach(function(x) { if (samePart(x.partNo)) x.partNo = String(first.partNo); });
    (nextBlocks || []).forEach(function(x) { if (samePart(x.partNo)) x.partNo = String(first.partNo); });
    if (next.some(function(x) { return String(x.partNo).trim().toLowerCase() !== String(p.partNo).trim().toLowerCase(); })) throw new Error('รอบส่งหนึ่งต้องเป็น Part No. เดียว / One round must be one Part No.');
    if (String(p.partNo).trim().toLowerCase() !== String(first.partNo).trim().toLowerCase() || String(p.step || '-').trim() !== String(first.step || '-').trim()) {
      removeSubmissionRows_(id, String(p.entryUser || ''), 'แก้ Part No./Step ของรอบส่ง / Part No. or Step of a sent round changed');
      return { movedRound: true };
    }
    var beforeQty = { goodQty: Number(first.goodQty || 0), ngQty: Number(first.ngQty || 0), testQty: Number(first.testQty || 0) };
    var afterQty = { goodQty: Number(p.goodQty || 0), ngQty: Number(p.ngQty || 0), testQty: Number(p.testQty || 0) };
    if (Object.keys(afterQty).some(function(f) { return !Number.isInteger(afterQty[f]) || afterQty[f] < 0; })) throw new Error('ยอดผลิตต้องเป็นจำนวนเต็มที่ไม่ติดลบ');
    var fields = { A: 'normalMinutes', B: 'changeoverMinutes', C: 'inspectionMinutes', D: 'equipmentRepairMinutes', E: 'moldRepairMinutes', F: 'materialChangeMinutes', G: 'emergencyStopMinutes', H: 'meetingMinutes', X: 'plannedStopMinutes', N: 'newModelMinutes' };
    var before = { workMinutes: 0 }, after = { workMinutes: 0 };
    old.forEach(function(x) { var m = Number(x.entry.minutes || 0), f = fields[x.entry.activityCode]; before.workMinutes += m; if (f) before[f] = (before[f] || 0) + m; });
    next.forEach(function(x) { var f = fields[x.code]; after.workMinutes += x.minutes; if (f) after[f] = (after[f] || 0) + x.minutes; });
    var logSheet = ensureSheet(LOG_SHEET, LOG_HEADERS), logs = logSheet.getDataRange().getValues();
    var key = buildDuplicateOeeLogKey({ date: first.productionDate, shift: first.shift, machineName: first.machineName, partNo: first.partNo, step: first.step });
    var found = findSubmissionLog_(logs, first), log = found.log, logRow = found.row;
    if (!log) throw new Error('ไม่พบยอดรวมของรายการนี้ กรุณาให้ผู้ดูแลตรวจสอบ / The shift total of this round was not found — ask an administrator');
    Object.keys(afterQty).forEach(function(f) { var n = Number(log[f] || 0) - beforeQty[f] + afterQty[f]; if (n < 0) throw new Error('ยอดรวมไม่ตรงกับช่วงเวลาเดิม'); log[f] = n; });
    Object.keys(fields).forEach(function(code) { var f = fields[code], n = Number(log[f] || 0) - Number(before[f] || 0) + Number(after[f] || 0); if (n < 0) throw new Error('เวลารวมไม่ตรงกับช่วงเวลาเดิม'); log[f] = n; });
    log.workMinutes = Number(log.workMinutes || 0) - before.workMinutes + after.workMinutes;
    if (log.workMinutes < 0) throw new Error('เวลารวมไม่ถูกต้อง');
    log.timeSlots = Number(log.minutesPerSlot) > 0 ? roundNumber(log.workMinutes / Number(log.minutesPerSlot)) : log.timeSlots;
    log.machineSpeed = Number(p.machineSpeed || log.machineSpeed); log.productName = String(p.productName || log.productName);
    if (Number(p.cavityQty) > 0) log.cavityQty = Number(p.cavityQty); // a corrected cavity reaches the OEE row
    // A corrected mold reaches the OEE row; an unchanged one must not replace the mold of a later round of the shift.
    var mold = String(p.toolingNo || '').trim();
    if (mold && partSpellingKey_(mold) !== partSpellingKey_(submissionToolingNo_(id))) log.toolingNo = mold;
    log.entryUser = String(p.entryUser); log.updatedAt = new Date().toISOString();
    var changed = Object.assign({}, p, { submittedAt: new Date().toISOString() });
    old.slice().reverse().forEach(function(x) { timeSheet.deleteRow(x.row); });
    appendTimeIntervals(id, changed, next);
    if (nextBlocks.length) { deleteShiftBlockRowsBySubmission_(id); appendShiftBlockRows_(id, changed, nextBlocks); }
    writeSerializedLogRow(logSheet, logRow, log);
    var formatted = updateFormattedOeeRow(log);
    refreshOeeSlotHistory_(log);
    recordToolingShots_(id, Object.assign({}, changed, { date: first.productionDate, shift: first.shift, machineId: first.machineId, machineName: first.machineName, partNo: first.partNo, step: first.step }), true);
    appendSubmitHistory(Object.assign({}, changed, { note: 'แก้ไขรอบส่งเดิม ' + id }), 'แก้ไขยอดและช่วงเวลาที่ส่งแล้ว', formatted);
    return log;
  } finally { lock.releaseLock(); }
}

// An administrator removes one sent round (one submission) of a machine's shift: its time intervals,
// its 2-hour slot rows and tooling shots go, and its quantities and minutes are taken off the shift's
// total for that Part No. (the production log row and the machine's OEE row). When nothing of that
// Part No. is left in the shift, those two rows are removed as well.
function deleteTimeSheetSubmission_(p) {
  var user = requireDieSyncUser_(p.token);
  if (user.role !== 'admin') throw new Error('เฉพาะผู้ดูแลเท่านั้นที่ลบยอดได้ / Only an administrator can delete a sent round');
  var id = String(p.id || '').trim();
  if (!id) throw new Error('Missing submission');
  var lock = LockService.getScriptLock(); lock.waitLock(90000);
  try {
    return removeSubmissionRows_(id, user.username, 'ลบยอดรอบส่งโดยผู้ดูแล / Admin deleted a sent round');
  } finally { lock.releaseLock(); }
}

// Removes one sent round (the caller holds the script lock): its time rows, slot rows and tooling shots,
// and takes its quantities and minutes off the shift total of its Part No.
function removeSubmissionRows_(id, by, action) {
  var timeSheet = ensureSheet(TIME_INTERVAL_SHEET, TIME_INTERVAL_HEADERS);
  var data = timeSheet.getDataRange().getValues(), old = [];
  for (var i = 1; i < data.length; i++) if (String(data[i][0]) === id) old.push({ row: i + 1, entry: rowToObject(TIME_INTERVAL_HEADERS, data[i]) });
  if (!old.length) throw new Error('ไม่พบรายการที่ส่งแล้ว กรุณาโหลดหน้าใหม่ / Sent round not found — please reload');
  var first = old[0].entry;
  var qty = { goodQty: Number(first.goodQty || 0), ngQty: Number(first.ngQty || 0), testQty: Number(first.testQty || 0) };
  var fields = { A: 'normalMinutes', B: 'changeoverMinutes', C: 'inspectionMinutes', D: 'equipmentRepairMinutes', E: 'moldRepairMinutes', F: 'materialChangeMinutes', G: 'emergencyStopMinutes', H: 'meetingMinutes', X: 'plannedStopMinutes', N: 'newModelMinutes' };
  var minutes = { workMinutes: 0 };
  old.forEach(function(x) { var m = Number(x.entry.minutes || 0), f = fields[x.entry.activityCode]; minutes.workMinutes += m; if (f) minutes[f] = (minutes[f] || 0) + m; });

  var logSheet = ensureSheet(LOG_SHEET, LOG_HEADERS), logs = logSheet.getDataRange().getValues();
  var key = buildDuplicateOeeLogKey({ date: first.productionDate, shift: first.shift, machineName: first.machineName, partNo: first.partNo, step: first.step });
  var firstKey = key;
  var found = findSubmissionLog_(logs, first), log = found.log, logRow = found.row;
  if (log) key = buildDuplicateOeeLogKey(log);

  // Other rounds of the same Part No. in this shift still count.
  var othersLeft = false;
  for (var k = 1; k < data.length; k++) {
    if (String(data[k][0]) === id || !data[k].some(function(c) { return c !== ''; })) continue;
    var e = rowToObject(TIME_INTERVAL_HEADERS, data[k]);
    var ek = buildDuplicateOeeLogKey({ date: e.productionDate, shift: e.shift, machineName: e.machineName, partNo: e.partNo, step: e.step });
    if (ek === key || ek === firstKey) { othersLeft = true; break; }
  }

  var result = { id: id, timeIntervals: old.length, logRow: 'none', oeeRow: 'none' };
  if (log) {
    Object.keys(qty).forEach(function(f) { log[f] = Math.max(0, Number(log[f] || 0) - qty[f]); });
    Object.keys(fields).forEach(function(code) { var f = fields[code]; if (minutes[f]) log[f] = Math.max(0, Number(log[f] || 0) - minutes[f]); });
    log.workMinutes = Math.max(0, Number(log.workMinutes || 0) - minutes.workMinutes);
    log.timeSlots = Number(log.minutesPerSlot) > 0 ? roundNumber(log.workMinutes / Number(log.minutesPerSlot)) : log.timeSlots;
    log.updatedAt = new Date().toISOString();
  }
  appendSubmitHistory(Object.assign({}, first, { note: 'ลบรอบส่ง ' + id + ' โดย ' + by }), action, { sheetName: TIME_INTERVAL_SHEET, row: old[0].row, requestedBy: by });

  old.slice().reverse().forEach(function(x) { timeSheet.deleteRow(x.row); });
  result.shiftBlockRows = deleteShiftBlockRowsBySubmission_(id);
  recordToolingShots_(id, { toolingNo: '' }, false);
  if (log && !othersLeft) {
    logSheet.deleteRow(logRow); result.logRow = 'deleted';
    result.oeeRow = deleteOeeRowForLog_(log) ? 'deleted' : 'none';
  } else if (log) {
    writeSerializedLogRow(logSheet, logRow, log); result.logRow = 'updated';
    var formatted = updateFormattedOeeRow(log); result.oeeRow = formatted ? 'updated' : 'none';
    refreshOeeSlotHistory_(log);
  }
  return result;
}

// Removes the machine's OEE row of one date, shift and Part No.; true when a row was removed.
function deleteOeeRowForLog_(log) {
  var sheet = findOeeMachineSheet(getWorkbook(), log.machineName, log.machineId);
  if (!sheet || sheet.getLastRow() < OEE_FIRST_DATA_ROW) return false;
  var layout = getOeeLayout(sheet);
  var width = layout.hasStep ? layout.step : layout.partNo;
  var values = sheet.getRange(OEE_FIRST_DATA_ROW, 1, sheet.getLastRow() - OEE_FIRST_DATA_ROW + 1, width).getValues();
  var wanted = buildDuplicateOeeLogKey(Object.assign({}, log, { step: layout.hasStep ? log.step : '-' }));
  for (var i = 0; i < values.length; i++) {
    var c = values[i];
    var key = buildDuplicateOeeLogKey({ date: c[layout.date - 1], shift: c[layout.shift - 1], machineName: log.machineName, partNo: c[layout.partNo - 1], step: layout.hasStep ? c[layout.step - 1] : '-' });
    if (key === wanted) { sheet.deleteRow(OEE_FIRST_DATA_ROW + i); return true; }
  }
  return false;
}

// The shift total (production log row) of a sent round. The round's time rows keep the Part No. as typed,
// while the total can carry the machine's usual spelling (canonicalizeSubmissionParts_, e.g. 0135-080005
// typed, 0135-0800005 stored). Exact key first; then the usual spelling; then the only total of that
// machine, date and shift whose Part No. is the same part ignoring punctuation or a missing/extra digit.
function findSubmissionLog_(logs, first) {
  var base = { date: first.productionDate, shift: first.shift, machineName: first.machineName, step: first.step };
  var keys = [buildDuplicateOeeLogKey(Object.assign({}, base, { partNo: first.partNo }))];
  try {
    var canon = canonicalizeSubmissionParts_({ machineName: first.machineName, machineId: first.machineId, partNo: first.partNo, step: first.step });
    if (canon && canon.partNo) keys.push(buildDuplicateOeeLogKey(Object.assign({}, base, { partNo: canon.partNo })));
  } catch (e) {}
  var shiftKey = buildDuplicateOeeLogKey(Object.assign({}, base, { partNo: '' }));
  var close = [];
  for (var j = 1; j < logs.length; j++) {
    var candidate = rowToObject(logs[0], logs[j]);
    var k = buildDuplicateOeeLogKey(candidate);
    if (keys.indexOf(k) >= 0) return { log: candidate, row: j + 1 };
    if (buildDuplicateOeeLogKey(Object.assign({}, candidate, { partNo: '' })) === shiftKey && samePartLoosely_(candidate.partNo, first.partNo)) close.push({ log: candidate, row: j + 1 });
  }
  return close.length === 1 ? close[0] : { log: null, row: -1 };
}

// Same part when the spellings differ only by punctuation, case, or one digit added or missing.
function samePartLoosely_(a, b) {
  var x = partSpellingKey_(a), y = partSpellingKey_(b);
  if (!x || !y) return false;
  if (x === y || x.indexOf(y) === 0 || y.indexOf(x) === 0) return true;
  if (Math.abs(x.length - y.length) !== 1) return false;
  var s = x.length > y.length ? x : y, t = x.length > y.length ? y : x;
  for (var i = 0; i < s.length; i++) if (s.slice(0, i) + s.slice(i + 1) === t) return true;
  return false;
}
