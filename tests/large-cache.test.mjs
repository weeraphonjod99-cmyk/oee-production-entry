import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import vm from "node:vm";

// Loads LargeCache.gs with an in-memory CacheService and ScriptProperties.
function backend() {
  const store = {}, props = {};
  let reads = 0;
  const context = vm.createContext({
    console,
    CacheService: { getScriptCache: () => ({
      get: (k) => store[k] ?? null,
      put: (k, v) => { if (String(v).length > 100000) throw new Error("too big"); store[k] = v; },
      getAll: (keys) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]])),
      putAll: (v) => { for (const k in v) if (String(v[k]).length > 100000) throw new Error("too big"); Object.assign(store, v); },
    }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    Utilities: {
      newBlob: (data) => ({ data }),
      gzip: (blob) => ({ getBytes: () => gzipSync(Buffer.from(blob.data)) }),
      ungzip: (blob) => ({ getDataAsString: () => gunzipSync(Buffer.from(blob.data)).toString() }),
      base64Encode: (b) => Buffer.from(b).toString("base64"),
      base64Decode: (s) => Buffer.from(s, "base64"),
    },
  });
  vm.runInContext(readFileSync("google-sheet/LargeCache.gs", "utf8"), context);
  let logs = [];
  context.getLogs = () => { reads++; return logs; };
  return { context, store, setLogs: (l) => { logs = l; }, reads: () => reads };
}

test("stores values far over 100 KB in chunks and reads them back", () => {
  const { context, store } = backend();
  // Random-ish data so gzip cannot shrink it below one chunk.
  const big = Array.from({ length: 30000 }, (_, i) => ({ id: i, v: Math.random().toString(36) }));
  assert.equal(context.cachePutLarge_("k", big, 60), true);
  assert.ok(JSON.parse(store.k).n > 1, "split into several parts");
  assert.equal(JSON.stringify(context.cacheGetLarge_("k")), JSON.stringify(big));
});

test("a missing part makes the read miss instead of returning broken data", () => {
  const { context, store } = backend();
  const big = Array.from({ length: 30000 }, (_, i) => ({ id: i, v: Math.random().toString(36) }));
  context.cachePutLarge_("k", big, 60);
  delete store["k#1"];
  assert.equal(context.cacheGetLarge_("k"), null);
});

test("logs are cached, sliced by limit, and a log write moves to a new key", () => {
  const b = backend();
  b.setLogs([{ id: "1" }, { id: "2" }, { id: "3" }]);
  assert.deepEqual(b.context.getLogsCached_(2, false).map((l) => l.id).join(","), "1,2");
  assert.deepEqual(b.context.getLogsCached_(10, false).map((l) => l.id).join(","), "1,2,3");
  assert.equal(b.reads(), 1, "second call served from cache");
  b.setLogs([{ id: "0" }, { id: "1" }, { id: "2" }, { id: "3" }]);
  b.context.bumpLogsCacheVersion_();
  // Date.now() may repeat within one millisecond; make sure the version really changed for the test.
  vm.runInContext("PropertiesService.getScriptProperties().setProperty(LOGS_CACHE_VERSION_PROP_, 'after-write')", b.context);
  assert.deepEqual(b.context.getLogsCached_(10, false).map((l) => l.id).join(","), "0,1,2,3");
  assert.equal(b.reads(), 2);
  b.context.getLogsCached_(10, true);
  assert.equal(b.reads(), 3, "force=1 skips the cache");
});
