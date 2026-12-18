// Sorting section (แผนกคัดงาน) 2-hour report: sign in from the Sorting Section roster, then report each
// 2-hour block of the shift (parts sorted, good, NG and why, people, problems). Opened from the group's QR.
(() => {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const SIGN_HOURS = 12;
  // Report slots (shift-slots.js), the same as the press time sheet: 08:00–10:00, 10:00–12:00, 13:00–15:00,
  // 15:00–17:00, 17:30–20:00; night 20:00–22:00, 22:00–00:00, 01:00–03:00, 03:00–05:00, 05:30–08:00.
  const SLOTS = window.JRTL_SHIFT_SLOTS, NB = SLOTS.COUNT;

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const clean = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
  const num = (v) => { const n = Number(String(v ?? "").replace(/,/g, "")); return Number.isFinite(n) ? n : 0; };
  const fmt = (v, d = 0) => Number(v || 0).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = (v) => String(v).padStart(2, "0");
  const clock = (m) => `${pad(Math.floor((m % 1440) / 60))}:${pad(m % 60)}`;
  // One QR for the whole section: the group comes from the employee who signs in. Old QRs with ?group= still pin a group.
  const fixedGroup = clean(params.get("group"));
  const slugOf = (g) => (g.replace(/[^A-Za-z0-9]+/g, "").slice(0, 20) || "grp") + [...g].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
  let group = fixedGroup || "Sorting 1", slug = slugOf(group);
  const signKey = fixedGroup ? `jrtl-sorting-signer:${fixedGroup.toLowerCase()}` : "jrtl-sorting-signer";
  const setGroup = (g) => {
    group = clean(g) || fixedGroup || "Sorting 1"; slug = slugOf(group);
    document.title = `รายงานคัดงาน / Sorting report · ${group}`;
    $("group-name").textContent = `คัดงาน / Sorting · ${group}`;
    $("group").value = group;
  };

  let unlocked = false, roster = [], picked = null, signer = null, products = [], sent = [], report = null, viewOnly = params.get("view") === "1";
  const MAX_PHOTOS = 6;
  // Photos per block, kept in memory (too large for the draft store): keep = Drive ids already saved, add = new JPEGs.
  const photoState = new Map();

  const bkk = (d = new Date()) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
    return { date: `${p.year}-${p.month}-${p.day}`, minute: +p.hour * 60 + +p.minute, time: `${p.hour}:${p.minute}` };
  };
  const addDays = (date, n) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const currentShift = () => {
    const n = bkk();
    if (n.minute >= 480 && n.minute < 1200) return { date: n.date, shift: "day" };
    return { date: n.minute < 480 ? addDays(n.date, -1) : n.date, shift: "night" };
  };
  const base = (shift) => (shift === "night" ? 1200 : 480);
  const blocksOf = (shift) => SLOTS.slots(shift);
  // Minutes on the shift line now (night times after midnight + 1440).
  const nowOnShift = (shift) => { const m = bkk().minute; return shift === "night" && m < 480 ? m + 1440 : m; };
  const shiftLabel = (s) => (s === "night" ? "กลางคืน / Night 20:00–08:00" : "กลางวัน / Day 08:00–20:00");
  const dateLabel = (d) => { const [y, m, day] = String(d).split("-"); return y ? `${day}/${m}/${y}` : d; };
  const setStatus = (text, kind = "") => { const el = $("status"); el.textContent = text; el.className = `status ${kind}`; };

  async function get(action, extra = {}) {
    const url = new URL(API);
    Object.entries({ action, ...extra }).forEach(([k, v]) => url.searchParams.set(k, v));
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 60000);
    try { const ans = await (await fetch(url, { cache: "no-store", signal: ctl.signal })).json(); if (ans.ok === false) throw new Error(ans.error || "error"); return ans; }
    finally { clearTimeout(t); }
  }
  async function post(body) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 60000);
    try {
      const res = await fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body), signal: ctl.signal });
      const ans = await res.json(); if (ans.ok === false) throw new Error(ans.error || "error"); return ans;
    } finally { clearTimeout(t); }
  }

  // ---------- sign in ----------
  const loadSigner = () => { try { const s = JSON.parse(localStorage.getItem(signKey) || "null"); return s && Date.now() - s.at < SIGN_HOURS * 3600000 ? s : null; } catch { return null; } };
  const saveSigner = (s) => {
    signer = { ...s, group: fixedGroup || clean(s.group) || group, at: Date.now() };
    try { localStorage.setItem(signKey, JSON.stringify(signer)); } catch {}
    if (signer.group !== group) { setGroup(signer.group); unlocked = false; report = null; sent = []; photoState.clear(); loadSent(); if (!params.get("date")) checkPrevious(); }
    showWork();
  };
  const groupChoices = () => [...new Set([fixedGroup, "Sorting 1", "Sorting 2", ...roster.map((p) => p.group)].map(clean))].filter(Boolean);
  function fillManualGroups() {
    const sel = $("manual-group"), cur = sel.value || group;
    sel.innerHTML = groupChoices().map((g) => `<option value="${esc(g)}"${g === cur ? " selected" : ""}>${esc(g)}</option>`).join("");
    sel.disabled = !!fixedGroup;
  }
  const initials = (name) => [...clean(name).replace(/^(นาย|นางสาว|นาง|น\.ส\.|MR\.|MS\.|MRS\.)\s*/i, "")].slice(0, 2).join("") || "?";

  function renderPeople() {
    const q = clean($("search").value).toLowerCase(), all = $("all-groups").checked;
    const list = roster.filter((p) => (all || !fixedGroup || p.group.toLowerCase() === group.toLowerCase() || !roster.some((x) => x.group.toLowerCase() === group.toLowerCase()))
      && (!q || [p.name, p.englishName, p.nickname, p.id].some((v) => String(v || "").toLowerCase().includes(q))));
    $("people").innerHTML = list.map((p) => `<button type="button" class="person${picked?.id === p.id ? " on" : ""}" data-id="${esc(p.id)}"><span class="av">${p.photoUrl ? `<img src="${esc(p.photoUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : esc(initials(p.name))}</span><span><b>${esc(p.name)}${p.nickname ? ` (${esc(p.nickname)})` : ""}</b><small>${esc(p.position)} · ${esc(p.group)}</small></span></button>`).join("")
      || `<p class="hint">ไม่พบชื่อ / No matching name</p>`;
    $("people").querySelectorAll(".av img").forEach((img) => img.addEventListener("error", () => { img.replaceWith(document.createTextNode(initials(img.closest(".person").querySelector("b").textContent))); }, { once: true }));
  }
  async function loadRoster() {
    try { roster = (await get("sortingRoster")).people || []; renderPeople(); fillManualGroups(); }
    catch (e) { $("people").innerHTML = `<p class="status error">โหลดรายชื่อไม่สำเร็จ / Could not load names (${esc(e.message)}) — ใช้ “ไม่พบชื่อ” ด้านล่าง / use “Name not listed” below</p>`; $("manual").open = true; }
  }
  function showSignin() {
    viewOnly = false; document.body.classList.remove("view-only");
    $("signin").hidden = false; $("work").hidden = true; $("signer").hidden = true; $("switch").hidden = true;
    fillManualGroups();
    if (!roster.length) loadRoster();
  }
  function showWork() {
    $("signin").hidden = true; $("work").hidden = false; $("confirm").hidden = true; picked = null;
    viewOnly = false; document.body.classList.remove("view-only"); $("view-bar").hidden = true;
    $("signer").hidden = false; $("switch").hidden = false;
    $("signer").textContent = `✔ ${signer.name} (${signer.id})`;
    renderBlocks();
  }
  // Anyone (leaders, office, QC) can look at what was entered without signing in; nothing can be changed.
  function showView() {
    viewOnly = true; document.body.classList.add("view-only");
    $("signin").hidden = true; $("work").hidden = false; $("view-bar").hidden = false;
    $("signer").hidden = true; $("switch").hidden = true;
    renderBlocks(); renderViewGroups();
    if (!roster.length) loadRoster().then(renderViewGroups);
  }
  function renderViewGroups() {
    const groups = [...new Set([...groupChoices(), group])];
    $("view-groups").innerHTML = groups.map((g) => { const u = new URL(location.href); u.searchParams.set("group", g); u.searchParams.set("view", "1"); return `<a href="${esc(u.href)}" class="${g.toLowerCase() === group.toLowerCase() ? "on" : ""}">${esc(g)}</a>`; }).join("");
  }

  // ---------- blocks ----------
  // Reports belong to the person who sends them (name + employee ID), so people of the same group sorting the
  // same part in the same slot each keep their own report. "-e<person>-s<i>" = that person's report slot;
  // "-s<i>" without "-e" = the older one-report-per-group slot; a bare number = the older six 2-hour blocks.
  const personOf = (r) => clean(r && (r.employeeId || r.id)).toLowerCase() || "n:" + clean(r && (r.employeeName || r.name)).toLowerCase();
  const personSlug = (k) => (k.replace(/[^A-Za-z0-9]+/g, "").slice(0, 12) || "p") + [...k].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7).toString(36);
  const me = () => (signer ? personOf(signer) : "");
  const subId = (date, shift, i) => `srt-${date.replace(/-/g, "")}-${shift}-${slug}-e${personSlug(me())}-s${i}`;
  // The rows this screen works on: the signed-in person's own (sign-in) or everyone's (view only).
  const ownRows = () => (viewOnly || !signer ? sent : sent.filter((r) => personOf(r) === me()));
  // Slot of a submission sent from another link or with the older blocks: the middle of its time range.
  const slotOfRow = (r, shift) => {
    const lbl = /^(\d{2}:\d{2})\s*[–-]\s*(\d{2}:\d{2})$/.exec(String(r.block || ""));
    const f = SLOTS.onShift(lbl ? lbl[1] : r.startTime, shift); let t = SLOTS.onShiftEnd(lbl ? lbl[2] : r.endTime, shift);
    if (f === null) return -1; if (t === null || t <= f) t = t === null ? f : t + 1440;
    return SLOTS.indexAt(Math.floor((f + t) / 2), shift);
  };
  // Slot of a submission: from its id when it was sent from this page, else the middle of its time range.
  const slotOfSub = (r, date, shift) => {
    const m = new RegExp(`^srt-${date.replace(/-/g, "")}-${shift}-.*-s(\\d+)$`).exec(String(r.submissionId || ""));
    return m ? +m[1] : slotOfRow(r, shift);
  };
  // Submissions (lists of rows) in slot i, from the rows given.
  const subsIn = (i, rows = ownRows()) => { const date = $("date").value, shift = $("shift").value;
    const bySub = new Map(); rows.forEach((r) => { if (!bySub.has(r.submissionId)) bySub.set(r.submissionId, []); bySub.get(r.submissionId).push(r); });
    return [...bySub.values()].filter((list) => slotOfSub(list[0], date, shift) === i); };
  const groupSentIn = (i) => subsIn(i, sent).length > 0;
  const draftKey = (date, shift) => `jrtl-sorting-draft:${group.toLowerCase()}:${me()}:${date}:${shift}`;
  const readDrafts = () => { try { return JSON.parse(localStorage.getItem(draftKey($("date").value, $("shift").value)) || "{}"); } catch { return {}; } };
  const writeDraft = (i, data) => { const all = readDrafts(); if (data) all[i] = data; else delete all[i]; try { localStorage.setItem(draftKey($("date").value, $("shift").value), JSON.stringify(all)); } catch {} };
  // A block's sent rows: the person's own report in that slot (view only: everyone's).
  const sentOf = (i) => {
    const subs = subsIn(i), id = signer && subId($("date").value, $("shift").value, i);
    const own = subs.find((l) => l[0].submissionId === id);
    return viewOnly || !own ? subs.flat() : own;
  };
  // The id a slot is sent with: the person's own, or their one older report in it (so a resend replaces it).
  // Someone else's report in the same slot is never touched.
  const sendIdOf = (i) => { const id = subId($("date").value, $("shift").value, i), subs = subsIn(i);
    if (subs.some((l) => l[0].submissionId === id)) return id;
    return subs.length === 1 ? subs[0][0].submissionId : subs.length ? null : id; };
  const emptyRow = (start = "", end = "") => ({ start, end, partNo: "", sortedQty: "", ngQty: "", goodQty: "", ngReason: "", workers: "", madeDate: "" });
  // Production date of the parts (stamped / welded): remembered per Part No. so the next row fills itself.
  const MADE_KEY = "jrtl-sorting-made-dates-v1";
  const madeMemory = () => { try { return JSON.parse(localStorage.getItem(MADE_KEY) || "{}"); } catch { return {}; } };
  const rememberMade = (rows) => { const m = madeMemory(); rows.forEach((r) => { if (r.partNo && r.madeDate) m[clean(r.partNo).toLowerCase()] = r.madeDate; }); try { localStorage.setItem(MADE_KEY, JSON.stringify(m)); } catch {} };
  const madeFor = (part) => { const k = clean(part).toLowerCase(); if (!k) return "";
    const hit = [...sent].reverse().find((r) => clean(r.partNo).toLowerCase() === k && isoMade(r.madeDate)); return hit ? isoMade(hit.madeDate) : madeMemory()[k] || ""; };
  const isoMade = (v) => { const t = String(v || "").trim(), m = /^(\d{4}-\d{2}-\d{2})/.exec(t) || null; if (m) return m[1];
    const d = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t); return d ? `${d[3]}-${d[2].padStart(2, "0")}-${d[1].padStart(2, "0")}` : ""; };
  const madeLabel = (v) => { const d = isoMade(v); return d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}` : ""; };
  const dayAfter = (d) => { const t = new Date(`${d}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };
  const clockMin = (t) => { const m = /^(\d{2}):(\d{2})$/.exec(String(t || "")); return m ? +m[1] * 60 + +m[2] : null; };
  // Minutes from the block's start (across midnight); each part row's time must sit inside the block.
  const offsetIn = (t, from) => { const m = clockMin(t); return m === null ? null : (m - from + 1440) % 1440; };

  function stateOf(i) {
    const cur = currentShift(), date = $("date").value, shift = $("shift").value;
    if (sentOf(i).length) return "sent";
    if (date !== cur.date || shift !== cur.shift) return `${date}${shift === "night" ? 2 : 1}` < `${cur.date}${cur.shift === "night" ? 2 : 1}` ? "missing" : "future";
    const m = nowOnShift(shift), b = blocksOf(shift)[i];
    return m < b.binFrom ? "future" : m < b.to ? "now" : "missing";
  }
  const CHIP = { sent: ["sent", "ส่งแล้ว / Sent"], now: ["now", "ช่วงนี้ / Now"], missing: ["missing", "ยังไม่ส่ง / Not sent"], future: ["", "ยังไม่ถึง / Upcoming"] };

  function formOf(i) {
    const draft = viewOnly ? null : readDrafts()[i];
    const list = sentOf(i), [ds, de] = blocksOf($("shift").value)[i].label.split("–");
    const lbl = /^(\d{2}:\d{2})\s*[–-]\s*(\d{2}:\d{2})$/.exec(String(list[0]?.block || ""));
    const bs = lbl ? lbl[1] : list[0]?.startTime || ds, be = lbl ? lbl[2] : list[0]?.endTime || de;
    const saved = list.length ? { rows: list.map((r) => ({ start: r.startTime || bs, end: r.endTime || be, partNo: r.partNo, sortedQty: r.sortedQty, ngQty: r.ngQty, goodQty: r.goodQty, ngReason: r.ngReason, workers: r.workers || "", madeDate: isoMade(r.madeDate) })),
      problem: list[0].problem || "", note: list[0].note || "", start: bs, end: be } : { rows: [emptyRow(ds, de)], problem: "", note: "", start: ds, end: de };
    const f = draft ? { ...saved, ...draft, start: draft.start || saved.start, end: draft.end || saved.end } : saved;
    // Drafts from before part rows had times take the block's time.
    f.rows = (f.rows || []).map((r) => ({ ...r, start: r.start || f.start, end: r.end || f.end }));
    return f;
  }
  // ---------- photos ----------
  const photoKey = (i) => `${$("date").value}|${$("shift").value}|${me()}|${i}`;
  const sentPhotoIds = (i) => { const l = sentOf(i); return l.length ? String(l[0].photoIds || "").split(/\n+/).map((x) => x.trim()).filter(Boolean) : []; };
  const photosOf = (i) => { const k = photoKey(i); if (!photoState.has(k)) photoState.set(k, { keep: sentPhotoIds(i), add: [] }); return photoState.get(k); };
  const thumb = (id, w = 320) => `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${w}`;
  // Photos kept in Google Sheets ("sp-…") are read back from the API; older ones are Drive files.
  const isSheetPhoto = (id) => /^sp-/.test(id);
  const photoCache = new Map();
  async function loadPhotos(ids) {
    const need = [...new Set(ids)].filter((id) => isSheetPhoto(id) && !photoCache.has(id));
    for (let k = 0; k < need.length; k += 6) {
      try { const ans = await get("sortingPhoto", { ids: need.slice(k, k + 6).join(",") }); Object.entries(ans.photos || {}).forEach(([id, data]) => photoCache.set(id, data)); } catch {}
    }
  }
  const photoSrc = (id, w) => (isSheetPhoto(id) ? photoCache.get(id) || "" : thumb(id, w));
  function fillPhotos(root) {
    const imgs = [...root.querySelectorAll("img[data-sp]")].filter((img) => !img.getAttribute("src"));
    if (!imgs.length) return;
    loadPhotos(imgs.map((img) => img.dataset.sp)).then(() => imgs.forEach((img) => { const d = photoCache.get(img.dataset.sp); if (d) img.src = d; else img.alt = "โหลดรูปไม่ได้ / Photo not loaded"; }));
  }
  function showPhoto(src) {
    const box = document.createElement("div"); box.className = "ph-view"; box.setAttribute("role", "dialog");
    box.innerHTML = `<img src="${esc(src)}" alt="รูปงาน / Work photo"><button type="button" aria-label="ปิด / Close">✕</button>`;
    box.addEventListener("click", () => box.remove()); document.body.append(box);
  }
  const viewUrl = (id) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
  function photosHtml(i) {
    const ph = photosOf(i), n = ph.keep.length + ph.add.length;
    const old = ph.keep.map((id, k) => `<figure>${isSheetPhoto(id) ? `<img data-sp="${esc(id)}"${photoCache.has(id) ? ` src="${esc(photoCache.get(id))}"` : ""} alt="รูปงาน / Work photo" data-zoom>` : `<a href="${viewUrl(id)}" target="_blank" rel="noopener"><img src="${thumb(id)}" alt="รูปงาน / Work photo" loading="lazy"></a>`}<button type="button" class="ph-del" data-del-keep="${k}" aria-label="ลบรูป / Remove photo">✕</button></figure>`);
    const fresh = ph.add.map((p, k) => `<figure class="new"><img src="${p.data}" alt="${esc(p.name)}"><button type="button" class="ph-del" data-del-add="${k}" aria-label="ลบรูป / Remove photo">✕</button><figcaption>ยังไม่ส่ง / Not sent</figcaption></figure>`);
    return `<span class="ph-title">รูปภาพงาน / Work photos <small>${n}/${MAX_PHOTOS}</small></span><div class="ph-list">${old.concat(fresh).join("")}${n < MAX_PHOTOS ? `<label class="ph-add">📷 เพิ่มรูป / Add photo<input type="file" accept="image/*" multiple data-photo-input hidden></label>` : ""}</div>`;
  }
  async function compress(file) {
    if (!/^image\//.test(file.type)) throw new Error("ไฟล์นี้ไม่ใช่รูป / Not an image");
    const bitmap = await createImageBitmap(file);
    try {
      let scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
      for (let k = 0; k < 8; k++) {
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(bitmap.width * scale)); c.height = Math.max(1, Math.round(bitmap.height * scale));
        const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bitmap, 0, 0, c.width, c.height);
        const data = c.toDataURL("image/jpeg", 0.8);
        // Kept in Google Sheets: about 1,280 px and at most ~160,000 characters a photo.
        if (data.length <= 160000) return { name: file.name || "photo.jpg", data };
        scale *= 0.75;
      }
      throw new Error("รูปใหญ่เกินไป / Photo too large");
    } finally { bitmap.close?.(); }
  }
  async function addPhotos(el, files) {
    const i = +el.dataset.i, ph = photosOf(i), room = MAX_PHOTOS - ph.keep.length - ph.add.length;
    if (files.length > room) setStatus(`แนบได้อีก ${Math.max(0, room)} รูป / ${Math.max(0, room)} more photos allowed`, "error");
    for (const f of [...files].slice(0, Math.max(0, room))) { try { ph.add.push(await compress(f)); } catch (e) { setStatus(e.message, "error"); } }
    el.querySelector("[data-photos]").innerHTML = photosHtml(i); fillPhotos(el);
    if (ph.add.length) setStatus("เพิ่มรูปแล้ว กด “ส่งช่วงนี้” เพื่อบันทึก / Photo added; tap “Send block” to save it", "success");
  }

  const productName = (part) => products.find((p) => p.partNo.toLowerCase() === clean(part).toLowerCase())?.productName || "";

  function rowHtml(r, n) {
    const good = r.goodQty === "" || r.goodQty == null ? "" : r.goodQty;
    const auto = num(r.sortedQty) ? Math.max(0, num(r.sortedQty) - num(r.ngQty)) : "";
    return `<tr data-n="${n}">
      <td class="time" data-l="เวลา / Time"><span class="row-times"><input type="time" data-f="start" value="${esc(r.start || "")}" step="300" aria-label="เริ่ม / Start"><span>–</span><input type="time" data-f="end" value="${esc(r.end || "")}" step="300" aria-label="ถึง / End"></span></td>
      <td class="part" data-l="Part No."><input data-f="partNo" list="part-list" value="${esc(r.partNo)}" placeholder="Part No." autocomplete="off"><span class="prod">${esc(productName(r.partNo))}</span></td>
      <td class="made" data-l="วันที่ผลิตงาน / Made on"><input type="date" data-f="madeDate" value="${esc(isoMade(r.madeDate))}" max="${esc(dayAfter($("date").value || new Date().toISOString().slice(0, 10)))}" aria-label="วันที่ผลิตงาน (ปั๊ม/เชื่อม) / Production date (stamped/welded)" title="วันที่ปั๊ม/เชื่อมงานชุดนี้ / Date these parts were stamped or welded"></td>
      <td class="n" data-l="คัด / Sorted"><input data-f="sortedQty" type="number" min="0" inputmode="numeric" value="${esc(r.sortedQty)}"></td>
      <td class="n" data-l="NG"><input data-f="ngQty" type="number" min="0" inputmode="numeric" value="${esc(r.ngQty)}"></td>
      <td class="n" data-l="ดี / Good"><input data-f="goodQty" type="number" min="0" inputmode="numeric" value="${esc(good)}" placeholder="${auto === "" ? "" : fmt(auto)}"></td>
      <td class="reason" data-l="สาเหตุ NG / NG reason"><input data-f="ngReason" list="ng-codes" value="${esc(r.ngReason)}" placeholder="เช่น รอย บุบ ครีบ / e.g. scratch, dent, burr" maxlength="200"></td>
      <td class="n" data-l="คน / People"><input data-f="workers" type="number" min="0" inputmode="numeric" value="${esc(r.workers)}"></td>
      <td><button type="button" class="icon-btn" data-del title="ลบแถว / Remove row">✕</button></td></tr>`;
  }

  function renderBlocks() {
    const shift = $("shift").value;
    $("blocks").innerHTML = blocksOf(shift).map((b) => {
      const st = stateOf(b.i), f = formOf(b.i), list = sentOf(b.i), [cls, text] = CHIP[st];
      const others = viewOnly ? [] : subsIn(b.i, sent.filter((r) => personOf(r) !== me())).map((l) => l[0]);
      const by = [...new Map(list.map((r) => [personOf(r), r])).values()].map((r) => `${r.employeeName}${r.employeeId ? ` (${r.employeeId})` : ""}${stamp(r.updatedAt || r.submittedAt) ? ` · ${stamp(r.updatedAt || r.submittedAt)}` : ""}`).join(", ");
      const otherNote = others.length ? `<span class="sent-by others">คนอื่นในกลุ่มส่งช่วงนี้แล้ว / Others in the group sent this slot: ${esc(others.map((r) => `${r.employeeName}${r.employeeId ? ` (${r.employeeId})` : ""}`).join(", "))}</span>` : "";
      return `<article class="block state-${st}" data-i="${b.i}">
        <header><span class="times"><input type="time" data-t="start" data-prev="${esc(f.start)}" value="${esc(f.start)}" step="300" aria-label="เวลาเริ่ม / Start time"><span>–</span><input type="time" data-t="end" data-prev="${esc(f.end)}" value="${esc(f.end)}" step="300" aria-label="เวลาจบ / End time"><small class="time-hint">${f.start + "–" + f.end !== b.label ? `เดิม / Was ${b.label}` : "แก้เวลาได้ / Time editable"}</small></span><span class="chip ${cls}">${text}</span></header>
        <table class="parts"><thead><tr><th>เวลา / Time</th><th>Part No.</th><th title="วันที่ปั๊ม/เชื่อมงาน / Date stamped or welded">วันที่ผลิตงาน / Made on</th><th>คัด / Sorted</th><th>NG</th><th>ดี / Good</th><th>สาเหตุ NG / NG reason</th><th>คน / People</th><th></th></tr></thead>
        <tbody>${f.rows.map(rowHtml).join("")}</tbody></table>
        <button type="button" class="link-btn" data-add>+ เพิ่มงาน / Add part</button>
        <label class="problem">ปัญหาในช่วงนี้ / Problems in this block<textarea data-f="problem" maxlength="500" placeholder="เช่น รองานจากเครื่องปั๊ม ขาดคน / e.g. waiting for parts, short of people">${esc(f.problem)}</textarea></label>
        <label class="problem">หมายเหตุ / Note<textarea data-f="note" maxlength="500" placeholder="หมายเหตุเพิ่มเติม (ถ้ามี) / Other notes (optional)">${esc(f.note)}</textarea></label>
        <div class="photos" data-photos>${photosHtml(b.i)}</div>
        <div class="block-foot"><span class="block-total"></span>${by ? `<span class="sent-by">ผู้รายงาน / Reported by: ${esc(by)}</span>` : ""}${otherNote}<button type="button" class="button primary small" data-send>${list.length ? "แก้ไขแล้วส่งใหม่ / Resend" : "ส่งช่วงนี้ / Send block"}</button></div>
      </article>`;
    }).join("");
    $("blocks").querySelectorAll(".block").forEach(updateTotal);
    fillPhotos($("blocks"));
    const locked = viewOnly || (report && !unlocked);
    $("blocks").classList.toggle("locked", !!locked);
    if (locked) $("blocks").querySelectorAll("input,textarea").forEach((i) => { i.disabled = true; });
    renderKpis(); renderClose();
  }

  function readBlock(el) {
    const rows = [...el.querySelectorAll("tbody tr")].map((tr) => Object.fromEntries([...tr.querySelectorAll("[data-f]")].map((i) => [i.dataset.f, i.value.trim()])));
    return { rows, problem: el.querySelector('[data-f="problem"]').value.trim(), note: el.querySelector('[data-f="note"]').value.trim(),
      start: el.querySelector('[data-t="start"]').value, end: el.querySelector('[data-t="end"]').value };
  }
  // Sorting target: KPI 85% pieces per minute of the part on a "Sorting …" line of Production Capacity
  // (the same file as the machine targets). Kept in the browser for 12 hours.
  const RATE_KEY = "jrtl-sorting-rates-v1", capKey = (v) => String(v ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  let sortRates = null;
  try { const c = JSON.parse(localStorage.getItem(RATE_KEY) || "null"); if (c && Date.now() - c.at < 12 * 36e5) sortRates = new Map(c.list); } catch {}
  async function loadRates() {
    if (sortRates) return;
    try {
      const ans = await get("productionCapacity"), list = [];
      (ans.capacity?.machines || []).forEach((m) => (m.records || []).forEach((r) => {
        const rate = Number(r.kpi85PerMinute);
        if (!(rate > 0) || !/^sorting/i.test(String(r.machineName || m.machineName || "").trim())) return;
        String(r.partNo || "").split(/[\n,&]+/).map(capKey).filter(Boolean).forEach((k) => { if (!list.some((x) => x[0] === k)) list.push([k, rate]); });
      }));
      if (!list.length) return;
      sortRates = new Map(list);
      try { localStorage.setItem(RATE_KEY, JSON.stringify({ at: Date.now(), list })); } catch {}
      $("blocks").querySelectorAll(".block").forEach(updateTotal);
    } catch {}
  }
  const rateOf = (part) => { if (!sortRates || !clean(part)) return null;
    return sortRates.get(capKey(part)) || sortRates.get(capKey(String(part).replace(/\s*\d+\s*\/\s*\d+\s*$/, ""))) || null; };
  const spanOf = (a, z) => { const x = clockMin(a), y = clockMin(z); return x === null || y === null ? 0 : (y - x + 1440) % 1440; };
  function updateTotal(el) {
    const { rows } = readBlock(el);
    const sorted = rows.reduce((a, r) => a + num(r.sortedQty), 0), ng = rows.reduce((a, r) => a + num(r.ngQty), 0);
    let target = 0, got = 0, missing = 0;
    el.querySelectorAll("tbody tr").forEach((tr, k) => {
      const r = rows[k] || {}, rate = rateOf(r.partNo), mins = spanOf(r.start, r.end), name = productName(r.partNo);
      const t = rate && mins ? rate * mins : 0;
      if (t) { target += t; got += num(r.sortedQty); } else if (clean(r.partNo)) missing++;
      const hint = !clean(r.partNo) ? "" : rate ? `เป้า / Target ${fmt(Math.round(rate * 60))}/ชม./h${t ? ` · ช่วงนี้ / this row ${fmt(Math.round(t))}` : ""}` : sortRates ? "ไม่มีเป้า / No target" : "";
      const pe = tr.querySelector(".prod"); if (pe) pe.textContent = [name, hint].filter(Boolean).join(" · ");
    });
    const pct = target ? Math.round(got / target * 100) : null;
    el.querySelector(".block-total").innerHTML = `รวม / Total: คัด / Sorted <b>${fmt(sorted)}</b> · NG <b>${fmt(ng)}</b>${sorted ? ` (${fmt(ng / sorted * 100, 1)}%)` : ""}`
      + (target ? ` · เป้า / Target <b>${fmt(Math.round(target))}</b>${got ? ` · <b class="${pct >= 100 ? "tgt-ok" : pct >= 85 ? "tgt-warn" : "tgt-bad"}">${pct}%</b>` : ""}` : "")
      + (missing && sortRates ? ` · <span class="tgt-none">${missing} งานไม่มีเป้า / ${missing} part(s) without a target</span>` : "");
  }
  function renderKpis() {
    const rows = ownRows(), mine = !viewOnly && signer;
    const sorted = rows.reduce((a, r) => a + num(r.sortedQty), 0), ng = rows.reduce((a, r) => a + num(r.ngQty), 0), good = rows.reduce((a, r) => a + num(r.goodQty), 0);
    const blocksSent = blocksOf($("shift").value).filter((b) => sentOf(b.i).length).length;
    const all = sent.reduce((a, r) => a + num(r.sortedQty), 0);
    $("kpis").innerHTML = [
      [mine ? "ฉันคัดแล้ว / I sorted" : "คัดแล้ว / Sorted", fmt(sorted), mine ? `ชิ้น / pcs · ทั้งกลุ่ม / whole group ${fmt(all)}` : "ชิ้น / pcs"],
      ["งานดี / Good", fmt(good), "ชิ้น / pcs"],
      ["NG", fmt(ng), sorted ? `${fmt(ng / sorted * 100, 1)}% ของที่คัด / of sorted` : "—"],
      [mine ? "ช่วงที่ฉันส่ง / My blocks sent" : "ช่วงที่ส่งแล้ว / Blocks sent", `${blocksSent}/${NB}`, shiftLabel($("shift").value)],
    ].map(([l, v, s]) => `<div class="kpi"><span>${l}</span><strong>${v}</strong><small>${s}</small></div>`).join("");
  }

  async function loadSent() {
    $("sum-note").textContent = "กำลังโหลด… / Loading…";
    try {
      const ans = await get("sortingBlocks", { date: $("date").value, shift: $("shift").value, group });
      sent = ans.rows || []; report = ans.report || null;
      // Saved photos follow the server unless this block has unsent photo changes.
      for (const [k, v] of [...photoState]) if (!v.add.length && !v.dirty) photoState.delete(k);
      $("sum-note").textContent = `อัปเดต / Updated ${bkk().time}`;
    } catch (e) { $("sum-note").textContent = `โหลดไม่สำเร็จ / Could not load (${e.message})`; }
    if (!$("work").hidden) renderBlocks();
  }

  async function sendBlock(el) {
    const i = +el.dataset.i, data = readBlock(el), btn = el.querySelector("[data-send]");
    if (!signer) return showSignin();
    const sendId = sendIdOf(i);
    if (!sendId) return setStatus("ช่วงนี้มีรายงานรูปแบบเดิม 2 รอบ แก้ไขที่นี่ไม่ได้ / This slot holds two reports from the older 2-hour blocks and cannot be resent here", "error");
    const rows = data.rows.filter((r) => r.partNo || num(r.sortedQty) || num(r.ngQty));
    if (!rows.length) return setStatus("กรุณากรอกอย่างน้อย 1 งาน / Enter at least one part", "error");
    for (const r of rows) {
      if (!r.partNo) return setStatus("กรุณาระบุ Part No. ทุกแถว / Every row needs a Part No.", "error");
      if (!r.madeDate) return setStatus(`${r.partNo}: กรุณาระบุวันที่ผลิตงาน (วันที่ปั๊ม/เชื่อม) / enter the production date (stamped/welded)`, "error");
      if (r.madeDate > dayAfter($("date").value)) return setStatus(`${r.partNo}: วันที่ผลิตงานต้องไม่เกินวันที่คัด / production date cannot be after the sorting date`, "error");
      if (!num(r.sortedQty) && !num(r.goodQty)) return setStatus(`${r.partNo}: กรุณากรอกจำนวนที่คัด / enter the quantity sorted`, "error");
      const sortedQ = num(r.sortedQty) || num(r.goodQty) + num(r.ngQty);
      if (r.goodQty !== "" && num(r.goodQty) + num(r.ngQty) > sortedQ) return setStatus(`${r.partNo}: ดี + NG มากกว่าจำนวนที่คัด / good + NG is more than sorted`, "error");
      if (num(r.ngQty) > 0 && !r.ngReason) return setStatus(`${r.partNo}: กรุณาระบุสาเหตุ NG / enter the NG reason`, "error");
    }
    if (!/^\d{2}:\d{2}$/.test(data.start) || !/^\d{2}:\d{2}$/.test(data.end) || data.start === data.end) return setStatus("กรุณาระบุเวลาเริ่มและเวลาจบของช่วงให้ถูกต้อง / Enter a valid start and end time", "error");
    const from = clockMin(data.start), span = offsetIn(data.end, from);
    for (const r of rows) {
      const a = offsetIn(r.start, from), z = offsetIn(r.end, from);
      if (a === null || z === null || r.start === r.end) return setStatus(`${r.partNo}: กรุณาระบุเวลาเริ่มและเวลาจบของงาน / enter the start and end time of this part`, "error");
      if (!(a < span && z > a && z <= span)) return setStatus(`${r.partNo}: เวลา ${r.start}–${r.end} ต้องอยู่ในช่วง ${data.start}–${data.end} / time must be inside the block`, "error");
    }
    const b = { label: `${data.start}–${data.end}` }, ph = photosOf(i);
    btn.disabled = true; setStatus(`กำลังส่ง ${b.label}${ph.add.length ? ` พร้อมรูป ${ph.add.length} รูป` : ""}… / Sending…`);
    try {
      const ans = await post({ action: "saveSortingBlock", payload: {
        submissionId: sendId, date: $("date").value, shift: $("shift").value, group, block: b.label,
        employeeId: signer.id, employeeName: signer.name, problem: data.problem, note: data.note,
        keepPhotoIds: ph.keep, photos: ph.add,
        rows: rows.map((r) => ({ ...r, productName: productName(r.partNo) })),
      } });
      rememberMade(rows); writeDraft(i, null); photoState.delete(photoKey(i));
      const sync = ans.saved && ans.saved.oeeSync;
      setStatus(`ส่ง ${b.label} แล้ว / Sent ✔${sync && sync.ok ? " · ลง Google Sheet (Sorting_OEE) แล้ว / Saved to Sorting_OEE" : sync ? ` · ยังลง Sorting_OEE ไม่ได้ / Not copied to Sorting_OEE (${sync.error})` : ""}`, "success");
      await loadSent();
    } catch (e) { setStatus(`ส่งไม่สำเร็จ / Send failed: ${e.message}`, "error"); }
    finally { btn.disabled = false; }
  }

  // ---------- shift report ----------
  const prevShift = (date, shift) => (shift === "night" ? { date, shift: "day" } : { date: addDays(date, -1), shift: "night" });
  // Early in a shift, remind that the previous shift was reported but not closed.
  async function checkPrevious() {
    const cur = currentShift(), off = (bkk().minute - base(cur.shift) + 1440) % 1440;
    if (off >= 4 * 60) return;
    const p = prevShift(cur.date, cur.shift);
    try {
      const ans = await get("sortingBlocks", { date: p.date, shift: p.shift, group });
      if (!(ans.rows || []).length || ans.report) return;
      const el = $("prev-note");
      el.innerHTML = `<span>กะก่อนหน้า ${esc(dateLabel(p.date))} ${esc(shiftLabel(p.shift))} ยังไม่ได้ปิดกะ / The previous shift has not been closed</span><button type="button" class="button small">เปิดกะก่อนหน้า / Open previous shift</button>`;
      el.hidden = false;
      el.querySelector("button").addEventListener("click", () => { $("date").value = p.date; $("shift").value = p.shift; el.hidden = true; unlocked = false; report = null; renderBlocks(); loadSent(); });
    } catch {}
  }

  // ---------- end of shift ----------
  const shiftStarted = () => stateOf(0) !== "future" || sent.length > 0;
  const lastBlockReached = () => { const cur = currentShift(), date = $("date").value, shift = $("shift").value;
    if (date !== cur.date || shift !== cur.shift) return `${date}${shift === "night" ? 2 : 1}` < `${cur.date}${cur.shift === "night" ? 2 : 1}`;
    return nowOnShift(shift) >= blocksOf(shift)[NB - 1].binFrom; };
  const stamp = (iso) => { if (!iso) return ""; const d = new Date(iso); if (isNaN(d)) return String(iso); const b = bkk(d); return `${dateLabel(b.date)} ${b.time}`; };
  function renderClose() {
    const el = $("close-shift"); if (!el) return;
    if (report) {
      // Edited after closing: the saved report no longer matches what was sent.
      const stale = sent.some((r) => String(r.updatedAt || r.submittedAt || "") > String(report.closedAt || ""));
      el.className = `close-shift done${stale ? " stale" : ""}`;
      el.innerHTML = `<div class="cs-head"><b>${stale ? "⚠ มีการแก้ไขหลังปิดกะ กด “บันทึกใหม่” / Edited after closing, tap “Save again”" : "✔ บันทึกใบรายงานกะแล้ว / Shift report saved"}</b><div class="cs-actions"><button type="button" class="button small" data-open-report>⤓ เปิดใบรายงาน / Open report</button>${viewOnly ? "" : `${unlocked ? "" : `<button type="button" class="button small" data-unlock>🔓 เปิดแก้ไข / Reopen to edit</button>`}<button type="button" class="button small${stale ? " good" : ""}" data-close>บันทึกใหม่ / Save again</button>`}</div></div>
        ${!viewOnly && !unlocked ? `<div class="cs-msg">🔒 กะนี้ปิดแล้ว แก้ไขไม่ได้จนกว่าจะกด “เปิดแก้ไข” / This shift is closed; tap “Reopen to edit” to change it</div>` : ""}
        <div class="cs-msg">ปิดกะโดย / Closed by ${esc(report.closedByName)}${report.closedById ? ` (${esc(report.closedById)})` : ""} · ${esc(stamp(report.closedAt))} · ส่งแล้ว / Sent ${esc(report.blocksSent)}/${NB}${report.missingBlocks ? ` · ไม่ได้ส่ง / Not sent: ${esc(report.missingBlocks)}` : ""}${report.note ? `<br>หมายเหตุ / Note: ${esc(report.note)}` : ""}</div>`;
      return;
    }
    el.className = "close-shift";
    if (viewOnly) { el.innerHTML = `<div class="cs-msg">ยังไม่ได้ปิดกะ / Shift not closed yet${sent.length ? "" : " · ยังไม่มีรายงาน / nothing sent"}</div>`; return; }
    const ready = lastBlockReached();
    el.innerHTML = `<div class="cs-head"><b>จบกะ / End of shift</b><span class="cs-msg">${ready ? "ส่งช่วงสุดท้ายแล้วกดปิดกะ เพื่อบันทึกใบรายงานลงระบบ / Send the last block, then end the shift to save the report" : "ปิดกะได้ตั้งแต่ช่วงสุดท้ายของกะ / You can end the shift from its last block"}</span></div>
      <textarea id="close-note" maxlength="500" placeholder="หมายเหตุท้ายกะ (ถ้ามี) / End-of-shift note (optional)"></textarea>
      <div class="cs-actions"><button type="button" class="button good" data-close${shiftStarted() ? "" : " disabled"}>✔ ปิดกะและบันทึกใบรายงาน / End shift &amp; save report</button></div>`;
  }
  async function closeShift() {
    if (!signer) return showSignin();
    const date = $("date").value, shift = $("shift").value;
    const drafts = Object.entries(readDrafts()).filter(([, d]) => d && d.rows && d.rows.some((r) => r.partNo || num(r.sortedQty)));
    if (drafts.length) { setStatus(`มีช่วงที่กรอกแล้วแต่ยังไม่กดส่ง: ${drafts.map(([i]) => blocksOf(shift)[i].label).join(", ")} — กดส่งก่อนปิดกะ / Some blocks are filled in but not sent; send them first`, "error"); return; }
    if (!sent.length) { setStatus("กะนี้ยังไม่มีรายงานที่ส่ง / Nothing has been sent for this shift", "error"); return; }
    const missing = blocksOf(shift).filter((b) => !groupSentIn(b.i)).map((b) => b.label);
    let ask = `ปิดกะ ${dateLabel(date)} ${shiftLabel(shift)} และบันทึกใบรายงาน? / End this shift and save its report?`;
    if (!lastBlockReached()) ask = `ยังไม่ถึงช่วงสุดท้ายของกะ ต้องการปิดกะเลยหรือไม่? / The shift is not at its last block yet. End it now?\n\n` + ask;
    if (missing.length) ask += `\n\nช่วงที่ยังไม่ได้ส่ง / Blocks not sent: ${missing.join(", ")}`;
    if (!confirm(ask)) return;
    const btn = $("close-shift").querySelector("[data-close]"); if (btn) btn.disabled = true;
    setStatus("กำลังบันทึกใบรายงานกะ… / Saving the shift report…");
    try {
      const ans = await post({ action: "saveSortingShiftReport", payload: { date, shift, group, employeeId: signer.id, employeeName: signer.name, note: clean($("close-note")?.value) || report?.note || "" } });
      report = ans.report || null; unlocked = false;
      setStatus("บันทึกใบรายงานกะแล้ว ✔ / Shift report saved ✔", "success");
      await loadSent();
      printReport(true);
    } catch (e) { setStatus(`บันทึกไม่สำเร็จ / Save failed: ${e.message}`, "error"); renderClose(); }
  }

  async function printReport(win) {
    const date = $("date").value, shift = $("shift").value, issued = bkk();
    if (!win && !sent.length && !confirm("กะนี้ยังไม่มีรายการที่ส่ง ต้องการพิมพ์ใบเปล่าหรือไม่? / Nothing sent in this shift yet. Print an empty sheet?")) return;
    setStatus("กำลังสร้างไฟล์ PDF… / Making the PDF…");
    await loadPhotos(sent.flatMap((r) => String(r.photoIds || "").split(/\n+/).filter(Boolean)));
    const sum = (l, k) => l.reduce((a, r) => a + num(r[k]), 0);
    const body = blocksOf(shift).map((b) => {
      // The shift report holds the whole group: every person's report in the slot, one under the other.
      const subs = subsIn(b.i, sent), total = subs.reduce((a, l) => a + l.length, 0);
      if (!total) return `<tr class="empty"><td class="blk">${b.label}</td><td colspan="10">— ไม่มีรายงาน / No report —</td></tr>`;
      return subs.map((list, k) => {
        const lbl = list[0].block ? String(list[0].block).replace("-", "–") : b.label, pics = String(list[0].photoIds || "").split(/\n+/).filter(Boolean);
        const extra = `${list[0].note ? `<div class="nt">หมายเหตุ / Note: ${esc(list[0].note)}</div>` : ""}${pics.length ? `<div class="pics">${pics.map((id) => `<img src="${esc(photoSrc(id, 200))}" alt="">`).join("")}</div>` : ""}`;
        return list.map((r, n) => `<tr>${k === 0 && n === 0 ? `<td class="blk" rowspan="${total}">${lbl}</td>` : ""}<td>${esc(r.startTime || "")}–${esc(r.endTime || "")}</td><td>${esc(r.partNo)}<small> ${esc(r.productName || "")}</small></td><td>${madeLabel(r.madeDate) || "—"}</td><td class="n">${fmt(r.sortedQty)}</td><td class="n">${fmt(r.goodQty)}</td><td class="n">${fmt(r.ngQty)}</td><td>${esc(r.ngReason || "")}</td><td class="n">${r.workers ? fmt(r.workers) : ""}</td>${n === 0 ? `<td rowspan="${list.length}">${esc(r.problem || "")}${extra}</td><td rowspan="${list.length}">${esc(r.employeeName)}<small> ${esc(r.employeeId || "")}</small></td>` : ""}</tr>`).join("");
      }).join("");
    }).join("");
    const parts = [...new Set(sent.map((r) => r.partNo))].map((p) => { const l = sent.filter((r) => r.partNo === p); return [p, l[0].productName || "", sum(l, "sortedQty"), sum(l, "goodQty"), sum(l, "ngQty")]; });
    const reasons = {}; sent.filter((r) => num(r.ngQty) > 0).forEach((r) => { const k = clean(r.ngReason) || "ไม่ระบุ / Not given"; reasons[k] = (reasons[k] || 0) + num(r.ngQty); });
    const people = [...new Set(sent.map((r) => `${r.employeeName}${r.employeeId ? ` (${r.employeeId})` : ""}`))];
    const S = sum(sent, "sortedQty"), G = sum(sent, "goodQty"), N = sum(sent, "ngQty");
    const doc = `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>ใบรายงานคัดงาน-${esc(group)}-${date}-${shift}</title><style>
      @page{size:A4 portrait;margin:10mm}*{box-sizing:border-box}body{font-family:system-ui,"Segoe UI",Tahoma,sans-serif;color:#0f2a44;font-size:10.5px;margin:0}
      .hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #0f2a44;padding-bottom:6px}.hd h1{margin:0;font-size:18px}.hd p{margin:2px 0 0;color:#4a647d}.hd .r{text-align:right}
      .meta,.kp{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:8px 0}.meta div{border:1px solid #c9d8e8;border-radius:5px;padding:5px 7px}.kp div{background:#f1f6fb;border-radius:5px;padding:6px 8px}.meta span,.kp span{display:block;color:#5b7690;font-size:9px}.meta b{font-size:12px}.kp b{font-size:15px}
      table{width:100%;border-collapse:collapse;margin-top:4px}th,td{border:1px solid #c9d8e8;padding:3px 5px;vertical-align:top}th{background:#0f2a44;color:#fff;font-size:9.5px;text-align:left}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}td.blk{font-weight:700;background:#f1f6fb;white-space:nowrap}tr.empty td{color:#8aa0b5;text-align:center}tr.empty td.blk{text-align:left;color:#0f2a44}small{color:#5b7690}.closed{margin:10px 0 0;padding:6px 8px;border-radius:5px;background:#e3f6ec;color:#05603a}.closed.open{background:#fff3d6;color:#7a5500}.bar{display:flex;gap:8px;padding:10px;background:#0f2a44;position:sticky;top:0}.bar button{font:inherit;font-weight:700;padding:8px 14px;border-radius:6px;border:0;cursor:pointer}.wrap{padding:12px}@media print{.bar{display:none}.wrap{padding:0}}
      .nt{margin-top:3px;color:#4a647d}.pics{display:flex;gap:3px;flex-wrap:wrap;margin-top:3px}.pics img{width:58px;height:44px;object-fit:cover;border-radius:3px;border:1px solid #c9d8e8}h2{font-size:12px;margin:10px 0 2px}.two{display:grid;grid-template-columns:1fr 1fr;gap:10px}.sign{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:28px}.sign div{border-top:1px solid #0f2a44;padding-top:4px;text-align:center;color:#4a647d}tfoot td{font-weight:700;background:#f1f6fb}.ft{margin-top:10px;color:#7890a6;font-size:9px}
    </style></head><body><div class="bar"><button onclick="print()">🖨 พิมพ์ / บันทึกเป็น PDF · Print / Save as PDF</button><button onclick="close()">ปิด / Close</button></div><div class="wrap">
      <div class="hd"><div><h1>ใบรายงานคัดงานประจำกะ / Sorting Shift Report</h1><p>แผนกคัดงาน / Sorting Section · JRTL-PS</p></div><div class="r"><b>${esc(group)}</b><p>พิมพ์ / Printed ${dateLabel(issued.date)} ${issued.time}</p></div></div>
      <div class="meta"><div><span>กลุ่ม / Group</span><b>${esc(group)}</b></div><div><span>วันที่ผลิต / Date</span><b>${dateLabel(date)}</b></div><div><span>กะ / Shift</span><b>${shiftLabel(shift)}</b></div><div><span>ผู้รายงาน / Reported by</span><b>${esc(people.join(", ") || "—")}</b></div></div>
      <div class="kp"><div><span>คัดแล้ว / Sorted</span><b>${fmt(S)}</b></div><div><span>งานดี / Good</span><b>${fmt(G)}</b></div><div><span>NG</span><b>${fmt(N)}</b></div><div><span>% NG</span><b>${S ? fmt(N / S * 100, 1) + "%" : "—"}</b></div></div>
      <table><thead><tr><th>ช่วง / Block</th><th>เวลา / Time</th><th>Part No.</th><th>วันที่ผลิตงาน / Made on</th><th class="n">คัด / Sorted</th><th class="n">ดี / Good</th><th class="n">NG</th><th>สาเหตุ NG / NG reason</th><th class="n">คน / People</th><th>ปัญหา / หมายเหตุ / รูป · Problems / Notes / Photos</th><th>ผู้รายงาน / Reported by</th></tr></thead><tbody>${body}</tbody>
      <tfoot><tr><td colspan="4">รวมทั้งกะ / Shift total</td><td class="n">${fmt(S)}</td><td class="n">${fmt(G)}</td><td class="n">${fmt(N)}</td><td colspan="4"></td></tr></tfoot></table>
      <div class="two"><div><h2>สรุปตามงาน / By part</h2><table><thead><tr><th>Part No.</th><th>รุ่น / Product</th><th class="n">คัด / Sorted</th><th class="n">ดี / Good</th><th class="n">NG</th></tr></thead><tbody>${parts.map(([p, n, s, g, x]) => `<tr><td>${esc(p)}</td><td>${esc(n)}</td><td class="n">${fmt(s)}</td><td class="n">${fmt(g)}</td><td class="n">${fmt(x)}</td></tr>`).join("") || `<tr class="empty"><td colspan="5">—</td></tr>`}</tbody></table></div>
      <div><h2>สาเหตุ NG / NG reasons</h2><table><thead><tr><th>สาเหตุ / Reason</th><th class="n">ชิ้น / pcs</th></tr></thead><tbody>${Object.entries(reasons).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${fmt(v)}</td></tr>`).join("") || `<tr class="empty"><td colspan="2">ไม่มี NG / No NG</td></tr>`}</tbody></table></div></div>
      ${report ? `<p class="closed">✔ ปิดกะและบันทึกโดย / Closed and saved by <b>${esc(report.closedByName)}${report.closedById ? ` (${esc(report.closedById)})` : ""}</b> · ${esc(stamp(report.closedAt))}${report.note ? ` · หมายเหตุ / Note: ${esc(report.note)}` : ""}</p>` : `<p class="closed open">ยังไม่ได้ปิดกะ / Shift not closed yet</p>`}
      <div class="sign"><div>ผู้รายงาน / Reporter</div><div>หัวหน้างาน / Leader</div><div>QC / ผู้ตรวจสอบ / Checker</div></div>
      <p class="ft">ดี = คัด − NG เมื่อไม่ได้กรอก / Good = sorted − NG when not entered</p>
    </div></body></html>`;
    // Download a PDF file straight away; the print window is only the fallback.
    try {
      const name = await window.JRTL_PDF.download(doc, `ใบรายงานคัดงาน-${group}-${date}-${shift === "night" ? "กลางคืน" : "กลางวัน"}`);
      setStatus(`ดาวน์โหลด PDF แล้ว / PDF downloaded: ${name}`, "success");
      return;
    } catch (e) { console.warn(e); }
    const frame = $("print-frame");
    frame.onload = () => { try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch { setStatus("เปิดหน้าพิมพ์ไม่ได้ / Could not open print", "error"); } };
    frame.srcdoc = doc;
    setStatus("สร้าง PDF ไม่ได้ — เลือก “บันทึกเป็น PDF / Save as PDF” ในหน้าต่างพิมพ์แทน / Could not make the PDF; choose Save as PDF in the print window", "success");
  }

  // ---------- daily report (whole sorting department, both shifts) ----------
  // One sheet per production date: every person who reported, their group, time, parts, sorted / good / NG and
  // problems, by shift; then totals by part and by NG reason. Built from the same records as Sorting_OEE.
  async function dailyReport() {
    const date = $("date").value, issued = bkk();
    setStatus("กำลังสร้างใบรายงานประจำวัน… / Making the daily report…");
    let shifts;
    try { shifts = await Promise.all(["day", "night"].map(async (s) => ({ shift: s, rows: (await get("sortingBlocks", { date, shift: s })).rows || [] }))); }
    catch (e) { setStatus(`โหลดข้อมูลไม่สำเร็จ / Could not load (${e.message})`, "error"); return; }
    const all = shifts.flatMap((x) => x.rows);
    if (!all.length && !confirm("วันนี้ยังไม่มีรายงานคัดงาน ต้องการพิมพ์ใบเปล่าหรือไม่? / Nothing reported on this date. Print an empty sheet?")) { setStatus(""); return; }
    const sum = (l, k) => l.reduce((a, r) => a + num(r[k]), 0);
    const who = (r) => `${r.employeeName}${r.employeeId ? ` (${r.employeeId})` : ""}`;
    const onLine = (t, shift) => { const m = clockMin(String(t || "").slice(0, 5)); return m === null ? 0 : shift === "night" && m < 480 ? m + 1440 : m; };
    const section = ({ shift, rows }) => {
      const people = new Map();
      rows.forEach((r) => { const k = personOf(r); if (!people.has(k)) people.set(k, []); people.get(k).push(r); });
      const list = [...people.values()].sort((a, b) => String(a[0].sortingGroup).localeCompare(String(b[0].sortingGroup), "th") || who(a[0]).localeCompare(who(b[0]), "th"));
      const body = list.map((l) => {
        l.sort((a, b) => onLine(a.startTime, shift) - onLine(b.startTime, shift));
        const s = sum(l, "sortedQty"), g = sum(l, "goodQty"), n = sum(l, "ngQty");
        return l.map((r, i) => `<tr>${i === 0 ? `<td rowspan="${l.length + 1}"><b>${esc(r.employeeName)}</b><br><small>${esc(r.employeeId || "")} · ${esc(r.sortingGroup)}</small></td>` : ""}<td>${esc(r.startTime || "")}–${esc(r.endTime || "")}</td><td>${esc(r.partNo)}<small> ${esc(r.productName || "")}</small></td><td>${madeLabel(r.madeDate) || "—"}</td><td class="n">${fmt(r.sortedQty)}</td><td class="n">${fmt(r.goodQty)}</td><td class="n">${fmt(r.ngQty)}</td><td>${esc(r.ngReason || "")}</td><td>${esc([r.problem, r.note].filter(Boolean).join("; "))}</td></tr>`).join("")
          + `<tr class="sub"><td colspan="3">รวม / Total</td><td class="n">${fmt(s)}</td><td class="n">${fmt(g)}</td><td class="n">${fmt(n)}${s ? ` (${fmt(n / s * 100, 1)}%)` : ""}</td><td colspan="2"></td></tr>`;
      }).join("");
      const S = sum(rows, "sortedQty"), G = sum(rows, "goodQty"), N = sum(rows, "ngQty");
      return `<h2>${shiftLabel(shift)} · ${fmt(list.length)} คน / people · คัด / Sorted ${fmt(S)} · ดี / Good ${fmt(G)} · NG ${fmt(N)}${S ? ` (${fmt(N / S * 100, 1)}%)` : ""}</h2>
        <table><thead><tr><th>ผู้รายงาน / Reporter</th><th>เวลา / Time</th><th>Part No.</th><th>วันที่ผลิตงาน / Made on</th><th class="n">คัด / Sorted</th><th class="n">ดี / Good</th><th class="n">NG</th><th>สาเหตุ NG / NG reason</th><th>ปัญหา / หมายเหตุ · Problems / Notes</th></tr></thead>
        <tbody>${body || `<tr class="empty"><td colspan="9">— ไม่มีรายงาน / No report —</td></tr>`}</tbody></table>`;
    };
    // Spellings that differ only by spaces ("2567475-AD 3/3" / "2567475-AD3/3") count as one part.
    const pk = (p) => String(p || "").replace(/\s+/g, "").toUpperCase();
    const parts = [...new Set(all.map((r) => pk(r.partNo)))].map((p) => { const l = all.filter((r) => pk(r.partNo) === p); return [l[0].partNo, l[0].productName || "", sum(l, "sortedQty"), sum(l, "goodQty"), sum(l, "ngQty")]; }).sort((a, b) => b[2] - a[2]);
    const reasons = {}; all.filter((r) => num(r.ngQty) > 0).forEach((r) => { const k = clean(r.ngReason) || "ไม่ระบุ / Not given"; reasons[k] = (reasons[k] || 0) + num(r.ngQty); });
    const S = sum(all, "sortedQty"), G = sum(all, "goodQty"), N = sum(all, "ngQty"), P = new Set(all.map(personOf)).size;
    const doc = `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>ใบรายงานคัดงานประจำวัน-${date}</title><style>
      @page{size:A4 portrait;margin:10mm}*{box-sizing:border-box}body{font-family:system-ui,"Segoe UI",Tahoma,sans-serif;color:#0f2a44;font-size:10.5px;margin:0}.wrap{padding:12px}
      .hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #0f2a44;padding-bottom:6px}.hd h1{margin:0;font-size:18px}.hd p{margin:2px 0 0;color:#4a647d}.hd .r{text-align:right}
      .kp{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin:8px 0}.kp div{background:#f1f6fb;border-radius:5px;padding:6px 8px}.kp span{display:block;color:#5b7690;font-size:9px}.kp b{font-size:15px}
      table{width:100%;border-collapse:collapse;margin-top:4px}th,td{border:1px solid #c9d8e8;padding:3px 5px;vertical-align:top}th{background:#0f2a44;color:#fff;font-size:9.5px;text-align:left}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}
      tr.sub td{font-weight:700;background:#f1f6fb}tr.empty td{color:#8aa0b5;text-align:center}small{color:#5b7690}h2{font-size:12px;margin:12px 0 2px}.two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
      .sign{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:28px}.sign div{border-top:1px solid #0f2a44;padding-top:4px;text-align:center;color:#4a647d}.ft{margin-top:10px;color:#7890a6;font-size:9px}
    </style></head><body><div class="wrap">
      <div class="hd"><div><h1>ใบรายงานคัดงานประจำวัน / Sorting Daily Report</h1><p>แผนกคัดงาน / Sorting Section · JRTL-PS</p></div><div class="r"><b>${dateLabel(date)}</b><p>พิมพ์ / Printed ${dateLabel(issued.date)} ${issued.time}</p></div></div>
      <div class="kp"><div><span>ผู้รายงาน / People</span><b>${fmt(P)}</b></div><div><span>คัดแล้ว / Sorted</span><b>${fmt(S)}</b></div><div><span>งานดี / Good</span><b>${fmt(G)}</b></div><div><span>NG</span><b>${fmt(N)}</b></div><div><span>% NG</span><b>${S ? fmt(N / S * 100, 1) + "%" : "—"}</b></div></div>
      ${shifts.map(section).join("")}
      <div class="two"><div><h2>สรุปตามงาน / By part</h2><table><thead><tr><th>Part No.</th><th>รุ่น / Product</th><th class="n">คัด / Sorted</th><th class="n">ดี / Good</th><th class="n">NG</th></tr></thead><tbody>${parts.map(([p, n, s, g, x]) => `<tr><td>${esc(p)}</td><td>${esc(n)}</td><td class="n">${fmt(s)}</td><td class="n">${fmt(g)}</td><td class="n">${fmt(x)}</td></tr>`).join("") || `<tr class="empty"><td colspan="5">—</td></tr>`}</tbody></table></div>
      <div><h2>สาเหตุ NG / NG reasons</h2><table><thead><tr><th>สาเหตุ / Reason</th><th class="n">ชิ้น / pcs</th></tr></thead><tbody>${Object.entries(reasons).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${fmt(v)}</td></tr>`).join("") || `<tr class="empty"><td colspan="2">ไม่มี NG / No NG</td></tr>`}</tbody></table></div></div>
      <div class="sign"><div>ผู้จัดทำ / Prepared by</div><div>หัวหน้าแผนก / Section head</div><div>QC / ผู้ตรวจสอบ / Checker</div></div>
      <p class="ft">ข้อมูลเดียวกับแท็บ Sorting_OEE ใน Google Sheet / Same records as the Sorting_OEE tab in Google Sheets · ดี = คัด − NG เมื่อไม่ได้กรอก / Good = sorted − NG when not entered</p>
    </div></body></html>`;
    try {
      const name = await window.JRTL_PDF.download(doc, `ใบรายงานคัดงานประจำวัน-${date}`);
      setStatus(`ดาวน์โหลด PDF แล้ว / PDF downloaded: ${name}`, "success");
      return;
    } catch (e) { console.warn(e); }
    const frame = $("print-frame");
    frame.onload = () => { try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch { setStatus("เปิดหน้าพิมพ์ไม่ได้ / Could not open print", "error"); } };
    frame.srcdoc = doc;
    setStatus("สร้าง PDF ไม่ได้ — เลือก “บันทึกเป็น PDF / Save as PDF” ในหน้าต่างพิมพ์แทน / Could not make the PDF; choose Save as PDF in the print window", "success");
  }

  // ---------- products ----------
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
  async function loadProducts() {
    try {
      const seen = new Map();
      parseCsv(await (await fetch("./assets/machine-time-sheet-products.csv", { cache: "no-store" })).text()).forEach((p) => { const k = clean(p.partNo).toLowerCase(); if (k && !seen.has(k)) seen.set(k, { partNo: clean(p.partNo), productName: clean(p.productName) }); });
      products = [...seen.values()].sort((a, b) => a.partNo.localeCompare(b.partNo));
      $("part-list").innerHTML = products.map((p) => `<option value="${esc(p.partNo)}">${esc(p.productName)}</option>`).join("");
    } catch {}
  }

  // ---------- events ----------
  function init() {
    signer = loadSigner();
    setGroup(signer?.group || group);
    $("all-groups").closest("label").hidden = !fixedGroup;
    const cur = currentShift(); $("date").value = clean(params.get("date")) || cur.date; $("shift").value = params.get("shift") === "night" || params.get("shift") === "day" ? params.get("shift") : cur.shift;
    $("search").addEventListener("input", renderPeople);
    $("all-groups").addEventListener("change", renderPeople);
    $("people").addEventListener("click", (e) => {
      const b = e.target.closest(".person"); if (!b) return;
      picked = roster.find((p) => p.id === b.dataset.id); renderPeople();
      $("confirm").hidden = false; $("confirm-error").textContent = ""; $("confirm-id").value = "";
      $("confirm-name").textContent = `${picked.name}${picked.nickname ? ` (${picked.nickname})` : ""} · ${picked.group}`;
      $("confirm-id").focus();
    });
    const confirmPick = () => {
      if (!picked) return;
      if (clean($("confirm-id").value).toLowerCase() !== picked.id.toLowerCase()) { $("confirm-error").textContent = "รหัสพนักงานไม่ตรงกับชื่อที่เลือก / The employee ID does not match the name"; return; }
      saveSigner({ id: picked.id, name: picked.name, group: picked.group });
    };
    $("confirm-ok").addEventListener("click", confirmPick);
    $("confirm-id").addEventListener("keydown", (e) => { if (e.key === "Enter") confirmPick(); });
    $("confirm-cancel").addEventListener("click", () => { picked = null; $("confirm").hidden = true; renderPeople(); });
    $("manual-ok").addEventListener("click", () => {
      const name = clean($("manual-name").value), id = clean($("manual-id").value);
      if (name.length < 2 || id.length < 2) { alert("กรุณากรอกชื่อและรหัสพนักงาน / Enter your name and employee ID"); return; }
      saveSigner({ id, name, group: $("manual-group").value, manual: true });
    });
    $("switch").addEventListener("click", () => { try { localStorage.removeItem(signKey); } catch {} signer = null; showSignin(); });
    $("print").addEventListener("click", () => printReport());
    $("daily").addEventListener("click", () => dailyReport());
    // NG codes A–T from the Sorting_OEE tab, offered in the NG reason box ("K ครีบ").
    get("sortingNgCodes").then((ans) => { $("ng-codes").innerHTML = (ans.codes || []).map((c) => `<option value="${esc(`${c.code} ${c.name}`)}"></option>`).join(""); }).catch(() => {});
    $("view-only").addEventListener("click", () => { const u = new URL(location.href); u.searchParams.set("view", "1"); history.replaceState(null, "", u); showView(); });
    $("view-signin").addEventListener("click", () => { const u = new URL(location.href); u.searchParams.delete("view"); history.replaceState(null, "", u); signer = loadSigner(); if (signer) showWork(); else showSignin(); });
    $("close-shift").addEventListener("click", (e) => { if (e.target.closest("[data-unlock]")) { unlocked = true; renderBlocks(); setStatus("เปิดแก้ไขแล้ว แก้ไขเสร็จให้กด “บันทึกใหม่” / Editing reopened; tap “Save again” when done", "success"); } else if (e.target.closest("[data-close]")) closeShift(); else if (e.target.closest("[data-open-report]")) printReport(); });
    $("prev").addEventListener("click", () => { unlocked = false; report = null; const p = prevShift($("date").value, $("shift").value); $("date").value = p.date; $("shift").value = p.shift; renderBlocks(); loadSent(); });
    $("now").addEventListener("click", () => { unlocked = false; report = null; const c = currentShift(); $("date").value = c.date; $("shift").value = c.shift; renderBlocks(); loadSent(); });
    ["date", "shift"].forEach((id) => $(id).addEventListener("change", () => { unlocked = false; report = null; renderBlocks(); loadSent(); }));
    $("blocks").addEventListener("change", (e) => {
      const el = e.target.closest(".block"); if (!el) return;
      if (e.target.matches("[data-photo-input]")) { const files = e.target.files; if (files?.length) addPhotos(el, files); }
      else if (e.target.dataset.t) {
        const t = e.target.dataset.t, prev = e.target.dataset.prev, now = e.target.value;
        if (prev && now && prev !== now) el.querySelectorAll(`tbody [data-f="${t}"]`).forEach((inp) => { if (inp.value === prev) inp.value = now; });
        e.target.dataset.prev = now;
        writeDraft(+el.dataset.i, readBlock(el)); const d = readBlock(el), def = blocksOf($("shift").value)[+el.dataset.i].label; el.querySelector(".time-hint").textContent = `${d.start}–${d.end}` !== def ? `เดิม / Was ${def}` : "แก้เวลาได้ / Time editable"; }
    });
    $("blocks").addEventListener("input", (e) => {
      const el = e.target.closest(".block"); if (!el) return;
      if (e.target.dataset.f === "partNo") { e.target.parentElement.querySelector(".prod").textContent = productName(e.target.value);
        const md = e.target.closest("tr").querySelector('[data-f="madeDate"]'), guess = madeFor(e.target.value); if (md && !md.value && guess) md.value = guess; }
      if (e.target.dataset.f === "sortedQty" || e.target.dataset.f === "ngQty") { const tr = e.target.closest("tr"); const s = num(tr.querySelector('[data-f="sortedQty"]').value); tr.querySelector('[data-f="goodQty"]').placeholder = s ? fmt(Math.max(0, s - num(tr.querySelector('[data-f="ngQty"]').value))) : ""; }
      writeDraft(+el.dataset.i, readBlock(el)); updateTotal(el);
    });
    $("blocks").addEventListener("click", (e) => {
      const el = e.target.closest(".block"); if (!el) return;
      if (e.target.closest("[data-add]")) {
        // A new part starts where the last one ended (or with it, when that one ran to the block end).
        const d = readBlock(el), last = d.rows[d.rows.length - 1] || {}, start = last.end && last.end !== d.end ? last.end : (last.start || d.start);
        el.querySelector("tbody").insertAdjacentHTML("beforeend", rowHtml(emptyRow(start, d.end), el.querySelectorAll("tbody tr").length)); writeDraft(+el.dataset.i, readBlock(el));
      }
      else if (e.target.closest("[data-del]")) { const rows = el.querySelectorAll("tbody tr"); if (rows.length > 1) e.target.closest("tr").remove(); else rows[0].querySelectorAll("input").forEach((i) => { i.value = ""; }); writeDraft(+el.dataset.i, readBlock(el)); updateTotal(el); }
      else if (e.target.closest("[data-send]")) sendBlock(el);
      else if (e.target.closest("[data-del-keep],[data-del-add]")) {
        const b = e.target.closest("[data-del-keep],[data-del-add]"), ph = photosOf(+el.dataset.i);
        if (b.dataset.delKeep != null) { if (!confirm("ลบรูปนี้ออกจากช่วงนี้? (มีผลเมื่อกดส่ง) / Remove this photo from the block? (applies when you send)")) return; ph.keep.splice(+b.dataset.delKeep, 1); ph.dirty = true; setStatus("ลบรูปแล้ว กด “ส่ง” เพื่อบันทึก / Photo removed; tap “Send” to save", "success"); }
        else ph.add.splice(+b.dataset.delAdd, 1);
        el.querySelector("[data-photos]").innerHTML = photosHtml(+el.dataset.i); fillPhotos(el);
      }
      else if (e.target.closest("[data-zoom]")) { const img = e.target.closest("[data-zoom]"); if (img.src) showPhoto(img.src); }
    });
    if (viewOnly) showView(); else if (signer) showWork(); else showSignin();
    if (!params.get("date")) checkPrevious();
    loadProducts().then(() => { if (!$("work").hidden) renderBlocks(); });
    void loadRates();
    loadSent();
    setInterval(() => { if (!document.hidden && !$("work").hidden && !document.activeElement?.closest?.(".block, .close-shift")) loadSent(); }, 120000);
  }
  init();
})();
