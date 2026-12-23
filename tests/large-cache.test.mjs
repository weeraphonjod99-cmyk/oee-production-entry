import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import vm from "node:vm";
import { createHash, randomUUID } from "node:crypto";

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
      remove: (k) => { delete store[k]; },
      removeAll: (keys) => keys.forEach((k) => { delete store[k]; }),
      putAll: (v) => { for (const k in v) if (String(v[k]).length > 100000) throw new Error("too big"); Object.assign(store, v); },
    }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    Utilities: {
      DigestAlgorithm: { MD5: "md5" }, Charset: { UTF_8: "utf8" },
      computeDigest: (_a, text) => createHash("md5").update(text).digest(),
      base64EncodeWebSafe: (b) => Buffer.from(b).toString("base64url"),
      getUuid: () => randomUUID(),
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
  return { context, store, props, setLogs: (l) => { logs = l; }, reads: () => reads };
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

test("swr answers with the last list at once, marks it stale after a write, and one rebuild refreshes it", () => {
  const b = backend(), get = (p) => JSON.parse(JSON.stringify(b.context.getLogsSwr_(p)));
  b.setLogs([{ id: "1" }, { id: "2" }]);
  const first = get({ limit: "10" });
  assert.equal(first.logs.length, 2); assert.equal(first.stale, false); assert.equal(b.reads(), 1);
  assert.equal(get({ limit: "10", stamp: first.stamp }).notModified, true);
  assert.equal(get({ limit: "1" }).logs.length, 1);

  b.setLogs([{ id: "0" }, { id: "1" }, { id: "2" }]);
  b.props.LOGS_CACHE_VERSION = "w1";
  const old = get({ limit: "10" });
  assert.equal(old.stale, true); assert.equal(old.logs.length, 2); assert.equal(b.reads(), 1, "no read of the sheets");

  b.store["logs_building_vw1"] = "1";
  assert.equal(get({ limit: "10", rebuild: "1" }).stale, true);
  assert.equal(b.reads(), 1, "another request is already reading");
  delete b.store["logs_building_vw1"];

  const next = get({ limit: "10", rebuild: "1", stamp: first.stamp });
  assert.equal(next.stale, false); assert.equal(next.logs.length, 3); assert.equal(b.reads(), 2);
  assert.equal(b.store["logs_building_vw1"], undefined);
  get({ limit: "10", rebuild: "1" });
  assert.equal(b.reads(), 2, "fresh list is not read again");
});

test("a write during the read leaves the list stale; a dropped chunk is read again", () => {
  const b = backend();
  b.context.getLogs = () => { b.props.LOGS_CACHE_VERSION = "during"; return [{ id: "1" }]; };
  assert.equal(b.context.getLogsSwr_({ limit: "5" }).stale, true);
  for (const k of Object.keys(b.store)) if (k.includes("#")) delete b.store[k];
  assert.equal(b.context.getLogsSwr_({ limit: "5" }).pending, true);
  assert.equal(b.context.getLogsSwr_({ limit: "5" }).logs.length, 1);
});

test("old lists are removed from the cache", () => {
  const b = backend();
  for (let i = 0; i < 5; i++) { b.setLogs([{ id: String(i) }]); b.props.LOGS_CACHE_VERSION = "v" + i; b.context.getLogsSwr_({ rebuild: "1" }); }
  const lists = Object.keys(b.store).filter((k) => /^logs_latest_v1_(?!meta)[^#]+$/.test(k));
  assert.equal(lists.length, 2);
});

test("cachedRead_ reads once per data version", () => {
  const b = backend(); let n = 0; const read = () => ++n;
  assert.equal(b.context.cachedRead_("x", 60, read), 1);
  assert.equal(b.context.cachedRead_("x", 60, read), 1);
  b.context.bumpDataCacheVersion_();
  assert.equal(b.context.cachedRead_("x", 60, read), 2);
});

test("pack=1 sends every field of every record; docs/net-cache.js unpacks it to the same records", () => {
  const list = [{ id: "1", a: 1, b: "" }, { id: "legacy-1", note: "x|y", z: 0 }, { id: "2", a: null, b: "ก" }];
  const b = backend(); b.setLogs(list);
  const packed = JSON.parse(JSON.stringify(b.context.getLogsSwr_({ limit: "10", pack: "1" }))).packed;
  assert.equal(packed.shapes.length, 2);
  const source = readFileSync("docs/net-cache.js", "utf8").match(/const unpack = (.*);\n/)[1];
  assert.deepEqual(JSON.parse(JSON.stringify(vm.runInNewContext("(" + source + ")")(packed))), list);
});
