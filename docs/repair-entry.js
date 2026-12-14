// Machine / mold repair record (repair-entry.html?name=<machine>&type=machine|mold).
// Opened from the repair QR codes on each machine. Saves to the "บันทึกการซ่อม / Repair records" tab of the
// time-record Google Sheet through Apps Script (saveRepairRecord); photos go to a Drive folder.
// The shift report (machine-time-sheet.html) reads the same records and prints them with the shift.
(() => {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const MAX_PHOTOS = 6;
  const TYPES = {
    machine: { title: "ใบบันทึกการซ่อมเครื่องจักร / Machine repair record", icon: "🔧", other: "mold", otherLabel: "🧰 ไปใบซ่อมแม่พิมพ์ / Mold repair", eyebrow: "JRTL PRODUCTION · ซ่อมเครื่องจักร / MACHINE REPAIR" },
    mold: { title: "ใบบันทึกการซ่อมแม่พิมพ์ / Mold repair record", icon: "🧰", other: "machine", otherLabel: "🔧 ไปใบซ่อมเครื่อง / Machine repair", eyebrow: "JRTL PRODUCTION · ซ่อมแม่พิมพ์ / MOLD REPAIR" },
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
  const durText = (m) => m == null ? "—" : m < 60 ? `${m} นาที / min` : `${Math.floor(m / 60)} ชม. / h ${m % 60} นาที / min`;
  const thumb = (id, size = 400) => `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${size}`;
  const viewUrl = (id) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;

  const params = new URLSearchParams(location.search);
  const type = params.get("type") === "mold" ? "mold" : "machine";
  const T = TYPES[type];
  let machineName = clean(params.get("name"));
  let machineId = clean(params.get("id"));
  let editing = null;        // record being continued (from the server)
  let photos = [];           // new photos: {name, data}
  let signed = false;        // signature pad has strokes
  let products = [];
  let records = [];
  let busy = false;

  // ---------- setup ----------
  document.body.classList.add(`type-${type}`);
  $("r-title").textContent = `${T.icon} ${T.title}`;
  $("r-eyebrow").textContent = T.eyebrow;
  const linkWith = (page, extra = {}) => { const u = new URL(page, location.href); if (machineName) u.searchParams.set("name", machineName); if (machineId) u.searchParams.set("id", machineId); Object.entries(extra).forEach(([k, v]) => u.searchParams.set(k, v)); return u.href; };
  const setLinks = () => {
    $("r-machine").textContent = machineName || "ไม่พบเครื่องจักร — เปิดจาก QR ของเครื่อง / No machine — open from the machine's QR";
    document.title = `${machineName ? machineName + " · " : ""}${T.title} · JRTL-PS`;
    $("r-other").textContent = T.otherLabel;
    $("r-other").href = linkWith("./repair-entry.html", { type: T.other });
    $("r-sheet").href = linkWith("./machine-time-sheet.html");
    $("r-archive").href = linkWith("./shift-report-archive.html");
  };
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
  const updateMinutes = () => { const m = minutesBetween($("r-start").value, $("r-end").value); $("r-minutes").textContent = durText(m); };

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
  const FIELDS = ["r-reporter", "r-part", "r-product", "r-step", "r-tooling", "r-problem", "r-cause", "r-parts", "r-start", "r-end", "r-repairer", "r-checker", "r-note"];
  const draftKey = () => `jrtl-repair-draft-v1:${type}:${machineName.toLowerCase()}`;
  const saveDraft = () => {
    const d = Object.fromEntries(FIELDS.map((id) => [id, $(id).value]));
    d.items = items(); d.status = document.querySelector('input[name="r-status"]:checked')?.value; d.editingId = editing?.id || ""; d.date = $("r-date").value; d.shift = $("r-shift").value;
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
    if (r.shift) $("r-shift").value = r.shift;
    $("r-items").innerHTML = ""; (r.repairItems || []).filter(Boolean).forEach((t) => addItem(t)); if (!$("r-items").children.length) addItem();
    const st = document.querySelector(`input[name="r-status"][value="${r.status === "open" ? "open" : "done"}"]`); if (st) st.checked = true;
    updateMinutes();
  }
  function resetForm() {
    editing = null; photos = [];
    const keep = { repairer: $("r-repairer").value, reportedBy: $("r-reporter").value };
    fillForm({ repairItems: [], status: "done", repairer: keep.repairer || localStorage.getItem("jrtl-repairer-name") || "", reportedBy: keep.reportedBy });
    const ds = defaultShift(); $("r-date").value = ds.date; $("r-shift").value = ds.shift;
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
  async function loadList() {
    if (!machineName) { $("r-list").innerHTML = ""; return; }
    $("r-list").innerHTML = `<p class="rp-hint">กำลังโหลด… / Loading…</p>`;
    try {
      const url = new URL(API);
      Object.entries({ action: "repairRecords", machine: machineName, date: $("r-date").value, shift: $("r-shift").value }).forEach(([k, v]) => url.searchParams.set(k, v));
      const ans = await (await fetch(url, { cache: "no-store" })).json();
      if (!ans || ans.ok === false || !Array.isArray(ans.records)) throw new Error(ans?.error || "");
      records = ans.records;
      renderList();
      const want = params.get("edit");
      if (want && !editing) { const r = records.find((x) => x.id === want); if (r && r.type === type) startEdit(r); }
    } catch (err) {
      const deploy = /Unknown action|repairRecords/i.test(err.message || "");
      $("r-list").innerHTML = `<p class="rp-hint">${deploy ? "ต้องอัปเดต Apps Script ก่อน / Apps Script needs updating" : "โหลดรายการไม่สำเร็จ / Could not load the list"}</p>`;
    }
  }
  function renderList() {
    if (!records.length) { $("r-list").innerHTML = `<p class="rp-hint">ยังไม่มีการซ่อมในกะนี้ / No repairs in this shift yet</p>`; return; }
    $("r-list").innerHTML = records.map((r) => {
      const t = TYPES[r.type] || TYPES.machine;
      const mine = r.type === type;
      const act = mine ? `<button type="button" class="rp-btn" data-edit="${esc(r.id)}">${r.status === "open" ? "▶ ทำต่อ / Continue" : "✎ แก้ไข / Edit"}</button>`
        : `<a class="rp-btn" href="${linkWith("./repair-entry.html", { type: r.type, edit: r.id, date: r.productionDate, shift: r.shift })}">✎ เปิด / Open</a>`;
      return `<article class="rp-rec ${r.status === "open" ? "open" : "done"}">
        <header><span class="rp-chip">${t.icon} ${r.type === "mold" ? "แม่พิมพ์ / Mold" : "เครื่อง / Machine"}</span><b>${esc(r.startTime)}–${esc(r.endTime || "…")}</b><span>${durText(r.minutes)}</span><span class="rp-chip ${r.status === "open" ? "warn" : "good"}">${r.status === "open" ? "⏳ ยังไม่เสร็จ / Not finished" : "✅ เสร็จ / Done"}</span></header>
        <p><b>อาการ / Problem:</b> ${esc(r.problem)}</p>
        ${r.partNo ? `<p><b>Part No.:</b> ${esc(r.partNo)} ${esc(r.productName || "")}${r.toolingNo ? ` · แม่พิมพ์ / Mold ${esc(r.toolingNo)}` : ""}</p>` : ""}
        ${(r.repairItems || []).filter(Boolean).length ? `<ol>${r.repairItems.filter(Boolean).map((x) => `<li>${esc(x)}</li>`).join("")}</ol>` : ""}
        <p class="rp-hint">ผู้ซ่อม / Repaired by: <b>${esc(r.repairer)}</b>${r.checkedBy ? ` · ตรวจรับ / Checked: ${esc(r.checkedBy)}` : ""}</p>
        ${r.photoIds?.length ? `<div class="rp-thumbs">${r.photoIds.map((id) => `<a href="${viewUrl(id)}" target="_blank" rel="noopener"><img src="${thumb(id, 200)}" alt="รูปการซ่อม / Repair photo" loading="lazy"></a>`).join("")}</div>` : ""}
        <div class="rp-rec-act">${act}</div></article>`;
    }).join("");
  }
  function startEdit(r) {
    editing = { ...r, hasSignature: true };
    photos = []; fillForm(r); clearSign(); renderPhotos(); setSaveLabel(); saveDraft();
    setMsg(`กำลังแก้ไขรายการเวลา ${r.startTime} / Editing the ${r.startTime} record`, "");
    $("r-form").scrollIntoView({ behavior: "smooth" });
  }
  $("r-list").addEventListener("click", (e) => { const b = e.target.closest("[data-edit]"); if (!b) return; const r = records.find((x) => x.id === b.dataset.edit); if (r) startEdit(r); });

  async function save(e) {
    e.preventDefault();
    if (busy) return;
    const status = document.querySelector('input[name="r-status"]:checked')?.value || "done";
    const need = [[machineName, "เครื่องจักร / Machine"], [$("r-date").value, "วันที่ / Date"], [clean($("r-problem").value), "อาการเสีย / Problem"], [$("r-start").value, "เวลาเริ่ม / Start time"], [clean($("r-repairer").value), "ผู้ซ่อม / Repaired by"]];
    if (type === "mold") need.push([clean($("r-part").value), "Part No."]);
    if (status === "done") need.push([$("r-end").value, "เวลาเสร็จ / Finish time"]);
    const missing = need.filter(([v]) => !v).map(([, l]) => l);
    if (missing.length) { setMsg(`กรุณากรอก / Please fill in: ${missing.join(", ")}`, "error"); return; }
    if (!editing?.hasSignature && !signed && !confirm("ยังไม่ได้เซ็นชื่อ บันทึกต่อหรือไม่? / Not signed yet — save anyway?")) return;
    const record = {
      id: editing?.id || uid(), type, productionDate: $("r-date").value, shift: $("r-shift").value, machineName,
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
        setMsg(`⚠️ บันทึกใบซ่อมแล้ว แต่ยังเก็บรูปไม่ได้ (${photos.length} รูปยังอยู่ในฟอร์ม) — ผู้ดูแลต้องอนุญาต Google Drive ใน Apps Script (ฟังก์ชัน setupRepairPhotos) แล้วกดบันทึกอีกครั้ง / Repair saved, but the photos were not stored (${photos.length} still on the form) — an admin must allow Google Drive in Apps Script (setupRepairPhotos), then press Save again`, "error");
        await loadList();
        return;
      }
      photos = []; clearSign(); renderPhotos(); setSaveLabel(); saveDraft();
      setMsg(status === "done" ? "✅ บันทึกแล้ว รายการนี้จะแสดงในใบรายงานกะ / Saved — it will appear in the shift report" : "⏳ บันทึกแล้ว กลับมากด “ทำต่อ” เมื่อซ่อมเสร็จ / Saved — tap “Continue” when the repair is finished", "success");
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
      const m = machines.find((x) => x.id === machineId) || machines.find((x) => clean(x.name).toLowerCase() === machineName.toLowerCase());
      if (m) { machineId = m.id; machineName = m.name; }
    } catch {}
    setLinks();
    try {
      products = parseCsv(await (await fetch("./assets/machine-time-sheet-products.csv", { cache: "no-store" })).text())
        .filter((p) => p.machineId === machineId || clean(p.machineName).toLowerCase() === machineName.toLowerCase());
      $("r-part-list").innerHTML = products.map((p) => `<option value="${esc(p.partNo)}">${esc(p.productName)}</option>`).join("");
    } catch {}
  }
  $("r-part").addEventListener("change", () => {
    const p = products.find((x) => clean(x.partNo).toLowerCase() === clean($("r-part").value).toLowerCase());
    if (p) { if (!$("r-product").value) $("r-product").value = p.productName || ""; if (!$("r-step").value && p.step && p.step !== "-") $("r-step").value = p.step; }
  });

  // ---------- wire up ----------
  function init() {
    setLinks();
    const ds = defaultShift();
    $("r-date").value = params.get("date") || ds.date; $("r-shift").value = params.get("shift") === "night" ? "night" : params.get("shift") === "day" ? "day" : ds.shift;
    clearSign();
    const d = params.get("edit") ? null : loadDraft();
    if (d && !d.editingId && (d["r-problem"] || (d.items || []).length)) {
      for (const id of FIELDS) if (d[id] != null) $(id).value = d[id];
      (d.items || []).forEach((t) => addItem(t));
      const st = document.querySelector(`input[name="r-status"][value="${d.status === "open" ? "open" : "done"}"]`); if (st) st.checked = true;
      if (d.date) $("r-date").value = d.date; if (d.shift) $("r-shift").value = d.shift;
      setMsg("โหลดร่างที่ยังไม่ได้บันทึก / Restored an unsaved draft");
    } else {
      $("r-start").value = bkk().time;
      $("r-repairer").value = localStorage.getItem("jrtl-repairer-name") || "";
      let emp = params.get("employee");
      try { emp = emp || JSON.parse(localStorage.getItem(`jrtl-shift-blocks-form-v1:${machineName.toLowerCase()}`) || "null")?.employee; } catch {}
      if (emp) $("r-reporter").value = clean(emp);
    }
    if (!$("r-items").children.length) addItem();
    updateMinutes(); renderPhotos(); setSaveLabel();
    $("r-add-item").addEventListener("click", () => { addItem("", true); });
    document.querySelectorAll("[data-now]").forEach((b) => b.addEventListener("click", () => { $(b.dataset.now).value = bkk().time; updateMinutes(); saveDraft(); }));
    for (const id of ["r-start", "r-end"]) $(id).addEventListener("input", updateMinutes);
    $("r-form").addEventListener("input", saveDraft);
    $("r-form").addEventListener("change", saveDraft);
    $("r-end").addEventListener("change", () => { if ($("r-end").value) { const d2 = document.querySelector('input[name="r-status"][value="done"]'); if (d2) d2.checked = true; } });
    $("r-sign-clear").addEventListener("click", clearSign);
    $("r-form").addEventListener("submit", save);
    $("r-new").addEventListener("click", () => { if (confirm("เริ่มใบใหม่? ข้อมูลที่ยังไม่บันทึกจะหายไป / Start a new record? Unsaved input is cleared")) { resetForm(); setMsg(""); } });
    $("r-reload").addEventListener("click", loadList);
    for (const id of ["r-date", "r-shift"]) $(id).addEventListener("change", loadList);
    void loadMachine().then(loadList);
  }
  init();
})();
