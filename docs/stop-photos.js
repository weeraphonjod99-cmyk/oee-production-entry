// Photos for the stop codes D, E and G of the 2-hour time sheet (machine-shift-entry.js).
// A picture is made smaller on the device and kept there (IndexedDB) until Google has it: the time record is sent
// first, then its photos follow in the background, and are sent again when the signal returns or the page reopens.
// Server side: google-sheet/StopPhotos.gs.
(() => {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const CODES = ["D", "E", "G"], MAX = 6, KEEP_DRAFT_MS = 4 * 24 * 3600 * 1000;
  const items = new Map();    // key → { key, data, at, job }   job = details to send with it, null while in a draft
  const uploaded = new Map(); // photoId → picture just sent, shown while Drive prepares its thumbnail
  let saved = [], savedFor = "", preparing = 0, sending = false, lastError = "", timer = 0, notify = () => {};

  // ---- kept on this device
  const dbReady = new Promise((done) => {
    try {
      const open = indexedDB.open("jrtl-stop-photos", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("photos", { keyPath: "key" });
      open.onsuccess = () => done(open.result); open.onerror = () => done(null); open.onblocked = () => done(null);
    } catch { done(null); }
  });
  const store = async (mode, run) => {
    const db = await dbReady; if (!db) return null;
    return new Promise((done) => {
      try { const tx = db.transaction("photos", mode), req = run(tx.objectStore("photos")); tx.oncomplete = () => done(req?.result ?? null); tx.onerror = tx.onabort = () => done(null); } catch { done(null); }
    });
  };
  const put = (item) => { items.set(item.key, item); return store("readwrite", (s) => s.put(item)); };
  const drop = (key) => { items.delete(key); return store("readwrite", (s) => s.delete(key)); };
  const ready = store("readonly", (s) => s.getAll()).then((list) => {
    (list || []).forEach((item) => {
      if (!item.job && Date.now() - item.at > KEEP_DRAFT_MS) void drop(item.key);
      else if (!items.has(item.key)) items.set(item.key, item);
    });
    notify(); void flush();
  });

  // ---- picture → JPEG small enough to send
  async function compress(file) {
    if (file.type && !/^image\//.test(file.type)) throw new Error("ไฟล์นี้ไม่ใช่รูป / Not an image");
    let bitmap; try { bitmap = await createImageBitmap(file); } catch { throw new Error("เปิดรูปนี้ไม่ได้ / This picture cannot be opened"); }
    try {
      let scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      for (let i = 0; i < 6; i++, scale *= 0.75) {
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(bitmap.width * scale)); c.height = Math.max(1, Math.round(bitmap.height * scale));
        const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bitmap, 0, 0, c.width, c.height);
        const data = c.toDataURL("image/jpeg", 0.8);
        if (data.length <= 380000) return data;
      }
      throw new Error("รูปใหญ่เกินไป / Photo too large");
    } finally { bitmap.close?.(); }
  }
  const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `ph-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`);
  // Adds pictures; returns { keys, error }. job is given when the record is already in the sheet.
  async function add(files, room, job = null) {
    const keys = []; let error = "";
    const list = [...files];
    if (list.length > room) error = `แนบได้สูงสุด ${MAX} รูปต่อรายการ / At most ${MAX} photos per record`;
    preparing++; notify();
    try {
      for (const file of list.slice(0, Math.max(0, room))) {
        try { const item = { key: newKey(), data: await compress(file), at: Date.now(), job }; await put(item); keys.push(item.key); }
        catch (e) { error = e.message; }
      }
    } finally { preparing--; }
    if (job) void flush();
    return { keys, error };
  }
  // The record is in the sheet: its draft photos may go now.
  async function queue(list) {
    for (const { keys, job } of list) for (const key of keys) { const item = items.get(key); if (item) await put({ ...item, job }); }
    notify(); void flush();
  }

  // ---- sending
  async function flush() {
    if (sending) return;
    sending = true; clearTimeout(timer); lastError = "";
    try {
      for (let item; (item = [...items.values()].find((x) => x.job && !x.failed)); ) {
        notify();
        const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 120000);
        try {
          const res = await fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, signal: ctl.signal,
            body: JSON.stringify({ action: "saveStopPhoto", payload: { ...item.job, key: item.key, data: item.data } }) });
          const ans = await res.json();
          if (!res.ok || ans.ok === false || !ans.photo?.photoId) throw new Error(ans.error || "HTTP " + res.status);
          uploaded.set(ans.photo.photoId, item.data);
          if (!saved.some((p) => p.key === ans.photo.key)) saved.push(ans.photo);
          await drop(item.key);
        } catch (e) { item.failed = true; lastError = /abort|fetch|load failed|network/i.test(e?.name + e?.message) ? "สัญญาณขาด / Connection lost" : e?.message || "ส่งไม่ได้ / Not sent"; }
        finally { clearTimeout(t); }
      }
    } finally {
      sending = false;
      const left = [...items.values()].filter((x) => x.job);
      if (left.length) timer = setTimeout(retry, 60000);
      notify();
    }
  }
  function retry() { items.forEach((x) => { delete x.failed; }); void flush(); }
  window.addEventListener("online", retry);

  // ---- photos already in Google
  async function loadSaved(query) {
    const id = JSON.stringify(query);
    if (id !== savedFor) { savedFor = id; saved = []; }
    try {
      const url = new URL(API); Object.entries({ action: "stopPhotos", ...query }).forEach(([k, v]) => url.searchParams.set(k, v));
      const ans = await (await fetch(url, { cache: "no-store" })).json();
      if (savedFor !== id || !Array.isArray(ans.photos)) return;
      const have = new Set(ans.photos.map((p) => p.key));
      saved = ans.photos.concat(saved.filter((p) => !have.has(p.key)));
      notify();
    } catch {}
  }
  const src = (id) => uploaded.get(id) || `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w240`;
  const link = (id) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;

  window.JRTL_STOP_PHOTOS = {
    CODES, MAX, ready, add, drop, queue, retry, loadSaved, src, link,
    has: (code) => CODES.includes(code), get: (key) => items.get(key),
    saved: () => saved, waiting: () => [...items.values()].filter((x) => x.job),
    status: () => ({ preparing: preparing > 0, sending, error: lastError }),
    onChange: (f) => { notify = f; },
  };
})();
