// Warehouse work (docs/warehouse-work.html): the jobs of the warehouse and the time and pieces spent on them.
//
// Two tabs in the main workbook:
//   "คลัง-งาน / Warehouse jobs"      one row per job (pack, load, receive …) with its plan, due time and check
//   "คลัง-บันทึกเวลา / Warehouse log"  one row per round of work: who, from when to when, how many pieces
//
// A job is stored as open, done, checked or cancelled. "Working" is not stored: it is a job with a running round.
// Every write takes {by, from, to} as well and answers with the same data as the GET, read under the same lock.
//
// GET  ?action=warehouseWork&from=&to=     open jobs, and the jobs and rounds of these work dates (08:00 to 08:00)
// POST saveWhJob    {job, requestId}                            add a job, or change it (job.id, job.seenUpdatedAt)
// POST startWhWork  {jobId | job, people, requestId}            start a round now
// POST finishWhWork {logId, goodQty, ngQty, boxes, pallets, breakMin, endAt, note, close}
// POST addWhPast    {jobId | job, people, startAt, endAt, …as finish, requestId}   a round that is already over
// POST voidWhLog    {logId, reason}
// POST closeWhJob   {id, note}      no more work on this job
// POST checkWhJob   {id, pass, qty, note}   second person: pass, or send back to work
// POST cancelWhJob  {id, reason}

const WH_JOB_SHEET_ = "คลัง-งาน / Warehouse jobs";
const WH_LOG_SHEET_ = "คลัง-บันทึกเวลา / Warehouse log";
const WH_JOB_HEADERS_ = [
  "id", "createdAt", "createdBy", "type", "status", "priority", "partNo", "partName", "moNo", "customer", "docNo", "lot", "qtyPlan",
  "dueAt", "assignees", "note", "finishedAt", "finishedBy", "finishNote", "checkedAt", "checkedBy", "checkedQty", "checkNote",
  "updatedAt", "updatedBy", "requestId",
];
const WH_LOG_HEADERS_ = [
  "id", "jobId", "type", "workDate", "shift", "people", "headcount", "startAt", "endAt", "breakMin", "minutes", "goodQty", "ngQty",
  "boxes", "pallets", "status", "note", "by", "updatedAt", "updatedBy", "requestId",
];
const WH_TYPES_ = ["pack", "label", "pick", "ship", "receive", "store", "count", "other"];
const WH_CHECK_TYPES_ = ["pack", "pick", "ship"]; // counted by a second person before the job is over
const WH_MAX_MINUTES_ = 16 * 60;
const WH_ACTIONS_ = {
  saveWhJob: function(p, c) { whSaveJob_(p, c); }, startWhWork: function(p, c) { whStart_(p, c); }, finishWhWork: function(p, c) { whFinish_(p, c); },
  addWhPast: function(p, c) { whPast_(p, c); }, voidWhLog: function(p, c) { whVoid_(p, c); }, closeWhJob: function(p, c) { whClose_(p, c); },
  checkWhJob: function(p, c) { whCheck_(p, c); }, cancelWhJob: function(p, c) { whCancel_(p, c); },
};

function whFail_(text) { throw new Error(text); }
function whMs_(t) { return Date.parse(String(t).slice(0, 19) + (String(t).length === 16 ? ":00Z" : "Z")); }
// Work date and shift of a start time: the day runs from 08:00 to 08:00, the day shift to 20:00.
function whDay_(at) {
  const t = new Date(whMs_(at) - 8 * 3600000), h = Number(String(at).slice(11, 13));
  return { workDate: t.toISOString().slice(0, 10), shift: h >= 8 && h < 20 ? "D" : "N" };
}
function whTime_(value, label) {
  const t = String(value || "");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(t) || !isFinite(whMs_(t))) whFail_(label + " ไม่ถูกต้อง / is not valid");
  return t.length === 16 ? t + ":00" : t;
}
function whInt_(value, label) {
  const t = String(value == null ? "" : value).replace(/,/g, "").trim();
  if (!t) return 0;
  if (!/^\d+$/.test(t) || Number(t) > 99999999) whFail_(label + " ต้องเป็นเลขจำนวนเต็ม / must be a whole number");
  return Number(t);
}
function whPeople_(list) {
  const seen = {};
  return (Array.isArray(list) ? list : []).map(function(x) { return spareText_(x, 120); }).filter(function(x) {
    const k = whPersonKey_(x);
    return x && !seen[k] && (seen[k] = true);
  }).slice(0, 30);
}
// "ชื่อ (รหัส)" → the ID, so another spelling of the name is still the same person.
function whPersonKey_(label) {
  const m = /\(([^()]+)\)\s*$/.exec(String(label));
  return (m ? m[1] : String(label)).trim().toLowerCase();
}
function whList_(cell) { return String(cell || "").split("\n").filter(String); }

function whContext_() {
  const jobSheet = spareSheet_(WH_JOB_SHEET_, WH_JOB_HEADERS_), logSheet = spareSheet_(WH_LOG_SHEET_, WH_LOG_HEADERS_);
  return { jobSheet: jobSheet, logSheet: logSheet, jobs: spareRows_(jobSheet, WH_JOB_HEADERS_), logs: spareRows_(logSheet, WH_LOG_HEADERS_), now: spareNow_() };
}
function whPut_(sheet, headers, list, row) {
  if (!row._row) { row._row = sheet.getLastRow() + 1; list.push(row); }
  partTagWrite_(sheet, headers, row._row, [row]);
  return row;
}
function whPutJob_(c, job) { job.updatedAt = c.now; job.updatedBy = c.by; return whPut_(c.jobSheet, WH_JOB_HEADERS_, c.jobs, job); }
function whPutLog_(c, log) { log.updatedAt = c.now; log.updatedBy = c.by; return whPut_(c.logSheet, WH_LOG_HEADERS_, c.logs, log); }
function whJob_(c, id) { return c.jobs.filter(function(j) { return j.id === String(id || ""); })[0] || whFail_("ไม่พบงานนี้ / Job not found"); }
function whLog_(c, id) { return c.logs.filter(function(l) { return l.id === String(id || ""); })[0] || whFail_("ไม่พบบันทึกนี้ / Record not found"); }
function whLogsOf_(c, id) { return c.logs.filter(function(l) { return l.jobId === id && l.status !== "void"; }); }
function whSum_(logs, field) { return logs.reduce(function(a, l) { return a + (Number(l[field]) || 0); }, 0); }
function whOpen_(job) { if (job.status !== "open") whFail_("งานนี้ปิดแล้ว / This job is already closed"); return job; }

function whCleanJob_(p) {
  p = p || {};
  const type = String(p.type || "");
  if (WH_TYPES_.indexOf(type) < 0) whFail_("กรุณาเลือกประเภทงาน / Choose the type of work");
  const job = {
    type: type, priority: p.priority === "urgent" ? "urgent" : "normal", partNo: spareText_(p.partNo, 80), partName: spareText_(p.partName, 160),
    moNo: cleanMoNo_(p.moNo), customer: spareText_(p.customer, 120), docNo: spareText_(p.docNo, 80), lot: spareText_(p.lot, 80),
    qtyPlan: whInt_(p.qtyPlan, "จำนวนที่ต้องทำ / Planned quantity") || "", dueAt: p.dueAt ? whTime_(p.dueAt, "กำหนดเสร็จ / Due time") : "",
    assignees: whPeople_(p.assignees).join("\n"), note: spareText_(p.note, 300),
  };
  if (!job.partNo && !job.partName && !job.docNo && !job.note) whFail_("กรุณาใส่ Part No., เลขเอกสาร หรือหมายเหตุ / Enter a part no., document no. or note");
  return job;
}
function whNewJob_(c, input, requestId) {
  const day = "W" + c.now.slice(2, 10).replace(/-/g, "") + "-";
  const n = c.jobs.reduce(function(a, j) { return j.id.indexOf(day) === 0 ? Math.max(a, Number(j.id.slice(day.length)) || 0) : a; }, 0) + 1;
  const job = Object.assign(whCleanJob_(input), { id: day + (n < 1000 ? ("00" + n).slice(-3) : n), createdAt: c.now, createdBy: c.by, status: "open", requestId: requestId });
  return whPutJob_(c, job);
}
function whRequest_(p) { return spareText_(p.requestId, 60) || whFail_("requestId is missing"); }

function whSaveJob_(p, c) {
  const id = p.job && p.job.id;
  if (!id) {
    const requestId = whRequest_(p);
    if (!c.jobs.some(function(j) { return j.requestId === requestId; })) whNewJob_(c, p.job, requestId);
    return;
  }
  const job = whOpen_(whJob_(c, id)), clean = whCleanJob_(p.job);
  if (String(p.job.seenUpdatedAt || "") !== job.updatedAt) whFail_("มีคนแก้ไขงานนี้ก่อนหน้า กรุณาเปิดใหม่ / This job was just changed by someone else, open it again");
  if (clean.type !== job.type && whLogsOf_(c, job.id).length) whFail_("เริ่มงานแล้ว เปลี่ยนประเภทไม่ได้ / The type cannot change after work has started");
  whPutJob_(c, Object.assign(job, clean));
}

// Nobody is counted twice: a person's rounds must not overlap (a running round lasts until now).
function whFree_(c, people, start, end) {
  const minute = function(t) { return Math.floor(whMs_(t) / 60000); }; // typed times have no seconds
  const from = minute(start), to = minute(end);
  c.logs.forEach(function(l) {
    if (l.status === "void") return;
    const a = minute(l.startAt), b = l.status === "running" ? Infinity : minute(l.endAt);
    if (!(a < to || (from === to && a === to && b === Infinity)) || !(from < b)) return;
    const mine = whList_(l.people).map(whPersonKey_), busy = people.filter(function(x) { return mine.indexOf(whPersonKey_(x)) >= 0; });
    if (busy.length) whFail_("มีงานช่วงเวลานี้อยู่แล้ว / Already on another job at this time: " + busy.join(", ") + " · " + l.jobId);
  });
}
function whRound_(p, c, start) {
  const requestId = whRequest_(p);
  if (c.logs.some(function(l) { return l.requestId === requestId; })) return null; // the answer to the first try was lost
  const people = whPeople_(p.people);
  if (!people.length) whFail_("กรุณาเลือกผู้ปฏิบัติงาน / Choose who does the work");
  return Object.assign({ id: "L" + spareId_(), people: people.join("\n"), headcount: people.length, startAt: start, by: c.by, requestId: requestId }, whDay_(start));
}
// The job is made last, after everything else is known to be right.
function whAttach_(p, c, log) {
  const job = p.jobId ? whOpen_(whJob_(c, p.jobId)) : whNewJob_(c, p.job, log.requestId);
  log.jobId = job.id; log.type = job.type;
  return job;
}
function whStart_(p, c) {
  const log = whRound_(p, c, c.now);
  if (!log) return;
  whFree_(c, whList_(log.people), c.now, c.now);
  whAttach_(p, c, log);
  whPutLog_(c, Object.assign(log, { status: "running" }));
}
function whResult_(p, c, log, end) {
  if (whMs_(end) > whMs_(c.now) + 60000) whFail_("เวลาจบอยู่ในอนาคต / The end time is in the future");
  const span = Math.round((whMs_(end) - whMs_(log.startAt)) / 60000), rest = whInt_(p.breakMin, "เวลาพัก / Break");
  if (span < 0) whFail_("เวลาจบต้องหลังเวลาเริ่ม / The end must be after the start");
  if (span > WH_MAX_MINUTES_) whFail_("นานเกิน 16 ชั่วโมง กรุณาใส่เวลาจบจริง / Longer than 16 hours: enter the real end time");
  if (rest && rest >= span) whFail_("เวลาพักนานกว่าเวลาทำงาน / The break is longer than the work");
  return {
    endAt: end, breakMin: rest, minutes: Math.max(1, span - rest), status: "done", note: spareText_(p.note, 300),
    goodQty: whInt_(p.goodQty, "จำนวนดี / Good quantity"), ngQty: whInt_(p.ngQty, "จำนวนเสีย / NG quantity"),
    boxes: whInt_(p.boxes, "กล่อง / Boxes"), pallets: whInt_(p.pallets, "พาเลท / Pallets"),
  };
}
// Closing with another quantity than planned needs a reason; `extra` is the round not stored yet.
function whMayClose_(job, logs, note) {
  if (logs.some(function(l) { return l.status === "running"; })) whFail_("ยังมีคนทำงานนี้อยู่ / Someone is still working on this job");
  if (!logs.length) whFail_("ยังไม่มีบันทึกการทำงาน / No work has been recorded yet");
  const good = whSum_(logs, "goodQty"), plan = Number(job.qtyPlan) || 0;
  if (plan && good !== plan && !note) whFail_("ยอดไม่ตรงแผน กรุณาใส่เหตุผล / The quantity differs from the plan, enter the reason: " + good + " / " + plan);
}
function whSetDone_(c, job, note, at) {
  whPutJob_(c, Object.assign(job, { status: "done", finishedAt: at || c.now, finishedBy: c.by, finishNote: note, checkedAt: "", checkedBy: "", checkedQty: "" }));
}
function whFinish_(p, c) {
  const log = whLog_(c, p.logId);
  if (log.status !== "running") whFail_("บันทึกนี้จบไปแล้ว / This round is already finished");
  const job = whJob_(c, log.jobId), end = p.endAt ? whTime_(p.endAt, "เวลาจบ / End time") : c.now, result = whResult_(p, c, log, end);
  if (p.close) whMayClose_(job, whLogsOf_(c, job.id).map(function(l) { return l === log ? result : l; }), result.note);
  whPutLog_(c, Object.assign(log, result));
  if (p.close) whSetDone_(c, job, result.note, end);
}
function whPast_(p, c) {
  const start = whTime_(p.startAt, "เวลาเริ่ม / Start time"), end = whTime_(p.endAt, "เวลาจบ / End time"), log = whRound_(p, c, start);
  if (!log) return;
  Object.assign(log, whResult_(p, c, log, end));
  whFree_(c, whList_(log.people), start, end);
  if (p.close) whMayClose_(p.jobId ? whJob_(c, p.jobId) : { qtyPlan: whInt_(p.job && p.job.qtyPlan, "จำนวนที่ต้องทำ / Planned quantity") }, (p.jobId ? whLogsOf_(c, p.jobId) : []).concat([log]), log.note);
  const job = whAttach_(p, c, log);
  whPutLog_(c, log);
  if (p.close) whSetDone_(c, job, log.note, end);
}
function whVoid_(p, c) {
  const log = whLog_(c, p.logId), job = whJob_(c, log.jobId), reason = spareText_(p.reason, 200);
  if (log.status === "void") return;
  if (!reason) whFail_("กรุณาใส่เหตุผล / Enter the reason");
  if (job.status === "checked") whFail_("งานนี้ตรวจแล้ว แก้ไขไม่ได้ / This job has been checked and cannot change");
  whPutLog_(c, Object.assign(log, { status: "void", note: [log.note, "ยกเลิก / Void: " + reason].filter(String).join(" · ") }));
  if (job.status === "done") whPutJob_(c, Object.assign(job, { status: "open", finishedAt: "", finishedBy: "", finishNote: "" }));
}
function whClose_(p, c) {
  const job = whOpen_(whJob_(c, p.id)), note = spareText_(p.note, 300);
  whMayClose_(job, whLogsOf_(c, job.id), note);
  whSetDone_(c, job, note);
}
function whCheck_(p, c) {
  const job = whJob_(c, p.id), logs = whLogsOf_(c, job.id), note = spareText_(p.note, 300), me = whPersonKey_(c.by);
  if (job.status !== "done" || WH_CHECK_TYPES_.indexOf(job.type) < 0) whFail_("งานนี้ไม่ได้รอตรวจ / This job is not waiting for a check");
  if (logs.some(function(l) { return whList_(l.people).map(whPersonKey_).indexOf(me) >= 0; })) whFail_("ผู้ตรวจต้องไม่ใช่คนที่ทำงานนี้ / The checker must not be one of the people who did the work");
  if (!p.pass) {
    if (!note) whFail_("กรุณาใส่เหตุผล / Enter the reason");
    whPutJob_(c, Object.assign(job, { status: "open", finishedAt: "", finishedBy: "", finishNote: "", checkNote: note + " — " + c.by }));
    return;
  }
  if (String(p.qty == null ? "" : p.qty).trim() === "") whFail_("กรุณาใส่จำนวนที่นับได้ / Enter the counted quantity");
  const qty = whInt_(p.qty, "จำนวนที่นับได้ / Counted quantity"), good = whSum_(logs, "goodQty");
  if (qty !== good) whFail_("ยอดนับไม่ตรงกับที่บันทึก กรุณานับใหม่หรือส่งกลับแก้ไข / The count differs from the record: count again or send it back");
  whPutJob_(c, Object.assign(job, { status: "checked", checkedAt: c.now, checkedBy: c.by, checkedQty: qty, checkNote: note }));
}
function whCancel_(p, c) {
  const job = whOpen_(whJob_(c, p.id)), reason = spareText_(p.reason, 200);
  if (!reason) whFail_("กรุณาใส่เหตุผล / Enter the reason");
  if (whLogsOf_(c, job.id).length) whFail_("งานนี้มีบันทึกการทำงานแล้ว ให้ปิดงานแทน / Work is recorded on this job: close it instead");
  whPutJob_(c, Object.assign(job, { status: "cancelled", finishNote: reason }));
}

function whSnapshot_(c, params) {
  const ok = function(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d || "")); }, today = whDay_(c.now).workDate;
  const to = ok(params.to) ? params.to : today, from = ok(params.from) ? params.from : to;
  const inside = function(d) { return d >= from && d <= to; }, byJob = {};
  c.logs.forEach(function(l) { if (l.status !== "void") (byJob[l.jobId] = byJob[l.jobId] || []).push(l); });
  const live = {}, jobs = [];
  c.jobs.forEach(function(j) {
    const logs = byJob[j.id] || [], waits = j.status === "open" || (j.status === "done" && WH_CHECK_TYPES_.indexOf(j.type) >= 0);
    if (waits) live[j.id] = true;
    if (!waits && !logs.some(function(l) { return inside(l.workDate); }) && !(j.finishedAt && inside(whDay_(j.finishedAt).workDate))) return;
    const o = {};
    WH_JOB_HEADERS_.forEach(function(h) { if (h !== "requestId") o[h] = j[h] == null ? "" : j[h]; });
    o.qtyPlan = Number(j.qtyPlan) || 0; o.assignees = whList_(j.assignees); o.needCheck = WH_CHECK_TYPES_.indexOf(j.type) >= 0;
    o.good = whSum_(logs, "goodQty"); o.ng = whSum_(logs, "ngQty"); o.rounds = logs.length;
    o.running = logs.some(function(l) { return l.status === "running"; });
    jobs.push(o);
  });
  const logs = c.logs.filter(function(l) { return l.status !== "void" && (live[l.jobId] || l.status === "running" || inside(l.workDate)); }).map(function(l) {
    const o = {};
    WH_LOG_HEADERS_.forEach(function(h) { if (h !== "requestId") o[h] = l[h] == null ? "" : l[h]; });
    ["headcount", "breakMin", "minutes", "goodQty", "ngQty", "boxes", "pallets"].forEach(function(h) { o[h] = Number(l[h]) || 0; });
    o.people = whList_(l.people);
    return o;
  });
  return { ok: true, now: c.now, from: from, to: to, jobs: jobs, logs: logs };
}
function getWarehouseWork_(params) { return whSnapshot_(whContext_(), params || {}); }
function warehouseWorkAction_(action, payload) {
  payload = payload || {};
  const by = spareText_(payload.by, 120);
  if (!by) whFail_("กรุณาใส่รหัสพนักงาน / Enter your employee ID");
  return spareWithLock_(function() {
    const c = whContext_();
    c.by = by;
    WH_ACTIONS_[action](payload, c);
    const answer = whSnapshot_(c, payload);
    // Written out before the lock is given up, so the next person reads it.
    SpreadsheetApp.flush();
    return answer;
  });
}
