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

// GET ?action=logs: the full merged list is cached for 5 minutes (edits made directly in the sheet show within that time).
function getLogsCached_(limit, force) {
  const key = "logs_all_v" + logsCacheVersion_();
  let all = force ? null : cacheGetLarge_(key);
  if (!all) {
    all = getLogs(1000000);
    cachePutLarge_(key, all, 300);
  }
  return all.slice(0, limit);
}
