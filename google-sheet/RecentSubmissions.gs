// Latest time-sheet submissions, for the "output sent" popup on the app's main page. Reads only the last rows
// of the time-record tab and keeps the answer for 15 seconds, since every open app polls it.
function getRecentSubmissions_(params) {
  const cache = CacheService.getScriptCache(), key = "recent-submissions-v1";
  const hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  const result = { submissions: recentSubmissionsFrom_(timeSheetSheet_(SHIFT_BLOCK_SHEET), 400, 30), at: new Date().toISOString() };
  try { cache.put(key, JSON.stringify(result), 15); } catch (error) {}
  return result;
}

function recentSubmissionsFrom_(sheet, tailRows, limit) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  const width = Math.min(sheet.getLastColumn(), SHIFT_BLOCK_HEADERS.length);
  const headers = sheet.getRange(1, 1, 1, width).getDisplayValues()[0];
  const first = Math.max(2, sheet.getLastRow() - tailRows + 1);
  const values = sheet.getRange(first, 1, sheet.getLastRow() - first + 1, width).getDisplayValues();
  const byId = {}, order = [];
  values.forEach(function(row) {
    const e = {}; headers.forEach(function(h, i) { if (h) e[h] = row[i] || ""; });
    const id = String(e.submissionId || "").trim();
    if (!id) return;
    let s = byId[id];
    if (!s) {
      s = byId[id] = { id: id, machineId: e.machineId, machineName: e.machineName, date: e.productionDate, shift: e.shift, block: e.block, partNo: e.partNo, productName: e.productName, entryUser: e.entryUser, submittedAt: e.submittedAt, start: e.startTime, end: e.endTime, goodQty: 0, ngQty: 0, minutes: 0, codes: [] };
      order.push(id);
    }
    s.goodQty += Number(String(e.goodQty).replace(/,/g, "")) || 0;
    s.ngQty += Number(String(e.ngQty).replace(/,/g, "")) || 0;
    s.minutes += Number(String(e.minutes).replace(/,/g, "")) || 0;
    if (String(e.submittedAt) > String(s.submittedAt)) s.submittedAt = e.submittedAt;
    if (String(e.startTime) < String(s.start)) s.start = e.startTime;
    if (String(e.endTime) > String(s.end)) s.end = e.endTime;
    if (e.activityCode && s.codes.indexOf(e.activityCode) < 0) s.codes.push(e.activityCode);
  });
  return order.map(function(id) { return byId[id]; })
    .sort(function(a, b) { return String(b.submittedAt).localeCompare(String(a.submittedAt)); })
    .slice(0, limit);
}
