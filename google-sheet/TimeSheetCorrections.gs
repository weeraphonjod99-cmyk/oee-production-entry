function updateTimeSheetSubmission_(p) {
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
    if (next.some(function(x) { return String(x.partNo).trim().toLowerCase() !== String(first.partNo).trim().toLowerCase(); }) || String(p.partNo).trim().toLowerCase() !== String(first.partNo).trim().toLowerCase() || String(p.step || '-').trim() !== String(first.step || '-').trim()) throw new Error('การแก้ Part No. หรือ Step ต้องให้ผู้ดูแลตรวจสอบก่อน เพราะอาจกระทบรายการรวมของรุ่นอื่น');
    var beforeQty = { goodQty: Number(first.goodQty || 0), ngQty: Number(first.ngQty || 0), testQty: Number(first.testQty || 0) };
    var afterQty = { goodQty: Number(p.goodQty || 0), ngQty: Number(p.ngQty || 0), testQty: Number(p.testQty || 0) };
    if (Object.keys(afterQty).some(function(f) { return !Number.isInteger(afterQty[f]) || afterQty[f] < 0; })) throw new Error('ยอดผลิตต้องเป็นจำนวนเต็มที่ไม่ติดลบ');
    var fields = { A: 'normalMinutes', B: 'changeoverMinutes', C: 'inspectionMinutes', D: 'equipmentRepairMinutes', E: 'moldRepairMinutes', F: 'materialChangeMinutes', G: 'emergencyStopMinutes', H: 'meetingMinutes', X: 'plannedStopMinutes', N: 'newModelMinutes' };
    var before = { workMinutes: 0 }, after = { workMinutes: 0 };
    old.forEach(function(x) { var m = Number(x.entry.minutes || 0), f = fields[x.entry.activityCode]; before.workMinutes += m; if (f) before[f] = (before[f] || 0) + m; });
    next.forEach(function(x) { var f = fields[x.code]; after.workMinutes += x.minutes; if (f) after[f] = (after[f] || 0) + x.minutes; });
    var logSheet = ensureSheet(LOG_SHEET, LOG_HEADERS), logs = logSheet.getDataRange().getValues();
    var key = buildDuplicateOeeLogKey({ date: first.productionDate, shift: first.shift, machineName: first.machineName, partNo: first.partNo, step: first.step });
    var log = null, logRow = -1;
    for (var j = 1; j < logs.length; j++) { var candidate = rowToObject(logs[0], logs[j]); if (buildDuplicateOeeLogKey(candidate) === key) { log = candidate; logRow = j + 1; break; } }
    if (!log) throw new Error('ไม่พบยอดรวมของรายการนี้ กรุณาให้ผู้ดูแลตรวจสอบ');
    Object.keys(afterQty).forEach(function(f) { var n = Number(log[f] || 0) - beforeQty[f] + afterQty[f]; if (n < 0) throw new Error('ยอดรวมไม่ตรงกับช่วงเวลาเดิม'); log[f] = n; });
    Object.keys(fields).forEach(function(code) { var f = fields[code], n = Number(log[f] || 0) - Number(before[f] || 0) + Number(after[f] || 0); if (n < 0) throw new Error('เวลารวมไม่ตรงกับช่วงเวลาเดิม'); log[f] = n; });
    log.workMinutes = Number(log.workMinutes || 0) - before.workMinutes + after.workMinutes;
    if (log.workMinutes < 0) throw new Error('เวลารวมไม่ถูกต้อง');
    log.timeSlots = Number(log.minutesPerSlot) > 0 ? roundNumber(log.workMinutes / Number(log.minutesPerSlot)) : log.timeSlots;
    log.machineSpeed = Number(p.machineSpeed || log.machineSpeed); log.productName = String(p.productName || log.productName);
    log.entryUser = String(p.entryUser); log.updatedAt = new Date().toISOString();
    var changed = Object.assign({}, p, { submittedAt: new Date().toISOString() });
    old.slice().reverse().forEach(function(x) { timeSheet.deleteRow(x.row); });
    appendTimeIntervals(id, changed, next);
    if (nextBlocks.length) { deleteShiftBlockRowsBySubmission_(id); appendShiftBlockRows_(id, changed, nextBlocks); }
    writeSerializedLogRow(logSheet, logRow, log);
    var formatted = updateFormattedOeeRow(log);
    recordToolingShots_(id, Object.assign({}, changed, { date: first.productionDate, shift: first.shift, machineId: first.machineId, machineName: first.machineName, partNo: first.partNo, step: first.step }), true);
    appendSubmitHistory(Object.assign({}, changed, { note: 'แก้ไขรอบส่งเดิม ' + id }), 'แก้ไขยอดและช่วงเวลาที่ส่งแล้ว', formatted);
    return log;
  } finally { lock.releaseLock(); }
}
