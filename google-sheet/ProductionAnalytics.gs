// Daily production totals for the analytics page (docs/production-analytics.html).
//
// GET ?action=productionDaily[&from=YYYY-MM-DD&to=YYYY-MM-DD][&refresh=1]
// Reads every production log once, removes duplicates the same way as the KPI sheets
// (dedupeKpiLogs), then adds them up per date × shift × machine × Part No. Reading all logs takes
// about a minute, so the summary is kept in the script cache for 30 minutes; the KPI refresh
// (every 10 minutes, refreshKpiSheets) rebuilds it from the logs it already read.
//
// Response: { ok, generatedAt, machines: [name], parts: [[partNo, productName]],
//   rows: [[date, shift ("d"|"n"), machineIndex, partIndex, good, ng, test, workMin, runMin, targetQty]],
//   people: [name], peopleRows: [[date, shift, machineIndex, partIndex, personIndex, output, runMin, targetQty]] }
// peopleRows come from the time sheet (who sent each slot): output = good + NG of that person's rows, target =
// their production (A) minutes × the target rate of the matching log row (its targetQty ÷ its run minutes).

const PRODUCTION_DAILY_CACHE_KEY_ = "productionDaily:v6-people";
const PRODUCTION_DAILY_CACHE_SECONDS_ = 30 * 60;
const PRODUCTION_DAILY_CHUNK_ = 90000;

function getProductionDaily_(params) {
  const p = params || {};
  let summary = p.refresh === "1" ? null : readProductionDailyCache_();
  if (!summary) {
    summary = buildProductionDaily_(getLogsCached_(100000, false));
    writeProductionDailyCache_(summary);
  }
  const from = /^\d{4}-\d{2}-\d{2}$/.test(p.from || "") ? p.from : "";
  const to = /^\d{4}-\d{2}-\d{2}$/.test(p.to || "") ? p.to : "";
  if (!from && !to) return summary;
  return Object.assign({}, summary, {
    rows: summary.rows.filter(function (r) { return (!from || r[0] >= from) && (!to || r[0] <= to); }),
  });
}

function buildProductionDaily_(rawLogs) {
  const today = Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd");
  const logs = dedupeKpiLogs(rawLogs, {});
  const machines = [], machineIndex = {};
  const parts = [], partIndex = {};
  const map = {};
  logs.forEach(function (log) {
    const date = String(log.date || "");
    // Seed rows with a date after today are entry mistakes (wrong year); leave them out.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) return;
    const shift = log.shift === "夜" ? "n" : "d";
    if (machineIndex[log.machineName] == null) { machineIndex[log.machineName] = machines.length; machines.push(log.machineName); }
    if (partIndex[log.partNo] == null) { partIndex[log.partNo] = parts.length; parts.push([log.partNo, log.productName]); }
    const key = [date, shift, machineIndex[log.machineName], partIndex[log.partNo]].join("|");
    if (!map[key]) map[key] = [date, shift, machineIndex[log.machineName], partIndex[log.partNo], 0, 0, 0, 0, 0, 0];
    const row = map[key];
    row[4] += Number(log.goodQty) || 0;
    row[5] += Number(log.ngQty) || 0;
    row[6] += Number(log.testQty) || 0;
    // planned time (work − planned stop, capped per shift); run time above it counts in full: PPT = max(plan, run)
    row[7] += Number(log.pptMinutes != null ? log.pptMinutes : (log.plannedMinutes != null ? log.plannedMinutes : log.workMinutes)) || 0;
    row[8] += Number(log.normalMinutes) || 0;
    row[9] += Math.round(Number(log.targetQty) || 0);
  });
  const rows = Object.keys(map).map(function (k) { return map[k]; });
  rows.sort(function (a, b) { return a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]) || a[2] - b[2] || a[3] - b[3]; });
  const summary = { generatedAt: new Date().toISOString(), machines: machines, parts: parts, rows: rows, people: [], peopleRows: [] };
  try {
    const sheet = timeSheetSheet_(SHIFT_BLOCK_SHEET);
    if (sheet && sheet.getLastRow() > 1) {
      const width = Math.min(sheet.getLastColumn(), SHIFT_BLOCK_HEADERS.length);
      const values = sheet.getRange(1, 1, sheet.getLastRow(), width).getValues();
      Object.assign(summary, productionPeople_(summary, values[0].map(String), values.slice(1), today));
    }
  } catch (error) {
    console.error("productionDaily people failed: " + error);
  }
  return summary;
}

function productionLooseKey_(value) {
  return String(value == null ? "" : value).toUpperCase().replace(/[^0-9A-Z\u0E00-\u0E7F]/g, "");
}

function productionPeople_(summary, headers, values, today) {
  const col = {}; headers.forEach(function (h, i) { col[h] = i; });
  const need = ["productionDate", "shift", "machineName", "partNo", "activityCode", "minutes", "goodQty", "ngQty", "entryUser"];
  if (need.some(function (h) { return col[h] == null; })) return { people: [], peopleRows: [] };
  // Target rate of each log row, found by date + shift + machine + part (loose spelling); else date + shift + part when only one machine made it.
  const byFull = {}, byPart = {};
  summary.rows.forEach(function (r) {
    if (!(r[8] > 0) || !(r[9] > 0)) return;
    const part = productionLooseKey_(summary.parts[r[3]][0]);
    byFull[[r[0], r[1], productionLooseKey_(summary.machines[r[2]]), part].join("|")] = r;
    const k = [r[0], r[1], part].join("|");
    byPart[k] = byPart[k] === undefined ? r : null;
  });
  const people = [], personIndex = {}, map = {};
  values.forEach(function (v) {
    const date = formatRecordDate(v[col.productionDate]);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) return;
    const person = String(v[col.entryUser] || "").trim();
    if (!person) return;
    const shift = toOriginalShift(v[col.shift]) === "夜" ? "n" : "d";
    const part = productionLooseKey_(v[col.partNo]);
    const log = byFull[[date, shift, productionLooseKey_(v[col.machineName]), part].join("|")] || byPart[[date, shift, part].join("|")];
    if (!log) return;
    const code = String(v[col.activityCode] || "").trim().toUpperCase();
    const out = (Number(v[col.goodQty]) || 0) + (Number(v[col.ngQty]) || 0);
    const run = code === "A" ? Number(v[col.minutes]) || 0 : 0;
    if (!out && !run) return;
    if (personIndex[person] == null) { personIndex[person] = people.length; people.push(person); }
    const machine = log[2];
    const key = [date, shift, machine, log[3], personIndex[person]].join("|");
    if (!map[key]) map[key] = [date, shift, machine, log[3], personIndex[person], 0, 0, 0];
    map[key][5] += out;
    map[key][6] += run;
    map[key][7] += run * log[9] / log[8];
  });
  const peopleRows = Object.keys(map).map(function (k) { const r = map[k]; r[7] = Math.round(r[7]); return r; });
  peopleRows.sort(function (a, b) { return a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]) || a[2] - b[2] || a[4] - b[4]; });
  return { people: people, peopleRows: peopleRows };
}

function readProductionDailyCache_() {
  try {
    const cache = CacheService.getScriptCache();
    const count = Number(cache.get(PRODUCTION_DAILY_CACHE_KEY_ + ":n"));
    if (!(count > 0)) return null;
    const keys = [];
    for (let i = 0; i < count; i++) keys.push(PRODUCTION_DAILY_CACHE_KEY_ + ":" + i);
    const got = cache.getAll(keys);
    let text = "";
    for (let i = 0; i < count; i++) {
      if (got[keys[i]] == null) return null;
      text += got[keys[i]];
    }
    const blob = Utilities.newBlob(Utilities.base64Decode(text), "application/x-gzip");
    return JSON.parse(Utilities.ungzip(blob).getDataAsString());
  } catch (error) {
    console.error("productionDaily cache read failed: " + error);
    return null;
  }
}

function writeProductionDailyCache_(summary) {
  try {
    const gz = Utilities.gzip(Utilities.newBlob(JSON.stringify(summary), "application/json"));
    const text = Utilities.base64Encode(gz.getBytes());
    const values = {};
    let count = 0;
    for (let i = 0; i < text.length; i += PRODUCTION_DAILY_CHUNK_) values[PRODUCTION_DAILY_CACHE_KEY_ + ":" + count++] = text.slice(i, i + PRODUCTION_DAILY_CHUNK_);
    if (count > 50) return; // too large for the cache; the next request rebuilds it
    values[PRODUCTION_DAILY_CACHE_KEY_ + ":n"] = String(count);
    CacheService.getScriptCache().putAll(values, PRODUCTION_DAILY_CACHE_SECONDS_);
  } catch (error) {
    console.error("productionDaily cache write failed: " + error);
  }
}
