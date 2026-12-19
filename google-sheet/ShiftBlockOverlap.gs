// Call only while holding the script lock. Existing submissions are excluded only for edit.
function assertShiftBlockNoOverlap_(log, rows, excludedId) {
  if (!rows.length) return;
  var date = formatRecordDate(log.date), shift = toOriginalShift(log.shift);
  var id = String(log.machineId || '').trim(), name = String(log.machineName || '').trim().toLowerCase();
  if (!date || !shift || (!id && !name)) throw new Error('ข้อมูลเครื่อง วันที่ หรือกะไม่ครบ');
  var night = shift === toOriginalShift('night');
  function span(start, end, code, part) {
    function minute(t) {
      var m = /^(\d{1,2}):(\d{2})/.exec(String(t || ''));
      if (!m || +m[1] > 23 || +m[2] > 59) throw new Error('เวลาในรายการไม่ถูกต้อง กรุณาตรวจสอบข้อมูล');
      return +m[1] * 60 + +m[2];
    }
    var from = minute(start), to = minute(end);
    if (night && from < 480) from += 1440;
    if (night && to <= 480) to += 1440;
    if (to <= from) throw new Error('เวลาในรายการไม่ถูกต้อง กรุณาตรวจสอบข้อมูล');
    return { from: from, to: to, code: String(code || '').trim().toUpperCase(), part: String(part || '').trim().toLowerCase(), key: String(part || '').toUpperCase().replace(/[^0-9A-Z\u0E00-\u0E7F]/g, ''), start: start, end: end };
  }
  // A machine can make two parts at the same time (two jobs running together): production (A) rows of
  // different Part Nos. may share minutes. Anything else may not overlap.
  function conflicts(a, b) {
    if (!(a.from < b.to && b.from < a.to)) return false;
    return !(a.code === 'A' && b.code === 'A' && a.key && b.key && a.key !== b.key);
  }
  var incoming = rows.map(function(r) { return span(r.start, r.end, r.code, r.partNo || log.partNo); });
  for (var i = 0; i < incoming.length; i++) for (var j = 0; j < i; j++) {
    if (conflicts(incoming[i], incoming[j])) throw new Error('ช่วงเวลาที่กรอกทับกัน กรุณาตรวจสอบก่อนส่ง');
  }
  var sheet = timeSheetSheet_(SHIFT_BLOCK_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return;
  var width = Math.min(sheet.getLastColumn(), SHIFT_BLOCK_HEADERS.length);
  var headers = sheet.getRange(1, 1, 1, width).getDisplayValues()[0];
  var required = ['submissionId','productionDate','shift','machineId','machineName','startTime','endTime','activityCode','partNo'];
  if (required.some(function(h) { return headers.indexOf(h) < 0; })) throw new Error('ไม่สามารถตรวจช่วงเวลาซ้ำได้ กรุณาติดต่อผู้ดูแล');
  var data = sheet.getRange(2, 1, sheet.getLastRow() - 1, width).getDisplayValues();
  data.forEach(function(row) {
    var e = {}; headers.forEach(function(h, col) { e[h] = row[col] || ''; });
    if (excludedId && String(e.submissionId) === String(excludedId)) return;
    if (formatRecordDate(e.productionDate) !== date || toOriginalShift(e.shift) !== shift) return;
    var sameMachine = (id && String(e.machineId).trim() === id) || (name && String(e.machineName).trim().toLowerCase() === name);
    if (!sameMachine) return;
    var prior = span(e.startTime, e.endTime, e.activityCode, e.partNo);
    incoming.forEach(function(now) {
      if (conflicts(now, prior)) throw new Error('ช่วงเวลา ' + now.start + '–' + now.end + ' ซ้อนกับรายการที่ส่งแล้ว ' + prior.start + '–' + prior.end + ' กรุณาโหลดข้อมูลและแก้ไขรายการเดิม');
    });
  });
}

