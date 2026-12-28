// Spare parts store for dies, presses and other equipment (ระบบอะไหล่ / Spare parts).
// Fills the compiled app's empty "Spare Part Management System" page, and runs on its own in
// spare-parts.html (phones at the store shelf). Data lives in Google Sheets through the Apps Script
// API (google-sheet/SpareParts.gs): stock only changes through a receive / issue / count move.
(() => {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const CACHE = "jrtl-spare-parts-cache-v1";
  const BY_KEY = "jrtl-spare-parts-by";
  const LOGO = new URL("./jr-logo.png", document.currentScript?.src || location.href).href;
  const APP_SECTION = 'section[aria-label="Spare Part Management System"]';

  const CATS = {
    die: ["อะไหล่แม่พิมพ์", "Die parts"],
    machine: ["เครื่องจักร / เพรส", "Press & machine"],
    electrical: ["ไฟฟ้า / เซนเซอร์", "Electrical & sensors"],
    fluid: ["ลม / ไฮดรอลิก", "Pneumatic & hydraulic"],
    lube: ["น้ำมัน / จารบี", "Oil & grease"],
    consumable: ["วัสดุสิ้นเปลือง", "Consumables"],
    tool: ["เครื่องมือ / เกจ", "Tools & gauges"],
    safety: ["ความปลอดภัย", "Safety & PPE"],
    other: ["อื่นๆ", "Other"],
  };
  const REASONS = {
    out: ["เปลี่ยนตามแผน PM / PM replacement", "ชำรุด แตกหัก / Broken", "สึกหรอ / Worn", "ซ่อมแม่พิมพ์ / Die repair", "ซ่อมเครื่องจักร / Machine repair", "ทดลองงานใหม่ / New model trial", "อื่นๆ / Other"],
    in: ["ซื้อเข้า / Purchase", "คืนจากการเบิก / Returned unused", "ซ่อมแล้วนำกลับมาใช้ / Repaired, back in stock", "อื่นๆ / Other"],
    count: ["ตรวจนับประจำเดือน / Monthly stock count", "ปรับยอดให้ตรง / Correction", "อื่นๆ / Other"],
  };
  const TYPES = { in: ["รับเข้า", "Receive"], out: ["เบิกใช้", "Issue"], count: ["ตรวจนับ", "Count"] };
  const REF = { die: ["แม่พิมพ์", "Die"], machine: ["เครื่องจักร", "Machine"], other: ["อื่นๆ", "Other"] };
  const FIELDS = ["code", "name", "category", "spec", "unit", "location", "stock", "minStock", "maxStock", "unitCost", "supplier", "leadDays", "usedFor", "note"];
  const FIELD_TH = { code: "รหัส", name: "ชื่ออะไหล่", category: "หมวด", spec: "สเปค", unit: "หน่วย", location: "ที่เก็บ", stock: "คงเหลือ", minStock: "จุดสั่งซื้อ", maxStock: "สูงสุด", unitCost: "ราคาต่อหน่วย", supplier: "ผู้ขาย", leadDays: "วันรอของ", usedFor: "ใช้กับ", note: "หมายเหตุ" };

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clean = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
  const num = (v) => { const n = Number(String(v ?? "").replace(/,/g, "")); return Number.isFinite(n) ? n : 0; };
  const fmt = (v, d = 0) => Number(v || 0).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: 0 });
  const baht = (v) => `฿${fmt(v, 0)}`;
  const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
  const addDays = (date, n) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const dmy = (d) => { const [y, m, day] = String(d || "").slice(0, 10).split("-"); return day ? `${day}/${m}/${y}` : ""; };
  const cat = (k) => CATS[k] || CATS.other;
  const catLabel = (k) => `${cat(k)[0]} / ${cat(k)[1]}`;
  const status = (p) => (p.stock <= 0 ? "out" : p.minStock > 0 && p.stock <= p.minStock ? "low" : "ok");
  const STATUS = { out: ["หมด", "Out"], low: ["ต่ำกว่าจุดสั่งซื้อ", "Low"], ok: ["ปกติ", "OK"] };
  const thumb = (id, size = 200) => `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${size}`;
  const viewUrl = (id) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
  // Photos are kept in Google Drive, or in the sheet ("sheet-…" ids) while Drive is not allowed yet.
  // Sheet photos are fetched once and filled into every <img data-sp-photo> on the page.
  const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
  const isSheetPhoto = (id) => String(id).startsWith("sheet-");
  const photoCache = new Map();
  const imgAttr = (id, size = 200) => isSheetPhoto(id)
    ? `src="${esc(photoCache.get(id) || BLANK)}" data-sp-photo="${esc(id)}"`
    : `src="${thumb(id, size)}"`;
  const photosOf = (p) => (Array.isArray(p?.photoIds) ? p.photoIds : []);
  const reorderQty = (p) => Math.max(0, (p.maxStock || p.minStock * 2) - p.stock);

  const S = { parts: [], moves: [], loaded: false, loading: false, error: "", notReady: false, savedAt: "", tab: "overview",
    q: "", cat: "", st: "", showInactive: false, limit: 300, trackDays: 90, trackView: (() => { try { return localStorage.getItem("jrtl-sp-track-view") || "least"; } catch { return "least"; } })(), hq: "", htype: "", hfrom: addDays(today(), -30), hto: today(), dies: [], machines: [],
    pos: [], requests: [], po: { sel: new Map(), view: "urgent", q: "", status: "open", check: new Set() }, stat: { period: "month", anchor: today(), q: "" } };
  let root = null;

  // ---------- data ----------
  // ---------- issue area (GPS) ----------
  // When the admin turns it on, stock can only change from inside the factory: every move carries the phone's
  // position, or the token of a computer the admin trusted. The backend decides; the page only gathers the position.
  const DEVICE_KEY = "jrtl-spare-device";
  const deviceToken = () => { try { return localStorage.getItem(DEVICE_KEY) || ""; } catch { return ""; } };
  let lastPos = null;
  function getPos(fresh) {
    if (!fresh && lastPos && Date.now() - lastPos.t < 60000) return Promise.resolve(lastPos);
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) { reject(new Error("เครื่องนี้หาตำแหน่งไม่ได้ ใช้มือถือที่มี GPS / This device cannot give its location: use a phone with GPS")); return; }
      navigator.geolocation.getCurrentPosition(
        (g) => { lastPos = { lat: g.coords.latitude, lng: g.coords.longitude, acc: Math.round(g.coords.accuracy || 0), t: Date.now() }; resolve(lastPos); },
        (e) => reject(new Error(e.code === 1
          ? "ไม่ได้อนุญาตให้ใช้ตำแหน่ง: เปิด GPS แล้วกดอนุญาตตำแหน่งให้เว็บนี้ในเบราว์เซอร์ / Location is blocked: turn on GPS and allow this site to use your location"
          : "หาตำแหน่งไม่ได้ เปิด GPS แล้วลองใหม่ / Could not get your location: turn on GPS and try again")),
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 });
    });
  }
  async function withPlace(move) {
    if (!S.geo?.on) return move;
    const token = deviceToken();
    if (token) return { ...move, device: token };
    const pos = await getPos();
    return { ...move, lat: pos.lat, lng: pos.lng, acc: pos.acc };
  }
  async function call(method, body, params) {
    if (body?.action === "moveSparePart" && body.payload?.move) {
      try { return await rawCall(method, { ...body, payload: { ...body.payload, move: await withPlace(body.payload.move) } }, params); }
      catch (e) {
        // A trusted computer the admin removed: forget its token and try again with GPS.
        if (deviceToken() && /location \(GPS\)/.test(e.message)) { try { localStorage.removeItem(DEVICE_KEY); } catch {} return rawCall(method, { ...body, payload: { ...body.payload, move: await withPlace(body.payload.move) } }, params); }
        throw e;
      }
    }
    if ((body?.action === "createSpareRequest" || body?.action === "fulfilSpareRequest") && body.payload) {
      try { return await rawCall(method, { ...body, payload: await withPlace(body.payload) }, params); }
      catch (e) {
        if (deviceToken() && /location \(GPS\)/.test(e.message)) { try { localStorage.removeItem(DEVICE_KEY); } catch {} return rawCall(method, { ...body, payload: await withPlace(body.payload) }, params); }
        throw e;
      }
    }
    return rawCall(method, body, params);
  }
  async function rawCall(method, body, params) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 60000);
    try {
      let res;
      if (method === "GET") { const url = new URL(API); Object.entries(params || {}).forEach(([k, v]) => url.searchParams.set(k, v)); res = await fetch(url, { cache: "no-store", signal: ctl.signal }); }
      else res = await fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body), signal: ctl.signal });
      const ans = await res.json();
      if (ans.ok === false) throw new Error(ans.error || "error");
      return ans;
    } catch (e) {
      throw new Error(e.name === "AbortError" ? "เชื่อมต่อนานเกินไป / Request timed out" : e.message || String(e));
    } finally { clearTimeout(t); }
  }
  function readCache() { if (selfMode() || !isAdmin()) return; try { const c = JSON.parse(localStorage.getItem(CACHE) || "null"); if (c && Array.isArray(c.parts)) { S.parts = c.parts; S.moves = c.moves || []; S.pos = c.pos || []; S.requests = c.requests || []; S.savedAt = c.savedAt || ""; S.loaded = true; } } catch {} }
  function writeCache() { S.savedAt = new Date().toISOString(); if (selfMode()) return; try { localStorage.setItem(CACHE, JSON.stringify({ parts: S.parts, moves: S.moves, pos: S.pos, requests: S.requests, savedAt: S.savedAt })); } catch {} }
  async function load() {
    S.loading = true; S.error = ""; render();
    try {
      if (selfMode()) {
        const ans = await call("GET", null, { action: "spareCatalog" });
        if (!Array.isArray(ans.parts)) { S.notReady = true; throw new Error("ระบบหลังบ้านยังไม่เปิดใช้ (รอ deploy Apps Script) / The backend is not deployed yet"); }
        S.notReady = false; S.parts = ans.parts.map((p) => ({ ...p, stock: p.free })); S.often = ans.often || []; S.geo = ans.geo || { on: false }; S.loaded = true; S.savedAt = new Date().toISOString();
      } else {
        const ans = await call("GET", null, { action: "spareParts", days: 400, token: adminLive() });
        if (!Array.isArray(ans.parts)) { S.notReady = true; throw new Error("ระบบหลังบ้านยังไม่เปิดใช้ (รอ deploy Apps Script) / The backend is not deployed yet"); }
        S.notReady = false; S.needAdmin = false; S.parts = ans.parts; S.moves = ans.moves || []; S.pos = ans.pos || []; S.requests = (ans.requests || []).map(stampReq); S.geo = ans.geo || { on: false }; S.loaded = true; writeCache(); geoButton();
      }
    } catch (e) {
      if (!selfMode() && /SYNC_LOGIN_REQUIRED|Administrators only/.test(e.message)) { S.needAdmin = true; S.loaded = false; S.parts = []; S.moves = []; S.pos = []; S.requests = []; try { localStorage.removeItem(CACHE); } catch {} }
      else S.error = e.message;
    }
    S.loading = false; render();
    if (!S.error && !S.needAdmin && !selfMode()) maybeAlarm();
    if (selfMode() && !SF.geoChecked && S.geo?.on) { SF.geoChecked = true; selfGeoCheck(); }
    if (!S.dies.length && !S.needAdmin) loadLists();
  }
  async function loadLists() {
    try { const a = await call("GET", null, { action: "toolingRegistry" }); S.dies = (a.tooling || []).map((t) => ({ no: t.toolingNo, label: [t.partNo, t.partName].filter(Boolean).join(" · ") })); } catch {}
    try { const a = await call("GET", null, { action: "machines" }); S.machines = (a.machines || []).map((m) => ({ no: m.name, label: m.id })); } catch {}
    fillLists();
  }
  function fillLists() {
    if (!root) return;
    const set = (id, rows) => { const el = root.querySelector(`#${id}`); if (el) el.innerHTML = rows.map((r) => `<option value="${esc(r.no)}">${esc(r.label || "")}</option>`).join(""); };
    set("sp-dl-die", S.dies); set("sp-dl-machine", S.machines);
    set("sp-dl-usedfor", [...S.dies, ...S.machines]);
    const sup = [...new Set(S.parts.map((p) => p.supplier).filter(Boolean))].map((s) => ({ no: s }));
    const loc = [...new Set(S.parts.map((p) => p.location).filter(Boolean))].map((s) => ({ no: s }));
    const unit = [...new Set(["ชิ้น / pcs", "อัน / ea", "ชุด / set", "ตัว / pcs", "เมตร / m", "ลิตร / L", "กก. / kg", "กล่อง / box", ...S.parts.map((p) => p.unit).filter(Boolean)])].map((s) => ({ no: s }));
    set("sp-dl-supplier", sup); set("sp-dl-location", loc); set("sp-dl-unit", unit);
    set("sp-dl-part", S.parts.filter((p) => p.active).map((p) => ({ no: p.code, label: `${p.name} · ${fmt(p.stock, 3)} ${p.unit || ""}` })));
  }
  const by = () => clean(root?.querySelector("#sp-by")?.value);
  function defaultBy() {
    const saved = localStorage.getItem(BY_KEY);
    if (saved) return saved;
    try { const s = JSON.parse(localStorage.getItem("oee-production-session-v1") || "null"); return s?.displayName || s?.name || s?.username || ""; } catch { return ""; }
  }
  const active = () => S.parts.filter((p) => p.active);
  const partById = (id) => S.parts.find((p) => p.id === id);

  // ---------- shell ----------
  function mount(host, standalone) {
    root = document.createElement("div");
    root.className = "sp" + (standalone ? " sp-standalone" : "");
    root.innerHTML = `
      <div class="sp-head">
        <div class="sp-brand"><span class="sp-logo"><img src="${LOGO}" alt="JRTL โลโก้บริษัท / company logo"></span><div><p class="sp-eyebrow">JRTL PRODUCTION · SPARE PARTS</p><h2>ระบบอะไหล่แม่พิมพ์และอุปกรณ์ / Die & Equipment Spare Parts</h2>
        <p class="sp-sub">อะไหล่แม่พิมพ์ เครื่องจักร ไฟฟ้า ลม-ไฮดรอลิก และวัสดุสิ้นเปลือง: รับเข้า เบิกใช้ ตรวจนับ แจ้งเตือนสั่งซื้อ / Die, press, electrical, fluid and consumable parts: receive, issue, count and reorder alerts</p></div></div>
        <div class="sp-head-side">
          <label class="sp-by"><span>ผู้บันทึก / Recorded by</span><input id="sp-by" maxlength="120" autocomplete="name" placeholder="ชื่อ / Name"></label>
          <div class="sp-head-btns"><button type="button" class="sp-btn sp-primary" data-act="scan">📷 สแกนเบิก / Scan to issue</button><button type="button" class="sp-btn sp-primary" data-act="move" data-type="out">− เบิก / Issue</button><button type="button" class="sp-btn sp-good" data-act="move" data-type="in">+ รับเข้า / Receive</button><button type="button" class="sp-btn" data-act="reload" title="โหลดใหม่ / Reload">⟳</button></div>
          <button type="button" class="sp-alarm" data-act="alarm" hidden></button>
          <div class="sp-head-btns sp-app-btns"><span class="sp-grp">เครื่องมือ / Tools</span>${standalone ? `<button type="button" class="sp-btn sp-light" data-act="install" hidden>📲 ติดตั้งแอป / Install app</button>` : `<a class="sp-btn sp-light" href="./spare-parts.html" target="_blank" rel="noopener">📲 เปิดแบบแอป / Open as app</a>`}<a class="sp-btn sp-light" href="${BASE}spare-parts-self.html" target="_blank" rel="noopener">🧑‍🔧 หน้าเบิกด้วยตนเอง / Self-service page</a><button type="button" class="sp-btn sp-light" data-act="self-poster">🖨 ป้าย QR หน้าเบิก / Counter QR poster</button><a class="sp-btn sp-light" href="${BASE}spare-parts-guide.png?v=nologin" target="_blank" rel="noopener">📖 คู่มือเบิก / Issue guide</a><button type="button" class="sp-btn sp-light" data-act="geo" hidden>📍 พื้นที่เบิก GPS / Issue area</button></div>
        </div>
      </div>
      <div class="sp-status" role="status"></div>
      <nav class="sp-tabs" role="tablist">
        <button type="button" data-tab="overview">ภาพรวม / Overview</button>
        <button type="button" data-tab="stock">คลังอะไหล่ / Stock</button>
        <button type="button" data-tab="po">สั่งซื้อ / Purchase orders</button>
        <button type="button" data-tab="history">ประวัติเข้า-ออก / History</button>
        <button type="button" data-tab="req">คำขอเบิก / Requests <b class="sp-tabn" hidden></b></button>
        <button type="button" data-tab="stat">สถิติผู้เบิก / Top takers</button>
        <button type="button" data-tab="import">นำเข้า-ส่งออก / Import · Export</button>
      </nav>
      <div class="sp-body"></div>
      <dialog class="sp-dialog sp-alert-dlg" id="sp-alert"></dialog>
      <dialog class="sp-dialog" id="sp-dialog"><form method="dialog" class="sp-dform"></form></dialog>
      <datalist id="sp-dl-die"></datalist><datalist id="sp-dl-machine"></datalist><datalist id="sp-dl-usedfor"></datalist>
      <datalist id="sp-dl-supplier"></datalist><datalist id="sp-dl-location"></datalist><datalist id="sp-dl-unit"></datalist><datalist id="sp-dl-part"></datalist>`;
    host.append(root);
    root.querySelector("#sp-dialog").addEventListener("click", onDialogClick);
    root.querySelector("#sp-by").value = defaultBy();
    root.querySelector("#sp-by").addEventListener("change", (e) => { try { localStorage.setItem(BY_KEY, clean(e.target.value)); } catch {} });
    root.addEventListener("click", onClick);
    const tip = document.createElement("div"); tip.className = "sp-tip"; tip.hidden = true; root.append(tip);
    const showTip = (el, x, y) => { if (!el) { tip.hidden = true; return; } tip.textContent = el.dataset.tip; tip.hidden = false; const w = tip.offsetWidth; tip.style.left = `${Math.min(innerWidth - w - 8, Math.max(8, x + 14))}px`; tip.style.top = `${y + 16}px`; };
    root.addEventListener("mousemove", (e) => showTip(e.target.closest?.("[data-tip]"), e.clientX, e.clientY));
    root.addEventListener("mouseleave", () => showTip(null));
    root.addEventListener("focusin", (e) => { const el = e.target.closest?.("[data-tip]"); if (el) { const r = el.getBoundingClientRect(); showTip(el, r.left, r.bottom - 16); } else showTip(null); });
    root.addEventListener("keydown", (e) => { const li = e.target.closest?.(".sp-rank li[data-id]"); if (li && li.dataset.id && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); cardDialog(li.dataset.id); } });
    root.addEventListener("input", onInput);
    root.addEventListener("change", onInput);
    const qs = new URLSearchParams(location.search);
    const tab = qs.get("tab");
    if (tab && /^(overview|stock|po|history|req|stat|import)$/.test(tab)) S.tab = tab;
    if (/^(low|out)$/.test(qs.get("st") || "")) S.st = qs.get("st");
    // A part label scanned with a phone camera by someone who is not an admin: take them to the self-service page
    // with that part in the basket, instead of the admin sign-in.
    if (qs.get("do") === "scan" && qs.get("p") && !isAdmin() && /spare-parts\.html$/.test(location.pathname)) {
      location.replace(`${BASE}spare-parts-self.html?p=${encodeURIComponent(qs.get("p"))}`); return;
    }
    readCache(); render(); load();
    const todo = qs.get("do");
    const rq = qs.get("req");
    if (rq) { S.tab = "req"; const open = () => { if (S.loaded) reqDialog(rq); else setTimeout(open, 300); }; open(); }
    if (todo === "scan") { const pid = qs.get("p") || ""; const open = () => { if (S.loaded) scanDialog(pid); else setTimeout(open, 300); }; open(); }
    if (/^(in|out|count)$/.test(todo || "")) { const open = () => { if (S.loaded) moveDialog(todo); else setTimeout(open, 300); }; open(); }
    if (standalone) setupInstall();
  }

  function setStatus() {
    const el = root.querySelector(".sp-status");
    let text = "", kind = "";
    if (S.loading) text = "กำลังโหลดข้อมูล… / Loading…";
    else if (S.error) { text = `${S.error}${S.loaded && S.savedAt ? ` · แสดงข้อมูลที่บันทึกไว้ ${new Date(S.savedAt).toLocaleString("en-GB")} / Showing saved copy` : ""}`; kind = "bad"; }
    else if (S.savedAt && !selfMode()) text = `อัปเดต / Updated ${new Date(S.savedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} · ${active().length} รายการ / items`;
    el.textContent = text; el.className = `sp-status ${kind}`;
  }

  function render() {
    if (!root) return;
    setStatus();
    if (selfMode()) { root.querySelector(".sp-body").innerHTML = !S.loaded && !S.error ? `<p class="sp-empty">กำลังโหลด… / Loading…</p>` : selfHtml(); fillLists(); fillQrs(root); return; }
    root.querySelectorAll(".sp-tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === S.tab)));
    const body = root.querySelector(".sp-body");
    const keep = document.activeElement && body.contains(document.activeElement) ? { id: document.activeElement.id, pos: document.activeElement.selectionStart } : null;
    root.classList.toggle("sp-locked", !!S.needAdmin);
    if (S.needAdmin) { body.innerHTML = viewAdminLogin(); fillLists(); return; }
    if (!S.loaded && !S.error) body.innerHTML = `<p class="sp-empty">กำลังโหลด… / Loading…</p>`;
    else body.innerHTML = { overview: viewOverview, stock: viewStock, po: viewPO, history: viewHistory, req: viewReq, stat: viewStat, import: viewImport }[S.tab]();
    if (S.tab === "req") fillFaces(body);
    const nOpen = openReqs().length, badge = root.querySelector(".sp-tabn");
    if (badge) { badge.hidden = !nOpen; badge.textContent = nOpen; }
    if (keep?.id) { const el = body.querySelector(`#${keep.id}`); if (el) { el.focus(); try { el.setSelectionRange(keep.pos, keep.pos); } catch {} } }
    fillLists();
    updateAlarm();
  }

  // ---------- overview ----------
  function viewOverview() {
    const parts = active();
    if (!parts.length) return emptyStart();
    const low = parts.filter((p) => status(p) !== "ok").sort((a, b) => (status(a) === "out" ? 0 : 1) - (status(b) === "out" ? 0 : 1) || a.stock / (a.minStock || 1) - b.stock / (b.minStock || 1));
    const value = parts.reduce((s, p) => s + p.stock * p.unitCost, 0);
    const from30 = addDays(today(), -30);
    const out30 = S.moves.filter((m) => m.type === "out" && m.date >= from30);
    const cost30 = out30.reduce((s, m) => s + m.qty * m.unitCost, 0);
    const outCount = parts.filter((p) => status(p) === "out").length;
    const tiles = [
      ["รายการอะไหล่ / Items", fmt(parts.length), "", ""],
      ["ต่ำกว่าจุดสั่งซื้อ / Below min", fmt(low.length - outCount), low.length - outCount ? "warn" : "", "low"],
      ["ของหมด / Out of stock", fmt(outCount), outCount ? "bad" : "", "out"],
      ["มูลค่าคงคลัง / Stock value", baht(value), "", ""],
      ["เบิกใช้ 30 วัน / Issued, 30 d", `${fmt(out30.length)} ครั้ง / times`, "", ""],
      ["ค่าอะไหล่ 30 วัน / Parts cost, 30 d", baht(cost30), "", ""],
    ];
    return `
      <div class="sp-tiles">${tiles.map(([l, v, k, filter]) => `<${filter ? `button type="button" data-act="filter" data-st="${filter}"` : "div"} class="sp-tile ${k}"><span>${l}</span><b>${v}</b></${filter ? "button" : "div"}>`).join("")}</div>
      ${viewTracking(parts)}
      <section class="sp-card"><div class="sp-card-head"><h3>ต้องสั่งซื้อ / To reorder <small>${low.length} รายการ / items</small></h3>${low.length ? `<span class="sp-row"><button type="button" class="sp-btn sp-primary" data-tab="po">🧾 ออกใบสั่งซื้อ / Create purchase orders</button><button type="button" class="sp-btn" data-act="export-reorder">⬇ CSV ใบขอซื้อ / Purchase list CSV</button></span>` : ""}</div>
        ${low.length ? `<div class="sp-scroll"><table class="sp-table"><thead><tr><th>รหัส / Code</th><th>ชื่อ / Name</th><th class="n">คงเหลือ / Stock</th><th class="n">จุดสั่งซื้อ / Min</th><th class="n">ควรสั่ง / Order qty</th><th>ผู้ขาย / Supplier</th><th class="n">รอของ / Lead</th><th></th></tr></thead><tbody>
        ${low.slice(0, 50).map((p) => `<tr class="st-${status(p)} sp-click" data-row-id="${esc(p.id)}" title="กดเพื่อแก้ไข / Click to edit"><td data-l="รหัส / Code"><b>${esc(p.code)}</b></td><td data-l="ชื่อ / Name">${esc(p.name)}<small>${esc(p.usedFor)}</small></td><td class="n" data-l="คงเหลือ / Stock">${chipLamp(p)} ${fmt(p.stock, 3)}</td><td class="n" data-l="จุดสั่งซื้อ / Min">${fmt(p.minStock, 3)}</td><td class="n" data-l="ควรสั่ง / Order qty"><b>${fmt(reorderQty(p), 3)}</b> ${esc(p.unit)}</td><td data-l="ผู้ขาย / Supplier">${esc(p.supplier) || "–"}</td><td class="n" data-l="รอของ / Lead">${p.leadDays ? `${fmt(p.leadDays)} วัน / d` : "–"}</td><td class="act"><button type="button" class="sp-btn sm sp-good" data-act="move" data-type="in" data-id="${esc(p.id)}">+ รับ / In</button></td></tr>`).join("")}
        </tbody></table></div>${low.length > 50 ? `<p class="sp-more">แสดง 50 จาก / Showing 50 of ${fmt(low.length)} <button type="button" class="sp-btn" data-act="filter" data-st="low">ดูทั้งหมดในคลังอะไหล่ / See all in Stock</button></p>` : ""}` : `<p class="sp-ok">✓ ทุกรายการมีสต็อกเพียงพอ / Every part is above its minimum</p>`}
      </section>
      <section class="sp-card"><h3>รายการล่าสุด / Latest moves</h3>${movesTable(S.moves.slice(-10).reverse())}</section>`;
  }
  // ---------- tracking charts (overview) ----------
  const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86400000);
  // One ranked bar chart. rows: {id, label, sub, value, text, tip, tick?}; one hue, values labelled at the bar end.
  function rankChart(title, note, rows, empty) {
    const max = Math.max(1e-9, ...rows.map((r) => r.value));
    return `<section class="sp-card sp-chart"><h3>${title}</h3><p class="sp-note">${note}</p>
      ${rows.length ? `<ol class="sp-rank">${rows.map((r, i) => `<li data-id="${esc(r.id || "")}" data-tip="${esc(r.tip)}" tabindex="0">
        <span class="sp-rank-n">${i + 1}</span>
        <span class="sp-rank-l"><b>${esc(r.label)}</b><small>${esc(r.sub || "")}</small></span>
        <span class="sp-rank-bar"><i style="width:${Math.max(r.value > 0 ? 2 : 0, (r.value / max) * 100)}%"></i>${r.tick != null ? `<u style="left:${Math.min(100, r.tick * 100)}%"></u>` : ""}</span>
        <span class="sp-rank-v">${r.text}</span></li>`).join("")}</ol>` : `<p class="sp-empty">${empty}</p>`}</section>`;
  }
  function viewTracking(parts) {
    const days = S.trackDays, from = addDays(today(), -days), t = today();
    const outs = S.moves.filter((m) => m.type === "out" && m.date >= from);
    const used = new Map();
    outs.forEach((m) => { const u = used.get(m.partId) || { qty: 0, times: 0, cost: 0 }; u.qty += m.qty; u.times++; u.cost += m.qty * m.unitCost; used.set(m.partId, u); });
    // Last receive / issue; a part never received or issued counts from its first record (opening stock).
    const last = new Map(), first = new Map();
    S.moves.forEach((m) => {
      if (m.type !== "count" && (!last.get(m.partId) || m.date > last.get(m.partId))) last.set(m.partId, m.date);
      if (!first.get(m.partId) || m.date < first.get(m.partId)) first.set(m.partId, m.date);
    });
    const sub = (p) => [p.name !== p.code ? p.name : "", p.location ? `📍 ${p.location}` : ""].filter(Boolean).join(" · ");
    const unit = (p) => esc(String(p.unit || "").split("/").pop().trim());
    const most = [...parts].filter((p) => p.stock > 0).sort((a, b) => b.stock - a.stock).slice(0, 10)
      .map((p) => ({ id: p.id, label: p.code, sub: sub(p), value: p.stock, text: `${fmt(p.stock, 3)} ${unit(p)}`, tip: `${p.code} · คงเหลือ / stock ${fmt(p.stock, 3)} · จุดสั่งซื้อ / min ${fmt(p.minStock, 3)}` }));
    const least = [...parts].filter((p) => p.minStock > 0 || p.stock <= 0)
      .sort((a, b) => a.stock / (a.minStock || 1) - b.stock / (b.minStock || 1) || (used.get(b.id)?.qty || 0) - (used.get(a.id)?.qty || 0) || a.code.localeCompare(b.code)).slice(0, 10)
      .map((p) => { const top = Math.max(p.minStock * 2, p.stock, 1); return { id: p.id, label: p.code, sub: sub(p), value: p.stock / top, tick: p.minStock / top,
        text: `${fmt(p.stock, 3)} / ${fmt(p.minStock, 3)} ${chip(p)}`, tip: `${p.code} · คงเหลือ / stock ${fmt(p.stock, 3)} · จุดสั่งซื้อ / min ${fmt(p.minStock, 3)} · เบิก ${days} วัน / issued ${days} d: ${fmt(used.get(p.id)?.qty || 0, 3)}` }; });
    const usedRows = [...used.entries()].map(([id, u]) => ({ p: partById(id), u })).filter((r) => r.p).sort((a, b) => b.u.qty - a.u.qty || b.u.times - a.u.times).slice(0, 10)
      .map(({ p, u }) => ({ id: p.id, label: p.code, sub: sub(p), value: u.qty, text: `${fmt(u.qty, 3)} ${unit(p)} · ${u.times}×`, tip: `${p.code} · เบิก / issued ${fmt(u.qty, 3)} ใน ${u.times} ครั้ง / in ${u.times} issues · คงเหลือ / stock ${fmt(p.stock, 3)}` }));
    const pricey = [...parts].filter((p) => p.unitCost > 0).sort((a, b) => b.unitCost - a.unitCost).slice(0, 10)
      .map((p) => ({ id: p.id, label: p.code, sub: sub(p), value: p.unitCost, text: baht(p.unitCost), tip: `${p.code} · ราคา / unit cost ${baht(p.unitCost)} · มูลค่าคงเหลือ / stock value ${baht(p.unitCost * p.stock)}` }));
    const idle = [...parts].filter((p) => p.stock > 0).map((p) => { const d = last.get(p.id) || first.get(p.id) || String(p.createdAt || "").slice(0, 10) || t; return { p, d, n: daysBetween(d, t) }; })
      .sort((a, b) => b.n - a.n || b.p.stock - a.p.stock).slice(0, 10)
      .map(({ p, d, n }) => ({ id: p.id, label: p.code, sub: sub(p), value: n, text: `${fmt(n)} วัน / d`, tip: `${p.code} · เคลื่อนไหวล่าสุด / last moved ${dmy(d)}${last.get(p.id) ? "" : " (ยังไม่เคยรับ-เบิก / never received or issued)"} · คงเหลือ / stock ${fmt(p.stock, 3)}` }));
    const byRef = group(outs, (m) => `${m.refType}|${m.refNo}`);
    const refRows = [...byRef.entries()].map(([k, list]) => ({ refType: k.split("|")[0], refNo: k.split("|").slice(1).join("|"), qty: list.reduce((a, m) => a + m.qty, 0), times: list.length, cost: list.reduce((a, m) => a + m.qty * m.unitCost, 0) }))
      .sort((a, b) => b.cost - a.cost || b.qty - a.qty).slice(0, 10)
      .map((r) => ({ label: r.refNo || "–", sub: REF[r.refType] ? `${REF[r.refType][0]} / ${REF[r.refType][1]}` : "", value: r.cost || r.qty, text: r.cost ? `${baht(r.cost)} · ${r.times}×` : `${fmt(r.qty, 3)} ชิ้น / pcs · ${r.times}×`, tip: `${r.refNo} · เบิก ${r.times} ครั้ง / ${r.times} issues · ${fmt(r.qty, 3)} ชิ้น / pcs${r.cost ? ` · ${baht(r.cost)}` : ""}` }));
    // All six lists in one chart: buttons pick which one is shown (remembered on this device).
    const views = [
      ["least", "คงเหลือน้อย / Least in stock", "เทียบกับจุดสั่งซื้อ (ขีดดำ) เรียงตัวที่ใช้บ่อยก่อน / Against the reorder point (black tick), most used first", least, "ทุกรายการมีของพอ / Every part is stocked"],
      ["most", "คงเหลือมาก / Most in stock", "10 อันดับยอดคงเหลือสูงสุด / Top 10 by stock on hand", most, "ไม่มีของในสต็อก / Nothing in stock"],
      ["used", `ใช้มาก / Most used`, `จำนวนที่เบิกออกใน ${days} วัน / Quantity issued in ${days} days`, usedRows, `ไม่มีการเบิกใน ${days} วัน / No issues in ${days} days`],
      ["die", "ตามแม่พิมพ์ / By die", `ค่าอะไหล่ หรือจำนวนชิ้นถ้ายังไม่มีราคา ใน ${days} วัน / Parts cost, or pieces when there is no price, in ${days} days`, refRows, `ไม่มีการเบิกใน ${days} วัน / No issues in ${days} days`],
      ["idle", "ไม่เคลื่อนไหว / Idle", "วันนับจากรับหรือเบิกครั้งล่าสุด เฉพาะที่ยังมีของ / Days since the last receive or issue, parts still in stock", idle, "ไม่มีข้อมูล / No data"],
      ["pricey", "ราคาแพง / Most expensive", "ราคาต่อหน่วย / Unit cost", pricey, "ยังไม่มีราคา ใส่ราคาได้ในฟอร์มแก้ไข (✎) / No prices yet: add them in the edit form (✎)"],
    ];
    const v = views.find((x) => x[0] === S.trackView) || views[0];
    const usesDays = v[0] === "used" || v[0] === "die";
    return `<section class="sp-track">
      <div class="sp-track-head"><h3>ติดตามอะไหล่ / Parts tracking</h3>
        <div class="sp-seg sp-views" role="group" aria-label="แสดง / Show">${views.map(([k, label]) => `<button type="button" data-act="track-view" data-view="${k}" aria-pressed="${k === v[0]}">${label}</button>`).join("")}</div>
        <div class="sp-seg" role="group" aria-label="ช่วงเวลา / Period"${usesDays ? "" : " hidden"}>${[30, 90, 180, 365].map((d) => `<button type="button" data-act="track-days" data-days="${d}" aria-pressed="${d === days}">${d} วัน / d</button>`).join("")}</div>
        <span class="sp-note">กดที่แถวเพื่อดูประวัติ / Click a row for its history</span></div>
      ${rankChart(v[1], v[2], v[3], v[4])}
      </section>`;
  }
  function emptyStart() {
    return `<section class="sp-card sp-start"><h3>เริ่มต้นใช้งาน / Get started</h3>
      <p>ยังไม่มีรายการอะไหล่ เพิ่มทีละรายการ หรือนำเข้าจากไฟล์ CSV (Excel) / No parts yet. Add them one by one, or import a CSV file from Excel.</p>
      <div class="sp-row"><button type="button" class="sp-btn sp-primary" data-act="edit">+ เพิ่มอะไหล่ / Add part</button><button type="button" class="sp-btn" data-tab="import">⬆ นำเข้า CSV / Import CSV</button></div></section>`;
  }
  const chip = (p) => { const s = status(p); return `<span class="sp-chip ${s}">${STATUS[s][0]} / ${STATUS[s][1]}</span>`; };
  const chipLamp = (p) => chip(p) + (status(p) === "ok" ? "" : ` ${lamp(p)}`);
  // ---------- issue limits ----------
  // A part may allow at most issueLimit per person (employee ID in "name (ID)") per day, week or month.
  // The backend enforces it; these show what is left before the issue is sent.
  const PERIODS = { day: ["วัน", "day"], week: ["สัปดาห์", "week"], month: ["เดือน", "month"] };
  const personOf = (by) => ((/\(([0-9A-Za-z-]{2,20})\)\s*$/.exec(String(by || "")) || [])[1] || "").toUpperCase();
  function limitWindow(date, period) {
    if (period === "month") return [date.slice(0, 8) + "01", date.slice(0, 8) + String(new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7), 0)).getUTCDate()).padStart(2, "0")];
    if (period === "week") { const back = (new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7, from = addDays(date, -back); return [from, addDays(from, 6)]; }
    return [date, date];
  }
  const hasLimit = (p) => p && p.issueLimit > 0;
  function limitUsed(p, person, date = today()) {
    if (!hasLimit(p) || !person) return 0;
    if (selfMode()) return clean(person).toUpperCase() === S.mineFor ? Number(S.mineUsed?.[p.id] || 0) : 0;
    const [a, b] = limitWindow(date, p.limitPeriod);
    return S.moves.reduce((n, m) => n + (m.type === "out" && m.partId === p.id && m.date >= a && m.date <= b && personOf(m.by) === String(person).toUpperCase() ? m.qty : 0), 0) + heldBy(p.id, person);
  }
  // Open requests hold their parts for 30 minutes (the backend decides); then they cancel themselves.
  const HOLD_MIN = 30;
  // When the hold ends on this device's own clock, from the seconds the backend says are left.
  function stampReq(r) { if (r.status === "open") r.until = Date.now() + (r.leftSec == null ? HOLD_MIN * 60 : r.leftSec) * 1000; return r; }
  const leftClock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  const holdLeft = (r) => `<span class="sp-hold">⏱ เหลือเวลา / Time left <b data-until="${r.until || 0}" data-no-lang>${leftClock((r.until || 0) - Date.now())}</b></span>`;
  const heldText = (p) => { const n = heldAll(p.id); return n > 0 ? ` · <span class="sp-held">🔒 จองอยู่ / reserved <b>${fmt(n, 3)}</b></span>` : ""; };
  setInterval(() => {
    document.querySelectorAll("[data-until]").forEach((el) => { const ms = Number(el.dataset.until) - Date.now(), t = leftClock(ms); if (el.textContent !== t) el.textContent = t; el.parentElement.classList.toggle("soon", ms < 300000); });
    const late = (S.requests || []).filter((r) => r.status === "open" && r.until && r.until <= Date.now());
    if (!late.length || !root) return;
    late.forEach((r) => { r.status = "expired"; r.doneAt = ""; r.doneBy = "อัตโนมัติ / Automatic"; });
    writeCache(); render();
  }, 1000);
  const openReqs = () => (S.requests || []).filter((r) => r.status === "open");
  const lineQty = (r, pid) => r.lines.reduce((n, l) => n + (l.partId === pid ? Number(l.qty) || 0 : 0), 0);
  const heldAll = (pid) => (selfMode() ? 0 : openReqs().reduce((n, r) => n + lineQty(r, pid), 0));
  const heldBy = (pid, person) => (person ? openReqs().filter((r) => personOf(r.by) === String(person).toUpperCase()).reduce((n, r) => n + lineQty(r, pid), 0) : 0);
  const limitLeft = (p, person, date) => (hasLimit(p) && person ? Math.max(0, Math.round((p.issueLimit - limitUsed(p, person, date)) * 1000) / 1000) : Infinity);
  const limitTh = (p) => `${fmt(p.issueLimit, 3)} ต่อ${PERIODS[p.limitPeriod]?.[0] || "วัน"}`, limitEn = (p) => `${fmt(p.issueLimit, 3)} per ${PERIODS[p.limitPeriod]?.[1] || "day"}`;
  const limitText = (p) => (hasLimit(p) ? `${limitTh(p)} / ${limitEn(p)}` : "");
  const limitChip = (p) => (hasLimit(p) ? `<small class="sp-limit" title="ขีดจำกัดการเบิกต่อคน / Issue limit per person">⛔ ${limitText(p)}</small>` : "");
  function limitsDialog(list) {
    const ids = list.map((p) => p.id).slice(0, 5000);
    openDialog(`<h3>⛔ ขีดจำกัดการเบิกต่อคน / Issue limit per person</h3>
      <p class="sp-note">ใช้กับ ${fmt(ids.length)} รายการที่แสดงอยู่ในคลังอะไหล่ (กรองด้วยค้นหาหรือหมวดก่อน) / Applies to the ${fmt(ids.length)} parts shown in Stock (filter with search or category first)</p>
      <div class="sp-fgrid">
        ${field("เบิกได้สูงสุดต่อคน (0 = ไม่จำกัด) / Most one person may take (0 = no limit)", `<input name="issueLimit" type="number" min="0" step="any" required value="1" autofocus>`)}
        ${field("ต่อ / Per", `<select name="limitPeriod">${Object.entries(PERIODS).map(([k, [a, b]]) => `<option value="${k}">${a} / ${b}</option>`).join("")}</select>`)}
      </div>
      <p class="sp-note">นับตามรหัสพนักงานของผู้เบิก (สแกนเบิก และหน้าเบิกด้วยตนเอง) เกินขีดจำกัดต้องมีผู้อนุมัติในหน้าสแกนเบิก / Counted by the taker's employee ID (scan to issue and the self-service page); going over needs an approver in Scan to issue</p>
      ${btns("บันทึก / Save")}`, async (form) => {
      const ans = await call("POST", { action: "setSpareLimits", payload: { ids, issueLimit: num(f(form, "issueLimit")), limitPeriod: f(form, "limitPeriod"), by: by() } });
      const map = new Map(ans.parts.map((p) => [p.id, p]));
      S.parts = S.parts.map((p) => map.get(p.id) || p); writeCache();
      toast(`ตั้งขีดจำกัดแล้ว ${fmt(ans.changed)} รายการ / Limit set on ${fmt(ans.changed)} parts`);
    });
  }

  function group(list, key) { const m = new Map(); list.forEach((x) => { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }); return m; }

  // ---------- stock ----------
  function stockRows() {
    const q = S.q.toLowerCase();
    return S.parts.filter((p) => (S.showInactive || p.active) && (!S.cat || p.category === S.cat) && (!S.st || status(p) === S.st || (S.st === "low" && status(p) === "out"))
      && (!q || [p.code, p.name, p.spec, p.location, p.supplier, p.usedFor, p.note].join(" ").toLowerCase().includes(q)))
      .sort((a, b) => a.code.localeCompare(b.code));
  }
  function viewStock() {
    const rows = stockRows();
    const counts = { "": active().length, low: active().filter((p) => status(p) !== "ok").length, out: active().filter((p) => status(p) === "out").length };
    return `
      <div class="sp-filters">
        <label class="sp-search"><span>ค้นหา / Search</span><input id="sp-q" type="search" value="${esc(S.q)}" placeholder="รหัส ชื่อ แม่พิมพ์ ที่เก็บ / Code, name, die, location"></label>
        <label><span>หมวด / Category</span><select id="sp-cat"><option value="">ทั้งหมด / All</option>${Object.keys(CATS).map((k) => `<option value="${k}" ${S.cat === k ? "selected" : ""}>${catLabel(k)}</option>`).join("")}</select></label>
        <div class="sp-seg" role="group" aria-label="สถานะ / Status">${[["", "ทั้งหมด / All"], ["low", "ต้องสั่ง / Reorder"], ["out", "หมด / Out"]].map(([k, l]) => `<button type="button" data-act="filter" data-st="${k}" aria-pressed="${S.st === k}">${l} <small>${counts[k]}</small></button>`).join("")}</div>
        <label class="sp-check"><input type="checkbox" id="sp-inactive" ${S.showInactive ? "checked" : ""}> แสดงที่ปิดใช้ / Show inactive</label>
        <button type="button" class="sp-btn sp-primary" data-act="edit">+ เพิ่มอะไหล่ / Add part</button>
        <button type="button" class="sp-btn" data-act="labels" ${rows.length ? "" : "disabled"} title="ป้าย QR ของรายการที่แสดง สูงสุด 300 / QR labels for the parts shown, up to 300">🏷 พิมพ์ป้าย QR / Print QR labels (${fmt(Math.min(rows.length, 300))})</button>
        <button type="button" class="sp-btn" data-act="limits" ${rows.length ? "" : "disabled"} title="ขีดจำกัดการเบิกต่อคน ของรายการที่แสดง / Issue limit per person for the parts shown">⛔ ขีดจำกัดการเบิก / Issue limit (${fmt(rows.length)})</button>
      </div>
      <p class="sp-count">${rows.length} รายการ / items · มูลค่า / value ${baht(rows.reduce((s, p) => s + p.stock * p.unitCost, 0))}</p>
      ${rows.length ? `<div class="sp-scroll"><table class="sp-table sp-stock"><thead><tr><th>รหัส / Code</th><th>ชื่อ · สเปค / Name · Spec</th><th>หมวด / Category</th><th>ที่เก็บ / Location</th><th class="n">คงเหลือ / Stock</th><th class="n">ต่ำสุด–สูงสุด / Min–Max</th><th class="n">ราคา / Unit cost</th><th>ใช้กับ / Used for</th><th></th></tr></thead><tbody>
      ${rows.slice(0, S.limit).map((p) => `<tr class="st-${status(p)}${p.active ? "" : " inactive"} sp-click" data-row-id="${esc(p.id)}" title="กดเพื่อแก้ไข / Click to edit">
        <td data-l="รหัส / Code"><b>${esc(p.code)}</b></td>
        <td data-l="ชื่อ / Name">${photosOf(p).length ? `<img class="sp-thumb" ${imgAttr(photosOf(p)[0], 120)} alt="" loading="lazy">` : ""}${esc(p.name)}${p.spec ? `<small>${esc(p.spec)}</small>` : ""}${limitChip(p)}${p.active ? "" : `<small class="sp-off">ปิดใช้งาน / Inactive</small>`}</td>
        <td data-l="หมวด / Category"><span class="sp-cat c-${esc(p.category)}">${esc(cat(p.category)[0])}<small>${esc(cat(p.category)[1])}</small></span></td>
        <td data-l="ที่เก็บ / Location">${esc(p.location) || "–"}</td>
        <td class="n" data-l="คงเหลือ / Stock"><b class="sp-qty">${fmt(p.stock, 3)}</b> <small>${esc(p.unit)}</small>${gauge(p)}${chipLamp(p)}</td>
        <td class="n" data-l="ต่ำสุด–สูงสุด / Min–Max">${fmt(p.minStock, 3)}${p.maxStock ? `–${fmt(p.maxStock, 3)}` : ""}</td>
        <td class="n" data-l="ราคา / Unit cost">${p.unitCost ? baht(p.unitCost) : "–"}</td>
        <td data-l="ใช้กับ / Used for"><small>${esc(p.usedFor) || "–"}</small></td>
        <td class="act"><button type="button" class="sp-btn sm sp-edit" data-act="edit" data-id="${esc(p.id)}">✎ แก้ไข / Edit</button><button type="button" class="sp-btn sm" data-act="photos" data-id="${esc(p.id)}" title="รูปภาพ / Photos">📷 รูป / Photo${photosOf(p).length ? ` <small>${photosOf(p).length}</small>` : ""}</button>${p.active ? `<button type="button" class="sp-btn sm sp-primary" data-act="move" data-type="out" data-id="${esc(p.id)}">− เบิก / Out</button><button type="button" class="sp-btn sm sp-good" data-act="move" data-type="in" data-id="${esc(p.id)}">+ รับ / In</button><button type="button" class="sp-btn sm" data-act="move" data-type="count" data-id="${esc(p.id)}" title="ตรวจนับ / Count">นับ / Count</button>` : ""}<button type="button" class="sp-btn sm" data-act="card" data-id="${esc(p.id)}" title="ประวัติ / History">🕘</button></td>
      </tr>`).join("")}</tbody></table></div>${rows.length > S.limit ? `<p class="sp-more">แสดง / Showing ${fmt(S.limit)} จาก / of ${fmt(rows.length)} <button type="button" class="sp-btn" data-act="more">แสดงเพิ่ม / Show more</button> · ค้นหาเพื่อกรองให้แคบลง / Search to narrow down</p>` : ""}` : `<p class="sp-empty">ไม่พบรายการ / No matching parts</p>`}`;
  }
  function gauge(p) {
    const top = p.maxStock || p.minStock * 2 || p.stock || 1;
    return `<span class="sp-gauge" aria-hidden="true"><i class="${status(p)}" style="width:${Math.min(100, (p.stock / top) * 100)}%"></i>${p.minStock ? `<u style="left:${Math.min(100, (p.minStock / top) * 100)}%"></u>` : ""}</span>`;
  }

  // ---------- top takers ----------
  // Who took the most in a day, week (Monday to Sunday), month, quarter or year. The taker is the move's "by":
  // "name (ID)" from Scan to issue and the self-service page, otherwise the name recorded.
  const STAT_PERIODS = { day: ["วัน", "Day"], week: ["สัปดาห์", "Week"], month: ["เดือน", "Month"], quarter: ["ไตรมาส", "Quarter"], year: ["ปี", "Year"] };
  const dmyOf = (d) => d.split("-").reverse().join("/");
  const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  function statRange(period, a) {
    const y = +a.slice(0, 4), m = +a.slice(5, 7);
    if (period === "day") return [a, a, dmyOf(a)];
    if (period === "week") { const [f, t] = limitWindow(a, "week"); return [f, t, `${dmyOf(f)} – ${dmyOf(t)}`]; }
    if (period === "month") return [`${a.slice(0, 7)}-01`, `${a.slice(0, 7)}-${lastDay(y, m)}`, `${String(m).padStart(2, "0")}/${y}`];
    if (period === "quarter") { const q = Math.floor((m - 1) / 3), m1 = q * 3 + 1, m3 = m1 + 2, mm = (x) => String(x).padStart(2, "0"); return [`${y}-${mm(m1)}-01`, `${y}-${mm(m3)}-${lastDay(y, m3)}`, `Q${q + 1} ${y}`]; }
    return [`${y}-01-01`, `${y}-12-31`, String(y)];
  }
  function statStep(period, a, step) {
    if (period === "day") return addDays(a, step);
    if (period === "week") return addDays(a, step * 7);
    const months = { month: 1, quarter: 3, year: 12 }[period] * step, y = +a.slice(0, 4), m = +a.slice(5, 7) - 1 + months;
    const yy = y + Math.floor(m / 12), mm = ((m % 12) + 12) % 12 + 1;
    return `${yy}-${String(mm).padStart(2, "0")}-01`;
  }
  // The taker of a move: "name (ID)", or "ID name" as typed in Recorded by. The same ID is one person whatever
  // the spelling of the name; the name shown is the one written most often.
  function takerOf(by) {
    const text = clean(by);
    let id = personOf(text), name = clean(text.replace(/\s*\([^()]*\)\s*$/, ""));
    const lead = /^([0-9]{4,6})\s+(.+)$/.exec(name);
    if (!id && lead) { id = lead[1]; name = clean(lead[2]); }
    return { id, name: name || text || "–" };
  }
  const statMatch = (m, q) => { if (!q) return true; const t = takerOf(m.by); return [t.name, t.id, m.code, m.name, m.refNo, m.note].join(" ").toLowerCase().includes(q); };
  function statMoves(from, to) {
    const q = clean(S.stat.q).toLowerCase();
    return S.moves.filter((m) => m.type === "out" && m.date >= from && m.date <= to && statMatch(m, q));
  }
  function takers(from, to) {
    const map = new Map();
    statMoves(from, to).forEach((m) => {
      const { id, name } = takerOf(m.by);
      const key = id || name.toLowerCase();
      const t = map.get(key) || { id, name, names: new Map(), times: 0, qty: 0, value: 0, last: "", parts: new Map() };
      t.names.set(name, (t.names.get(name) || 0) + 1);
      t.name = [...t.names.entries()].sort((a, b) => b[1] - a[1])[0][0];
      t.times++; t.qty += m.qty; t.value += m.qty * (m.unitCost || 0); if (m.date > t.last) t.last = m.date;
      const p = partById(m.partId), x = t.parts.get(m.partId) || { code: m.code, name: m.name, unit: p?.unit || "", qty: 0, times: 0 };
      x.qty += m.qty; x.times++; t.parts.set(m.partId, x); map.set(key, t);
    });
    return [...map.values()].sort((a, b) => b.times - a.times || b.qty - a.qty || a.name.localeCompare(b.name));
  }
  function viewStat() {
    const st = S.stat, [from, to, label] = statRange(st.period, st.anchor), list = takers(from, to);
    const times = list.reduce((n, t) => n + t.times, 0), qty = list.reduce((n, t) => n + t.qty, 0), value = list.reduce((n, t) => n + t.value, 0);
    const top = list[0], max = top?.times || 1, oldest = S.moves.reduce((d, m) => (!d || m.date < d ? m.date : d), "");
    return `
      <div class="sp-filters">
        <div class="sp-seg" role="group" aria-label="ช่วงเวลา / Period">${Object.entries(STAT_PERIODS).map(([k, [a, b]]) => `<button type="button" data-act="stat-period" data-period="${k}" aria-pressed="${st.period === k}">${a} / ${b}</button>`).join("")}</div>
        <span class="sp-row sp-stat-nav"><button type="button" class="sp-btn" data-act="stat-step" data-step="-1" title="ก่อนหน้า / Previous">◀</button><b class="sp-stat-label">${esc(label)}</b><button type="button" class="sp-btn" data-act="stat-step" data-step="1" title="ถัดไป / Next">▶</button><button type="button" class="sp-btn" data-act="stat-today">ปัจจุบัน / Now</button></span>
        <button type="button" class="sp-btn" data-act="stat-csv" ${list.length ? "" : "disabled"}>⬇ CSV</button>
        <label class="sp-search"><span>ค้นหาการเบิก / Search issues</span><input id="sp-sq" type="search" value="${esc(st.q)}" placeholder="ชื่อ รหัสพนักงาน รหัสหรือชื่ออะไหล่ / Name, employee ID, part code or name"></label>
      </div>
      <div class="sp-tiles sp-stat-kpis">
        <div class="sp-tile"><span>เบิกทั้งหมด / Issues</span><b>${fmt(times)} <small>ครั้ง / times</small></b></div>
        <div class="sp-tile"><span>ผู้เบิก / People</span><b>${fmt(list.length)} <small>คน / people</small></b></div>
        <div class="sp-tile"><span>จำนวนรวม / Total qty</span><b>${fmt(qty, 3)}</b></div>
        <div class="sp-tile"><span>มูลค่า / Value</span><b>${baht(value)}</b></div>
        <div class="sp-tile"><span>เบิกมากที่สุด / Top taker</span><b class="sp-tk-top">${top ? `${esc(top.name)}${top.id ? ` <small>${esc(top.id)}</small>` : ""}` : "–"}</b></div>
      </div>
      ${oldest && from < oldest ? `<p class="sp-note">ข้อมูลที่โหลดเริ่มที่ / Loaded data starts on ${dmyOf(oldest)}</p>` : ""}
      ${list.length ? `<section class="sp-card"><h3>อันดับผู้เบิก / Ranking <small>${esc(label)} · กดชื่อเพื่อดูรายการ / Click a name for the parts</small></h3>
        <ol class="sp-takers">${list.slice(0, 100).map((t, i) => `<li><details><summary>
          <span class="sp-rk${i < 3 ? ` top${i + 1}` : ""}">${i + 1}</span>
          <span class="sp-tk-name"><b>${esc(t.name)}</b>${t.id ? ` <small>${esc(t.id)}</small>` : ""}<small>ล่าสุด / last ${dmyOf(t.last)}</small></span>
          <span class="sp-tk-bar" aria-hidden="true"><i style="width:${Math.max(2, (t.times / max) * 100)}%"></i></span>
          <span class="sp-tk-n"><b>${fmt(t.times)}</b> <small>ครั้ง / times</small></span>
          <span class="sp-tk-n"><b>${fmt(t.qty, 3)}</b> <small>ชิ้น / qty</small></span>
          <span class="sp-tk-n"><b>${fmt(t.parts.size)}</b> <small>รายการ / items</small></span>
        </summary>
        <table class="sp-table sp-tk-parts"><thead><tr><th>รหัส / Code</th><th>ชื่อ / Name</th><th class="n">ครั้ง / Times</th><th class="n">จำนวน / Qty</th></tr></thead><tbody>
        ${[...t.parts.values()].sort((a, b) => b.qty - a.qty).map((x) => `<tr><td><b>${esc(x.code)}</b></td><td>${esc(x.name)}</td><td class="n">${fmt(x.times)}</td><td class="n">${fmt(x.qty, 3)} <small>${esc(x.unit)}</small></td></tr>`).join("")}
        </tbody></table></details></li>`).join("")}</ol>
        ${list.length > 100 ? `<p class="sp-more">แสดง 100 อันดับแรก จาก ${fmt(list.length)} คน (ดูทั้งหมดใน CSV) / Showing the top 100 of ${fmt(list.length)} people (all in the CSV)</p>` : ""}</section>`
        : `<p class="sp-empty">${st.q ? "ไม่พบการเบิกที่ค้นหา ลองคำอื่นหรือเปลี่ยนช่วงเวลา / No matching issues: try another word or period" : "ไม่มีการเบิกในช่วงนี้ / No issues in this period"}</p>`}
      ${st.period === "day" ? "" : statDaily(from, to)}
      ${st.q || st.period === "day" ? statRecords(from, to) : ""}`;
  }
  // Issues day by day over the period, newest first; a day opens that day's issues.
  function statDaily(from, to) {
    const days = new Map();
    statMoves(from, to).forEach((m) => {
      const d = days.get(m.date) || { date: m.date, times: 0, qty: 0, value: 0, people: new Map(), parts: new Set() };
      const t = takerOf(m.by), key = t.id || t.name.toLowerCase(), pp = d.people.get(key) || { name: t.name, times: 0 };
      d.times++; d.qty += m.qty; d.value += m.qty * (m.unitCost || 0); d.parts.add(m.partId);
      pp.times++; d.people.set(key, pp); days.set(m.date, d);
    });
    if (!days.size) return "";
    const rows = [...days.values()].sort((a, b) => b.date.localeCompare(a.date)), max = Math.max(...rows.map((d) => d.times));
    const wd = ["อา. / Sun", "จ. / Mon", "อ. / Tue", "พ. / Wed", "พฤ. / Thu", "ศ. / Fri", "ส. / Sat"];
    return `<section class="sp-card"><h3>การเบิกประจำวัน / Daily issues <small>${fmt(rows.length)} วัน / days · เฉลี่ย / average ${fmt(rows.reduce((n, d) => n + d.times, 0) / rows.length, 1)} ครั้งต่อวัน / per day · กดวันที่เพื่อดูรายการ / Click a day for its issues</small></h3>
      <div class="sp-scroll"><table class="sp-table sp-daily"><thead><tr><th>วันที่ / Date</th><th class="n">เบิก / Issues</th><th></th><th class="n">ผู้เบิก / People</th><th class="n">จำนวน / Qty</th><th class="n">รายการ / Items</th><th class="n">มูลค่า / Value</th><th>เบิกมากที่สุด / Top taker</th></tr></thead><tbody>
      ${rows.map((d) => { const top = [...d.people.values()].sort((a, b) => b.times - a.times)[0]; return `<tr class="sp-click" data-act="stat-day" data-date="${d.date}" title="ดูรายการวันนี้ / See this day's issues">
        <td data-l="วันที่ / Date"><b>${dmy(d.date)}</b> <small>${wd[new Date(`${d.date}T00:00:00`).getDay()]}</small></td>
        <td class="n" data-l="เบิก / Issues"><b>${fmt(d.times)}</b></td>
        <td class="sp-daily-bar" aria-hidden="true"><i style="width:${Math.max(3, (d.times / max) * 100)}%"></i></td>
        <td class="n" data-l="ผู้เบิก / People">${fmt(d.people.size)}</td><td class="n" data-l="จำนวน / Qty">${fmt(d.qty, 3)}</td>
        <td class="n" data-l="รายการ / Items">${fmt(d.parts.size)}</td><td class="n" data-l="มูลค่า / Value">${baht(d.value)}</td>
        <td data-l="เบิกมากที่สุด / Top taker">${esc(top.name)} <small>${fmt(top.times)} ครั้ง / times</small></td></tr>`; }).join("")}
      </tbody></table></div></section>`;
  }
  // The issues of a search, or of one day, newest first.
  function statRecords(from, to) {
    const rows = statMoves(from, to).slice().sort((a, b) => (b.date + (b.at || "")).localeCompare(a.date + (a.at || "")));
    if (!rows.length) return "";
    return `<section class="sp-card"><h3>${S.stat.q ? "รายการเบิกที่ค้นหา / Matching issues" : "รายการเบิกวันนี้ / Issues on this day"} <small>${fmt(rows.length)} รายการ / records</small></h3>
      <div class="sp-scroll"><table class="sp-table sp-hist"><thead><tr><th>วันที่ / Date</th><th>ผู้เบิก / Taken by</th><th>รหัส / Code</th><th>ชื่อ / Name</th><th class="n">จำนวน / Qty</th><th>ใช้กับ / For</th><th>หมายเหตุ / Note</th></tr></thead><tbody>
      ${rows.slice(0, 300).map((m) => { const t = takerOf(m.by), p = partById(m.partId); return `<tr class="sp-click" data-row-id="${esc(m.partId)}" title="กดเพื่อดูอะไหล่ / Click for the part">
        <td data-l="วันที่ / Date">${dmy(m.date)} <small>${esc(String(m.at || "").slice(11, 16))}</small></td>
        <td data-l="ผู้เบิก / Taken by"><b>${esc(t.name)}</b>${t.id ? ` <small>${esc(t.id)}</small>` : ""}</td>
        <td data-l="รหัส / Code"><b>${esc(m.code)}</b></td><td data-l="ชื่อ / Name">${esc(m.name || p?.name || "")}</td>
        <td class="n" data-l="จำนวน / Qty">${fmt(m.qty, 3)} <small>${esc(p?.unit || "")}</small></td>
        <td data-l="ใช้กับ / For">${esc(m.refNo || "–")}</td><td data-l="หมายเหตุ / Note"><small>${esc(m.note || "")}</small></td></tr>`; }).join("")}
      </tbody></table></div>${rows.length > 300 ? `<p class="sp-more">แสดง 300 รายการล่าสุด จาก ${fmt(rows.length)} (ดูทั้งหมดใน CSV) / Showing the latest 300 of ${fmt(rows.length)} (all in the CSV)</p>` : ""}</section>`;
  }
  function statCsv() {
    const [from, to] = statRange(S.stat.period, S.stat.anchor);
    if (clean(S.stat.q) || S.stat.period === "day") { exportMoves(statMoves(from, to)); return; }
    download(`spare-part-takers-${from}-${to}.csv`, [["อันดับ / rank", "ชื่อ / name", "รหัสพนักงาน / employee ID", "ครั้ง / times", "จำนวน / qty", "รายการ / items", "มูลค่า / value", "ล่าสุด / last", "อะไหล่ที่เบิก / parts taken"],
      ...takers(from, to).map((t, i) => [i + 1, t.name, t.id, t.times, t.qty, t.parts.size, t.value, t.last, [...t.parts.values()].map((x) => `${x.code} × ${x.qty}`).join("; ")])]);
  }

  // ---------- history ----------
  function histRows() {
    const q = S.hq.toLowerCase();
    return S.moves.filter((m) => m.date >= S.hfrom && m.date <= S.hto && (!S.htype || m.type === S.htype)
      && (!q || [m.code, m.name, m.refNo, m.reason, m.by, m.note].join(" ").toLowerCase().includes(q))).slice().reverse();
  }
  function viewHistory() {
    const rows = histRows();
    const outs = rows.filter((m) => m.type === "out"), ins = rows.filter((m) => m.type === "in");
    return `
      <div class="sp-filters">
        <label><span>ตั้งแต่ / From</span><input type="date" id="sp-hfrom" value="${esc(S.hfrom)}"></label>
        <label><span>ถึง / To</span><input type="date" id="sp-hto" value="${esc(S.hto)}"></label>
        <label><span>ประเภท / Type</span><select id="sp-htype"><option value="">ทั้งหมด / All</option>${Object.entries(TYPES).map(([k, [th, en]]) => `<option value="${k}" ${S.htype === k ? "selected" : ""}>${th} / ${en}</option>`).join("")}</select></label>
        <label class="sp-search"><span>ค้นหา / Search</span><input id="sp-hq" type="search" value="${esc(S.hq)}" placeholder="รหัส แม่พิมพ์ เครื่อง ผู้เบิก / Code, die, machine, person"></label>
        <button type="button" class="sp-btn" data-act="export-moves">⬇ CSV</button>
      </div>
      <p class="sp-count">${rows.length} รายการ · เบิก / issued ${outs.length} (${baht(outs.reduce((s, m) => s + m.qty * m.unitCost, 0))}) · รับเข้า / received ${ins.length} (${baht(ins.reduce((s, m) => s + m.qty * m.unitCost, 0))})</p>
      ${movesTable(rows.slice(0, 1000))}${rows.length > 1000 ? `<p class="sp-more">แสดง 1,000 รายการล่าสุด ดาวน์โหลด CSV เพื่อดูทั้งหมด / Showing the latest 1,000; download the CSV for all</p>` : ""}`;
  }
  function movesTable(rows) {
    if (!rows.length) return `<p class="sp-empty">ไม่มีรายการ / No moves</p>`;
    return `<div class="sp-scroll"><table class="sp-table"><thead><tr><th>วันที่ / Date</th><th>ประเภท / Type</th><th>อะไหล่ / Part</th><th class="n">จำนวน / Qty</th><th class="n">คงเหลือ / Stock</th><th>ใช้กับ · อ้างอิง / For · Ref.</th><th>เหตุผล / Reason</th><th>โดย / By</th></tr></thead><tbody>
      ${rows.map((m) => `<tr><td data-l="วันที่ / Date">${dmy(m.date)}<small>${esc(String(m.at || "").slice(11, 16))}</small></td><td data-l="ประเภท / Type"><span class="sp-type t-${esc(m.type)}">${esc(TYPES[m.type]?.[0] || m.type)} / ${esc(TYPES[m.type]?.[1] || "")}</span></td>
      <td data-l="อะไหล่ / Part"><b>${esc(m.code)}</b><small>${esc(m.name)}</small></td><td class="n" data-l="จำนวน / Qty">${m.type === "out" ? "−" : m.qty > 0 ? "+" : ""}${fmt(m.qty, 3)}</td><td class="n" data-l="คงเหลือ / Stock">${fmt(m.stockAfter, 3)}</td>
      <td data-l="ใช้กับ / For">${m.refType ? `<em>${esc(REF[m.refType]?.[1] || "")}</em> ` : ""}${esc(m.refNo) || "–"}</td><td data-l="เหตุผล / Reason">${esc(m.reason) || "–"}${m.note ? `<small>${esc(m.note)}</small>` : ""}</td><td data-l="โดย / By">${esc(m.by)}</td></tr>`).join("")}
      </tbody></table></div>`;
  }

  // ---------- import / export ----------
  function viewImport() {
    return `
      <div class="sp-two">
        <section class="sp-card"><h3>นำเข้ารายการอะไหล่ / Import parts</h3>
          <p>ใช้ไฟล์ CSV จาก Excel (บันทึกเป็น CSV UTF-8) หัวคอลัมน์ตามแบบฟอร์ม รหัสที่มีอยู่แล้วจะถูกแก้ไขรายละเอียด แต่ไม่เปลี่ยนยอดคงเหลือ (ปรับยอดด้วย "ตรวจนับ") / Use a CSV file saved from Excel (CSV UTF-8) with the template's headers. Existing codes get their details updated but keep their stock (change stock with a Count).</p>
          <div class="sp-row"><button type="button" class="sp-btn" data-act="template">⬇ แบบฟอร์ม / Template CSV</button>
          <label class="sp-btn sp-file">⬆ เลือกไฟล์ / Choose file<input type="file" id="sp-file" accept=".csv,text/csv"></label></div>
          <div id="sp-preview"></div>
        </section>
        <section class="sp-card"><h3>ส่งออก / Export</h3>
          <div class="sp-col">
            <button type="button" class="sp-btn" data-act="export-stock">⬇ รายการและยอดคงเหลือทั้งหมด / All parts and stock (CSV)</button>
            <button type="button" class="sp-btn" data-act="export-reorder">⬇ รายการที่ต้องสั่งซื้อ / Purchase list (CSV)</button>
            <button type="button" class="sp-btn" data-act="export-moves-all">⬇ ประวัติเข้า-ออก 400 วัน / Moves, last 400 days (CSV)</button>
          </div>
          <h3>หมวดอะไหล่ / Categories</h3>
          <ul class="sp-cats">${Object.entries(CATS).map(([k, [th, en]]) => `<li><code>${k}</code> ${th} / ${en}</li>`).join("")}</ul>
        </section>
      </div>`;
  }
  function csvCell(v) { const s = String(v ?? ""); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
  function download(name, rows) {
    const blob = new Blob(["﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const headRow = () => FIELDS.map((f) => `${FIELD_TH[f]} / ${f}`);
  function parseCsv(text) {
    const rows = []; let row = [], cell = "", q = false;
    text = text.replace(/^﻿/, "");
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((x) => clean(x)));
  }
  function csvToParts(text) {
    const rows = parseCsv(text);
    if (rows.length < 2) throw new Error("ไฟล์ไม่มีข้อมูล / The file has no data rows");
    const idx = rows[0].map((h) => { const tokens = String(h).toLowerCase().split(/[^a-z]+/).filter(Boolean); return FIELDS.find((f) => tokens.includes(f.toLowerCase())) || ""; });
    if (!idx.includes("code") || !idx.includes("name")) throw new Error("ไม่พบคอลัมน์ code และ name / The code and name columns are missing");
    const catKey = (v) => { const s = clean(v).toLowerCase(); return Object.keys(CATS).find((k) => k === s || CATS[k][0].toLowerCase() === s || CATS[k][1].toLowerCase() === s || s.startsWith(CATS[k][0].toLowerCase())) || "other"; };
    return rows.slice(1).map((r) => { const o = {}; idx.forEach((f, i) => { if (f) o[f] = clean(r[i]); }); if ("category" in o) o.category = catKey(o.category); return o; }).filter((o) => o.code || o.name);
  }

  // ---------- dialogs ----------
  const dlg = () => root.querySelector("#sp-dialog");
  // Only administrators set the area: the button shows for an admin session, and the backend checks the account.
  const session = () => { try { return JSON.parse(localStorage.getItem("oee-production-session-v1") || "null"); } catch { return null; } };
  const isAdmin = () => session()?.role === "admin";
  // The admin's sign-in token while it is still valid (7 days), else "".
  const adminLive = () => {
    const t = session()?.dieSyncToken;
    if (!t || !isAdmin()) return "";
    try { return JSON.parse(atob(t.split(".")[0].replace(/-/g, "+").replace(/_/g, "/"))).e > Date.now() ? t : ""; } catch { return ""; }
  };
  async function adminSignIn(user, pass) {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pass));
    const ans = await rawCall("POST", { action: "signIn", payload: { username: clean(user).toLowerCase(), passwordHash: [...new Uint8Array(bytes)].map((x) => x.toString(16).padStart(2, "0")).join("") } });
    if (ans.session?.role !== "admin" || !ans.session?.dieSyncToken) throw new Error("บัญชีนี้ไม่มีสิทธิ์ผู้ดูแล / Not an administrator account");
    try { localStorage.setItem("oee-production-session-v1", JSON.stringify(ans.session)); } catch {}
    return ans.session;
  }
  function viewAdminLogin() {
    return `<section class="sp-card sp-admin-login"><h3>🔒 เฉพาะผู้ดูแลระบบ / Administrators only</h3>
      <p class="sp-note">ข้อมูลคลังอะไหล่ทั้งหมด (สต็อก ประวัติ สั่งซื้อ คำขอเบิก) ดูได้เฉพาะ Admin เข้าสู่ระบบด้วยบัญชี Admin ของ JRTL-PS / The whole store (stock, history, orders, requests) is for administrators only. Sign in with your JRTL-PS admin account.</p>
      <p class="sp-note">พนักงานที่จะเบิกของ ใช้ <a href="${BASE}spare-parts-self.html">หน้าเบิกด้วยตนเอง / Self-service page</a></p>
      <div class="sp-fgrid">
        ${field("ชื่อผู้ใช้ / Username", `<input id="sp-au" class="sp-input" autocomplete="username" value="${esc(session()?.username || "")}">`)}
        ${field("รหัสผ่าน / Password", `<input id="sp-ap" class="sp-input" type="password" autocomplete="current-password">`)}
      </div>
      <p class="sp-bad sp-admin-err"></p>
      <button type="button" class="sp-btn sp-primary sp-big" data-act="admin-in">เข้าสู่ระบบ / Sign in</button></section>`;
  }
  let adminToken = ""; // from signing in again inside the dialog; kept in memory only
  function geoButton() {
    const b = root?.querySelector('[data-act="geo"]');
    if (b) b.hidden = !isAdmin();
    if (b) b.innerHTML = `📍 พื้นที่เบิก GPS / Issue area${S.geo?.on ? ` <small class="sp-geo-on">เปิด / on</small>` : ""}`;
  }
  function geoDialog() {
    if (!isAdmin()) return;
    const g = S.geo || {};
    let admin = null;
    const send = async (action, payload) => {
      try { return await rawCall("POST", { action, payload: { ...payload, token: adminToken || session()?.dieSyncToken || "" } }); }
      catch (e) {
        if (!/SYNC_LOGIN_REQUIRED/.test(e.message)) throw e;
        adminToken = ""; form.querySelector(".sp-geo-login").hidden = false; form.elements.adminPass.focus();
        throw new Error("ยืนยันบัญชี Admin อีกครั้งด้านบน แล้วกดใหม่ / Confirm your admin account above, then try again");
      }
    };
    const signIn = async () => {
      const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(f(form, "adminPass")));
      const ans = await rawCall("POST", { action: "signIn", payload: { username: clean(f(form, "adminUser")), passwordHash: [...new Uint8Array(bytes)].map((x) => x.toString(16).padStart(2, "0")).join("") } });
      if (ans.session?.role !== "admin" || !ans.session?.dieSyncToken) throw new Error("บัญชีนี้ไม่มีสิทธิ์ผู้ดูแล / Not an administrator account");
      adminToken = ans.session.dieSyncToken; form.elements.adminPass.value = ""; form.querySelector(".sp-geo-login").hidden = true;
      fill((await send("setSpareGeofence", { readOnly: true })).geo);
    };
    const trustedHtml = () => admin ? `<div class="wide"><p class="sp-note"><b>เครื่องที่อนุญาตโดยไม่ใช้ GPS / Trusted devices (no GPS needed)</b></p>${admin.trusted.length ? `<ul class="sp-geo-trust">${admin.trusted.map((t) => `<li><span><b>${esc(t.label)}</b> <small>${esc(String(t.at).replace("T", " ").slice(0, 16))} · ${esc(t.by)}</small></span><button type="button" class="sp-btn sm" data-geo-untrust="${esc(t.id)}">ลบ / Remove</button></li>`).join("")}</ul>` : `<p class="sp-note">ยังไม่มี / None yet</p>`}</div>` : "";
    openDialog(`<h3>📍 พื้นที่เบิก (GPS) / Issue area (GPS)</h3>
      <p class="sp-note">เมื่อเปิด การเบิก รับเข้า และตรวจนับ ทำได้เฉพาะในรัศมีรอบโรงงาน ใช้ตำแหน่งจากมือถือ ป้องกันการนำ QR ไปเบิกจากที่อื่น คอมพิวเตอร์ในคลังที่ไม่มี GPS ให้กด "อนุญาตเครื่องนี้" / When on, issues, receipts and counts only work within the radius around the factory, using the phone's location, so a QR label taken elsewhere cannot be used. For a store computer without GPS, press "Trust this device".</p>
      <p class="sp-note">สถานะ / Status: <b>${g.on ? `เปิด รัศมี ${fmt(g.radius)} ม. / On, radius ${fmt(g.radius)} m` : "ปิด / Off"}</b>${g.updatedAt ? ` · ${esc(String(g.updatedAt).replace("T", " ").slice(0, 16))} ${esc(g.updatedBy)}` : ""}</p>
      <div class="sp-fgrid">
      <div class="wide sp-geo-login" hidden><p class="sp-note"><b>ยืนยันบัญชีผู้ดูแล / Confirm your admin account</b></p><div class="sp-fgrid">
      ${field("ชื่อผู้ใช้ / Username", `<input name="adminUser" autocomplete="username" value="${esc(session()?.username || "")}">`)}
      ${field("รหัสผ่าน / Password", `<input name="adminPass" type="password" autocomplete="current-password">`)}
      <div class="wide sp-row"><button type="button" class="sp-btn" data-geo="login">🔓 ยืนยัน / Confirm</button></div></div></div>
      <label class="sp-check wide sp-geo-switch"><input name="on" type="checkbox" ${g.on ? "checked" : ""}> <span>เปิดใช้การจำกัดพื้นที่ / Turn the issue area on</span></label>
      ${field("ละติจูด / Latitude", `<input name="lat" inputmode="decimal" placeholder="13.xxxxxx">`)}
      ${field("ลองจิจูด / Longitude", `<input name="lng" inputmode="decimal" placeholder="100.xxxxxx">`)}
      <div class="wide sp-row"><button type="button" class="sp-btn" data-geo="here">📍 ใช้ตำแหน่งที่ยืนอยู่ (ยืนกลางโรงงาน) / Use where I stand (stand in the middle of the factory)</button><span class="sp-note sp-geo-here"></span></div>
      ${field("รัศมี (เมตร) / Radius (m)", `<input name="radius" type="number" min="30" max="5000" step="10" value="${g.radius || 300}" required>`)}
      <div class="wide sp-row"><button type="button" class="sp-btn" data-geo="trust">💻 อนุญาตเครื่องนี้ (ไม่ต้องใช้ GPS) / Trust this device (no GPS)</button>${deviceToken() ? `<span class="sp-note">✓ เครื่องนี้ได้รับอนุญาตแล้ว / This device is trusted</span>` : ""}</div>
      <div class="wide sp-geo-list"></div>
      </div>${btns("บันทึก / Save")}`, async (form) => {
      const ans = await send("setSpareGeofence", { on: form.elements.on.checked, lat: f(form, "lat"), lng: f(form, "lng"), radius: f(form, "radius") });
      S.geo = { on: ans.geo.on, radius: ans.geo.radius, updatedAt: ans.geo.updatedAt, updatedBy: ans.geo.updatedBy };
      geoButton();
      toast(ans.geo.on ? `เปิดพื้นที่เบิก รัศมี ${fmt(ans.geo.radius)} ม. / Issue area on, radius ${fmt(ans.geo.radius)} m` : "ปิดพื้นที่เบิก / Issue area off");
    });
    const form = dlg().querySelector("form"), err = form.querySelector(".sp-derr");
    const fill = (a) => { admin = a; if (a.lat != null && a.lat !== "") { form.elements.lat.value = a.lat; form.elements.lng.value = a.lng; } if (a.radius) form.elements.radius.value = a.radius; form.elements.on.checked = !!a.on; form.querySelector(".sp-geo-list").innerHTML = trustedHtml(); };
    form.onclick = async (e) => {
      const b = e.target.closest("[data-geo],[data-geo-untrust]");
      if (!b) return;
      err.textContent = ""; b.disabled = true;
      try {
        if (b.dataset.geo === "here") {
          const here = form.querySelector(".sp-geo-here"); here.textContent = "กำลังหาตำแหน่ง… / Finding your location…";
          const pos = await getPos(true);
          form.elements.lat.value = pos.lat.toFixed(6); form.elements.lng.value = pos.lng.toFixed(6);
          here.textContent = `แม่นยำ ±${pos.acc} ม. / accurate to ±${pos.acc} m`;
        } else if (b.dataset.geo === "login") {
          await signIn();
        } else if (b.dataset.geo === "trust") {
          const label = prompt("ชื่อเครื่องนี้ เช่น คอมคลัง 1 / Name for this device, e.g. Store PC 1", "Store PC");
          if (label == null) return;
          const ans = await send("trustSpareDevice", { label });
          try { localStorage.setItem(DEVICE_KEY, ans.token); } catch {}
          fill(ans.settings); toast("อนุญาตเครื่องนี้แล้ว / This device is trusted");
        } else if (b.dataset.geoUntrust) {
          const ans = await send("trustSpareDevice", { remove: b.dataset.geoUntrust });
          fill(ans.settings);
        }
      } catch (ex) { err.textContent = ex.message; }
      finally { b.disabled = false; }
    };
    form.onkeydown = (e) => { if (e.key === "Enter" && e.target.closest(".sp-geo-login")) { e.preventDefault(); form.querySelector('[data-geo="login"]').click(); } };
    // The saved centre, radius and trusted devices.
    send("setSpareGeofence", { readOnly: true }).then((ans) => { if (!form.querySelector(".sp-geo-list")) return; if (f(form, "lat")) { admin = ans.geo; form.querySelector(".sp-geo-list").innerHTML = trustedHtml(); } else fill(ans.geo); }).catch((ex) => { if (form.querySelector(".sp-geo-login")) err.textContent = ex.message; });
  }
  function openDialog(html, onSubmit) {
    const d = dlg(), form = d.querySelector("form");
    form.onclick = null; form.onchange = null; form.onkeydown = null;
    const needBy = !by() && /value="ok"/.test(html);
    form.innerHTML = html.replace(/(<div class="sp-dbtns">)/, needBy ? `<label class="sp-f sp-byf"><span>ผู้บันทึก (ชื่อคุณ) / Recorded by (your name) *</span><input name="_by" maxlength="120" autocomplete="name" required></label>$1` : "$1") + `<p class="sp-derr" role="alert"></p>`;
    fillFaces(form);
    form.onsubmit = async (e) => {
      if (e.submitter?.value === "cancel") return;
      e.preventDefault();
      const err = form.querySelector(".sp-derr"), btn = form.querySelector('button[value="ok"]');
      err.textContent = "";
      const typed = clean(form.elements._by?.value);
      if (typed) { root.querySelector("#sp-by").value = typed; try { localStorage.setItem(BY_KEY, typed); } catch {} }
      if (!by()) { err.textContent = "กรุณาใส่ชื่อผู้บันทึก / Enter your name in “Recorded by”"; form.elements._by?.focus(); return; }
      btn.disabled = true; const old = btn.textContent; btn.textContent = "กำลังบันทึก… / Saving…";
      try { await onSubmit(form); d.close(); render(); }
      catch (ex) { err.textContent = ex.message; }
      finally { btn.disabled = false; btn.textContent = old; }
    };
    if (typeof d.showModal === "function") d.showModal(); else d.setAttribute("open", "");
    form.querySelector("[autofocus]")?.focus();
  }
  const f = (form, name) => form.elements[name]?.value ?? "";
  const btns = (ok) => `<div class="sp-dbtns"><button type="submit" value="cancel" class="sp-btn" formnovalidate>ยกเลิก / Cancel</button><button type="submit" value="ok" class="sp-btn sp-primary">${ok}</button></div>`;
  const field = (label, input, wide) => `<label class="sp-f${wide ? " wide" : ""}"><span>${label}</span>${input}</label>`;

  function partDialog(id) {
    const p = id ? partById(id) : null;
    const v = (k, d = "") => esc(p ? p[k] ?? d : d);
    openDialog(`<h3>${p ? `แก้ไขอะไหล่ / Edit part · ${esc(p.code)}` : "เพิ่มอะไหล่ / Add part"}</h3><div class="sp-fgrid">
      ${field("รหัสอะไหล่ / Part code *", `<input name="code" required maxlength="120" value="${v("code")}" ${p ? "" : "autofocus"} placeholder="เช่น / e.g. PN-0640">`)}
      ${field("ชื่ออะไหล่ / Part name *", `<input name="name" required maxlength="200" value="${v("name")}" placeholder="เช่น Punch Ø6.4 / e.g. Punch Ø6.4">`, true)}
      ${field("หมวด / Category", `<select name="category">${Object.keys(CATS).map((k) => `<option value="${k}" ${(p?.category || "die") === k ? "selected" : ""}>${catLabel(k)}</option>`).join("")}</select>`)}
      ${field("สเปค · วัสดุ · ขนาด / Spec · material · size", `<input name="spec" maxlength="300" value="${v("spec")}" placeholder="SKD11, HRC 58-60, Ø6.4 x 60L">`, true)}
      ${field("หน่วย / Unit", `<input name="unit" list="sp-dl-unit" maxlength="20" value="${v("unit", "ชิ้น / pcs")}">`)}
      ${field("ที่เก็บ / Location", `<input name="location" list="sp-dl-location" maxlength="80" value="${v("location")}" placeholder="ตู้ A ชั้น 2 / Cabinet A-2">`)}
      ${p ? field("คงเหลือ / Stock", `<input value="${fmt(p.stock, 3)} (เปลี่ยนด้วย รับ/เบิก/นับ / change with In/Out/Count)" disabled>`) : field("สต็อกเริ่มต้น / Opening stock", `<input name="stock" type="number" min="0" step="any" value="0">`)}
      ${field("จุดสั่งซื้อ (ต่ำสุด) / Reorder point (min)", `<input name="minStock" type="number" min="0" step="any" value="${v("minStock", 0)}">`)}
      ${field("สต็อกสูงสุด / Max stock", `<input name="maxStock" type="number" min="0" step="any" value="${v("maxStock", 0)}">`)}
      ${field("ขีดจำกัดการเบิกต่อคน (0 = ไม่จำกัด) / Issue limit per person (0 = none)", `<span class="sp-row"><input name="issueLimit" type="number" min="0" step="any" value="${v("issueLimit", 0)}"><select name="limitPeriod" aria-label="ต่อ / Per">${Object.entries(PERIODS).map(([k, [a, b]]) => `<option value="${k}" ${(p?.limitPeriod || "day") === k ? "selected" : ""}>ต่อ${a} / per ${b}</option>`).join("")}</select></span>`)}
      ${field("ราคาต่อหน่วย (บาท) / Unit cost (THB)", `<input name="unitCost" type="number" min="0" step="any" value="${v("unitCost", 0)}">`)}
      ${field("ผู้ขาย / Supplier", `<input name="supplier" list="sp-dl-supplier" maxlength="120" value="${v("supplier")}">`)}
      ${field("ระยะรอของ (วัน) / Lead time (days)", `<input name="leadDays" type="number" min="0" step="1" value="${v("leadDays", 0)}">`)}
      ${field("ใช้กับแม่พิมพ์ / เครื่อง / Used for dies or machines", `<input name="usedFor" list="sp-dl-usedfor" maxlength="500" value="${v("usedFor")}" placeholder="D25.TL.072, 13# 110T">`, true)}
      ${field("หมายเหตุ / Note", `<textarea name="note" rows="2" maxlength="1000">${v("note")}</textarea>`, true)}
      ${p ? `<div class="wide">${photoStrip(p)}<button type="button" class="sp-btn" data-photos-for="${esc(p.id)}">📷 เพิ่ม / จัดการรูป · Add or manage photos</button></div>` : `<p class="sp-note wide">บันทึกก่อน แล้วกด 📷 รูป เพื่อเพิ่มรูป / Save first, then use 📷 Photo to add pictures</p>`}
      ${p ? `<label class="sp-check wide"><input type="checkbox" name="inactive" ${p.active ? "" : "checked"}> ปิดใช้งาน (ไม่ใช้แล้ว) / Inactive (no longer used)</label>` : ""}
      </div>${btns("บันทึก / Save")}`, async (form) => {
      const part = Object.fromEntries(FIELDS.map((k) => [k, f(form, k)]));
      part.issueLimit = f(form, "issueLimit"); part.limitPeriod = f(form, "limitPeriod");
      if (p) { part.id = p.id; part.active = !form.elements.inactive.checked; }
      const ans = await call("POST", { action: "saveSparePart", payload: { part, by: by() } });
      const i = S.parts.findIndex((x) => x.id === ans.part.id);
      if (i >= 0) S.parts[i] = ans.part; else { S.parts.push(ans.part); if (ans.part.stock > 0) S.moves.push({ at: ans.part.createdAt, date: ans.part.createdAt.slice(0, 10), type: "count", partId: ans.part.id, code: ans.part.code, name: ans.part.name, qty: ans.part.stock, stockBefore: 0, stockAfter: ans.part.stock, refType: "", refNo: "", reason: "สต็อกเริ่มต้น / Opening stock", by: by(), note: "", unitCost: ans.part.unitCost }); }
      writeCache();
    });
  }

  // Die and machine parts must say which die or machine they are for; other categories need not.
  const needsRef = (p) => !!p && p.category === "die"; // only die parts must name the die
  const REF_LABEL = "เลขแม่พิมพ์ / เครื่อง / Die or machine no.";
  const refLabel = (need) => (need ? `${REF_LABEL} *` : `${REF_LABEL} (ไม่บังคับ / optional)`);
  function setRefNeed(input, need) {
    if (!input) return;
    input.required = need;
    const span = input.closest("label")?.querySelector("span");
    if (span) span.textContent = refLabel(need);
  }
  function moveDialog(type, id) {
    const p = id ? partById(id) : null;
    const [th, en] = TYPES[type];
    const refPick = type === "out" ? `
      ${field("ใช้กับ / For", `<select name="refType">${Object.entries(REF).map(([k, [a, b]]) => `<option value="${k}">${a} / ${b}</option>`).join("")}</select>`)}
      ${field(refLabel(!p || needsRef(p)), `<input name="refNo" list="sp-dl-die" maxlength="120" ${!p || needsRef(p) ? "required" : ""} placeholder="เช่น / e.g. D25.TL.072">`)}` :
      type === "in" ? `${field("เลขที่ PO / ใบส่งของ / PO or delivery no.", `<input name="refNo" maxlength="120">`)}${field("ราคาต่อหน่วยรอบนี้ (บาท) / Unit cost this time (THB)", `<input name="unitCost" type="number" min="0" step="any" placeholder="${p ? fmt(p.unitCost) : ""}">`)}` : "";
    openDialog(`<h3 class="t-${type}">${th} / ${en}</h3><div class="sp-fgrid">
      ${field("อะไหล่ (รหัส) / Part (code) *", `<input name="part" list="sp-dl-part" required value="${esc(p?.code || "")}" ${p ? "" : "autofocus"} placeholder="พิมพ์รหัสหรือชื่อ / Type code or name">`, true)}
      <p class="sp-pinfo wide"></p>
      ${field(type === "count" ? "นับได้จริง / Counted qty *" : "จำนวน / Quantity *", `<input name="qty" type="number" min="${type === "count" ? 0 : "0.001"}" step="any" required inputmode="decimal" ${p ? "autofocus" : ""}>`)}
      ${field("วันที่ / Date", `<input name="date" type="date" value="${today()}" max="${today()}">`)}
      ${refPick}
      ${field("เหตุผล / Reason", `<select name="reason">${REASONS[type].map((r) => `<option>${esc(r)}</option>`).join("")}</select>`)}
      ${field("หมายเหตุ / Note", `<input name="note" maxlength="1000" placeholder="${type === "out" ? "เลขใบแจ้งซ่อม Step ฯลฯ / Repair no., step…" : ""}">`, true)}
      </div>${btns(`บันทึก${th} / Save ${en.toLowerCase()}`)}`, async (form) => {
      const part = findPart(f(form, "part"));
      if (!part) throw new Error("ไม่พบรหัสอะไหล่นี้ / Unknown part code");
      const move = { type, partId: part.id, qty: f(form, "qty"), date: f(form, "date"), refType: f(form, "refType"), refNo: f(form, "refNo"), reason: f(form, "reason"), note: f(form, "note"), unitCost: f(form, "unitCost"), by: by() };
      const ans = await call("POST", { action: "moveSparePart", payload: { move } });
      const i = S.parts.findIndex((x) => x.id === ans.part.id); if (i >= 0) S.parts[i] = ans.part;
      S.moves.push(ans.move); writeCache();
      toast(`${th} / ${en}: ${ans.part.code} · คงเหลือ / stock ${fmt(ans.part.stock, 3)} ${ans.part.unit || ""}`);
    });
    const form = dlg().querySelector("form");
    const info = () => {
      const part = findPart(f(form, "part")), el = form.querySelector(".sp-pinfo");
      el.innerHTML = part ? `${photosOf(part).length ? `<img class="sp-thumb lg" ${imgAttr(photosOf(part)[0], 200)} alt="">` : ""}<b>${esc(part.name)}</b> · ${esc(part.spec)} · คงเหลือ / stock <b>${fmt(part.stock, 3)}</b> ${esc(part.unit)} ${chip(part)}${heldText(part)}${part.location ? ` · 📍 ${esc(part.location)}` : ""}` : "";
      const ref = form.elements.refNo;
      if (part && ref && type === "out") setRefNeed(ref, needsRef(part));
      if (part && ref && type === "out" && !ref.value && part.usedFor) ref.placeholder = part.usedFor.split(/[,;]/)[0].trim();
    };
    form.elements.part.addEventListener("input", info);
    form.elements.refType?.addEventListener("change", (e) => { form.elements.refNo.setAttribute("list", e.target.value === "machine" ? "sp-dl-machine" : "sp-dl-die"); });
    info();
  }
  function findPart(text) {
    const t = clean(text).toUpperCase();
    if (!t) return null;
    return active().find((p) => p.code.toUpperCase() === t) || active().find((p) => t.startsWith(`${p.code.toUpperCase()} `)) || (() => { const m = active().filter((p) => p.name.toUpperCase() === t); return m.length === 1 ? m[0] : null; })();
  }
  function cardDialog(id) {
    const p = partById(id);
    const list = S.moves.filter((m) => m.partId === id).slice().reverse();
    openDialog(`<h3>${esc(p.code)} · ${esc(p.name)}</h3>
      <p class="sp-pinfo">${catLabel(p.category)} · ${esc(p.spec)} · 📍 ${esc(p.location) || "–"} · คงเหลือ / stock <b>${fmt(p.stock, 3)}</b> ${esc(p.unit)} ${chip(p)}${heldText(p)}<br>ผู้ขาย / Supplier: ${esc(p.supplier) || "–"} · ใช้กับ / Used for: ${esc(p.usedFor) || "–"}<br><small>แก้ไขล่าสุด / Last change ${esc(String(p.updatedAt).replace("T", " ").slice(0, 16))} · ${esc(p.updatedBy)}</small></p>
      ${photoStrip(p)}${movesTable(list)}<div class="sp-dbtns"><button type="button" class="sp-btn" data-act="labels" data-id="${esc(p.id)}">🏷 ป้าย QR / QR label</button><button type="button" class="sp-btn" data-photos-for="${esc(p.id)}">📷 รูป / Photos</button><button type="submit" value="cancel" class="sp-btn" formnovalidate>ปิด / Close</button></div>`, async () => {});
  }
  function photoStrip(p) {
    const ids = photosOf(p);
    return ids.length ? `<div class="sp-photos">${ids.map((id) => `<a href="${isSheetPhoto(id) ? "#" : viewUrl(id)}" ${isSheetPhoto(id) ? `data-sp-full="${esc(id)}"` : `target="_blank" rel="noopener"`}><img ${imgAttr(id, 300)} alt="รูปอะไหล่ / Part photo" loading="lazy"></a>`).join("")}</div>` : "";
  }
  let photoWant = new Set(), photoTimer = 0;
  function fillPhotos(scope) {
    scope.querySelectorAll?.("img[data-sp-photo]").forEach((img) => {
      const id = img.dataset.spPhoto, hit = photoCache.get(id);
      if (hit) { if (img.getAttribute("src") !== hit) img.src = hit; } else photoWant.add(id);
    });
    if (photoWant.size && !photoTimer) photoTimer = setTimeout(fetchPhotos, 60);
  }
  async function fetchPhotos() {
    photoTimer = 0;
    const ids = [...photoWant]; photoWant = new Set();
    for (let i = 0; i < ids.length; i += 30) {
      const chunk = ids.slice(i, i + 30);
      chunk.forEach((id) => photoCache.set(id, BLANK));
      try {
        const ans = await call("GET", null, { action: "sparePartPhotos", ids: chunk.join(",") });
        chunk.forEach((id) => { if (ans.photos?.[id]) photoCache.set(id, ans.photos[id]); else photoCache.delete(id); });
      } catch { chunk.forEach((id) => photoCache.delete(id)); }
      chunk.forEach((id) => document.querySelectorAll(`img[data-sp-photo="${CSS.escape(id)}"]`).forEach((img) => { const v = photoCache.get(id); if (v && v !== BLANK) img.src = v; }));
    }
  }
  new MutationObserver((list) => { for (const m of list) m.addedNodes.forEach((n) => { if (n.nodeType === 1) { if (n.matches("img[data-sp-photo]")) fillPhotos(n.parentNode || n); else fillPhotos(n); } }); })
    .observe(document.documentElement, { childList: true, subtree: true });
  async function showFullPhoto(id) {
    const box = document.createElement("div");
    box.className = "sp-lightbox";
    box.innerHTML = `<p>กำลังโหลดรูป… / Loading photo…</p><button type="button" class="sp-btn">ปิด / Close</button>`;
    box.onclick = (e) => { if (e.target === box || e.target.closest("button")) box.remove(); };
    (dlg().open ? dlg() : document.body).append(box);
    try {
      const ans = await call("GET", null, { action: "sparePartPhotos", ids: id, kind: "full" });
      if (!ans.photos?.[id]) throw new Error("ไม่พบรูป / Photo not found");
      box.querySelector("p").outerHTML = `<img src="${esc(ans.photos[id])}" alt="รูปอะไหล่ / Part photo">`;
    } catch (e) { box.querySelector("p").textContent = e.message; }
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest?.("[data-sp-full]");
    if (a) { e.preventDefault(); showFullPhoto(a.dataset.spFull); }
  });
  function jpeg(bitmap, maxSide, limit) {
    let scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    for (let i = 0; i < 8; i++) {
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(bitmap.width * scale)); c.height = Math.max(1, Math.round(bitmap.height * scale));
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bitmap, 0, 0, c.width, c.height);
      const data = c.toDataURL("image/jpeg", i < 2 ? 0.8 : 0.7);
      if (data.length <= limit) return data;
      scale *= 0.8;
    }
    throw new Error("รูปใหญ่เกินไป / Photo too large");
  }
  async function compress(file) {
    if (!/^image\//.test(file.type)) throw new Error("ไฟล์นี้ไม่ใช่รูป / Not an image");
    const bitmap = await createImageBitmap(file);
    try {
      return { name: file.name || "photo.jpg", data: jpeg(bitmap, 1400, 190000), thumb: jpeg(bitmap, 240, 40000) };
    } finally { bitmap.close?.(); }
  }
  function photoDialog(id) {
    const p = partById(id);
    if (!p) return;
    const keep = new Set(photosOf(p)), added = [];
    openDialog(`<h3>📷 รูปอะไหล่ / Part photos · ${esc(p.code)}</h3><p class="sp-pinfo">${esc(p.name)} · ${esc(p.spec)}</p>
      <div class="sp-photo-edit"></div>
      <div class="sp-row"><label class="sp-btn sp-good sp-file">📷 ถ่ายรูป / Take photo<input type="file" accept="image/*" capture="environment" data-photo-in></label>
      <label class="sp-btn sp-file">🖼 เลือกรูป / Choose photos<input type="file" accept="image/*" multiple data-photo-in></label></div>
      <p class="sp-note">สูงสุด 6 รูปต่อรายการ เก็บใน Google Drive หรือ Google Sheet / Up to 6 photos per part, kept in Google Drive or the Google Sheet</p>
      ${btns("บันทึกรูป / Save photos")}`, async () => {
      const remove = photosOf(p).filter((x) => !keep.has(x));
      if (!added.length && !remove.length) return;
      const ans = await call("POST", { action: "saveSparePartPhotos", payload: { partId: p.id, add: added, remove, by: by() } });
      const i = S.parts.findIndex((x) => x.id === ans.part.id); if (i >= 0) S.parts[i] = ans.part;
      writeCache(); toast(`บันทึกรูปแล้ว / Photos saved: ${ans.part.code} (${photosOf(ans.part).length})`);
    });
    const form = dlg().querySelector("form"), box = form.querySelector(".sp-photo-edit"), err = form.querySelector(".sp-derr");
    const draw = () => {
      const old = photosOf(p).filter((x) => keep.has(x));
      box.innerHTML = old.length + added.length ? `<div class="sp-photos">${old.map((x) => `<span><img ${imgAttr(x, 300)} alt=""><button type="button" data-drop-old="${esc(x)}" title="ลบ / Remove">✕</button></span>`).join("")}${added.map((x, k) => `<span class="new"><img src="${x.data}" alt=""><button type="button" data-drop-new="${k}" title="ลบ / Remove">✕</button></span>`).join("")}</div>` : `<p class="sp-empty">ยังไม่มีรูป / No photos yet</p>`;
    };
    draw();
    form.onclick = (e) => {
      const o = e.target.closest("[data-drop-old]"), n = e.target.closest("[data-drop-new]");
      if (o) { keep.delete(o.dataset.dropOld); draw(); }
      if (n) { added.splice(Number(n.dataset.dropNew), 1); draw(); }
    };
    form.onchange = async (e) => {
      const input = e.target.closest("[data-photo-in]");
      if (!input) return;
      err.textContent = "";
      for (const file of [...input.files]) {
        if (keep.size + added.length >= 6) { err.textContent = "ใส่รูปได้สูงสุด 6 รูป / At most 6 photos"; break; }
        try { added.push(await compress(file)); } catch (ex) { err.textContent = ex.message; }
      }
      input.value = ""; draw();
    };
  }
  function toast(text) {
    const t = document.createElement("div"); t.className = "sp-toast"; t.textContent = text; root.append(t);
    setTimeout(() => t.remove(), 3500);
  }

  // ---------- install as an app ----------
  let installEvent = null;
  const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvent = e; setupInstall(); });
  addEventListener("appinstalled", () => { installEvent = null; setupInstall(); toast("ติดตั้งแอปแล้ว / App installed"); });
  function setupInstall() {
    const b = root?.querySelector('[data-act="install"]');
    if (!b) return;
    b.hidden = isStandalone() || !(installEvent || isIos());
    document.body.classList.toggle("sp-is-app", isStandalone());
  }
  async function install() {
    if (installEvent) { installEvent.prompt(); await installEvent.userChoice.catch(() => null); installEvent = null; setupInstall(); return; }
    openDialog(`<h3>ติดตั้งแอปบน iPhone / iPad · Install on iPhone / iPad</h3>
      <ol class="sp-steps"><li>เปิดหน้านี้ใน Safari / Open this page in Safari</li><li>กดปุ่มแชร์ <b>⬆︎</b> ด้านล่าง / Tap the Share button <b>⬆︎</b></li><li>เลือก <b>เพิ่มไปยังหน้าจอโฮม</b> / Choose <b>Add to Home Screen</b></li><li>กด <b>เพิ่ม</b> / Tap <b>Add</b></li></ol>
      <div class="sp-dbtns"><button type="submit" value="cancel" class="sp-btn" formnovalidate>ปิด / Close</button></div>`, async () => {});
  }

  // ---------- events ----------
  function onDialogClick(e) {
    const b = e.target.closest("[data-photos-for]");
    if (b) { const id = b.dataset.photosFor; dlg().close(); photoDialog(id); }
  }
  function onClick(e) {
    const b = e.target.closest("button[data-tab], button[data-act], tr[data-act]");
    if (!b) {
      const li = e.target.closest(".sp-rank li[data-id]");
      if (li && li.dataset.id && root.contains(li)) { cardDialog(li.dataset.id); return; }
      const tr = e.target.closest("tr[data-row-id]");
      if (tr && root.contains(tr) && !e.target.closest("a, input, select, textarea") && !String(getSelection?.() || "")) partDialog(tr.dataset.rowId);
      return;
    }
    if (!root.contains(b)) return;
    if (b.dataset.tab) { S.tab = b.dataset.tab; render(); return; }
    const id = b.dataset.id;
    switch (b.dataset.act) {
      case "reload": load(); break;
      case "more": S.limit += 300; render(); break;
      case "install": install(); break;
      case "track-days": S.trackDays = Number(b.dataset.days) || 90; render(); break;
      case "track-view": S.trackView = b.dataset.view || "least"; try { localStorage.setItem("jrtl-sp-track-view", S.trackView); } catch {} render(); break;
      case "move": if (!active().length) { partDialog(); break; } moveDialog(b.dataset.type, id); break;
      case "edit": partDialog(id); break;
      case "card": cardDialog(id); break;
      case "photos": photoDialog(id); break;
      case "filter": S.st = b.dataset.st; S.tab = "stock"; render(); break;
      case "template": download("spare-parts-template.csv", [headRow(), ["PN-0640", "Punch Ø6.4 x 60L", "die", "SKH51 HRC 60-62", "ชิ้น / pcs", "ตู้ A-2", "10", "4", "20", "350", "ABC Tooling", "14", "D25.TL.072", ""], ["SPR-2050", "Die spring 20x50 (heavy)", "die", "Yellow, ISO 10243", "ชิ้น / pcs", "ตู้ B-1", "30", "10", "60", "85", "", "7", "", ""], ["PX-SEN-M12", "Proximity sensor M12 PNP", "electrical", "", "ตัว / pcs", "ตู้ไฟฟ้า / E-cab", "3", "2", "6", "1200", "", "5", "13# 110T", ""]]); break;
      case "export-stock": download(`spare-parts-${today()}.csv`, [[...headRow(), "สถานะ / status", "มูลค่า / value"], ...S.parts.map((p) => [...FIELDS.map((k) => p[k]), STATUS[status(p)][1], p.stock * p.unitCost])]); break;
      case "export-reorder": download(`spare-parts-reorder-${today()}.csv`, [["รหัส / code", "ชื่อ / name", "สเปค / spec", "คงเหลือ / stock", "จุดสั่งซื้อ / min", "สูงสุด / max", "ควรสั่ง / order qty", "หน่วย / unit", "ราคาต่อหน่วย / unit cost", "รวม / total", "ผู้ขาย / supplier", "วันรอของ / lead days"], ...active().filter((p) => status(p) !== "ok").map((p) => [p.code, p.name, p.spec, p.stock, p.minStock, p.maxStock, reorderQty(p), p.unit, p.unitCost, reorderQty(p) * p.unitCost, p.supplier, p.leadDays])]); break;
      case "export-moves": exportMoves(histRows()); break;
      case "export-moves-all": exportMoves(S.moves); break;
      case "do-import": doImport(b); break;
      case "alarm": alarmDialog(); break;
      case "scan": scanDialog(); break;
      case "self-poster": selfPoster(); break;
      case "limits": limitsDialog(stockRows()); break;
      case "geo": geoDialog(); break;
      case "stat-period": S.stat.period = b.dataset.period; render(); break;
      case "stat-step": S.stat.anchor = statStep(S.stat.period, S.stat.anchor, Number(b.dataset.step)); render(); break;
      case "stat-today": S.stat.anchor = today(); render(); break;
      case "stat-csv": statCsv(); break;
      case "req-open": reqDialog(b.dataset.id); break;
      case "admin-in": (async () => {
        const err = root.querySelector(".sp-admin-err"); err.textContent = ""; b.disabled = true;
        try { await adminSignIn(root.querySelector("#sp-au").value, root.querySelector("#sp-ap").value); await load(); }
        catch (ex) { err.textContent = ex.message; } finally { b.disabled = false; }
      })(); break;
      case "stat-day": S.stat.period = "day"; S.stat.anchor = b.dataset.date; render(); root.querySelector(".sp-stat-nav")?.scrollIntoView({ block: "start", behavior: "smooth" }); break;
      case "labels": printLabels(b.dataset.id ? [partById(b.dataset.id)].filter(Boolean) : stockRows()); break;
      case "po-view": S.po.view = b.dataset.view; render(); break;
      case "po-status-view": S.po.status = b.dataset.st; render(); break;
      case "po-add": { const inp = root.querySelector("#sp-po-add"), p = findPart(inp?.value); if (!p) { toast("ไม่พบรหัสอะไหล่นี้ / Unknown part code"); break; } pickPart(p.id, true); S.po.view = "chosen"; render(); break; }
      case "po-all": root.querySelectorAll("[data-po-pick]").forEach((x) => pickPart(x.dataset.poPick, true)); render(); break;
      case "po-none": S.po.sel.clear(); render(); break;
      case "po-create": createPODialog(); break;
      case "po-print": { const po = S.pos.find((x) => x.id === id); if (po) printPOs([po]); break; }
      case "po-print-sel": printPOs(poShown().filter((po) => S.po.check.has(po.id)), true); break;
      case "po-report": printHtml(poReportDoc(poChosenOrShown())); break;
      case "po-csv": poReportCsv(poChosenOrShown()); break;
      case "po-receive": { const po = S.pos.find((x) => x.id === id); if (po) receivePODialog(po); break; }
      case "po-set": { const po = S.pos.find((x) => x.id === id); if (po) setPOStatus(po, b.dataset.st); break; }
    }
  }
  function exportMoves(rows) {
    download(`spare-part-moves-${today()}.csv`, [["วันที่ / date", "เวลา / time", "ประเภท / type", "รหัส / code", "ชื่อ / name", "จำนวน / qty", "ก่อน / before", "หลัง / after", "ใช้กับ / for", "เลข / ref no", "เหตุผล / reason", "โดย / by", "หมายเหตุ / note", "ราคาต่อหน่วย / unit cost", "มูลค่า / value", "ตำแหน่งที่เบิก / location"],
      ...rows.map((m) => [m.date, String(m.at || "").slice(11, 16), TYPES[m.type]?.[1] || m.type, m.code, m.name, m.qty, m.stockBefore, m.stockAfter, REF[m.refType]?.[1] || "", m.refNo, m.reason, m.by, m.note, m.unitCost, Math.abs(m.qty) * m.unitCost, m.location || ""])]);
  }
  let pending = null;
  function onInput(e) {
    const t = e.target, id = t.id;
    const map = { "sp-q": "q", "sp-cat": "cat", "sp-hq": "hq", "sp-htype": "htype", "sp-hfrom": "hfrom", "sp-hto": "hto" };
    if (map[id]) { if (S[map[id]] === t.value) return; S[map[id]] = t.value; S.limit = 300; render(); return; }
    if (id === "sp-inactive") { S.showInactive = t.checked; render(); return; }
    if (id === "sp-sq") { if (S.stat.q === t.value) return; S.stat.q = t.value; render(); return; }
    if (id === "sp-po-q") { if (S.po.q === t.value) return; S.po.q = t.value; render(); return; }
    if (t.dataset.poPick && e.type === "change") { pickPart(t.dataset.poPick, t.checked); render(); return; }
    if (t.dataset.poCheck && e.type === "change") { if (t.checked) S.po.check.add(t.dataset.poCheck); else S.po.check.delete(t.dataset.poCheck); render(); return; }
    if (t.hasAttribute?.("data-po-checkall") && e.type === "change") { S.po.check = t.checked ? new Set(poShown().map((po) => po.id)) : new Set(); render(); return; }
    const poKey = t.dataset.poQty ? ["poQty", "qty"] : t.dataset.poCost ? ["poCost", "unitCost"] : t.dataset.poSup ? ["poSup", "supplier"] : null;
    if (poKey) {
      const pid = t.dataset[poKey[0]];
      if (!S.po.sel.has(pid)) { pickPart(pid, true); const box = t.closest("tr")?.querySelector("[data-po-pick]"); if (box) box.checked = true; t.closest("tr")?.classList.add("sp-picked"); }
      S.po.sel.get(pid)[poKey[1]] = poKey[1] === "supplier" ? t.value : num(t.value);
      const sum = root.querySelector("#sp-po-sum"); if (sum) sum.innerHTML = poSummary();
      const btn = root.querySelector('[data-act="po-create"]'); if (btn) btn.disabled = !S.po.sel.size;
      return;
    }
    if (id === "sp-file" && e.type === "change" && t.files[0]) {
      const reader = new FileReader();
      reader.onload = () => {
        const box = root.querySelector("#sp-preview");
        try {
          pending = csvToParts(String(reader.result));
          const codes = new Set(S.parts.map((p) => p.code.toUpperCase()));
          const added = pending.filter((p) => !codes.has(clean(p.code).toUpperCase())).length;
          box.innerHTML = `<p>${pending.length} แถว: ใหม่ / new ${added}, แก้ไข / update ${pending.length - added}</p><div class="sp-scroll sp-mini"><table class="sp-table"><thead><tr>${["code", "name", "category", "stock", "minStock", "unitCost"].map((k) => `<th>${FIELD_TH[k]} / ${k}</th>`).join("")}</tr></thead><tbody>${pending.slice(0, 8).map((p) => `<tr>${["code", "name", "category", "stock", "minStock", "unitCost"].map((k) => `<td>${esc(p[k])}</td>`).join("")}</tr>`).join("")}</tbody></table></div><button type="button" class="sp-btn sp-primary" data-act="do-import">⬆ นำเข้า ${pending.length} รายการ / Import ${pending.length} rows</button>`;
        } catch (ex) { pending = null; box.innerHTML = `<p class="sp-bad">${esc(ex.message)}</p>`; }
      };
      reader.readAsText(t.files[0], "utf-8");
    }
  }
  async function doImport(btn) {
    const box = root.querySelector("#sp-preview");
    if (!pending?.length) return;
    if (!by()) { box.insertAdjacentHTML("beforeend", `<p class="sp-bad">กรุณาใส่ชื่อผู้บันทึกด้านบน / Enter your name in “Recorded by” at the top</p>`); return; }
    btn.disabled = true; btn.textContent = "กำลังนำเข้า… / Importing…";
    try {
      const ans = await call("POST", { action: "importSpareParts", payload: { rows: pending, by: by() } });
      pending = null;
      await load();
      root.querySelector("#sp-preview").innerHTML = `<p class="sp-ok">✓ ใหม่ / added ${ans.added} · แก้ไข / updated ${ans.updated}${ans.errorCount ? ` · ผิดพลาด / errors ${ans.errorCount}` : ""}</p>${(ans.errors || []).map((x) => `<p class="sp-bad">แถว / row ${x.row} ${esc(x.code || "")}: ${esc(x.error)}</p>`).join("")}`;
    } catch (ex) { btn.disabled = false; btn.textContent = "⬆ ลองใหม่ / Try again"; box.insertAdjacentHTML("beforeend", `<p class="sp-bad">${esc(ex.message)}</p>`); }
  }

  // ---------- urgent reorder alert ----------
  // Urgent = below the reorder point AND used often: issued URGENT_TIMES+ times in USE_DAYS days, or
  // the stock left lasts less than the lead time + 7 days at the recent rate of use. A part that is
  // already on an open purchase order is listed as "ordered" and does not flash.
  const USE_DAYS = 90, URGENT_TIMES = 3;
  let useMemo = { key: "", map: new Map() };
  function usage() {
    const key = `${S.moves.length}|${S.moves[S.moves.length - 1]?.id || ""}|${today()}`;
    if (useMemo.key === key) return useMemo.map;
    const from = addDays(today(), -USE_DAYS), map = new Map();
    S.moves.forEach((m) => { if (m.type !== "out" || m.date < from) return; const u = map.get(m.partId) || { qty: 0, times: 0 }; u.qty += m.qty; u.times++; map.set(m.partId, u); });
    useMemo = { key, map };
    return map;
  }
  function receivedOf(po) {
    const map = new Map();
    S.moves.forEach((m) => { if (m.type === "in" && m.refNo && m.refNo === po.poNo) map.set(m.partId, (map.get(m.partId) || 0) + m.qty); });
    return map;
  }
  function onOrder() {
    const map = new Map();
    S.pos.filter((po) => po.status === "open").forEach((po) => {
      const got = receivedOf(po), used = new Map();
      po.lines.forEach((l) => {
        const g = Math.max(0, (got.get(l.partId) || 0) - (used.get(l.partId) || 0)), take = Math.min(g, l.qty);
        used.set(l.partId, (used.get(l.partId) || 0) + take);
        if (l.qty - take > 0) map.set(l.partId, (map.get(l.partId) || 0) + l.qty - take);
      });
    });
    return map;
  }
  function urgency(p, use = usage(), ordered = onOrder()) {
    if (!p.active || status(p) === "ok") return null;
    const u = use.get(p.id) || { qty: 0, times: 0 }, rate = u.qty / USE_DAYS;
    const daysLeft = rate > 0 ? p.stock / rate : Infinity;
    if (!(u.times >= URGENT_TIMES || daysLeft < (p.leadDays || 0) + 7)) return null;
    return { u, daysLeft, ordered: ordered.get(p.id) || 0 };
  }
  function urgentList() {
    const use = usage(), ord = onOrder();
    return active().map((p) => ({ p, x: urgency(p, use, ord) })).filter((r) => r.x)
      .sort((a, b) => (a.x.ordered ? 1 : 0) - (b.x.ordered ? 1 : 0) || a.x.daysLeft - b.x.daysLeft || b.x.u.times - a.x.u.times);
  }
  const lamp = (p) => { const x = urgency(p); return x ? (x.ordered ? `<span class="sp-ordered" title="สั่งซื้อแล้ว รอของ / Ordered, waiting for delivery">🛒 สั่งแล้ว / Ordered ${fmt(x.ordered, 3)}</span>` : `<span class="sp-lamp" title="ของน้อยและใช้บ่อย ต้องเร่งสั่งซื้อ / Low and used often: order now">ด่วน / Urgent</span>`) : ""; };
  function updateAlarm() {
    const b = root?.querySelector('[data-act="alarm"]');
    if (!b) return;
    const n = urgentList().filter((r) => !r.x.ordered).length;
    b.hidden = !n;
    b.innerHTML = `<i></i> ต้องเร่งสั่งซื้อ / Order now <b>${fmt(n)}</b>`;
  }
  function alarmDialog() {
    const list = urgentList(), now = list.filter((r) => !r.x.ordered), wait = list.filter((r) => r.x.ordered);
    const d = root.querySelector("#sp-alert");
    const row = ({ p, x }) => `<tr data-alert-id="${esc(p.id)}" class="sp-click"><td><b>${esc(p.code)}</b><small>${esc(p.name)}</small></td><td class="n">${fmt(p.stock, 3)} / ${fmt(p.minStock, 3)} ${esc(p.unit)}</td><td class="n">${fmt(x.u.times)}× · ${fmt(x.u.qty, 3)}</td><td class="n">${Number.isFinite(x.daysLeft) ? `${fmt(x.daysLeft)} วัน / d` : "–"}</td><td class="n"><b>${fmt(suggestQty(p), 3)}</b></td></tr>`;
    const table = (rows) => `<div class="sp-scroll sp-mini"><table class="sp-table"><thead><tr><th>อะไหล่ / Part</th><th class="n">คงเหลือ / จุดสั่ง · Stock / min</th><th class="n">เบิก ${USE_DAYS} วัน / Issued ${USE_DAYS} d</th><th class="n">พอใช้อีก / Lasts</th><th class="n">ควรสั่ง / Order qty</th></tr></thead><tbody>${rows.slice(0, 60).map(row).join("")}</tbody></table></div>${rows.length > 60 ? `<p class="sp-note">+${fmt(rows.length - 60)} รายการ / more</p>` : ""}`;
    d.innerHTML = `<form method="dialog" class="sp-dform">
      <h3 class="sp-alarm-title"><span class="sp-siren" aria-hidden="true"></span> ต้องเร่งสั่งซื้อ / Order these now <small>${fmt(now.length)} รายการ / items</small></h3>
      <p class="sp-note">ของต่ำกว่าจุดสั่งซื้อ และเบิกใช้บ่อย (${URGENT_TIMES} ครั้งขึ้นไปใน ${USE_DAYS} วัน หรือเหลือใช้ได้ไม่ถึงระยะรอของ + 7 วัน) / Below the reorder point and used often (${URGENT_TIMES}+ issues in ${USE_DAYS} days, or stock lasts less than the lead time + 7 days)</p>
      ${now.length ? table(now) : `<p class="sp-ok">✓ ไม่มีรายการด่วนที่ยังไม่ได้สั่ง / Nothing urgent left to order</p>`}
      ${wait.length ? `<details><summary>🛒 สั่งแล้ว รอของ / Ordered, waiting: ${fmt(wait.length)}</summary>${table(wait)}</details>` : ""}
      <div class="sp-dbtns"><button type="submit" value="cancel" class="sp-btn">ภายหลัง / Later</button>${now.length ? `<button type="button" class="sp-btn sp-primary" data-act="alarm-order">🧾 ออกใบสั่งซื้อทันที / Create purchase orders now</button>` : ""}</div></form>`;
    d.querySelector('[data-act="alarm-order"]')?.addEventListener("click", () => {
      now.forEach(({ p }) => pickPart(p.id, true));
      S.tab = "po"; S.po.view = "chosen"; d.close(); render();
    });
    d.querySelector("tbody")?.addEventListener("click", (e) => { const tr = e.target.closest("tr[data-alert-id]"); if (tr) { d.close(); cardDialog(tr.dataset.alertId); } });
    if (typeof d.showModal === "function") d.showModal(); else d.setAttribute("open", "");
  }
  // Pops up after loading when there are urgent parts not yet ordered; again only when the list changes.
  function maybeAlarm() {
    const ids = urgentList().filter((r) => !r.x.ordered).map((r) => r.p.id).sort().join(",");
    if (!ids || dlg().open || root.querySelector("#sp-alert").open) return;
    let seen = ""; try { seen = sessionStorage.getItem("jrtl-sp-alarm-seen") || ""; } catch {}
    if (seen === ids) return;
    try { sessionStorage.setItem("jrtl-sp-alarm-seen", ids); } catch {}
    alarmDialog();
  }

  // ---------- purchase orders ----------
  const PO_ST = { open: ["รอของ", "Open"], closed: ["ปิดแล้ว", "Closed"], cancelled: ["ยกเลิก", "Cancelled"] };
  function suggestQty(p) {
    const left = reorderQty(p) - (onOrder().get(p.id) || 0);
    return Math.max(1, left);
  }
  function pickPart(id, on) {
    const p = partById(id);
    if (!p) return;
    if (!on) { S.po.sel.delete(id); return; }
    if (!S.po.sel.has(id)) S.po.sel.set(id, { qty: suggestQty(p), unitCost: p.unitCost || 0, supplier: p.supplier || "" });
  }
  const poLine = (id) => { const p = partById(id); return S.po.sel.get(id) || { qty: p ? suggestQty(p) : 1, unitCost: p?.unitCost || 0, supplier: p?.supplier || "" }; };
  function poGroups() {
    const g = new Map();
    S.po.sel.forEach((v, id) => { const p = partById(id); if (!p) return; const k = clean(v.supplier); if (!g.has(k)) g.set(k, []); g.get(k).push({ p, ...v }); });
    return [...g.entries()].map(([supplier, lines]) => ({ supplier, lines, total: lines.reduce((s, l) => s + num(l.qty) * num(l.unitCost), 0) }));
  }
  function poSummary() {
    const groups = poGroups(), total = groups.reduce((s, x) => s + x.total, 0);
    return S.po.sel.size ? `เลือก / Chosen <b>${fmt(S.po.sel.size)}</b> รายการ / items · <b>${fmt(groups.length)}</b> ใบ ตามผู้ขาย / POs by supplier · รวม / total <b>${baht(total)}</b>` : "ติ๊กเลือกรายการที่จะสั่ง / Tick the parts to order";
  }
  function viewPO() {
    if (!active().length) return emptyStart();
    const use = usage(), ord = onOrder(), q = clean(S.po.q).toUpperCase();
    const urgent = urgentList();
    const urgentIds = new Set(urgent.map((r) => r.p.id));
    const need = active().filter((p) => status(p) !== "ok");
    const base = S.po.view === "urgent" ? urgent.map((r) => r.p) : S.po.view === "chosen" ? [...S.po.sel.keys()].map(partById).filter(Boolean)
      : [...urgent.map((r) => r.p), ...need.filter((p) => !urgentIds.has(p.id)).sort((a, b) => a.stock / (a.minStock || 1) - b.stock / (b.minStock || 1))];
    const rows = base.filter((p) => !q || `${p.code} ${p.name} ${p.spec} ${p.supplier} ${p.usedFor}`.toUpperCase().includes(q));
    const shown = rows.slice(0, 200);
    const draft = `<section class="sp-card"><div class="sp-card-head"><h3>🧾 ออกใบสั่งซื้อ / New purchase orders</h3>
        <div class="sp-seg" role="group" aria-label="แสดง / Show">${[["urgent", "ด่วน / Urgent", urgent.filter((r) => !r.x.ordered).length], ["need", "ต้องสั่งทั้งหมด / All to reorder", need.length], ["chosen", "ที่เลือก / Chosen", S.po.sel.size]].map(([k, l, n]) => `<button type="button" data-act="po-view" data-view="${k}" aria-pressed="${S.po.view === k}">${l} <small>${fmt(n)}</small></button>`).join("")}</div></div>
      <div class="sp-row sp-po-tools"><input id="sp-po-q" class="sp-input" type="search" placeholder="ค้นหารหัส ชื่อ ผู้ขาย / Search code, name, supplier" value="${esc(S.po.q)}">
        <span class="sp-po-add"><input id="sp-po-add" class="sp-input" list="sp-dl-part" placeholder="+ เพิ่มอะไหล่อื่น (รหัส) / Add another part (code)"><button type="button" class="sp-btn" data-act="po-add">+ เพิ่ม / Add</button></span>
        ${shown.length ? `<button type="button" class="sp-btn" data-act="po-all">☑ เลือกทั้งหมดที่แสดง / Choose all shown</button>` : ""}${S.po.sel.size ? `<button type="button" class="sp-btn" data-act="po-none">☐ ล้างที่เลือก / Clear</button>` : ""}</div>
      ${shown.length ? `<div class="sp-scroll"><table class="sp-table sp-po-table"><thead><tr><th></th><th>รหัส / Code</th><th>ชื่อ / Name</th><th class="n">คงเหลือ / จุดสั่ง · Stock / min</th><th class="n">เบิก ${USE_DAYS} วัน / Issued</th><th class="n">สั่งแล้ว / On order</th><th class="n">จำนวนสั่ง / Order qty</th><th class="n">ราคา/หน่วย / Unit ฿</th><th>ผู้ขาย / Supplier</th></tr></thead><tbody>
        ${shown.map((p) => { const l = poLine(p.id), on = S.po.sel.has(p.id), u = use.get(p.id); return `<tr class="${on ? "sp-picked" : ""}">
          <td><input type="checkbox" data-po-pick="${esc(p.id)}" ${on ? "checked" : ""} aria-label="เลือก / Choose ${esc(p.code)}"></td>
          <td data-l="รหัส / Code"><b>${esc(p.code)}</b> ${lamp(p)}</td><td data-l="ชื่อ / Name">${esc(p.name)}<small>${esc(p.spec)}</small></td>
          <td class="n" data-l="คงเหลือ / Stock">${chip(p)} ${fmt(p.stock, 3)} / ${fmt(p.minStock, 3)}</td>
          <td class="n" data-l="เบิก / Issued">${u ? `${fmt(u.times)}× · ${fmt(u.qty, 3)}` : "–"}</td>
          <td class="n" data-l="สั่งแล้ว / On order">${ord.get(p.id) ? fmt(ord.get(p.id), 3) : "–"}</td>
          <td class="n" data-l="จำนวนสั่ง / Qty"><input class="sp-input sm" type="number" min="0.001" step="any" data-po-qty="${esc(p.id)}" value="${esc(l.qty)}"> ${esc(p.unit)}</td>
          <td class="n" data-l="ราคา / Unit ฿"><input class="sp-input sm" type="number" min="0" step="any" data-po-cost="${esc(p.id)}" value="${esc(l.unitCost)}"></td>
          <td data-l="ผู้ขาย / Supplier"><input class="sp-input" list="sp-dl-supplier" maxlength="120" data-po-sup="${esc(p.id)}" value="${esc(l.supplier)}" placeholder="ไม่ระบุ / Not set"></td></tr>`; }).join("")}
        </tbody></table></div>${rows.length > shown.length ? `<p class="sp-more">แสดง / Showing 200 จาก / of ${fmt(rows.length)} · ค้นหาเพื่อกรอง / Search to narrow down</p>` : ""}`
        : `<p class="sp-empty">${S.po.view === "chosen" ? "ยังไม่ได้เลือกรายการ / Nothing chosen yet" : S.po.view === "urgent" ? "✓ ไม่มีรายการด่วน / Nothing urgent" : "ไม่พบรายการ / No matching parts"}</p>`}
      <div class="sp-po-bar"><span id="sp-po-sum">${poSummary()}</span><button type="button" class="sp-btn sp-primary" data-act="po-create" ${S.po.sel.size ? "" : "disabled"}>🧾 ออกใบสั่งซื้อ / Create purchase orders</button></div></section>`;
    const list = S.pos.filter((po) => S.po.status === "all" || po.status === S.po.status).slice().sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const checked = list.filter((po) => S.po.check.has(po.id));
    const listHtml = `<section class="sp-card"><div class="sp-card-head"><h3>📋 ใบสั่งซื้อ / Purchase orders <small>${fmt(list.length)} ใบ / POs</small></h3>
        <div class="sp-seg" role="group" aria-label="สถานะ / Status">${[["open", "รอของ / Open"], ["all", "ทั้งหมด / All"]].map(([k, l]) => `<button type="button" data-act="po-status-view" data-st="${k}" aria-pressed="${S.po.status === k}">${l}</button>`).join("")}</div></div>
      ${list.length ? `<div class="sp-row"><button type="button" class="sp-btn sp-primary" data-act="po-print-sel" ${checked.length ? "" : "disabled"}>🖨 พิมพ์ใบสั่งซื้อที่เลือก + รายงานสรุป / Print chosen POs + summary (${checked.length})</button>
        <button type="button" class="sp-btn" data-act="po-report">📊 รายงานสรุป / Summary report${checked.length ? ` (${checked.length})` : ""}</button>
        <button type="button" class="sp-btn" data-act="po-csv">⬇ CSV รายงาน / Report CSV</button>
        <label class="sp-check"><input type="checkbox" data-po-checkall ${checked.length && checked.length === list.length ? "checked" : ""}> เลือกทุกใบ / Choose all</label></div>
      <div class="sp-scroll"><table class="sp-table"><thead><tr><th></th><th>เลขที่ / PO no.</th><th>วันที่ / Date</th><th>ผู้ขาย / Supplier</th><th class="n">รายการ / Lines</th><th class="n">รวม / Total</th><th class="n">รับแล้ว / Received</th><th>สถานะ / Status</th><th class="act"></th></tr></thead><tbody>
        ${list.map((po) => { const r = poProgress(po); return `<tr><td><input type="checkbox" data-po-check="${esc(po.id)}" ${S.po.check.has(po.id) ? "checked" : ""} aria-label="เลือก / Choose ${esc(po.poNo)}"></td>
          <td data-l="เลขที่ / PO no."><b>${esc(po.poNo)}</b><small>${esc(po.createdBy)}</small></td><td data-l="วันที่ / Date">${dmy(po.date)}${po.needBy ? `<small>ต้องการ / need ${dmy(po.needBy)}</small>` : ""}</td>
          <td data-l="ผู้ขาย / Supplier">${esc(po.supplier) || "–"}</td><td class="n" data-l="รายการ / Lines">${fmt(po.lines.length)}</td><td class="n" data-l="รวม / Total">${baht(po.total)}</td>
          <td class="n" data-l="รับแล้ว / Received">${r.done}/${po.lines.length}</td><td data-l="สถานะ / Status"><span class="sp-chip po-${esc(po.status)}">${PO_ST[po.status]?.[0] || po.status} / ${PO_ST[po.status]?.[1] || ""}</span></td>
          <td class="act"><button type="button" class="sp-btn sm" data-act="po-print" data-id="${esc(po.id)}">🖨 พิมพ์ / Print</button>${po.status === "open" ? `<button type="button" class="sp-btn sm sp-good" data-act="po-receive" data-id="${esc(po.id)}">📦 รับของ / Receive</button><button type="button" class="sp-btn sm" data-act="po-set" data-st="closed" data-id="${esc(po.id)}">✓ ปิด / Close</button><button type="button" class="sp-btn sm" data-act="po-set" data-st="cancelled" data-id="${esc(po.id)}">✕ ยกเลิก / Cancel</button>` : ""}</td></tr>`; }).join("")}
        </tbody></table></div>` : `<p class="sp-empty">ยังไม่มีใบสั่งซื้อ / No purchase orders yet</p>`}</section>`;
    return draft + listHtml;
  }
  function poProgress(po) {
    const got = receivedOf(po), used = new Map();
    let done = 0;
    const lines = po.lines.map((l) => {
      const g = Math.max(0, (got.get(l.partId) || 0) - (used.get(l.partId) || 0)), take = Math.min(g, l.qty);
      used.set(l.partId, (used.get(l.partId) || 0) + take);
      if (take >= l.qty) done++;
      return { ...l, received: take, left: Math.max(0, l.qty - take) };
    });
    return { done, lines };
  }
  function createPODialog() {
    const groups = poGroups();
    if (!groups.length) return;
    const lead = Math.max(0, ...groups.flatMap((g) => g.lines.map((l) => l.p.leadDays || 0)));
    openDialog(`<h3>🧾 ออกใบสั่งซื้อ / Create purchase orders</h3>
      <p class="sp-note">แยกใบตามผู้ขาย ${groups.length} ใบ / One PO per supplier: ${groups.length}</p>
      <div class="sp-scroll sp-mini"><table class="sp-table"><thead><tr><th>ผู้ขาย / Supplier</th><th class="n">รายการ / Lines</th><th class="n">รวม / Total</th></tr></thead><tbody>${groups.map((g) => `<tr><td>${esc(g.supplier) || "ไม่ระบุ / Not set"}</td><td class="n">${g.lines.length}</td><td class="n">${baht(g.total)}</td></tr>`).join("")}</tbody></table></div>
      <div class="sp-fgrid">${field("วันที่ / Date", `<input name="date" type="date" value="${today()}">`)}${field("ต้องการภายใน / Needed by", `<input name="needBy" type="date" value="${addDays(today(), lead || 7)}">`)}
      ${field("หมายเหตุ / Note", `<input name="note" maxlength="1000" placeholder="เงื่อนไข ส่งที่ ฯลฯ / Terms, delivery place…">`, true)}
      <label class="sp-check wide"><input type="checkbox" name="print" checked> พิมพ์ทันทีหลังบันทึก / Print right after saving</label></div>
      ${btns(`บันทึก ${groups.length} ใบ / Save ${groups.length} POs`)}`, async (form) => {
      const orders = groups.map((g) => ({ supplier: g.supplier, lines: g.lines.map((l) => ({ partId: l.p.id, qty: l.qty, unitCost: l.unitCost })) }));
      const ans = await call("POST", { action: "createSparePOs", payload: { orders, date: f(form, "date"), needBy: f(form, "needBy"), note: f(form, "note"), by: by() } });
      S.pos.push(...ans.pos); S.po.sel.clear(); S.po.check = new Set(ans.pos.map((po) => po.id)); S.po.status = "open"; writeCache();
      toast(`ออกใบสั่งซื้อแล้ว / Created: ${ans.pos.map((po) => po.poNo).join(", ")}`);
      if (form.elements.print.checked) setTimeout(() => printPOs(ans.pos, true), 150);
    });
  }
  function receivePODialog(po) {
    const pr = poProgress(po), left = pr.lines.filter((l) => l.left > 0);
    openDialog(`<h3 class="t-in">📦 รับของตามใบสั่งซื้อ / Receive against ${esc(po.poNo)}</h3><p class="sp-pinfo">${esc(po.supplier) || "–"} · ${dmy(po.date)}</p>
      ${left.length ? `<div class="sp-scroll sp-mini"><table class="sp-table"><thead><tr><th>รหัส / Code</th><th>ชื่อ / Name</th><th class="n">สั่ง / Ordered</th><th class="n">รับแล้ว / Received</th><th class="n">รับครั้งนี้ / Receive now</th></tr></thead><tbody>
        ${left.map((l, i) => `<tr><td><b>${esc(l.code)}</b></td><td>${esc(l.name)}</td><td class="n">${fmt(l.qty, 3)}</td><td class="n">${fmt(l.received, 3)}</td><td class="n"><input class="sp-input sm" type="number" min="0" step="any" name="q${i}" value="${l.left}"> ${esc(l.unit)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="sp-ok">✓ รับครบแล้ว / Everything received</p>`}
      <div class="sp-fgrid">${field("วันที่รับ / Date received", `<input name="date" type="date" value="${today()}" max="${today()}">`)}${field("เลขใบส่งของ / Delivery note no.", `<input name="note" maxlength="200">`)}</div>
      ${btns("บันทึกรับเข้า / Save receipt")}`, async (form) => {
      let n = 0;
      for (let i = 0; i < left.length; i++) {
        const qty = num(f(form, `q${i}`));
        if (!(qty > 0)) continue;
        const l = left[i];
        const ans = await call("POST", { action: "moveSparePart", payload: { move: { type: "in", partId: l.partId, qty, date: f(form, "date"), refType: "", refNo: po.poNo, reason: "ซื้อเข้า / Purchase", note: f(form, "note") ? `ใบส่งของ / DN ${f(form, "note")}` : "", unitCost: l.unitCost, by: by() } } });
        const k = S.parts.findIndex((x) => x.id === ans.part.id); if (k >= 0) S.parts[k] = ans.part;
        S.moves.push(ans.move); n++;
        form.elements[`q${i}`].value = 0;
      }
      if (poProgress(po).done === po.lines.length) {
        const a = await call("POST", { action: "setSparePOStatus", payload: { id: po.id, status: "closed", by: by() } });
        Object.assign(po, a.po);
      }
      writeCache(); toast(`รับเข้า / Received ${n} รายการ / lines · ${po.poNo}`);
    });
  }
  async function setPOStatus(po, st) {
    const name = by();
    if (!name) { toast("กรุณาใส่ชื่อผู้บันทึกด้านบน / Enter your name in “Recorded by” at the top"); return; }
    if (st === "cancelled" && !confirm(`ยกเลิกใบสั่งซื้อ ${po.poNo}? / Cancel ${po.poNo}?`)) return;
    try { const a = await call("POST", { action: "setSparePOStatus", payload: { id: po.id, status: st, by: name } }); Object.assign(po, a.po); writeCache(); render(); }
    catch (e) { toast(e.message); }
  }
  // Printing: a sheet per PO, and with `summary` a first page listing every chosen PO.
  function poDoc(po) {
    const pr = poProgress(po);
    return `<section class="sp-pdoc"><header><div class="brand"><img src="${LOGO}" alt="JRTL"><div><b>JRTL Production</b><br><small>ฝ่ายจัดซื้ออะไหล่ / Spare parts purchasing</small></div></div><div class="r"><h1>ใบสั่งซื้อ / Purchase Order</h1>
      <table class="kv"><tr><th>เลขที่ / No.</th><td><b>${esc(po.poNo)}</b></td></tr><tr><th>วันที่ / Date</th><td>${dmy(po.date)}</td></tr>${po.needBy ? `<tr><th>ต้องการภายใน / Needed by</th><td>${dmy(po.needBy)}</td></tr>` : ""}<tr><th>สถานะ / Status</th><td>${PO_ST[po.status]?.[0] || ""} / ${PO_ST[po.status]?.[1] || ""}</td></tr></table></div></header>
      <p class="sup"><b>ผู้ขาย / Supplier:</b> ${esc(po.supplier) || "……………………………………………"}</p>
      <table class="lines"><thead><tr><th>ลำดับ / No.</th><th>รหัส / Code</th><th>รายการ / Description</th><th class="n">จำนวน / Qty</th><th>หน่วย / Unit</th><th class="n">ราคาต่อหน่วย / Unit price</th><th class="n">จำนวนเงิน / Amount</th><th class="n">รับแล้ว / Rec'd</th></tr></thead><tbody>
      ${pr.lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.code)}</td><td>${esc(l.name)}${l.spec ? `<br><small>${esc(l.spec)}</small>` : ""}</td><td class="n">${fmt(l.qty, 3)}</td><td>${esc(l.unit)}</td><td class="n">${fmt(l.unitCost, 2)}</td><td class="n">${fmt(l.amount, 2)}</td><td class="n">${l.received ? fmt(l.received, 3) : ""}</td></tr>`).join("")}
      </tbody><tfoot><tr><th colspan="6" class="n">รวม (ยังไม่รวม VAT) / Total (excl. VAT)</th><th class="n">${fmt(po.total, 2)}</th><th></th></tr></tfoot></table>
      ${po.note ? `<p><b>หมายเหตุ / Note:</b> ${esc(po.note)}</p>` : ""}
      <div class="signs"><div>…………………………<br>ผู้ขอซื้อ / Requested by<br><small>${esc(po.createdBy)}</small></div><div>…………………………<br>ผู้ตรวจสอบ / Checked by</div><div>…………………………<br>ผู้อนุมัติ / Approved by</div></div></section>`;
  }
  function poReportDoc(list) {
    const total = list.reduce((s, po) => s + po.total, 0);
    return `<section class="sp-pdoc"><header><div class="brand"><img src="${LOGO}" alt="JRTL"><div><b>JRTL Production</b><br><small>ฝ่ายจัดซื้ออะไหล่ / Spare parts purchasing</small></div></div><div class="r"><h1>รายงานสรุปใบสั่งซื้อ / Purchase order summary</h1><small>พิมพ์ / Printed ${dmy(today())} · ${esc(by())}</small></div></header>
      <table class="lines"><thead><tr><th>เลขที่ / PO no.</th><th>วันที่ / Date</th><th>ต้องการ / Needed by</th><th>ผู้ขาย / Supplier</th><th class="n">รายการ / Lines</th><th class="n">รับครบ / Received</th><th>สถานะ / Status</th><th class="n">รวม / Total ฿</th></tr></thead><tbody>
      ${list.map((po) => `<tr><td>${esc(po.poNo)}</td><td>${dmy(po.date)}</td><td>${dmy(po.needBy)}</td><td>${esc(po.supplier) || "–"}</td><td class="n">${po.lines.length}</td><td class="n">${poProgress(po).done}/${po.lines.length}</td><td>${PO_ST[po.status]?.[0] || ""} / ${PO_ST[po.status]?.[1] || ""}</td><td class="n">${fmt(po.total, 2)}</td></tr>`).join("")}
      </tbody><tfoot><tr><th colspan="7" class="n">รวมทั้งหมด ${list.length} ใบ / Total of ${list.length} POs</th><th class="n">${fmt(total, 2)}</th></tr></tfoot></table>
      <h2>รายการทั้งหมด / All lines</h2><table class="lines"><thead><tr><th>เลขที่ / PO no.</th><th>รหัส / Code</th><th>รายการ / Description</th><th class="n">จำนวน / Qty</th><th>หน่วย / Unit</th><th class="n">จำนวนเงิน / Amount</th></tr></thead><tbody>
      ${list.flatMap((po) => po.lines.map((l) => `<tr><td>${esc(po.poNo)}</td><td>${esc(l.code)}</td><td>${esc(l.name)}</td><td class="n">${fmt(l.qty, 3)}</td><td>${esc(l.unit)}</td><td class="n">${fmt(l.amount, 2)}</td></tr>`)).join("")}</tbody></table></section>`;
  }
  function printHtml(html) {
    let box = document.getElementById("sp-print");
    if (!box) { box = document.createElement("div"); box.id = "sp-print"; document.body.append(box); }
    box.innerHTML = html;
    document.body.classList.add("sp-printing");
    const done = () => { document.body.classList.remove("sp-printing"); removeEventListener("afterprint", done); };
    addEventListener("afterprint", done);
    window.print();
    setTimeout(done, 1000);
  }
  function printPOs(list, summary) { if (list.length) printHtml((summary && list.length > 1 ? poReportDoc(list) : "") + list.map(poDoc).join("")); }
  function poReportCsv(list) {
    download(`spare-part-po-${today()}.csv`, [["เลขที่ / PO no.", "วันที่ / date", "ต้องการ / needed by", "ผู้ขาย / supplier", "สถานะ / status", "รหัส / code", "ชื่อ / name", "จำนวน / qty", "หน่วย / unit", "ราคาต่อหน่วย / unit cost", "จำนวนเงิน / amount", "รับแล้ว / received", "โดย / by"],
      ...list.flatMap((po) => poProgress(po).lines.map((l) => [po.poNo, po.date, po.needBy, po.supplier, PO_ST[po.status]?.[1] || po.status, l.code, l.name, l.qty, l.unit, l.unitCost, l.amount, l.received, po.createdBy]))]);
  }
  const poShown = () => S.pos.filter((po) => S.po.status === "all" || po.status === S.po.status);
  const poChosenOrShown = () => { const c = poShown().filter((po) => S.po.check.has(po.id)); return c.length ? c : poShown(); };

  // ---------- scan to issue ----------
  // Scan a part's QR label (phone or PC camera, or a USB barcode scanner that types the code), enter the
  // employee ID of the person taking it, and save: the issue is a normal "out" move, so stock goes down at once
  // and the history keeps "name (ID)". A label's QR is a link (spare-parts.html?do=scan&p=<id>), so the phone's
  // own camera app also opens this form with the part filled in.
  const BASE = new URL(".", document.currentScript?.src || location.href).href;
  const scanLink = (p) => `${BASE}spare-parts.html?do=scan&p=${encodeURIComponent(p.id)}`;
  const loaded = new Map();
  const loadScript = (file) => {
    if (!loaded.has(file)) loaded.set(file, new Promise((ok, bad) => { const s = document.createElement("script"); s.src = BASE + file; s.onload = ok; s.onerror = () => { loaded.delete(file); bad(new Error("โหลดไม่ได้ / Could not load")); }; document.head.append(s); }));
    return loaded.get(file);
  };
  const staff = async () => { if (!window.JRTL_STAFF) await loadScript("staff-lookup.js?v=staff-login-20261222").catch(() => {}); return window.JRTL_STAFF; };
  // The store's own list (sheet "Store staff") for people the people system does not list: other departments.
  let storeStaff = null;
  const loadStoreStaff = () => (storeStaff ||= call("GET", null, { action: "spareStaff" })
    .then((a) => new Map((a.people || []).map((p) => [clean(p.id), p])))
    .catch(() => { storeStaff = null; return new Map(); }));
  // One lookup for both lists: { person: {id, name, section, photo} | null, ready: a list was loaded }.
  // A name with no letters ("0", "12") is a broken entry: treated as no name.
  const realName = (n) => (/[A-Za-z\u0E00-\u0E7F\u4E00-\u9FFF]/.test(clean(n)) ? clean(n) : "");
  // A round face for a person: their photo from the people system, filled in after render; initials meanwhile.
  const face = (id, name, big) => `<span class="sp-face${big ? " big" : ""}" data-face="${esc(clean(id))}" aria-hidden="true">${esc((realName(name) || "?").replace(/^(นาย|นางสาว|นาง|น\.ส\.|Mr\.?|Mrs\.?|Ms\.?)\s*/i, "").slice(0, 1))}</span>`;
  async function fillFaces(scope) {
    const els = [...(scope || root).querySelectorAll("[data-face]:not([data-done])")];
    if (!els.length) return;
    const st = await staff(); await st?.load?.();
    els.forEach((el) => {
      el.dataset.done = "1";
      const p = st?.find(el.dataset.face), src = p && st.photo(p, el.classList.contains("big") ? 240 : 96);
      if (!src) return;
      const img = new Image(); img.alt = ""; img.referrerPolicy = "no-referrer";
      img.onload = () => { el.textContent = ""; el.appendChild(img); el.classList.add("has"); };
      img.src = src;
    });
  }
  async function findEmp(id) {
    const [st, extra] = await Promise.all([staff().then(async (st) => { await st?.load?.(); return st; }), loadStoreStaff()]);
    const p = st?.find(id);
    if (p && realName(p.name)) return { person: { id: clean(p.id), name: realName(p.name), section: clean(p.section), photo: st.photo(p, 96) }, ready: true };
    const q = extra.get(clean(id));
    if (q && realName(q.name)) return { person: { id: clean(q.id), name: realName(q.name), section: clean(q.section), photo: "" }, ready: true };
    return { person: null, ready: !!st?.ready?.() || extra.size > 0 };
  }
  // A scanned text → request id: our request QR link, or a request number typed in (R261224-001).
  function reqFromScan(text) {
    const t = clean(text);
    try { const u = new URL(t); const id = u.searchParams.get("req"); if (id) return id; } catch {}
    return /^R\d{6}-\d{3,}$/i.test(t) ? t.toUpperCase() : "";
  }
  // ---------- requests (self-service QR → hand out) ----------
  function viewReq() {
    const open = openReqs().slice().sort((a, b) => String(a.at).localeCompare(String(b.at)));
    const shut = (S.requests || []).filter((r) => r.status !== "open").sort((a, b) => String(b.doneAt || b.at).localeCompare(String(a.doneAt || a.at))).slice(0, 200);
    const who = (r) => { const t = takerOf(r.by); return `<span class="sp-req-who">${face(t.id, t.name)}<span><b>${esc(realName(t.name) || "—")}</b>${t.id ? ` <small>${esc(t.id)}</small>` : ""}</span></span>`; };
    const items = (r, given) => r.lines.map((l) => `${esc(l.code)} × ${fmt(given && l.given != null ? l.given : l.qty, 3)}`).join(", ");
    return `<div class="sp-filters"><button type="button" class="sp-btn sp-primary" data-act="scan">📷 สแกน QR คำขอ / Scan a request QR</button>
        <span class="sp-note">พนักงานขอเบิกจากหน้าเบิกด้วยตนเอง ได้ QR มาให้สแกน ถ่ายรูปตอนจ่ายของ แล้วระบบตัดสต็อก / Employees ask on the self-service page and bring a QR: scan it, take a photo of the hand-over, and stock is deducted</span></div>
      <section class="sp-card"><h3>รอจ่ายของ / Waiting to hand out <small>${fmt(open.length)} คำขอ / requests</small></h3>
      ${open.length ? `<ul class="sp-req-list">${open.map((r) => `<li><span class="sp-req-no">${esc(r.no)}</span><span>${who(r)}<small>${esc(String(r.at).replace("T", " ").slice(0, 16))}${r.refNo ? ` · ใช้กับ / For ${esc(r.refNo)}` : ""}</small></span>${holdLeft(r)}<span class="sp-req-items">${items(r)}</span><button type="button" class="sp-btn sp-good" data-act="req-open" data-id="${esc(r.id)}">📦 จ่ายของ / Hand out</button></li>`).join("")}</ul>` : `<p class="sp-empty">ไม่มีคำขอที่รอจ่าย / No requests waiting</p>`}</section>
      ${shut.length ? `<section class="sp-card"><h3>จ่ายแล้ว / ยกเลิก · Handed out / cancelled</h3><div class="sp-scroll"><table class="sp-table"><thead><tr><th>เลขที่ / No.</th><th>ผู้ขอ / Requested by</th><th>อะไหล่ / Parts</th><th>สถานะ / Status</th><th>จ่ายโดย / By</th><th>รูป / Photo</th></tr></thead><tbody>
        ${shut.map((r) => `<tr><td data-l="เลขที่ / No."><b>${esc(r.no)}</b><br><small>${esc(String(r.at).replace("T", " ").slice(0, 16))}</small></td><td data-l="ผู้ขอ / Requested by">${who(r)}</td><td data-l="อะไหล่ / Parts">${items(r, true)}${r.result ? `<br><small class="sp-bad">${esc(r.result)}</small>` : ""}</td>
          <td data-l="สถานะ / Status">${r.status === "done" ? `<span class="sp-chip ok">จ่ายแล้ว / Handed out</span>` : r.status === "cancelled" ? `<span class="sp-chip">ยกเลิก / Cancelled</span>` : r.status === "expired" ? `<span class="sp-chip out">หมดเวลา 30 นาที / Time ran out</span>` : `<span class="sp-chip low">กำลังจ่าย / In progress</span>`}<br><small>${esc(String(r.doneAt || "").replace("T", " ").slice(0, 16))}</small></td>
          <td data-l="จ่ายโดย / By">${esc(r.doneBy || "")}</td><td data-l="รูป / Photo">${r.photoId ? `<a href="#" data-sp-full="${esc(r.photoId)}"><img class="sp-thumb" ${imgAttr(r.photoId, 120)} alt="รูปตอนจ่ายของ / Hand-over photo"></a>` : "–"}</td></tr>`).join("")}
      </tbody></table></div></section>` : ""}`;
  }
  async function reqDialog(key) {
    let r = (S.requests || []).find((x) => x.id === key || x.no === key);
    try { const ans = await rawCall("GET", null, { action: "spareRequest", id: r?.id || key }); r = ans.request; putRequest(r); render(); }
    catch (e) { if (!r) { toast(e.message); return; } }
    const t = takerOf(r.by);
    if (r.status !== "open") {
      openDialog(`<h3>🧾 ${esc(r.no)}</h3><p class="sp-pinfo">${esc(t.name)} ${esc(t.id)} · ${r.status === "done" ? `จ่ายแล้วเมื่อ / Handed out ${esc(String(r.doneAt).replace("T", " ").slice(0, 16))} · ${esc(r.doneBy)}` : r.status === "expired" ? "⌛ หมดเวลา 30 นาที ยกเลิกอัตโนมัติ ให้พนักงานขอใหม่ / The 30 minutes ran out and it was cancelled: ask again" : "ยกเลิกแล้ว / Cancelled"}</p>
        ${r.photoId ? `<p><a href="#" data-sp-full="${esc(r.photoId)}"><img class="sp-thumb lg" ${imgAttr(r.photoId, 300)} alt="รูปตอนจ่ายของ / Hand-over photo"></a></p>` : ""}
        <ul>${r.lines.map((l) => `<li><b>${esc(l.code)}</b> ${esc(l.name)} × ${fmt(l.given != null ? l.given : l.qty, 3)}</li>`).join("")}</ul>
        <div class="sp-dbtns"><button type="submit" value="cancel" class="sp-btn" formnovalidate>ปิด / Close</button></div>`, async () => {});
      return;
    }
    let photo = null;
    openDialog(`<h3 class="t-out">📦 จ่ายของตามคำขอ / Hand out request <b>${esc(r.no)}</b></h3>
      <p class="sp-scan-who"><span class="sp-who sp-req-who">${face(t.id, t.name, true)}<span><b>${esc(realName(t.name) || "—")}</b> <small>${esc(t.id)}</small></span></span> <small>${esc(String(r.at).replace("T", " ").slice(0, 16))}${r.refNo ? ` · ใช้กับ / For ${esc(r.refNo)}` : ""}${r.reason ? ` · ${esc(r.reason)}` : ""}</small> ${holdLeft(r)}</p>
      <div class="sp-scroll"><table class="sp-table"><thead><tr><th>อะไหล่ / Part</th><th>ที่เก็บ / Location</th><th class="n">คงเหลือ / Stock</th><th class="n">ขอ / Asked</th><th class="n">จ่ายจริง / Give</th></tr></thead><tbody>
      ${r.lines.map((l) => { const p = partById(l.partId); return `<tr><td data-l="อะไหล่ / Part"><b>${esc(l.code)}</b><br><small>${esc(l.name)}</small></td><td data-l="ที่เก็บ / Location">${esc(p?.location || l.location || "–")}</td><td class="n" data-l="คงเหลือ / Stock">${p ? fmt(p.stock, 3) : "–"} <small>${esc(l.unit || "")}</small></td><td class="n" data-l="ขอ / Asked">${fmt(l.qty, 3)}</td>
        <td class="n" data-l="จ่ายจริง / Give"><input class="sp-input sp-req-give" type="number" min="0" max="${l.qty}" step="any" inputmode="decimal" name="give-${esc(l.partId)}" value="${l.qty}"></td></tr>`; }).join("")}
      </tbody></table></div>
      <div class="sp-req-photo"><label class="sp-btn sp-good sp-file">📷 ถ่ายรูปตอนจ่ายของ (บังคับ) / Take a hand-over photo (required)<input type="file" accept="image/*" capture="environment" data-req-photo></label><div class="sp-req-prev"></div></div>
      <div class="sp-dbtns"><button type="button" class="sp-btn" data-req-cancel>✕ ยกเลิกคำขอ / Cancel request</button><button type="submit" value="cancel" class="sp-btn" formnovalidate>ปิด / Close</button><button type="submit" value="ok" class="sp-btn sp-primary">✓ จ่ายของ ตัดสต็อก / Hand out, deduct stock</button></div>`, async (form) => {
      if (!photo) throw new Error("กรุณาถ่ายรูปตอนจ่ายของก่อน / Take a photo of the hand-over first");
      const qty = {};
      r.lines.forEach((l) => { const v = form.elements[`give-${l.partId}`]?.value; qty[l.partId] = v === "" ? 0 : num(v); });
      if (!Object.values(qty).some((v) => v > 0)) throw new Error("ไม่มีรายการที่จะจ่าย / Nothing to hand out");
      const ans = await call("POST", { action: "fulfilSpareRequest", payload: { id: r.id, by: by(), photo, qty, inTime: true } });
      ans.parts.forEach((p) => { const i = S.parts.findIndex((x) => x.id === p.id); if (i >= 0) S.parts[i] = p; });
      S.moves.push(...ans.moves); putRequest(ans.request);
      toast(`จ่ายของแล้ว / Handed out ${ans.request.no} · ${ans.moves.length} รายการ / items${ans.request.result ? ` ⚠ ${ans.request.result}` : ""}`);
    });
    const form = dlg().querySelector("form"), err = form.querySelector(".sp-derr");
    form.onchange = async (e) => {
      const input = e.target.closest("[data-req-photo]");
      if (!input?.files?.[0]) return;
      err.textContent = "";
      try { photo = await compress(input.files[0]); form.querySelector(".sp-req-prev").innerHTML = `<img src="${photo.thumb}" alt="รูปตอนจ่ายของ / Hand-over photo">`; input.closest("label").classList.remove("sp-good"); }
      catch (ex) { err.textContent = ex.message; }
    };
    form.onclick = async (e) => {
      if (!e.target.closest("[data-req-cancel]")) return;
      if (!confirm(`ยกเลิกคำขอ ${r.no}? / Cancel request ${r.no}?`)) return;
      try { const ans = await call("POST", { action: "cancelSpareRequest", payload: { id: r.id, by: by() || "admin" } }); putRequest(ans.request); dlg().close(); render(); toast(`ยกเลิกแล้ว / Cancelled ${r.no}`); }
      catch (ex) { err.textContent = ex.message; }
    };
  }
  // A scanned text → part: our QR link, a part id, or a part code.
  function partFromScan(text) {
    const t = clean(text);
    if (!t) return null;
    try { const u = new URL(t); const id = u.searchParams.get("p") || u.searchParams.get("part"); if (id) return partById(id) || findPart(id); } catch {}
    return partById(t) || findPart(t);
  }
  let camera = null;
  function stopCamera() { if (camera) { camera.stop(); camera = null; } }
  async function startCamera(video, onText) {
    stopCamera();
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("อุปกรณ์นี้เปิดกล้องไม่ได้ พิมพ์รหัสแทน / This device cannot open the camera: type the code instead");
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    let alive = true, timer = 0;
    camera = { stop() { alive = false; clearTimeout(timer); stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; } };
    video.srcObject = stream; video.setAttribute("playsinline", ""); await video.play().catch(() => {});
    let detector = null;
    try { if ("BarcodeDetector" in window) { const f = await BarcodeDetector.getSupportedFormats(); if (f.includes("qr_code")) detector = new BarcodeDetector({ formats: f.filter((x) => /qr_code|code_128|code_39|ean_13|ean_8|data_matrix/.test(x)) }); } } catch {}
    if (!detector) await loadScript("vendor/jsQR-1.4.0.js");
    const cv = document.createElement("canvas"), g = cv.getContext("2d", { willReadFrequently: true });
    const tick = async () => {
      if (!alive) return;
      try {
        if (video.readyState >= 2 && video.videoWidth) {
          let text = "";
          if (detector) { const r = await detector.detect(video); text = r[0]?.rawValue || ""; }
          else {
            const k = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
            cv.width = Math.round(video.videoWidth * k); cv.height = Math.round(video.videoHeight * k);
            g.drawImage(video, 0, 0, cv.width, cv.height);
            text = window.jsQR?.(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: "dontInvert" })?.data || "";
          }
          if (text && alive && onText(text) === true) return;
        }
      } catch {}
      timer = setTimeout(tick, 180);
    };
    tick();
  }
  async function scanDialog(presetId) {
    const d = dlg(), form = d.querySelector("form");
    let part = presetId ? partById(presetId) : null, person = null, empReady = false;
    const keep = scanDialog.keep || { emp: "", refType: "die", refNo: "" };
    form.onclick = null; form.onchange = null; form.oninput = null;
    form.innerHTML = `<h3 class="t-out">📷 สแกนเบิกอะไหล่ / Scan to issue</h3>
      <div class="sp-scan-step" data-step="part">
        <p class="sp-step"><b>1</b> สแกน QR ที่ป้ายอะไหล่ หรือ QR ใบขอเบิกของพนักงาน หรือพิมพ์รหัส / Scan the part's QR label or an employee's request QR, or type the code</p>
        <div class="sp-cam"><video muted playsinline></video><span class="sp-cam-frame"></span><button type="button" class="sp-btn sp-good" data-scan-cam>📷 เปิดกล้อง / Open camera</button></div>
        <div class="sp-row"><input class="sp-input sp-grow" name="code" list="sp-dl-part" autocomplete="off" placeholder="รหัสอะไหล่ หรือยิงบาร์โค้ด / Part code, or use a barcode scanner"><button type="button" class="sp-btn" data-scan-find>ค้นหา / Find</button></div>
        <p class="sp-scan-part"></p>
      </div>
      <div class="sp-scan-step" data-step="who">
        <p class="sp-step"><b>2</b> ผู้เบิก: รหัสพนักงาน / Taken by: employee ID</p>
        <div class="sp-row"><input class="sp-input sp-grow" name="emp" inputmode="numeric" autocomplete="off" required placeholder="รหัสพนักงาน / Employee ID" value="${esc(keep.emp)}"><button type="button" class="sp-btn" data-scan-emp title="สแกนบัตรพนักงาน / Scan employee card">📷</button></div>
        <p class="sp-scan-who"></p>
        <div class="sp-fgrid">
          ${field("จำนวนที่เบิก / Quantity *", `<span class="sp-qtybox"><button type="button" class="sp-btn" data-q="-1">−</button><input name="qty" type="number" min="0.001" step="any" required inputmode="decimal" value="1"><button type="button" class="sp-btn" data-q="1">+</button></span>`)}
          ${field("ใช้กับ / For", `<select name="refType">${Object.entries(REF).map(([k, [a, b]]) => `<option value="${k}" ${k === keep.refType ? "selected" : ""}>${a} / ${b}</option>`).join("")}</select>`)}
          ${field(refLabel(true), `<input name="refNo" list="sp-dl-die" maxlength="120" required value="${esc(keep.refNo)}">`)}
          ${field("เหตุผล / Reason", `<select name="reason">${REASONS.out.map((r) => `<option>${esc(r)}</option>`).join("")}</select>`)}
          ${field("หมายเหตุ / Note", `<input name="note" maxlength="1000">`, true)}
          <label class="sp-f wide sp-approve" hidden><span>ผู้อนุมัติเกินขีดจำกัด (หัวหน้า) / Over-limit approved by (leader) *</span><input name="approvedBy" maxlength="120" autocomplete="off"></label>
        </div>
      </div>
      <div class="sp-dbtns"><button type="submit" value="cancel" class="sp-btn" formnovalidate>ปิด / Close</button><button type="submit" value="ok" class="sp-btn sp-primary">✓ บันทึกเบิก ตัดสต็อก / Save issue, deduct stock</button></div>
      <p class="sp-derr" role="alert"></p><div class="sp-scan-done"></div>`;
    const el = (n) => form.elements[n], err = form.querySelector(".sp-derr"), video = form.querySelector("video");
    const showPart = () => {
      const box = form.querySelector(".sp-scan-part");
      form.querySelector('[data-step="who"]').hidden = !part;
      form.querySelector('button[value="ok"]').disabled = !part;
      if (!part) { box.innerHTML = ""; return; }
      el("code").value = part.code;
      setRefNeed(el("refNo"), needsRef(part));
      box.innerHTML = `${photosOf(part).length ? `<img class="sp-thumb lg" ${imgAttr(photosOf(part)[0], 200)} alt="">` : ""}<b>${esc(part.code)}</b> · ${esc(part.name)}<br>คงเหลือ / stock <b>${fmt(part.stock, 3)}</b> ${esc(part.unit)} ${chip(part)}${heldText(part)}${part.location ? ` · 📍 ${esc(part.location)}` : ""}${limitChip(part)}`;
      form.querySelector(".sp-approve").hidden = true; el("approvedBy").value = "";
      if (!el("refNo").value && part.usedFor) el("refNo").value = part.usedFor.split(/[,;]/)[0].trim();
      if (part.stock <= 0) err.textContent = "อะไหล่นี้หมดสต็อก เบิกไม่ได้ / This part is out of stock";
      else err.textContent = "";
    };
    const showWho = async () => {
      const id = clean(el("emp").value), box = form.querySelector(".sp-scan-who");
      person = null;
      if (!id) { box.innerHTML = ""; return; }
      const found = await findEmp(id), p = found.person;
      if (clean(el("emp").value) !== id) return;
      empReady = found.ready;
      if (p) { person = p; const ph = p.photo; box.innerHTML = `<span class="sp-who">${ph ? `<img src="${esc(ph)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}<b>${esc(p.name)}</b> <small>${esc(p.id)}${p.section ? ` · ${esc(p.section)}` : ""}</small></span>`; }
      else box.innerHTML = `<span class="sp-bad">${found.ready ? "ไม่พบรหัสพนักงานนี้ / Employee ID not found" : "โหลดรายชื่อพนักงานไม่ได้ จะบันทึกเป็นรหัสอย่างเดียว / Employee list not loaded: the ID alone will be saved"}</span>`;
    };
    const setPart = (p) => { part = p; stopCamera(); form.querySelector(".sp-cam").classList.remove("on"); showPart(); if (part) (el("emp").value ? el("qty") : el("emp")).focus(); };
    const camOn = async (target) => {
      err.textContent = "";
      form.querySelector(".sp-cam").classList.add("on");
      try {
        await startCamera(video, (text) => {
          if (target === "emp") { const id = (/\(([^()]+)\)\s*$/.exec(text) || [])[1] || (() => { try { return new URL(text).searchParams.get("id"); } catch { return ""; } })() || text; el("emp").value = clean(id); stopCamera(); form.querySelector(".sp-cam").classList.remove("on"); showWho(); return true; }
          const rid = reqFromScan(text);
          if (rid) { navigator.vibrate?.(80); stopCamera(); d.close(); reqDialog(rid); return true; }
          const p = partFromScan(text);
          if (p) { navigator.vibrate?.(80); setPart(p); return true; }
          err.textContent = `ไม่พบอะไหล่จากรหัสที่สแกน / No part for the scanned code: ${text.slice(0, 60)}`;
          return false;
        });
      } catch (e) { form.querySelector(".sp-cam").classList.remove("on"); err.textContent = e.name === "NotAllowedError" ? "ไม่ได้อนุญาตให้ใช้กล้อง / Camera permission was refused" : e.message; }
    };
    form.onclick = (e) => {
      if (e.target.closest("[data-scan-cam]")) camOn("part");
      else if (e.target.closest("[data-scan-emp]")) camOn("emp");
      else if (e.target.closest("[data-scan-find]") && reqFromScan(el("code").value)) { const rid = reqFromScan(el("code").value); stopCamera(); d.close(); reqDialog(rid); }
      else if (e.target.closest("[data-scan-find]")) { const p = partFromScan(el("code").value); if (p) setPart(p); else err.textContent = "ไม่พบรหัสอะไหล่นี้ / Unknown part code"; }
      else if (e.target.closest("[data-scan-next]")) { part = null; el("code").value = ""; form.querySelector(".sp-scan-done").innerHTML = ""; showPart(); camOn("part"); }
      const q = e.target.closest("[data-q]"); if (q) el("qty").value = Math.max(1, num(el("qty").value) + Number(q.dataset.q));
    };
    form.onchange = (e) => {
      if (e.target === el("code")) { const p = partFromScan(el("code").value); if (p) setPart(p); }
      if (e.target === el("emp")) showWho();
      if (e.target === el("refType")) el("refNo").setAttribute("list", e.target.value === "machine" ? "sp-dl-machine" : "sp-dl-die");
    };
    // A USB barcode scanner types the code and presses Enter.
    form.onkeydown = (e) => {
      if (e.key !== "Enter") return;
      if (e.target === el("code") && reqFromScan(el("code").value)) { e.preventDefault(); const rid = reqFromScan(el("code").value); stopCamera(); d.close(); reqDialog(rid); return; }
      if (e.target === el("code")) { e.preventDefault(); const p = partFromScan(el("code").value); if (p) setPart(p); else err.textContent = "ไม่พบรหัสอะไหล่นี้ / Unknown part code"; }
      else if (e.target === el("emp")) { e.preventDefault(); showWho(); el("qty").focus(); }
    };
    form.onsubmit = async (e) => {
      if (e.submitter?.value === "cancel") { stopCamera(); return; }
      e.preventDefault();
      err.textContent = "";
      if (!part) { err.textContent = "สแกนหรือเลือกอะไหล่ก่อน / Scan or choose a part first"; return; }
      const id = clean(el("emp").value);
      if (!id) { err.textContent = "กรุณาใส่รหัสพนักงานผู้เบิก / Enter the employee ID of the person taking it"; el("emp").focus(); return; }
      if (!person) await showWho();
      if (!person && empReady) { err.textContent = "ไม่พบรหัสพนักงานนี้ / Employee ID not found"; el("emp").focus(); return; }
      const qty = num(el("qty").value);
      if (!(qty > 0)) { err.textContent = "จำนวนต้องมากกว่า 0 / Quantity must be more than 0"; return; }
      if (qty > part.stock) { err.textContent = `สต็อกไม่พอ มี ${fmt(part.stock, 3)} / Not enough stock: ${fmt(part.stock, 3)} left`; return; }
      const left = limitLeft(part, person ? person.id : id);
      const approvedBy = clean(el("approvedBy").value);
      if (qty > left && !approvedBy) {
        form.querySelector(".sp-approve").hidden = false; el("approvedBy").focus();
        err.textContent = `เกินขีดจำกัดการเบิก ${limitTh(part)} เบิกได้อีก ${fmt(left, 3)} ใส่ชื่อผู้อนุมัติเพื่อเบิกเกิน / Over the issue limit of ${limitEn(part)}: ${fmt(left, 3)} left. Enter an approver to go over it`;
        return;
      }
      const who = person ? `${clean(person.name)} (${clean(person.id)})` : `(${id})`;
      const btn = form.querySelector('button[value="ok"]'); btn.disabled = true;
      try {
        const ans = await call("POST", { action: "moveSparePart", payload: { move: { type: "out", partId: part.id, qty, date: today(), refType: el("refType").value, refNo: el("refNo").value, reason: el("reason").value, note: [clean(el("note").value), "สแกนเบิก / Scan issue"].filter(Boolean).join(" · "), by: who, approvedBy } } });
        const i = S.parts.findIndex((x) => x.id === ans.part.id); if (i >= 0) S.parts[i] = ans.part;
        S.moves.push(ans.move); writeCache(); render();
        scanDialog.keep = { emp: id, refType: el("refType").value, refNo: el("refNo").value };
        form.querySelector(".sp-scan-done").innerHTML = `<p class="sp-ok">✓ เบิกแล้ว / Issued: <b>${esc(ans.part.code)}</b> × ${fmt(qty, 3)} · ${esc(who)} · คงเหลือ / stock now <b>${fmt(ans.part.stock, 3)}</b> ${esc(ans.part.unit)}</p><button type="button" class="sp-btn sp-good" data-scan-next>📷 สแกนชิ้นถัดไป / Scan the next part</button>`;
        toast(`เบิก / Issued ${ans.part.code} × ${fmt(qty, 3)} · ${who}`);
        part = ans.part; el("qty").value = 1; showPart();
      } catch (ex) { err.textContent = ex.message; if (/issue limit/.test(ex.message)) { form.querySelector(".sp-approve").hidden = false; el("approvedBy").focus(); } }
      finally { btn.disabled = false; }
    };
    if (!d.dataset.scanClose) { d.dataset.scanClose = "1"; d.addEventListener("close", stopCamera); }
    if (typeof d.showModal === "function") d.showModal(); else d.setAttribute("open", "");
    showPart(); if (keep.emp) showWho();
    if (!part) camOn("part");
  }

  // QR labels for parts: code, name, location and a QR that opens the scan form with the part.
  async function printLabels(list) {
    if (!list.length) return;
    try { await loadScript("vendor/qrcode-generator-1.4.4.js"); } catch (e) { toast(e.message); return; }
    const svg = (text) => { const q = window.qrcode(0, "M"); q.addData(text, "Byte"); q.make(); return q.createSvgTag({ cellSize: 3, margin: 0, scalable: true }); };
    printHtml(`<section class="sp-labels">${list.slice(0, 300).map((p) => `<div class="sp-label">${svg(scanLink(p))}<div><b>${esc(p.code)}</b><span>${esc(p.name)}</span>${p.location ? `<small>📍 ${esc(p.location)}</small>` : ""}<small class="hint">สแกนเพื่อเบิก / Scan to issue</small></div></div>`).join("")}</section>`);
  }

  // ---------- self-service issue (spare-parts-self.html) ----------
  // For the store counter: the employee signs in with their employee ID (typed or scanned), finds the parts
  // themselves (search, or scan a shelf label), puts them in a basket and confirms. Every line is a normal
  // issue move by "name (ID)", so stock is deducted at once. Signs out after 3 minutes without a touch.
  const SELF_IDLE = 180000;
  const SF = { who: null, emp: "", name: "", found: "", purpose: "", q: "", basket: new Map(), refType: "die", refNo: "", reason: REASONS.out[0], busy: false, done: null, err: "" };
  let selfIdle = 0;
  const selfMode = () => root?.classList.contains("sp-self");
  function selfTouch() { clearTimeout(selfIdle); if (SF.who || SF.emp || SF.basket.size || SF.done) selfIdle = setTimeout(() => selfSignOut(), SELF_IDLE); }
  function selfSignOut() { stopCamera(); S.requests = []; S.mineUsed = {}; S.mineFor = ""; Object.assign(SF, { who: null, emp: "", name: "", found: "", purpose: "", q: "", basket: new Map(), refNo: "", done: null, err: "" }); render(); }
  function mountSelf(host) {
    root = document.createElement("div");
    root.className = "sp sp-standalone sp-self";
    root.innerHTML = `<div class="sp-head sp-self-head"><div class="sp-brand"><span class="sp-logo"><img src="${LOGO}" alt="JRTL โลโก้บริษัท / company logo"></span><div><p class="sp-eyebrow">JRTL PRODUCTION · SPARE PARTS</p><h2>เบิกอะไหล่ด้วยตนเอง / Self-service parts issue</h2><p class="sp-sub">ใส่รหัสพนักงาน เลือกอะไหล่ กดขอเบิก แล้วนำ QR ไปให้เจ้าหน้าที่คลังสแกนจ่ายของ / Enter your employee ID, choose the parts, and show the QR to the store staff to collect them</p></div></div><div class="sp-self-user"></div></div>
      <div class="sp-status" role="status"></div><div class="sp-body"></div>
      <dialog class="sp-dialog" id="sp-dialog"><form method="dialog" class="sp-dform"></form></dialog><dialog class="sp-dialog" id="sp-alert"></dialog>
      <datalist id="sp-dl-die"></datalist><datalist id="sp-dl-machine"></datalist><datalist id="sp-dl-usedfor"></datalist><datalist id="sp-dl-supplier"></datalist><datalist id="sp-dl-location"></datalist><datalist id="sp-dl-unit"></datalist><datalist id="sp-dl-part"></datalist>`;
    host.append(root);
    root.addEventListener("click", onSelfClick);
    root.addEventListener("input", onSelfInput);
    root.addEventListener("change", onSelfInput);
    root.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.id === "sf-emp") { e.preventDefault(); selfLookup(e.target.value); } });
    ["pointerdown", "keydown"].forEach((t) => root.addEventListener(t, selfTouch, { passive: true }));
    staff().then((st) => st?.load?.()); loadStoreStaff();
    // Opened from a part label (?p=ID): that part goes in the basket once the list is in.
    const pick = new URLSearchParams(location.search).get("p");
    if (pick) { const add = () => { if (!S.loaded) return setTimeout(add, 300); const p = partFromScan(pick); if (p && p.stock > 0) { selfAdd(p); render(); } else if (p) toast(`${p.code} หมด / Out of stock`); history.replaceState(null, "", location.pathname); }; add(); }
    render(); load();
  }
  function selfHtml() {
    const user = root.querySelector(".sp-self-user");
    const guide = `<a class="sp-btn sp-light" href="${BASE}spare-parts-guide.png?v=nologin" target="_blank" rel="noopener">📖 คู่มือเบิก / Issue guide</a>`;
    user.innerHTML = guide + (SF.who ? `<span class="sp-who">${SF.who.photo ? `<img src="${esc(SF.who.photo)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}<b>${esc(SF.who.name)}</b> <small>${esc(SF.who.id)}</small></span><button type="button" class="sp-btn sp-light" data-sf="out">⎋ ออกจากระบบ / Sign out</button>` : "");
    const geo = SF.geo ? `<p class="sp-geo ${SF.geo.cls}">${esc(SF.geo.text)}${SF.geo.retry ? ` <button type="button" class="sp-btn sm" data-sf="geo">ลองใหม่ / Try again</button>` : ""}</p>` : "";
    return geo + selfMain();
  }
  function selfMain() {
    if (SF.done) {
      const r = (S.requests || []).find((x) => x.id === SF.done.id) || SF.done;
      const shut = r.status === "done" ? `<p class="sp-ok sp-big">✓ รับของแล้ว / Handed out ${esc(String(r.doneAt).replace("T", " ").slice(11, 16))}</p>` : r.status === "expired" ? `<p class="sp-bad sp-big">⌛ หมดเวลา 30 นาที การจองถูกยกเลิก กดขอเบิกใหม่ / The 30 minutes ran out and the booking was cancelled. Ask again</p>` : r.status === "cancelled" ? `<p class="sp-bad">ยกเลิกแล้ว / Cancelled</p>` : "";
      return `<section class="sp-card sp-self-done sp-req-ticket"><h3>🧾 ใบขอเบิก / Issue request <b class="sp-req-no">${esc(r.no)}</b></h3>
        ${shut || `<p class="sp-req-say"><b>นำ QR นี้ไปให้เจ้าหน้าที่คลังสแกน เพื่อรับของ</b><br>Show this QR to the store staff to collect your parts. Stock is deducted when they hand them out.</p>
        <p class="sp-hold-big">${holdLeft(r)}<br><small>จองของไว้ให้ 30 นาที ถ้าไม่มารับ ระบบยกเลิกเอง / Held for you for 30 minutes, then cancelled by itself</small></p>
        <div class="sp-req-qr" data-qr="${esc(reqUrl(r.id))}"></div>`}
        <ul>${r.lines.map((l) => `<li><b>${esc(l.code)}</b> ${esc(l.name)} × <b>${fmt(l.qty, 3)}</b> ${esc(l.unit || "")}${l.location ? ` <small>📍 ${esc(l.location)}</small>` : ""}</li>`).join("")}</ul>
        <p class="sp-note">ผู้ขอเบิก / Requested by: ${esc(r.by)} · ${esc(String(r.at).replace("T", " ").slice(0, 16))}${r.refNo ? ` · ใช้กับ / For ${esc(r.refNo)}` : ""}</p>
        <div class="sp-row">${r.status === "open" ? `<button type="button" class="sp-btn" data-sf="cancel-req" data-id="${esc(r.id)}">✕ ยกเลิกคำขอ / Cancel request</button>` : ""}<button type="button" class="sp-btn sp-good sp-big" data-sf="more">+ ขอเบิกเพิ่ม / New request</button><button type="button" class="sp-btn sp-big" data-sf="out">⎋ เสร็จ ออกจากระบบ / Done, sign out</button></div></section>`;
    }
    return `<div class="sp-req-mine-slot">${mineHtml()}</div>` + selfShop();
  }
  function mineHtml() {
    const me = clean(SF.who?.id || SF.emp).toUpperCase();
    const mine = me ? openReqs().filter((r) => personOf(r.by) === me) : [];
    return mine.length ? `<section class="sp-card sp-req-mine"><h3>🧾 คำขอที่รอรับของ / Waiting to collect <small>${fmt(mine.length)}</small></h3>
      <ul>${mine.map((r) => `<li><span><b>${esc(r.no)}</b> <small>${esc(String(r.at).replace("T", " ").slice(5, 16))}</small> · ${r.lines.map((l) => `${esc(l.code)} × ${fmt(l.qty, 3)}`).join(", ")}</span>${holdLeft(r)}<button type="button" class="sp-btn sp-primary" data-sf="show-req" data-id="${esc(r.id)}">แสดง QR / Show QR</button></li>`).join("")}</ul></section>` : "";
  }
  function selfShop() {
    const q = clean(SF.q).toUpperCase();
    let list;
    if (q) list = active().filter((p) => `${p.code} ${p.name} ${p.spec} ${p.usedFor} ${p.location}`.toUpperCase().includes(q)).slice(0, 60);
    else list = (S.often || []).map((id) => partById(id)).filter((p) => p?.active).slice(0, 24);
    const inBasket = (id) => SF.basket.get(id)?.qty || 0;
    const takeBtn = (p) => {
      if (p.stock <= 0) return `<span class="sp-chip out">หมด / Out</span>`;
      if (selfCap(p) <= 0 && !inBasket(p.id)) return `<span class="sp-chip out" title="${esc(limitText(p))}">ครบขีดจำกัด / Limit reached</span>`;
      return `<button type="button" class="sp-btn sp-primary" data-sf="add" data-id="${esc(p.id)}" ${inBasket(p.id) >= selfCap(p) ? "disabled" : ""}>${inBasket(p.id) ? `✓ ${fmt(inBasket(p.id), 3)} · +1` : "+ เบิก / Take"}</button>`;
    };
    const leftText = (p) => (hasLimit(p) ? `<small class="sp-limit">⛔ ${limitText(p)}${SF.who ? ` · เบิกได้อีก / left <b>${fmt(Math.max(0, limitLeft(p, SF.who.id)), 3)}</b>` : ""}</small>` : "");
    const card = (p) => `<article class="sp-self-item${p.stock <= 0 ? " empty" : ""}">${photosOf(p).length ? `<img class="sp-self-ph" ${imgAttr(photosOf(p)[0], 240)} alt="">` : `<span class="sp-self-ph none">⚙</span>`}
        <div><b>${esc(p.code)}</b><span>${esc(p.name)}</span><small>${esc(p.spec)}${p.location ? ` · 📍 ${esc(p.location)}` : ""}</small><small>${p.stock > 0 ? `<span class="sp-ok">✓ มีของ / Available</span>` : ""}</small>${leftText(p)}</div>
        ${takeBtn(p)}</article>`;
    const lines = [...SF.basket.entries()].map(([id, l]) => ({ p: partById(id), ...l })).filter((l) => l.p);
    return `<section class="sp-card"><h3>1 · ค้นหาอะไหล่ที่ต้องการ / Find the parts you need</h3>
        <div class="sp-cam"><video muted playsinline></video><span class="sp-cam-frame"></span></div>
        <div class="sp-row"><input id="sf-q" class="sp-input sp-grow sp-big" type="search" value="${esc(SF.q)}" placeholder="รหัส ชื่อ แม่พิมพ์ ที่เก็บ / Code, name, die, location" autocomplete="off"><button type="button" class="sp-btn" data-sf="scan-part">📷 สแกนป้าย / Scan label</button></div>
        <p class="sp-note">${q ? `พบ / Found ${fmt(list.length)}${list.length === 60 ? "+" : ""}` : "ที่เบิกบ่อย / Often taken"}</p>
        ${list.length ? `<div class="sp-self-grid">${list.map(card).join("")}</div>` : `<p class="sp-empty">${q ? "ไม่พบ ลองคำอื่น / Nothing found: try another word" : "พิมพ์เพื่อค้นหา / Type to search"}</p>`}</section>
      <section class="sp-card sp-self-basket"><h3>2 · รายการที่จะเบิก / Your basket <small>${fmt(lines.length)} รายการ / items</small></h3>
        ${lines.length ? `<ul>${lines.map((l) => `<li><span><b>${esc(l.p.code)}</b> ${esc(l.p.name)}<small>${esc(l.p.unit)}</small>${leftText(l.p)}</span><span class="sp-qtybox"><button type="button" class="sp-btn" data-sf="minus" data-id="${esc(l.p.id)}">−</button><input type="number" min="0" step="any" inputmode="decimal" data-sf-qty="${esc(l.p.id)}" value="${l.qty}"><button type="button" class="sp-btn" data-sf="plus" data-id="${esc(l.p.id)}">+</button></span><button type="button" class="sp-btn sm" data-sf="del" data-id="${esc(l.p.id)}" title="เอาออก / Remove">✕</button></li>`).join("")}</ul>
        <div class="sp-fgrid">
          ${lines.some((l) => needsRef(l.p)) ? `
          ${field("เลขแม่พิมพ์ / Die no. * <small>(ชิ้นส่วนแม่พิมพ์ / die parts)</small>", `<input id="sf-refno" list="sp-dl-die" maxlength="120" value="${esc(SF.refNo)}" placeholder="เช่น / e.g. D25.TL.072">`)}
          ${field("เหตุผล / Reason", `<select id="sf-reason">${REASONS.out.map((r) => `<option ${r === SF.reason ? "selected" : ""}>${esc(r)}</option>`).join("")}</select>`)}` : ""}
          ${lines.some((l) => !needsRef(l.p)) ? field("เบิกไปทำอะไร / What is it for *", `<input id="sf-purpose" maxlength="150" value="${esc(SF.purpose)}" placeholder="เช่น ทำความสะอาดเครื่อง / e.g. cleaning the press">`, true) : ""}
        </div>
        <div class="sp-self-id"><h4>3 · ผู้ขอเบิก / Who is asking</h4>
          <div class="sp-fgrid">
            ${field("รหัสพนักงาน / Employee ID *", `<span class="sp-row"><input id="sf-emp" class="sp-input sp-grow sp-big" inputmode="numeric" autocomplete="off" value="${esc(SF.emp)}" placeholder="รหัสพนักงาน / Employee ID"><button type="button" class="sp-btn" data-sf="scan-emp" title="สแกนบัตรพนักงาน / Scan employee card">📷</button></span>`)}
            ${field("ชื่อ-นามสกุล / Name *", `<input id="sf-name" class="sp-input sp-big" autocomplete="off" value="${esc(SF.name)}" placeholder="ชื่อ-นามสกุล / Full name">`)}
          </div>
          <p class="sp-note sp-self-found">${SF.found ? `✓ ${esc(SF.found)}` : SF.emp ? "ไม่พบรหัสในรายชื่อ พิมพ์ชื่อของคุณ / ID not in the staff list: type your name" : "ใส่รหัสแล้วชื่อขึ้นเอง ถ้าไม่ขึ้นให้พิมพ์ชื่อ / Your name fills in from the ID; if not, type it"}</p>
        </div>
        <p class="sp-bad">${esc(SF.err)}</p>
        <button type="button" class="sp-btn sp-primary sp-big sp-wide" data-sf="confirm" ${SF.busy ? "disabled" : ""}>${SF.busy ? "กำลังบันทึก… / Saving…" : `🧾 ยืนยันขอเบิก ${lines.length} รายการ รับ QR / Confirm ${lines.length} items, get the QR`}</button>`
        : `<p class="sp-empty">กด “+ เบิก” ที่อะไหล่ / Press “+ Take” on a part</p>`}</section>`;
  }
  // The employee ID typed or scanned at the basket: the name comes from the staff lists when the ID is there.
  async function selfLookup(idText) {
    const id = clean(idText ?? SF.emp);
    SF.emp = id; SF.found = "";
    const show = () => {
      const emp = root.querySelector("#sf-emp"), name = root.querySelector("#sf-name"), hint = root.querySelector(".sp-self-found");
      if (emp && emp.value !== SF.emp) emp.value = SF.emp;
      if (name && SF.found) name.value = SF.name;
      if (hint) hint.textContent = SF.found ? `✓ ${SF.found}` : id ? "ไม่พบรหัสในรายชื่อ พิมพ์ชื่อของคุณ / ID not in the staff list: type your name" : "ใส่รหัสแล้วชื่อขึ้นเอง ถ้าไม่ขึ้นให้พิมพ์ชื่อ / Your name fills in from the ID; if not, type it";
      mineBox();
    };
    if (!id) { show(); return; }
    const found = await findEmp(id), p = found.person;
    if (clean(SF.emp) !== id) return;
    if (p) { SF.name = p.name; SF.found = `${p.name}${p.section ? ` · ${p.section}` : ""}`; SF.photo = p.photo; }
    show();
    await loadMine(id); if (clean(SF.emp) === id) mineBox();
  }
  // This person's own open requests and what their issue limits have used (nobody else's).
  async function loadMine(id) {
    id = clean(id).toUpperCase();
    if (!/^[0-9A-Z-]{2,20}$/.test(id)) return;
    try { const a = await rawCall("GET", null, { action: "spareMine", emp: id }); S.requests = (a.requests || []).map(stampReq); S.mineUsed = a.used || {}; S.mineFor = id; } catch {}
  }
  // The person's open requests, shown once the ID is known, without redrawing what they are typing.
  function mineBox() {
    const box = root.querySelector(".sp-req-mine-slot");
    if (box) box.innerHTML = mineHtml();
  }
  // Stock and bookings made on other phones since this page was opened, without moving the cursor.
  async function refreshHolds() {
    try {
      const ans = await rawCall("GET", null, { action: "spareCatalog" });
      if (!Array.isArray(ans.parts)) return;
      S.parts = ans.parts.map((p) => ({ ...p, stock: p.free })); S.often = ans.often || S.often; S.geo = ans.geo || S.geo;
      const at = document.activeElement, id = root.contains(at) ? at.id : "", pos = id ? at.selectionStart : null;
      render();
      const el = id && document.getElementById(id); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch {} }
    } catch {}
  }
  // Tells the person at sign-in whether they can take parts from where they are, before they fill a basket.
  async function selfGeoCheck() {
    if (!S.geo?.on || deviceToken()) { SF.geo = null; return; }
    SF.geo = { cls: "", text: "📍 กำลังตรวจตำแหน่ง… / Checking your location…" }; render();
    try {
      const pos = await getPos(true);
      const a = await rawCall("GET", null, { action: "spareGeoCheck", lat: pos.lat, lng: pos.lng, acc: pos.acc });
      SF.geo = a.inside ? { cls: "sp-ok", text: `📍 อยู่ในพื้นที่โรงงาน เบิกได้ / Inside the factory area: you can take parts` }
        : { cls: "sp-bad", text: `⛔ อยู่นอกพื้นที่โรงงาน ห่าง ${fmt(a.distance)} ม. เบิกไม่ได้ / Outside the factory area, ${fmt(a.distance)} m away: parts cannot be taken here` };
    } catch (e) { SF.geo = { cls: "sp-bad", text: `⛔ ${e.message}`, retry: true }; }
    render();
  }
  // Most this person may take of a part now: the stock, and what their issue limit leaves.
  const selfCap = (p) => Math.max(0, Math.min(p.stock - heldAll(p.id), limitLeft(p, SF.who?.id)));
  function selfAdd(p, n = 1) {
    if (!p || p.stock <= 0) return;
    const l = SF.basket.get(p.id) || { qty: 0 };
    l.qty = Math.min(selfCap(p), (l.qty || 0) + n);
    if (l.qty <= 0) SF.basket.delete(p.id); else SF.basket.set(p.id, l);
    if (!SF.refNo && p.usedFor) SF.refNo = p.usedFor.split(/[,;]/)[0].trim();
  }
  async function selfConfirm() {
    const lines = [...SF.basket.entries()].map(([id, l]) => ({ p: partById(id), qty: num(l.qty) })).filter((l) => l.p && l.qty > 0);
    SF.err = "";
    if (!lines.length) return;
    const anyDie = lines.some((l) => needsRef(l.p)), anyOther = lines.some((l) => !needsRef(l.p));
    if (anyDie && !clean(SF.refNo)) { SF.err = "ชิ้นส่วนแม่พิมพ์ต้องใส่เลขแม่พิมพ์ / Die parts need the die number"; render(); root.querySelector("#sf-refno")?.focus(); return; }
    if (anyOther && !clean(SF.purpose)) { SF.err = "กรุณาบอกว่าเบิกไปทำอะไร / Say what it is for"; render(); root.querySelector("#sf-purpose")?.focus(); return; }
    SF.emp = clean(root.querySelector("#sf-emp")?.value ?? SF.emp); SF.name = clean(root.querySelector("#sf-name")?.value ?? SF.name);
    if (!SF.emp) { SF.err = "กรุณาใส่รหัสพนักงาน / Enter your employee ID"; render(); root.querySelector("#sf-emp")?.focus(); return; }
    if (!/^[0-9A-Za-z-]{2,20}$/.test(SF.emp)) { SF.err = "รหัสพนักงานไม่ถูกต้อง / The employee ID is not valid"; render(); root.querySelector("#sf-emp")?.focus(); return; }
    const found = (await findEmp(SF.emp)).person;
    if (found) SF.name = found.name;
    if (S.mineFor !== SF.emp.toUpperCase()) await loadMine(SF.emp);
    if (!SF.name) { SF.err = "กรุณาใส่ชื่อ-นามสกุล / Enter your name"; render(); root.querySelector("#sf-name")?.focus(); return; }
    SF.who = { id: found?.id || SF.emp, name: SF.name, photo: found?.photo || "" };
    const over = lines.find((l) => l.qty > l.p.stock - heldAll(l.p.id));
    if (over) { const free = Math.max(0, over.p.stock - heldAll(over.p.id)); SF.err = `สต็อกไม่พอ ${over.p.code} เหลือให้เบิก ${fmt(free, 3)} / Not enough stock: ${over.p.code} (${fmt(free, 3)} free)`; render(); return; }
    const capped = lines.find((l) => l.qty > selfCap(l.p));
    if (capped) { SF.err = `เกินขีดจำกัดการเบิก ${capped.p.code} (${limitTh(capped.p)}) / Over the issue limit: ${capped.p.code} (${limitEn(capped.p)})`; render(); return; }
    SF.busy = true; render();
    try {
      const ans = await call("POST", { action: "createSpareRequest", payload: { lines: lines.map((l) => ({ partId: l.p.id, qty: l.qty })), date: today(), refType: anyDie ? "die" : "other", refNo: anyDie ? clean(SF.refNo) : "", reason: [anyDie ? SF.reason : "", anyOther ? clean(SF.purpose) : ""].filter(Boolean).join(" · "), note: "เบิกด้วยตนเอง / Self-service", by: `${SF.who.name} (${SF.who.id})` } });
      putRequest(ans.request);
      SF.basket.clear(); SF.done = ans.request; watchRequest();
    } catch (e) { SF.err = e.message; }
    SF.busy = false; render();
  }
  // The ticket turns to "handed out" by itself when the store confirms.
  let reqTimer = 0;
  function watchRequest() {
    clearTimeout(reqTimer);
    const tick = async () => {
      const r = SF.done;
      if (!r || r.status !== "open") return;
      try {
        const ans = await rawCall("GET", null, { action: "spareRequest", id: r.id });
        putRequest(ans.request);
        if (SF.done?.id === r.id) { SF.done = ans.request; if (ans.request.status !== "open") { navigator.vibrate?.(150); render(); return; } }
      } catch {}
      reqTimer = setTimeout(tick, 5000);
    };
    reqTimer = setTimeout(tick, 5000);
  }
  function putRequest(r) {
    stampReq(r);
    const i = S.requests.findIndex((x) => x.id === r.id);
    if (i >= 0) S.requests[i] = r; else S.requests.push(r);
    writeCache();
  }
  const reqUrl = (id) => `${BASE}spare-parts.html?req=${encodeURIComponent(id)}`;
  async function fillQrs(scope) {
    const boxes = [...scope.querySelectorAll("[data-qr]")].filter((b) => !b.firstChild);
    if (!boxes.length) return;
    try { await loadScript("vendor/qrcode-generator-1.4.4.js"); } catch { return; }
    boxes.forEach((b) => { const q = window.qrcode(0, "M"); q.addData(b.dataset.qr, "Byte"); q.make(); b.innerHTML = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); });
  }
  function onSelfClick(e) {
    const b = e.target.closest("[data-sf]");
    if (!b) return;
    const id = b.dataset.id, p = id ? partById(id) : null;
    switch (b.dataset.sf) {
      case "geo": selfGeoCheck(); break;
      case "out": selfSignOut(); break;
      case "more": SF.done = null; SF.q = ""; render(); break;
      case "show-req": SF.done = (S.requests || []).find((r) => r.id === id) || null; render(); watchRequest(); break;
      case "cancel-req": (async () => {
        if (!confirm("ยกเลิกคำขอเบิกนี้? / Cancel this request?")) return;
        try { const ans = await call("POST", { action: "cancelSpareRequest", payload: { id, by: SF.who ? `${SF.who.name} (${SF.who.id})` : (S.requests.find((r) => r.id === id)?.by || SF.emp) } }); putRequest(ans.request); SF.done = null; render(); }
        catch (ex) { SF.err = ex.message; render(); }
      })(); break;
      case "add": selfAdd(p); render(); break;
      case "plus": selfAdd(p); render(); break;
      case "minus": selfAdd(p, -1); render(); break;
      case "del": SF.basket.delete(id); render(); break;
      case "confirm": selfConfirm(); break;
      case "scan-emp": case "scan-part": {
        const cam = root.querySelector(".sp-cam"), video = cam.querySelector("video");
        cam.classList.add("on");
        startCamera(video, (text) => {
          if (b.dataset.sf === "scan-emp") { const v = (/\(([^()]+)\)\s*$/.exec(text) || [])[1] || (() => { try { return new URL(text).searchParams.get("id"); } catch { return ""; } })() || text; stopCamera(); cam.classList.remove("on"); selfLookup(v); return true; }
          const part = partFromScan(text);
          if (!part) return false;
          navigator.vibrate?.(80); stopCamera(); selfAdd(part); SF.q = part.code; render(); return true;
        }).catch((ex) => { cam.classList.remove("on"); SF.err = ex.name === "NotAllowedError" ? "ไม่ได้อนุญาตให้ใช้กล้อง / Camera permission was refused" : ex.message; render(); });
        break;
      }
    }
  }
  function onSelfInput(e) {
    const t = e.target;
    if (t.id === "sf-q") { if (SF.q === t.value) return; SF.q = t.value; const pos = t.selectionStart; render(); const el = root.querySelector("#sf-q"); el?.focus(); try { el?.setSelectionRange(pos, pos); } catch {} return; }
    if (t.id === "sf-reftype") { SF.refType = t.value; root.querySelector("#sf-refno")?.setAttribute("list", t.value === "machine" ? "sp-dl-machine" : "sp-dl-die"); return; }
    if (t.id === "sf-refno") { SF.refNo = t.value; return; }
    if (t.id === "sf-emp") { SF.emp = t.value; if (SF.who && clean(t.value) !== SF.who.id) SF.who = null; if (e.type === "change") selfLookup(t.value); return; }
    if (t.id === "sf-name") { SF.name = t.value; return; }
    if (t.id === "sf-reason") { SF.reason = t.value; return; }
    if (t.id === "sf-purpose") { SF.purpose = t.value; return; }
    if (t.dataset.sfQty && e.type === "change") { const p = partById(t.dataset.sfQty); const v = Math.max(0, Math.min(p ? selfCap(p) : 0, num(t.value))); if (v > 0) SF.basket.set(t.dataset.sfQty, { qty: v }); else SF.basket.delete(t.dataset.sfQty); render(); }
  }
  // Poster for the store counter: a big QR to the self-service page.
  async function selfPoster() {
    try { await loadScript("vendor/qrcode-generator-1.4.4.js"); } catch (e) { toast(e.message); return; }
    const url = `${BASE}spare-parts-self.html`, q = window.qrcode(0, "M"); q.addData(url, "Byte"); q.make();
    printHtml(`<section class="sp-pdoc sp-poster"><img src="${LOGO}" alt="JRTL" class="logo"><h1>เบิกอะไหล่ด้วยตนเอง<br><small>Self-service parts issue</small></h1>${q.createSvgTag({ cellSize: 8, margin: 0, scalable: true })}
      <ol><li>สแกน QR นี้ด้วยมือถือ / Scan this QR with your phone</li><li>ค้นหาอะไหล่ แล้วกด “+ เบิก” / Find the part, press “+ Take”</li><li>ใส่รหัสพนักงานและชื่อ แล้วกดยืนยันขอเบิก / Enter your employee ID and name, confirm</li><li>นำ QR ไปให้เจ้าหน้าที่คลังสแกนจ่ายของ / Show the QR at the store to collect</li></ol><p class="url">${esc(url)}</p></section>`);
  }

  // ---------- start ----------
  window.__JRTL_SPARE_PARTS__ = { csvToParts, status, reorderQty, urgentList };
  const selfHost = document.getElementById("sp-self");
  if (selfHost) { mountSelf(selfHost); return; }
  const standaloneHost = document.getElementById("sp-app");
  if (standaloneHost) { mount(standaloneHost, true); return; }
  // In the app: fill the placeholder page, and give its sidebar button a bilingual name.
  function check() {
    document.querySelectorAll("button").forEach((b) => {
      const n = [...b.childNodes].find((x) => x.nodeType === 3 && /Spare Part Management System/.test(x.nodeValue));
      if (n) n.nodeValue = " ระบบอะไหล่ / Spare Parts";
    });
    const sec = document.querySelector(APP_SECTION);
    if (!sec) { if (root && !document.contains(root)) root = null; return; }
    if (sec.querySelector(".sp")) return;
    sec.classList.add("sp-host");
    mount(sec, false);
  }
  const start = () => { check(); new MutationObserver(() => requestAnimationFrame(check)).observe(document.getElementById("root") || document.body, { childList: true, subtree: true }); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
