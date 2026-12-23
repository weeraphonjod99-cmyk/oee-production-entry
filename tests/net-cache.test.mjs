import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// Loads docs/net-cache.js with a fake server and a fake Cache storage. Long waits pass at once.
function page(server, saved = {}, now = Date.now) {
  const calls = [], events = [];
  const window = { fetch: async (url, init) => {
    const u = new URL(String(url)), p = Object.fromEntries(u.searchParams);
    calls.push(init?.method === "POST" ? "POST" : [p.action, p.limit, p.rebuild ? "rebuild" : "", p.stamp || ""].join(":"));
    return new Response(JSON.stringify(init?.method === "POST" ? { ok: true } : server(p)));
  }, dispatchEvent: (e) => events.push(e.type), addEventListener() {} };
  const context = vm.createContext({ Date: Object.assign(function () {}, { now }), window, URL, Response, console, location: { href: "https://x.test/app/" },
    CustomEvent: class { constructor(type) { this.type = type; } },
    document: { getElementById: () => null, querySelector: () => null },
    setTimeout: (f, ms) => setTimeout(f, ms > 100 ? 1 : ms), clearTimeout,
    caches: { open: async () => ({ match: async (k) => (saved[k] ? new Response(saved[k]) : undefined), put: async (k, r) => { saved[k] = await r.text(); } }) } });
  vm.runInContext(readFileSync("docs/net-cache.js", "utf8"), context);
  return { window, calls, events, saved };
}
const settle = () => new Promise((r) => setTimeout(r, 60));
const ids = (list) => list.map((l) => l.id).join(",");

test("a reopened page shows the saved list at once, then the newer one", async () => {
  let rows = [{ id: "1" }], stamp = "a";
  const server = (p) => (p.stamp === stamp ? { ok: true, stamp, notModified: true, stale: false } : { ok: true, stamp, stale: false, logs: rows });
  const first = page(server);
  assert.equal(ids(await first.window.__jrtlLogs(3000)), "1"); await settle();
  rows = [{ id: "2" }, { id: "1" }]; stamp = "b";
  const again = page(server, first.saved);
  assert.equal(ids(await again.window.__jrtlLogs(3000)), "1");
  await settle();
  assert.ok(again.events.includes("jrtl-logs-fresh"));
  assert.equal(ids(await again.window.__jrtlLogs(3000)), "2,1");
});

test("an unchanged list keeps its identity and is not sent again", async () => {
  const p = page((q) => (q.stamp === "a" ? { ok: true, stamp: "a", notModified: true, stale: false } : { ok: true, stamp: "a", stale: false, logs: [{ id: "1" }] }));
  assert.equal(await p.window.__jrtlLogs(3000), await p.window.__jrtlLogs(3000));
});

for (const [name, now] of [["", Date.now], [" (same millisecond)", () => 1700000000000]]) test("after a save on this page an older list is never handed out" + name, async () => {
  let written = false, rebuilt = false;
  const p = page((q) => {
    if (written && q.rebuild) rebuilt = true;
    const stamp = rebuilt ? "b" : "a", stale = written && !rebuilt;
    return q.stamp === stamp ? { ok: true, stamp, notModified: true, stale } : { ok: true, stamp, stale, logs: rebuilt ? [{ id: "new" }, { id: "1" }] : [{ id: "1" }] };
  }, {}, now);
  await p.window.__jrtlLogs(3000);
  written = true;
  await p.window.fetch("https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec", { method: "POST", body: JSON.stringify({ action: "appendLog" }) });
  assert.equal(ids(await p.window.__jrtlLogs(600)), "new,1");
});

test("a server without the new answer format still works", async () => {
  const p = page(() => ({ ok: true, logs: [{ id: "1" }] }));
  assert.equal(ids(await p.window.__jrtlLogs(3000)), "1");
});
