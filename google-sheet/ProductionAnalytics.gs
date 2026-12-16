// Daily production totals for the analytics page (docs/production-analytics.html).
//
// GET ?action=productionDaily[&from=YYYY-MM-DD&to=YYYY-MM-DD][&refresh=1]
// Reads every production log once, removes duplicates the same way as the KPI sheets
// (dedupeKpiLogs), then adds them up per date × shift × machine × Part No. Reading all logs takes
// about a minute, so the summary is kept in the script cache for 30 minutes; the KPI refresh
// (every 10 minutes, refreshKpiSheets) rebuilds it from the logs it already read.
//
// Response: { ok, generatedAt, machines: [name], parts: [[partNo, productName]],
//   rows: [[date, shift ("d"|"n"), machineIndex, partIndex, good, ng, test, workMin, runMin, targetQty]] }

const PRODUCTION_DAILY_CACHE_KEY_ = "productionDaily:v5-plan630";
const PRODUCTION_DAILY_CACHE_SECONDS_ = 30 * 60;
const PRODUCTION_DAILY_CHUNK_ = 90000;

function getProductionDaily_(params) {
  const p = params || {};
  let summary = p.refresh === "1" ? null : readProductionDailyCache_();
  if (!summary) {
    summary = buildProductionDaily_(getLogs(100000));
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
  return { generatedAt: new Date().toISOString(), machines: machines, parts: parts, rows: rows };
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
