// Fast start: the last production logs and capacity list are kept on this device and shown at once, then replaced as
// soon as the server answers. The server is asked "has it changed?" (stamp), so an unchanged list is not sent again,
// and only one device at a time makes the server read every sheet (about 100 seconds).
// Used by the app bundle through window.__jrtlLogs(limit) (patched in index.html) and by a wrapper around fetch for
// productionCapacity and roleNotifications. Server side: getLogsSwr_ (LargeCache.gs), CapacityProxy.gs.
(() => {
  "use strict";
  if (window.__jrtlLogs) return;
  const API_PATH = "/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const API = "https://script.google.com" + API_PATH;
  const STORE = "jrtl-net-v1", KEEP_MS = 3 * 24 * 3600 * 1000, FULL = 100000, SMALL = 3000;
  const LOG_WRITES = /^(appendLog|upsertLog|updateTimeSheetSubmission|deleteTimeSheetReport)$/;
  const rawFetch = window.fetch.bind(window);
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));

  const savedUrl = (key) => new URL("./__saved/" + key, location.href).href;
  async function readSaved(key) {
    try {
      const hit = await (await caches.open(STORE)).match(savedUrl(key));
      const body = hit ? await hit.json() : null;
      return body && Date.now() - body.savedAt < KEEP_MS ? body : null;
    } catch { return null; }
  }
  async function writeSaved(key, body) {
    try { await (await caches.open(STORE)).put(savedUrl(key), new Response(JSON.stringify({ ...body, savedAt: Date.now() }))); } catch {}
  }

  // Records without repeated field names, as sent by the server (packRows_ in LargeCache.gs): quicker to send, save and read.
  function pack(list) {
    const shapes = [], known = new Map();
    const rows = list.map((record) => {
      const keys = Object.keys(record), name = keys.join("|");
      if (!known.has(name)) { known.set(name, shapes.length); shapes.push(keys); }
      return [known.get(name), ...keys.map((k) => record[k])];
    });
    return { shapes, rows };
  }
  const unpack = ({ shapes, rows }) => rows.map((row) => { const o = {}, keys = shapes[row[0]]; for (let i = 0; i < keys.length; i++) o[keys[i]] = row[i + 1]; return o; });

  // ---- small note while an older copy is on screen
  const outdated = new Set();
  let offline = false, noteTimer = 0;
  function note() {
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => {
      let el = document.getElementById("jrtl-updating");
      if (!outdated.size || !document.querySelector(".side-nav, .dashboard-layout")) { el?.remove(); return; }
      if (!el) {
        el = document.createElement("div"); el.id = "jrtl-updating"; el.setAttribute("role", "status");
        el.style.cssText = "position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:9000;max-width:92vw;padding:7px 14px;border-radius:999px;background:#17466f;color:#fff;font:600 12.5px/1.4 'Segoe UI',Arial,sans-serif;box-shadow:0 4px 14px rgba(15,45,75,.25);pointer-events:none";
        document.body.append(el);
      }
      const text = offline ? "ต่อเซิร์ฟเวอร์ไม่ได้ แสดงข้อมูลที่บันทึกไว้ / Server unreachable, showing saved data" : "กำลังอัปเดตข้อมูลล่าสุด… / Updating to latest data…";
      if (el.textContent !== text) el.textContent = text;
    }, outdated.size ? 1200 : 0);
  }

  // ---- logs
  let ownWriteAt = 0; // a log saved from this page: the next list must include it
  function logStore(limit) {
    const key = "logs-" + limit;
    let cur = null, syncing = null, following = null, handedOut = null;
    // Saved a little later, so drawing the page comes first.
    const adopt = (next, packed) => {
      cur = next;
      setTimeout(() => { if (cur.logs === next.logs) void writeSaved(key, { stamp: next.stamp, freshAt: next.freshAt, packed: packed || pack(next.logs) }); }, 1500);
    };
    async function ask(rebuild) {
      const startedAt = Date.now();
      const url = new URL(API);
      Object.entries({ action: "logs", swr: "1", pack: "1", limit, _: startedAt }).forEach(([k, v]) => url.searchParams.set(k, v));
      if (cur?.stamp) url.searchParams.set("stamp", cur.stamp);
      if (rebuild) url.searchParams.set("rebuild", "1");
      const res = await rawFetch(url.href, { cache: "no-store" });
      const text = await res.text();
      let body; try { body = JSON.parse(text); } catch { throw new Error("โหลดข้อมูลจาก Google Sheet ไม่สำเร็จ / Could not load the data (HTTP " + res.status + ")"); }
      if (!res.ok || body.ok === false) throw new Error(body.error || "โหลดข้อมูลจาก Google Sheet ไม่สำเร็จ / Could not load the data");
      if (body.pending) return false;
      const freshAt = body.stale ? cur?.freshAt || 0 : startedAt;
      if (body.notModified && cur) cur = { ...cur, freshAt };
      else if (body.packed) adopt({ stamp: body.stamp || "", freshAt, logs: unpack(body.packed) }, body.packed);
      else if (Array.isArray(body.logs)) adopt({ stamp: body.stamp || "", freshAt, logs: body.logs });
      else return false;
      cur.syncedAt = Date.now(); cur.stale = !!body.stale;
      return !body.stale;
    }
    const show = () => {
      offline = false;
      if (cur && !cur.stale) outdated.delete(key); else if (handedOut) outdated.add(key);
      note();
      if (cur && handedOut && cur.logs !== handedOut) {
        window.dispatchEvent(new CustomEvent("jrtl-logs-fresh", { detail: { limit } }));
        // Panels redraw when this number moves (part of their signature), after the page has taken in the new list.
        [1200, 5000].forEach((ms) => setTimeout(() => { window.__JRTL_LOGS_REV__ = (window.__JRTL_LOGS_REV__ || 0) + 1; }, ms));
      }
    };
    const sync = () => syncing || (syncing = ask(false).finally(() => { syncing = null; }));
    // The server's list is behind the sheets: ask for a new one until it is up to date (one reader at a time server-side).
    const follow = () => following || (following = (async () => {
      for (let i = 0; i < 14; i++) {
        let fresh = false;
        try { fresh = await ask(true); } catch {}
        show();
        if (fresh) return;
        await wait(12000);
      }
    })().finally(() => { following = null; }));
    async function get() {
      if (!cur) {
        const saved = await readSaved(key);
        if (saved?.packed && !cur) {
          cur = { stamp: saved.stamp, freshAt: saved.freshAt, logs: unpack(saved.packed), stale: true };
          handedOut = cur.logs; outdated.add(key); note();
          sync().then((fresh) => { show(); if (!fresh) void follow(); }, () => { offline = true; note(); });
          return cur.logs;
        }
      }
      const justRead = cur && !cur.stale && Date.now() - (cur.syncedAt || 0) < 5000 && cur.freshAt > ownWriteAt;
      const fresh = justRead || await sync();
      const mustWait = ownWriteAt && limit === SMALL && (cur?.freshAt || 0) <= ownWriteAt && Date.now() - ownWriteAt < 15 * 60000;
      if (!cur || mustWait) await follow(); // nothing to show yet, or the list lacks what was just saved here
      else if (!fresh) void follow();
      if (!cur) throw new Error("เซิร์ฟเวอร์กำลังอ่านข้อมูล โปรดลองใหม่ / The server is still reading the data, please try again");
      handedOut = cur.logs; show();
      return cur.logs;
    }
    return { get, peek: () => cur };
  }
  const full = logStore(FULL), small = logStore(SMALL), slices = new WeakMap();
  const slice = (logs, limit) => {
    if (logs.length <= limit) return logs;
    let byLimit = slices.get(logs); if (!byLimit) slices.set(logs, byLimit = new Map());
    if (!byLimit.has(limit)) byLimit.set(limit, logs.slice(0, limit));
    return byLimit.get(limit);
  };
  window.__jrtlLogs = async (limit = SMALL) => {
    const list = await pickLogs(limit);
    window.dispatchEvent(new CustomEvent("jrtl-logs-shown"));
    return list;
  };
  const pickLogs = async (limit) => {
    if (limit > SMALL) {
      // First open: the recent list draws the overview; the long history follows once it is on screen.
      if (!full.peek() && document.querySelector(".side-nav")) {
        const until = Date.now() + 4000;
        while (Date.now() < until && !(small.peek() && document.querySelector("#pd-overview"))) await wait(100);
        if (small.peek()) await wait(700);
      }
      return slice(await full.get(), limit);
    }
    const whole = full.peek(); // the full list was just read: no second download
    if (whole && !whole.stale && Date.now() - (whole.syncedAt || 0) < 90000 && whole.freshAt > ownWriteAt) return slice(whole.logs, limit);
    return slice(await small.get(), limit);
  };
  // Same list in, same filtered list out: the dashboard is not redrawn when nothing changed.
  const kept = new WeakMap();
  window.__jrtlKeep = (logs, test) => { if (!kept.has(logs)) kept.set(logs, logs.filter(test)); return kept.get(logs); };

  const texts = new WeakMap();
  window.__jrtlSig = (logs, make) => { if (!texts.has(logs)) texts.set(logs, make(logs)); return texts.get(logs); };

  // ---- production capacity
  let cap = null, capSync = null, capRebuild = null;
  const CAP_MS = 3 * 60 * 1000;
  async function askCapacity(rebuild) {
    const res = await rawFetch(`${API}?action=productionCapacity&swr=1${rebuild ? "&rebuild=1" : ""}&_=${Date.now()}`, { cache: "no-store" });
    const text = await res.text(), body = JSON.parse(text);
    if (!res.ok || body.ok !== true || !body.capacity?.machines?.length) throw new Error(body.error || "HTTP " + res.status);
    cap = { text, at: Date.now() };
    void writeSaved("capacity", { text });
    if (body.capacity.stale && !rebuild) capRebuild ||= askCapacity(true).catch(() => {}).finally(() => { capRebuild = null; });
  }
  async function capacity() {
    if (!cap) { const saved = await readSaved("capacity"); if (saved?.text && !cap) cap = { text: saved.text, at: saved.savedAt }; }
    if (!cap || Date.now() - cap.at > CAP_MS) {
      capSync ||= askCapacity(false).finally(() => { capSync = null; });
      if (cap) capSync.catch(() => {}); else await capSync;
    }
    return new Response(cap.text, { status: 200, headers: { "Content-Type": "application/json" } });
  }

  // ---- role notifications: the server never has any for admin, and twice a minute is enough for the others
  let lastRoleAsk = 0;
  const noNotifications = () => new Response('{"ok":true,"notifications":[]}', { status: 200, headers: { "Content-Type": "application/json" } });

  window.fetch = function (input, init) {
    let url; try { url = new URL(typeof input === "string" ? input : input?.url || String(input), location.href); } catch { return rawFetch(input, init); }
    if (url.hostname !== "script.google.com" || url.pathname !== API_PATH) return rawFetch(input, init);
    const method = String(init?.method || input?.method || "GET").toUpperCase();
    if (method === "POST") {
      let action = ""; try { action = JSON.parse(init?.body || "{}").action || ""; } catch {}
      const sent = rawFetch(input, init);
      if (LOG_WRITES.test(action)) { ownWriteAt = Date.now(); const done = () => { ownWriteAt = Date.now(); }; sent.then(done, done); }
      return sent;
    }
    const action = url.searchParams.get("action");
    if (action === "productionCapacity" && !url.searchParams.get("force")) return capacity();
    if (action === "roleNotifications") {
      if (url.searchParams.get("role") === "admin" || Date.now() - lastRoleAsk < 29000) return Promise.resolve(noNotifications());
      lastRoleAsk = Date.now();
    }
    return rawFetch(input, init);
  };
})();
