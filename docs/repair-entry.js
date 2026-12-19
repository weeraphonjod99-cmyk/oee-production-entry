// Machine / mold repair record (repair-entry.html?name=<machine>&type=machine|mold).
// Mold repairs are done in the mold repair shop, not at the machine: type=mold is a shop record (place
// "shop") with the Mold No., the date received and finished (it may take days) and, optionally, the machine
// the mold came from. Shop records are listed on mold-repair-report.html, not in machine shift reports.
// Opened from the repair QR codes on each machine. Saves to the "บันทึกการซ่อม / Repair records" tab of the
// time-record Google Sheet through Apps Script (saveRepairRecord); photos go to a Drive folder.
// The shift report (machine-time-sheet.html) reads the same records and prints them with the shift.
(() => {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const MAX_PHOTOS = 6;
  const TYPES = {
    machine: { title: "ใบบันทึกการซ่อมเครื่องจักร / Machine repair record", icon: "🔧", other: "mold", otherLabel: "🧰 ไปใบซ่อมแม่พิมพ์ / Mold repair", eyebrow: "JRTL PRODUCTION · ซ่อมเครื่องจักร / MACHINE REPAIR" },
    mold: { title: "ใบบันทึกการซ่อมแม่พิมพ์ (ช็อปซ่อม) / Mold repair record (repair shop)", icon: "🧰", other: "machine", otherLabel: "🔧 ไปใบซ่อมเครื่อง / Machine repair", eyebrow: "JRTL PRODUCTION · ช็อปซ่อมแม่พิมพ์ / MOLD REPAIR SHOP" },
  };
  const $ = (id) => document.getElementById(id);
  const clean = (v) => String(v == null ? "" : v).trim();
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `r-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const pad = (n) => String(n).padStart(2, "0");
  const bkk = (date = new Date()) => {
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
    const g = (t) => p.find((x) => x.type === t)?.value || "";
    return { date: `${g("year")}-${g("month")}-${g("day")}`, time: `${g("hour")}:${g("minute")}` };
  };
  const minutesBetween = (a, b) => {
    if (!/^\d{2}:\d{2}$/.test(a) || !/^\d{2}:\d{2}$/.test(b)) return null;
    let d = (+b.slice(0, 2) * 60 + +b.slice(3)) - (+a.slice(0, 2) * 60 + +a.slice(3));
    if (d < 0) d += 1440;
    return d;
  };
  const durText = (m) => m == null ? "—" : m < 60 ? `${m} นาที / min` : m >= 1440 ? `${Math.floor(m / 1440)} วัน / d ${Math.floor((m % 1440) / 60)} ชม. / h ${m % 60} นาที / min` : `${Math.floor(m / 60)} ชม. / h ${m % 60} นาที / min`;
  const thumb = (id, size = 400) => `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${size}`;
  const viewUrl = (id) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;

  const params = new URLSearchParams(location.search);
  const type = params.get("type") === "mold" ? "mold" : "machine";
  const T = TYPES[type];
  const shop = type === "mold";
  let machineName = clean(params.get("name"));
  let machineId = clean(params.get("id"));
  // One technician QR in the workshop: opened without a machine, the form asks which machine was repaired.
  const workshop = !shop && !machineName && !machineId;
  let editing = null;        // record being continued (from the server)
  let photos = [];           // new photos: {name, data}
  let signed = false;        // signature pad has strokes
  let products = [];
  let records = [];
  let busy = false;

  // ---------- setup ----------
  document.body.classList.add(`type-${type}`);
  if (workshop) document.body.classList.add("workshop");
  $("r-title").textContent = `${T.icon} ${T.title}`;
  $("r-eyebrow").textContent = T.eyebrow;
  const linkWith = (page, extra = {}) => { const u = new URL(page, location.href); if (machineName) u.searchParams.set("name", machineName); if (machineId) u.searchParams.set("id", machineId); Object.entries(extra).forEach(([k, v]) => u.searchParams.set(k, v)); return u.href; };
  const setLinks = () => {
    $("r-machine").textContent = shop ? `ช็อปซ่อมแม่พิมพ์ / Mold repair shop${fromMachine() ? ` · ถอดมาจาก / from ${fromMachine()}` : ""}` : machineName ? `${machineName}${workshop ? " · Workshop" : ""}` : workshop ? "Workshop · เลือกเครื่องที่ซ่อมด้านล่าง / Choose the machine below" : "ไม่พบเครื่องจักร — เปิดจาก QR ของเครื่อง / No machine — open from the machine's QR";
    document.title = `${!shop && machineName ? machineName + " · " : ""}${T.title} · JRTL-PS`;
    $("r-other").hidden = shop && !machineName;
    $("r-other").textContent = T.otherLabel;
    $("r-other").href = linkWith("./repair-entry.html", { type: T.other });
    $("r-sheet").href = linkWith("./machine-time-sheet.html");
    $("r-archive").href = linkWith("./shift-report-archive.html");
  };
  const fromMachine = () => clean($("r-from-machine").value);
  // Where the repair was done: at a machine (its name) or in the technicians' area.
  const TECH_AREA = "พื้นที่ช่าง / Technician area";
  const repairLoc = () => clean($("r-location").value);
  const defaultLocation = () => (shop ? TECH_AREA : machineName);
  function fillLocations(machines) {
    const keep = repairLoc();
    $("r-location").innerHTML = `<option value="">ไม่ระบุ / Not specified</option><option value="${esc(TECH_AREA)}">🔧 ${esc(TECH_AREA)}</option>` +
      machines.map((x) => `<option value="${esc(x.name)}">⚙️ ที่เครื่อง / At machine ${esc(x.name)}</option>`).join("");
    setLocation(keep || defaultLocation());
  }
  function setLocation(value) {
    const sel = $("r-location");
    if (value && ![...sel.options].some((o) => o.value === value)) sel.add(new Option(value, value));
    sel.value = value || "";
  }
  const locationText = (v) => (!v ? "" : v === TECH_AREA ? `🔧 ${v}` : `⚙️ ที่เครื่อง / At machine ${v}`);
  const setMsg = (text, kind = "") => { $("r-msg").textContent = text; $("r-msg").className = `rp-status-msg ${kind}`; };

  const defaultShift = () => {
    const now = bkk(), hour = +now.time.slice(0, 2);
    const night = hour >= 20 || hour < 8;
    return { shift: night ? "night" : "day", date: night && hour < 8 ? bkk(new Date(Date.now() - 864e5)).date : now.date };
  };

  // ---------- repair items ----------
  const addItem = (text = "", focus = false) => {
    const li = document.createElement("li");
    li.innerHTML = `<input maxlength="300" placeholder="เช่น เปลี่ยนสปริง, ขัดหน้าแม่พิมพ์ / e.g. replaced spring, polished die face" value="${esc(text)}"><button type="button" class="rp-icon" aria-label="ลบรายการ / Remove item">✕</button>`;
    li.querySelector("button").addEventListener("click", () => { li.remove(); if (!$("r-items").children.length) addItem(); saveDraft(); });
    $("r-items").append(li);
    if (focus) li.querySelector("input").focus();
  };
  const items = () => [...$("r-items").querySelectorAll("input")].map((i) => clean(i.value)).filter(Boolean);

  // ---------- time ----------
  const shopMinutes = () => {
    const a = $("r-start").value, b = $("r-end").value, d1 = $("r-date").value, d2 = $("r-end-date").value || d1;
    if (!/^\d{2}:\d{2}$/.test(a) || !/^\d{2}:\d{2}$/.test(b) || !d1) return null;
    const m = (Date.parse(`${d2}T${b}:00Z`) - Date.parse(`${d1}T${a}:00Z`)) / 60000;
    return Number.isFinite(m) && m >= 0 ? m : null;
  };
  const updateMinutes = () => { const m = shop ? shopMinutes() : minutesBetween($("r-start").value, $("r-end").value); $("r-minutes").textContent = durText(m); };

  // ---------- photos ----------
  async function compress(file) {
    if (!/^image\//.test(file.type)) throw new Error("ไฟล์นี้ไม่ใช่รูป / Not an image");
    const bitmap = await createImageBitmap(file);
    try {
      let scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      for (let i = 0; i < 6; i++) {
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(bitmap.width * scale)); c.height = Math.max(1, Math.round(bitmap.height * scale));
        const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bitmap, 0, 0, c.width, c.height);
        const data = c.toDataURL("image/jpeg", 0.8);
        if (data.length <= 380000) return { name: file.name || "photo.jpg", data };
        scale *= 0.75;
      }
      throw new Error("รูปใหญ่เกินไป / Photo too large");
    } finally { bitmap.close?.(); }
  }
  const existingPhotos = () => (editing?.photoIds || []);
  const renderPhotos = () => {
    const old = existingPhotos().map((id, i) => `<figure class="rp-photo saved"><a href="${viewUrl(id)}" target="_blank" rel="noopener"><img src="${thumb(id)}" alt="รูปที่บันทึกแล้ว ${i + 1} / Saved photo ${i + 1}" loading="lazy"></a><figcaption>บันทึกแล้ว / Saved</figcaption></figure>`);
    const fresh = photos.map((p, i) => `<figure class="rp-photo"><img src="${p.data}" alt="${esc(p.name)}"><button type="button" class="rp-icon" data-remove-photo="${i}" aria-label="ลบรูป / Remove photo">✕</button><figcaption>ใหม่ / New</figcaption></figure>`);
    $("r-photos").innerHTML = old.concat(fresh).join("");
    const left = MAX_PHOTOS - old.length - photos.length;
    $("r-photo-status").textContent = `${old.length + photos.length} / ${MAX_PHOTOS} รูป / photos${left <= 0 ? " · ครบแล้ว / limit reached" : ""}`;
  };
  $("r-photo").addEventListener("change", async (e) => {
    const files = [...(e.target.files || [])]; e.target.value = "";
    const room = MAX_PHOTOS - existingPhotos().length - photos.length;
    if (files.length > room) setMsg(`แนบได้อีก ${Math.max(0, room)} รูป / ${Math.max(0, room)} more photos allowed`, "error");
    $("r-photo-status").textContent = "กำลังย่อรูป… / Resizing photos…";
    for (const f of files.slice(0, Math.max(0, room))) {
      try { photos.push(await compress(f)); } catch (err) { setMsg(err.message, "error"); }
    }
    renderPhotos();
  });
  $("r-photos").addEventListener("click", (e) => { const b = e.target.closest("[data-remove-photo]"); if (b) { photos.splice(+b.dataset.removePhoto, 1); renderPhotos(); } });

  // ---------- signature ----------
  const pad2d = $("r-sign").getContext("2d");
  const clearSign = () => { pad2d.fillStyle = "#fff"; pad2d.fillRect(0, 0, 600, 180); signed = false; signNote(); };
  const signNote = () => { $("r-sign-note").textContent = signed ? "" : editing?.hasSignature ? "· มีลายเซ็นเดิมแล้ว เซ็นใหม่ถ้าต้องการเปลี่ยน / Already signed; sign again to replace" : ""; };
  (() => {
    let drawing = false, last = null;
    const point = (e) => { const r = $("r-sign").getBoundingClientRect(); return { x: (e.clientX - r.left) * 600 / r.width, y: (e.clientY - r.top) * 180 / r.height }; };
    $("r-sign").addEventListener("pointerdown", (e) => { drawing = true; last = point(e); $("r-sign").setPointerCapture(e.pointerId); e.preventDefault(); });
    $("r-sign").addEventListener("pointermove", (e) => {
      if (!drawing) return; const p = point(e);
      pad2d.strokeStyle = "#0f2a44"; pad2d.lineWidth = 3; pad2d.lineCap = "round"; pad2d.lineJoin = "round";
      pad2d.beginPath(); pad2d.moveTo(last.x, last.y); pad2d.lineTo(p.x, p.y); pad2d.stroke(); last = p; signed = true; e.preventDefault();
    });
    const stop = () => { drawing = false; signNote(); };
    $("r-sign").addEventListener("pointerup", stop); $("r-sign").addEventListener("pointercancel", stop);
  })();
  const signatureData = () => {
    if (!signed) return "";
    let data = $("r-sign").toDataURL("image/png");
    if (data.length > 44000) { const c = document.createElement("canvas"); c.width = 300; c.height = 90; c.getContext("2d").drawImage($("r-sign"), 0, 0, 300, 90); data = c.toDataURL("image/png"); }
    return data.length > 44000 ? "" : data;
  };

  // ---------- draft (text only) ----------
  const FIELDS = ["r-end-date", "r-from-machine", "r-location", "r-reporter", "r-part", "r-product", "r-step", "r-tooling", "r-problem", "r-cause", "r-parts", "r-start", "r-end", "r-repairer", "r-checker", "r-note"];
  const draftKey = () => shop ? "jrtl-repair-draft-v1:mold:shop" : workshop ? "jrtl-repair-draft-v1:machine:workshop" : `jrtl-repair-draft-v1:${type}:${machineName.toLowerCase()}`;
  const saveDraft = () => {
    const d = Object.fromEntries(FIELDS.map((id) => [id, $(id).value]));
    d.items = items(); d.status = document.querySelector('input[name="r-status"]:checked')?.value; d.editingId = editing?.id || ""; d.date = $("r-date").value; d.shift = $("r-shift").value;
    if (workshop) d.machine = machineName;
    try { localStorage.setItem(draftKey(), JSON.stringify(d)); } catch {}
  };
  const loadDraft = () => {
    let d = null; try { d = JSON.parse(localStorage.getItem(draftKey()) || "null"); } catch {}
    return d;
  };

  // ---------- form fill ----------
  function fillForm(r) {
    for (const [id, k] of [["r-reporter", "reportedBy"], ["r-part", "partNo"], ["r-product", "productName"], ["r-step", "step"], ["r-tooling", "toolingNo"], ["r-problem", "problem"], ["r-cause", "cause"], ["r-parts", "partsUsed"], ["r-start", "startTime"], ["r-end", "endTime"], ["r-repairer", "repairer"], ["r-checker", "checkedBy"], ["r-note", "note"]]) $(id).value = r[k] || "";
    if (r.productionDate) $("r-date").value = r.productionDate;
    $("r-end-date").value = r.endDate || "";
    if (shop) setFromMachine(r.machineName || "");
    setLocation(r.id ? r.repairLocation || "" : defaultLocation());
    if (r.shift) $("r-shift").value = r.shift;
    $("r-items").innerHTML = ""; (r.repairItems || []).filter(Boolean).forEach((t) => addItem(t)); if (!$("r-items").children.length) addItem();
    const st = document.querySelector(`input[name="r-status"][value="${r.status === "open" ? "open" : "done"}"]`); if (st) st.checked = true;
    updateMinutes();
  }
  function resetForm() {
    editing = null; photos = [];
    const keep = { repairer: $("r-repairer").value, reportedBy: $("r-reporter").value };
    fillForm({ repairItems: [], status: "done", repairer: keep.repairer || localStorage.getItem("jrtl-repairer-name") || "", reportedBy: keep.reportedBy });
    const ds = defaultShift(); $("r-date").value = shop ? bkk().date : ds.date; $("r-shift").value = ds.shift;
    $("r-start").value = bkk().time; updateMinutes();
    clearSign(); renderPhotos(); setSaveLabel(); saveDraft();
  }
  const setSaveLabel = () => { $("r-save").textContent = editing ? "💾 บันทึกการแก้ไข / Save changes" : "💾 บันทึก / Save"; };

  // ---------- server ----------
  async function post(body) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 180000);
    try {
      const res = await fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body), signal: ctl.signal });
      const text = await res.text(); let ans; try { ans = JSON.parse(text); } catch { throw new Error("คำตอบจาก Google Sheet ไม่ถูกต้อง / Invalid reply from Google Sheet"); }
      if (!res.ok || ans.ok === false) throw new Error(ans.error || "บันทึกไม่สำเร็จ / Save failed");
      return ans;
    } finally { clearTimeout(t); }
  }
  const daysAgo = (n) => bkk(new Date(Date.now() - n * 864e5)).date;
  async function loadList() {
    if (!machineName && !shop) { $("r-list").innerHTML = ""; return; }
    $("r-list").innerHTML = `<p class="rp-hint">กำลังโหลด… / Loading…</p>`;
    try {
      const url = new URL(API);
      const q = shop ? { action: "repairRecords", place: "shop", from: params.get("edit") && !editing ? "2000-01-01" : daysAgo(30), to: bkk().date, open: "1" } : { action: "repairRecords", machine: machineName, date: $("r-date").value, shift: $("r-shift").value };
      Object.entries(q).forEach(([k, v]) => url.searchParams.set(k, v));
      const ans = await (await fetch(url, { cache: "no-store" })).json();
      if (!ans || ans.ok === false || !Array.isArray(ans.records)) throw new Error(ans?.error || "");
      // Shop: unfinished repairs first, then the newest.
      records = shop ? ans.records.slice().sort((a, b) => (b.status === "open") - (a.status === "open") || `${b.productionDate} ${b.startTime}`.localeCompare(`${a.productionDate} ${a.startTime}`)) : ans.records;
      renderList();
      const want = params.get("edit");
      if (want && !editing) { const r = records.find((x) => x.id === want); if (r && r.type === type) startEdit(r); }
    } catch (err) {
      const deploy = /Unknown action|repairRecords/i.test(err.message || "");
      $("r-list").innerHTML = `<p class="rp-hint">${deploy ? "ต้องอัปเดต Apps Script ก่อน / Apps Script needs updating" : "โหลดรายการไม่สำเร็จ / Could not load the list"}</p>`;
    }
  }
  function renderList() {
    if (!records.length) { $("r-list").innerHTML = `<p class="rp-hint">${shop ? "ยังไม่มีงานซ่อมแม่พิมพ์ใน 30 วันล่าสุด / No mold repairs in the last 30 days" : "ยังไม่มีการซ่อมในกะนี้ / No repairs in this shift yet"}</p>`; return; }
    $("r-list").innerHTML = records.map((r) => {
      const t = TYPES[r.type] || TYPES.machine;
      const mine = r.type === type;
      const act = mine ? `<button type="button" class="rp-btn" data-edit="${esc(r.id)}">${r.status === "open" ? "▶ ทำต่อ / Continue" : "✎ แก้ไข / Edit"}</button>`
        : `<a class="rp-btn" href="${linkWith("./repair-entry.html", { type: r.type, edit: r.id, date: r.productionDate, shift: r.shift })}">✎ เปิด / Open</a>`;
      return `<article class="rp-rec ${r.status === "open" ? "open" : "done"}">
        <header><span class="rp-chip">${t.icon} ${r.type === "mold" ? "แม่พิมพ์ / Mold" : "เครื่อง / Machine"}</span><b>${r.place === "shop" ? `${esc(shortDate(r.productionDate))} ${esc(r.startTime)} – ${r.endTime ? `${esc(shortDate(r.endDate || r.productionDate))} ${esc(r.endTime)}` : "…"}` : `${esc(r.startTime)}–${esc(r.endTime || "…")}`}</b><span>${durText(r.minutes)}</span>${r.place === "shop" && r.machineName ? `<span class="rp-chip">จาก / from ${esc(r.machineName)}</span>` : ""}${r.repairLocation ? `<span class="rp-chip">📍 ${esc(locationText(r.repairLocation))}</span>` : ""}<span class="rp-chip ${r.status === "open" ? "warn" : "good"}">${r.status === "open" ? "⏳ ยังไม่เสร็จ / Not finished" : "✅ เสร็จ / Done"}</span></header>
        <p><b>อาการ / Problem:</b> ${esc(r.problem)}</p>
        ${r.partNo ? `<p><b>Part No.:</b> ${esc(r.partNo)} ${esc(r.productName || "")}${r.toolingNo ? ` · แม่พิมพ์ / Mold ${esc(r.toolingNo)}` : ""}</p>` : ""}
        ${(r.repairItems || []).filter(Boolean).length ? `<ol>${r.repairItems.filter(Boolean).map((x) => `<li>${esc(x)}</li>`).join("")}</ol>` : ""}
        <p class="rp-hint">ผู้ซ่อม / Repaired by: <b>${esc(r.repairer)}</b>${r.checkedBy ? ` · ตรวจรับ / Checked: ${esc(r.checkedBy)}` : ""}</p>
        ${r.photoIds?.length ? `<div class="rp-thumbs">${r.photoIds.map((id) => `<a href="${viewUrl(id)}" target="_blank" rel="noopener"><img src="${thumb(id, 200)}" alt="รูปการซ่อม / Repair photo" loading="lazy"></a>`).join("")}</div>` : ""}
        <div class="rp-rec-act">${act}</div></article>`;
    }).join("");
  }
  const shortDate = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || "") ? `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(2, 4)}` : d || "");
  function startEdit(r) {
    editing = { ...r, hasSignature: true };
    photos = []; fillForm(r); clearSign(); renderPhotos(); setSaveLabel(); saveDraft();
    setMsg(shop ? `กำลังแก้ไขงานซ่อม ${r.toolingNo || r.partNo} / Editing the ${r.toolingNo || r.partNo} repair` : `กำลังแก้ไขรายการเวลา ${r.startTime} / Editing the ${r.startTime} record`, "");
    $("r-form").scrollIntoView({ behavior: "smooth" });
  }
  $("r-list").addEventListener("click", (e) => { const b = e.target.closest("[data-edit]"); if (!b) return; const r = records.find((x) => x.id === b.dataset.edit); if (r) startEdit(r); });

  async function save(e) {
    e.preventDefault();
    if (busy) return;
    const status = document.querySelector('input[name="r-status"]:checked')?.value || "done";
    const need = [[shop || machineName, workshop ? "เครื่องจักร (เลือกด้านบน) / Machine (choose above)" : "เครื่องจักร / Machine"], [$("r-date").value, "วันที่ / Date"], [clean($("r-problem").value), "อาการเสีย / Problem"], [$("r-start").value, "เวลาเริ่ม / Start time"], [clean($("r-repairer").value), "ผู้ซ่อม / Repaired by"]];
    if (type === "mold") need.push([clean($("r-part").value), "Part No."]);
    if (shop) need.push([clean($("r-tooling").value), "เลขแม่พิมพ์ / Mold No."]);
    if (shop && status === "done" && $("r-end").value && shopMinutes() == null) { setMsg("วันและเวลาซ่อมเสร็จต้องหลังเวลาเริ่ม / The finish must be after the start", "error"); return; }
    if (status === "done") need.push([$("r-end").value, "เวลาเสร็จ / Finish time"]);
    const missing = need.filter(([v]) => !v).map(([, l]) => l);
    if (missing.length) { setMsg(`กรุณากรอก / Please fill in: ${missing.join(", ")}`, "error"); return; }
    if (!editing?.hasSignature && !signed && !confirm("ยังไม่ได้เซ็นชื่อ บันทึกต่อหรือไม่? / Not signed yet — save anyway?")) return;
    const record = {
      id: editing?.id || uid(), type, productionDate: $("r-date").value, shift: shop ? "" : $("r-shift").value, machineName: shop ? fromMachine() : machineName,
      place: shop ? "shop" : "", repairLocation: repairLoc(), endDate: shop && $("r-end").value ? ($("r-end-date").value || $("r-date").value) : "",
      partNo: clean($("r-part").value), productName: clean($("r-product").value), step: clean($("r-step").value), toolingNo: clean($("r-tooling").value),
      reportedBy: clean($("r-reporter").value), problem: clean($("r-problem").value), repairItems: items(), cause: clean($("r-cause").value), partsUsed: clean($("r-parts").value),
      startTime: $("r-start").value, endTime: $("r-end").value, status, repairer: clean($("r-repairer").value), signature: signatureData(),
      checkedBy: clean($("r-checker").value), note: clean($("r-note").value), photos,
    };
    busy = true; $("r-save").disabled = true;
    setMsg(photos.length ? `กำลังบันทึกและอัปโหลด ${photos.length} รูป… / Saving and uploading ${photos.length} photos…` : "กำลังบันทึก… / Saving…");
    try {
      const ans = await post({ action: "saveRepairRecord", payload: { record } });
      localStorage.setItem("jrtl-repairer-name", record.repairer);
      editing = { ...ans.record, hasSignature: !!(record.signature || editing?.hasSignature) };
      if (ans.record?.photoError) {
        // Record saved, photos not: keep them on the form so the next Save sends them again.
        clearSign(); renderPhotos(); setSaveLabel(); saveDraft();
        setMsg(`⚠️ บันทึกใบซ่อมแล้ว แต่ยังเก็บรูปไม่ได้ (${photos.length} รูปยังอยู่ในฟอร์ม) — ผู้ดูแลต้องอนุญาต Google Drive ใน Apps Script (ฟังก์ชัน setupRepairPhotos) แล้วกดบันทึกอีกครั้ง / Repair saved, but the photos were not stored (${photos.length} still on the form) — an admin must allow Google Drive in Apps Script (setupRepairPhotos), then press Save again${ans.record.photoError ? ` · ${ans.record.photoError}` : ""}`, "error");
        await loadList();
        return;
      }
      photos = []; clearSign(); renderPhotos(); setSaveLabel(); saveDraft();
      setMsg(shop ? (status === "done" ? "✅ บันทึกแล้ว รายการนี้จะแสดงในใบรายงานซ่อมแม่พิมพ์ / Saved — it will appear in the mold repair reports" : "⏳ บันทึกแล้ว กลับมากด “ทำต่อ” เมื่อซ่อมเสร็จ / Saved — tap “Continue” when the repair is finished") : status === "done" ? "✅ บันทึกแล้ว รายการนี้จะแสดงในใบรายงานกะ / Saved — it will appear in the shift report" : "⏳ บันทึกแล้ว กลับมากด “ทำต่อ” เมื่อซ่อมเสร็จ / Saved — tap “Continue” when the repair is finished", "success");
      await loadList();
    } catch (err) {
      const deploy = /Unknown action|saveRepairRecord/i.test(err.message || "");
      setMsg(deploy ? "ต้องอัปเดต Apps Script ก่อน / Apps Script needs updating" : `บันทึกไม่สำเร็จ / Save failed: ${err.message}`, "error");
    } finally { busy = false; $("r-save").disabled = false; }
  }

  // ---------- machine + parts ----------
  const parseCsv = (csv) => {
    const out = []; let row = [], field = "", q = false;
    for (let i = 0; i < csv.length; i++) { const ch = csv[i];
      if (ch === '"') { if (q && csv[i + 1] === '"') { field += '"'; i++; } else q = !q; }
      else if (ch === "," && !q) { row.push(field); field = ""; }
      else if ((ch === "\n" || ch === "\r") && !q) { if (ch === "\r" && csv[i + 1] === "\n") i++; row.push(field); if (row.some(Boolean)) out.push(row); row = []; field = ""; }
      else field += ch; }
    row.push(field); if (row.some(Boolean)) out.push(row);
    const hd = (out.shift() || []).map((x) => x.replace(/^﻿/, "")); return out.map((v) => Object.fromEntries(hd.map((k, i) => [k, v[i] || ""])));
  };
  async function loadMachine() {
    try {
      const machines = parseCsv(await (await fetch("./assets/machine-time-sheet-machines.csv", { cache: "no-store" })).text());
      const m = machines.find((x) => x.id === machineId) || machines.find((x) => [x.name, ...String(x.aliases || "").split("|")].some((n) => clean(n) && clean(n).toLowerCase() === machineName.toLowerCase()));
      if (m) { machineId = m.id; machineName = m.name; }
      if (workshop) {
        $("r-pick-machine").innerHTML = `<option value="">— เลือกเครื่อง / Choose machine —</option>` + machines.map((x) => `<option value="${esc(x.id)}"${x.name === machineName ? " selected" : ""}>${esc(x.name)}</option>`).join("");
        allMachines = machines;
      }
      if (shop) {
        const keep = fromMachine() || machineName;
        $("r-from-machine").innerHTML = `<option value="">ไม่ระบุ / Not specified</option>` + machines.map((x) => `<option>${esc(x.name)}</option>`).join("");
        setFromMachine(keep);
      }
      fillLocations(machines);
    } catch {}
    setLinks();
    try {
      const all = allProducts = parseCsv(await (await fetch("./assets/machine-time-sheet-products.csv", { cache: "no-store" })).text());
      // In the shop any mold can come in: offer every part, one entry per Part No.
      products = shop ? [...new Map(all.filter((p) => clean(p.partNo)).map((p) => [clean(p.partNo).toLowerCase(), p])).values()]
        : all.filter((p) => p.machineId === machineId || clean(p.machineName).toLowerCase() === machineName.toLowerCase());
      $("r-part-list").innerHTML = products.map((p) => `<option value="${esc(p.partNo)}">${esc(p.productName)}</option>`).join("");
    } catch {}
  }
  $("r-part").addEventListener("change", () => {
    const p = products.find((x) => clean(x.partNo).toLowerCase() === clean($("r-part").value).toLowerCase());
    if (p) { if (!$("r-product").value) $("r-product").value = p.productName || ""; if (!$("r-step").value && p.step && p.step !== "-") $("r-step").value = p.step; }
  });

  let allMachines = [], allProducts = [];
  function pickMachine() {
    const m = allMachines.find((x) => x.id === $("r-pick-machine").value);
    if (!repairLoc() || repairLoc() === machineName) setLocation(m?.name || "");
    machineId = m?.id || ""; machineName = m?.name || "";
    products = allProducts.filter((p) => machineName && (p.machineId === machineId || clean(p.machineName).toLowerCase() === machineName.toLowerCase()));
    $("r-part-list").innerHTML = products.map((p) => `<option value="${esc(p.partNo)}">${esc(p.productName)}</option>`).join("");
    setLinks(); saveDraft(); void loadList();
  }
  function setFromMachine(name) {
    const sel = $("r-from-machine");
    if (name && ![...sel.options].some((o) => o.value === name)) sel.add(new Option(name, name));
    sel.value = name || "";
  }
  let tooling = [];
  async function loadToolingList() {
    if (!shop) return;
    try {
      const url = new URL(API); url.searchParams.set("action", "toolingRegistry");
      const ans = await (await fetch(url, { cache: "no-store" })).json();
      tooling = Array.isArray(ans?.tooling) ? ans.tooling : [];
      $("r-tooling-list").innerHTML = tooling.map((x) => `<option value="${esc(x.toolingNo)}">${esc([x.partNo, x.partName].filter(Boolean).join(" · "))}</option>`).join("");
    } catch {}
  }
  // Picking a registered Mold No. fills Part No. and the part name when they are empty.
  $("r-tooling").addEventListener("change", () => {
    const t = tooling.find((x) => clean(x.toolingNo).toLowerCase() === clean($("r-tooling").value).toLowerCase());
    if (!t) return;
    if (!clean($("r-part").value) && t.partNo) $("r-part").value = t.partNo;
    if (!clean($("r-product").value) && t.partName) $("r-product").value = t.partName;
    saveDraft();
  });

  // ---------- wire up ----------
  function init() {
    setLinks();
    const ds = defaultShift();
    $("r-date").value = params.get("date") || (shop ? bkk().date : ds.date);
    if (shop) {
      $("r-date-label").innerHTML = "วันที่รับซ่อม / Date received <b>*</b>";
      $("r-list-title").textContent = "งานซ่อมแม่พิมพ์: ยังไม่เสร็จ และ 30 วันล่าสุด / Mold repairs: unfinished and last 30 days";
      setFromMachine(machineName);
    } $("r-shift").value = params.get("shift") === "night" ? "night" : params.get("shift") === "day" ? "day" : ds.shift;
    clearSign();
    const d = params.get("edit") ? null : loadDraft();
    if (d && !d.editingId && (d["r-problem"] || (d.items || []).length)) {
      for (const id of FIELDS) if (d[id] != null) $(id).value = d[id];
      if (d["r-location"]) setLocation(d["r-location"]);
      (d.items || []).forEach((t) => addItem(t));
      const st = document.querySelector(`input[name="r-status"][value="${d.status === "open" ? "open" : "done"}"]`); if (st) st.checked = true;
      if (d.date) $("r-date").value = d.date; if (d.shift) $("r-shift").value = d.shift;
      setMsg("โหลดร่างที่ยังไม่ได้บันทึก / Restored an unsaved draft");
    } else {
      $("r-start").value = bkk().time;
      setLocation(defaultLocation());
      $("r-repairer").value = localStorage.getItem("jrtl-repairer-name") || "";
      let emp = params.get("employee");
      try { emp = emp || JSON.parse(localStorage.getItem(`jrtl-shift-blocks-form-v1:${machineName.toLowerCase()}`) || "null")?.employee; } catch {}
      if (emp) $("r-reporter").value = clean(emp);
    }
    if (!$("r-items").children.length) addItem();
    updateMinutes(); renderPhotos(); setSaveLabel();
    $("r-add-item").addEventListener("click", () => { addItem("", true); });
    document.querySelectorAll("[data-now]").forEach((b) => b.addEventListener("click", () => {
      $(b.dataset.now).value = bkk().time;
      if (shop) $(b.dataset.now === "r-end" ? "r-end-date" : "r-date").value = bkk().date;
      updateMinutes(); saveDraft();
    }));
    for (const id of ["r-start", "r-end", "r-date", "r-end-date"]) $(id).addEventListener("input", updateMinutes);
    $("r-from-machine").addEventListener("change", setLinks);
    if (workshop) {
      $("r-pick-machine").addEventListener("change", pickMachine);
      // A draft keeps the machine it was started for.
      try { const d0 = JSON.parse(localStorage.getItem(draftKey()) || "null"); if (d0?.machine) machineName = d0.machine; } catch {}
    }
    $("r-end").addEventListener("change", () => { if (shop && $("r-end").value && !$("r-end-date").value) $("r-end-date").value = bkk().date; updateMinutes(); });
    $("r-form").addEventListener("input", saveDraft);
    $("r-form").addEventListener("change", saveDraft);
    $("r-end").addEventListener("change", () => { if ($("r-end").value) { const d2 = document.querySelector('input[name="r-status"][value="done"]'); if (d2) d2.checked = true; } });
    $("r-sign-clear").addEventListener("click", clearSign);
    $("r-form").addEventListener("submit", save);
    $("r-new").addEventListener("click", () => { if (confirm("เริ่มใบใหม่? ข้อมูลที่ยังไม่บันทึกจะหายไป / Start a new record? Unsaved input is cleared")) { resetForm(); setMsg(""); } });
    $("r-reload").addEventListener("click", loadList);
    if (!shop) for (const id of ["r-date", "r-shift"]) $(id).addEventListener("change", loadList);
    void loadMachine().then(loadList);
    void loadToolingList();
  }
  init();
})();
