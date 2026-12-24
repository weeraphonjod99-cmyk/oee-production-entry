// Chunked, gzip-compressed CacheService storage for responses over the 100 KB per-value limit.
// The JSON is gzipped, base64-encoded and split into ~90 KB parts plus a small manifest key.
const LARGE_CACHE_CHUNK_ = 90000;
const LOGS_CACHE_VERSION_PROP_ = "LOGS_CACHE_VERSION";

function cachePutLarge_(key, value, ttlSeconds) {
  try {
    const gz = Utilities.gzip(Utilities.newBlob(JSON.stringify(value), "application/json"));
    const text = Utilities.base64Encode(gz.getBytes());
    const parts = {};
    let n = 0;
    for (let i = 0; i < text.length; i += LARGE_CACHE_CHUNK_) parts[key + "#" + (n++)] = text.slice(i, i + LARGE_CACHE_CHUNK_);
    if (n > 200) return false;
    const cache = CacheService.getScriptCache();
    cache.putAll(parts, ttlSeconds);
    cache.put(key, JSON.stringify({ n: n, len: text.length }), ttlSeconds);
    return true;
  } catch (error) {
    console.warn("cachePutLarge_ failed for " + key + ": " + error);
    return false;
  }
}

function cacheGetLarge_(key) {
  try {
    const cache = CacheService.getScriptCache();
    const manifest = JSON.parse(cache.get(key) || "null");
    if (!manifest || !(manifest.n > 0)) return null;
    const names = [];
    for (let i = 0; i < manifest.n; i++) names.push(key + "#" + i);
    const got = cache.getAll(names);
    let text = "";
    for (let i = 0; i < names.length; i++) {
      if (typeof got[names[i]] !== "string") return null;
      text += got[names[i]];
    }
    if (text.length !== manifest.len) return null;
    const blob = Utilities.newBlob(Utilities.base64Decode(text), "application/x-gzip");
    return JSON.parse(Utilities.ungzip(blob).getDataAsString());
  } catch (error) {
    console.warn("cacheGetLarge_ failed for " + key + ": " + error);
    return null;
  }
}

function cacheRemoveLarge_(key) {
  const cache = CacheService.getScriptCache();
  try {
    const manifest = JSON.parse(cache.get(key) || "null"), names = [key];
    for (let i = 0; manifest && i < manifest.n; i++) names.push(key + "#" + i);
    cache.removeAll(names);
  } catch (error) {
    console.warn("cacheRemoveLarge_ failed for " + key + ": " + error);
  }
}

// Logs cache: the key carries a version that every log-changing POST bumps, so a write is never hidden
// by a cached list, and a slow GET that started before the write stores under a key no one reads.
function logsCacheVersion_() {
  return String(PropertiesService.getScriptProperties().getProperty(LOGS_CACHE_VERSION_PROP_) || "0");
}

function bumpLogsCacheVersion_() {
  try {
    PropertiesService.getScriptProperties().setProperty(LOGS_CACHE_VERSION_PROP_, String(Date.now()));
  } catch (error) {
    console.warn("bumpLogsCacheVersion_ failed: " + error);
  }
}

const LOG_CHANGING_ACTIONS_ = { appendLog: true, upsertLog: true, updateTimeSheetSubmission: true, deleteTimeSheetReport: true };

// GET ?action=logs. Reading every log takes about 100 seconds, so the merged list is kept for 6 hours together with
// the version and time it was read at. It is "fresh" while no log was written since and it is younger than 10 minutes
// (edits made directly in the sheet show within that time).
const LOGS_LATEST_KEY_ = "logs_latest_v1";
const LOGS_LATEST_META_KEY_ = "logs_latest_v1_meta";
const LOGS_BUILDING_KEY_ = "logs_building_v";
const LOGS_FRESH_MS_ = 10 * 60 * 1000;
const LOGS_KEEP_SECONDS_ = 6 * 60 * 60;

function readLogsMeta_() {
  try { return JSON.parse(CacheService.getScriptCache().get(LOGS_LATEST_META_KEY_) || "null"); } catch (error) { return null; }
}

function logsMetaFresh_(meta, version) {
  return !!meta && meta.v === version && Date.now() - meta.at < LOGS_FRESH_MS_;
}

// Stores a full list read from the sheets. version and startedAt are taken BEFORE the read began: a write during the
// read leaves the stored version behind the current one, so the list counts as stale.
function storeLogsLatest_(all, version, startedAt) {
  const current = readLogsMeta_();
  if (current && current.at > startedAt) return null; // a newer read finished first
  // The stamp names the list's own cache entry, so the meta never points at chunks of another list.
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(all), Utilities.Charset.UTF_8);
  const stamp = Utilities.base64EncodeWebSafe(digest);
  if (!cachePutLarge_(LOGS_LATEST_KEY_ + "_" + stamp, all, LOGS_KEEP_SECONDS_)) return null;
  // The list before this one stays for requests that are reading it now; the one before that is dropped.
  const same = current && current.stamp === stamp;
  const meta = { v: version, at: startedAt, stamp: stamp, prev: current ? (same ? current.prev : current.stamp) : "" };
  CacheService.getScriptCache().put(LOGS_LATEST_META_KEY_, JSON.stringify(meta), LOGS_KEEP_SECONDS_);
  if (current && !same && current.prev && current.prev !== stamp) cacheRemoveLarge_(LOGS_LATEST_KEY_ + "_" + current.prev);
  return meta;
}

function buildLogsLatest_() {
  const version = logsCacheVersion_(), startedAt = Date.now();
  const cache = CacheService.getScriptCache();
  cache.put(LOGS_BUILDING_KEY_ + version, "1", 240);
  try {
    const all = getLogs(1000000);
    return { all: all, meta: storeLogsLatest_(all, version, startedAt) };
  } finally {
    cache.remove(LOGS_BUILDING_KEY_ + version);
  }
}

// Always up to date: used by callers that cannot show an older list.
function getLogsCached_(limit, force) {
  const meta = force ? null : readLogsMeta_();
  const all = logsMetaFresh_(meta, logsCacheVersion_()) ? cacheGetLarge_(LOGS_LATEST_KEY_ + "_" + meta.stamp) : null;
  return (all || buildLogsLatest_().all).slice(0, limit);
}

// GET ?action=logs&swr=1 (docs/net-cache.js): answers at once with the last list and says whether it is stale.
//   stamp=<stamp the caller holds>  the same list is not sent again (notModified)
//   pack=1                          the records come as { packed } (packRows_) instead of { logs }
//   rebuild=1                       reads the sheets when the list is stale, unless another request is already doing it
// Answers { ok, stamp, at, stale, logs } | { ok, notModified, stamp, at, stale } | { ok, pending }.
function getLogsSwr_(params) {
  const limit = Number(params.limit || 500), rebuild = String(params.rebuild || "") === "1";
  const version = logsCacheVersion_();
  let meta = readLogsMeta_(), all = null;
  if (!meta || (rebuild && !logsMetaFresh_(meta, version))) {
    if (!CacheService.getScriptCache().get(LOGS_BUILDING_KEY_ + version)) {
      const built = buildLogsLatest_();
      meta = built.meta || readLogsMeta_();
      if (built.meta) all = built.all;
      else if (!meta) return { ok: true, stamp: "", at: Date.now(), stale: false, logs: built.all.slice(0, limit) };
    }
  }
  if (!meta) return { ok: true, pending: true };
  const head = { ok: true, stamp: meta.stamp, at: meta.at, stale: !logsMetaFresh_(meta, logsCacheVersion_()) };
  if (params.stamp && params.stamp === meta.stamp) return Object.assign(head, { notModified: true });
  all = all || cacheGetLarge_(LOGS_LATEST_KEY_ + "_" + meta.stamp);
  if (!all) {
    // Part of the list was dropped from the cache: the next request reads the sheets again.
    const latest = readLogsMeta_();
    if (latest && latest.stamp === meta.stamp) CacheService.getScriptCache().remove(LOGS_LATEST_META_KEY_);
    return { ok: true, pending: true };
  }
  const list = all.slice(0, limit);
  return Object.assign(head, String(params.pack || "") === "1" ? { packed: packRows_(list) } : { logs: list });
}

// The same records without repeating the field names in every one (about a third of the size, nothing left out):
// { shapes: [[field, …]], rows: [[shape number, value, …]] }. Unpacked in docs/net-cache.js.
function packRows_(list) {
  const shapes = [], known = {};
  const rows = list.map(function(record) {
    const keys = Object.keys(record), name = keys.join("|");
    if (known[name] == null) { known[name] = shapes.length; shapes.push(keys); }
    const row = [known[name]];
    keys.forEach(function(key) { row.push(record[key] === undefined ? null : record[key]); });
    return row;
  });
  return { shapes: shapes, rows: rows };
}

// Short cache for small GET answers read from whole sheets. Every POST that saves data moves to a new version, so a
// save is never hidden; edits made directly in the sheet show within ttlSeconds.
const DATA_CACHE_VERSION_PROP_ = "DATA_CACHE_VERSION";
const NOT_DATA_ACTIONS_ = {
  onlineUserHeartbeat: true, getProductDefaults: true, listUsers: true, signIn: true, createUser: true, updateUser: true,
  changePassword: true, deleteUser: true, upsertEmployeeMachineStatus: true, clearEmployeeMachineStatus: true,
  createRoleNotification: true, syncDieMaintenance: true, backupDieMaintenance: true, customerComplaints: true,
  setEmployeeHidden: true, createPartTags: true, updatePartTag: true, savePartTagTemplate: true, importPartTagTemplates: true,
};

function bumpDataCacheVersion_() {
  try {
    PropertiesService.getScriptProperties().setProperty(DATA_CACHE_VERSION_PROP_, Utilities.getUuid());
  } catch (error) {
    console.warn("bumpDataCacheVersion_ failed: " + error);
  }
}

function cachedRead_(name, ttlSeconds, read) {
  const version = PropertiesService.getScriptProperties().getProperty(DATA_CACHE_VERSION_PROP_) || "0";
  const key = "data_" + name + "_" + version;
  const hit = cacheGetLarge_(key);
  if (hit) return hit.value;
  const value = read();
  cachePutLarge_(key, { value: value }, ttlSeconds);
  return value;
}
