// Part tags (part-tags.html): production makes the paper tags of its own output, from the factory's tag forms kept
// in Google Sheet. Every tag gets its own number and a small QR; scanning it opens the same tag here.
// Opened from the time sheet with ?part=&step=&machine=&date=&shift=&qty=… and from a QR with ?id=.
// Quantities come only from the output the employee sent or typed; nothing is filled in when there is none.
(() => {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const P = window.JRTL_TAG_PAPER, { esc, dmy } = P, $ = (id) => document.getElementById(id), Q = new URLSearchParams(location.search);
  const clean = (v) => String(v ?? "").trim().replace(/\s+/g, " ");
  const key = (v) => clean(v).toUpperCase().replace(/[^0-9A-Z\u0E00-\u0E7F]/g, "");
  const fmt = (n) => Number(n || 0).toLocaleString("en-US");
  const isQty = (v) => /^\d+$/.test(String(v ?? "").replace(/,/g, "").trim()), qtyOf = (v) => isQty(v) ? Number(String(v).replace(/,/g, "")) : null;
  const today = () => new Date(Date.now() - 36e5).toISOString().slice(0, 10); // Bangkok production day, from 08:00
  const session = (() => { try { return JSON.parse(localStorage.getItem("oee-production-session-v1") || "null") || {}; } catch { return {}; } })();
  const store = { get: (k) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
  const TPL = "jrtl-tag-forms-v1", BY = "jrtl-tag-by";
  const main = $("g-main");
  const say = (text, kind = "") => { $("g-msg").textContent = text; $("g-msg").className = `rp-status-msg ${kind}`; };

  // ---------- server ----------
  async function get(params) {
    const url = new URL(API); Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 60000);
    try { const a = await (await fetch(url, { cache: "no-store", signal: ctl.signal })).json(); if (a.ok === false) throw new Error(a.error); return a; } finally { clearTimeout(t); }
  }
  async function post(action, payload) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 90000);
    try { const a = await (await fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ action, payload }), signal: ctl.signal })).json(); if (a.ok === false) throw new Error(a.error); return a; } finally { clearTimeout(t); }
  }
  // A server message is already in both languages; anything else (no signal, timeout) gets one.
  const why = (e) => / \/ /.test(e?.message || "") ? e.message : "เชื่อมต่อไม่ได้ กรุณาลองอีกครั้ง / No connection, please try again";

  let forms = [], fresh = false;
  try { forms = JSON.parse(store.get(TPL) || "[]"); } catch {}
  const loading = get({ action: "partTagTemplates" }).then((a) => {
    if (!Array.isArray(a.templates)) throw new Error("ระบบใบแท็กยังไม่พร้อม / The tag system is not ready yet");
    forms = a.templates; fresh = true; store.set(TPL, JSON.stringify(forms)); return forms;
  });
  loading.catch(() => {});
  const photos = new Map();
  function photo(id) {
    if (!id) return Promise.resolve("");
    if (!photos.has(id)) photos.set(id, get({ action: "partTagPhoto", id }).then((a) => a.photo || "").catch(() => { photos.delete(id); return ""; }));
    return photos.get(id);
  }

  // ---------- choosing the form ----------
  // "NMS/BRU30889", "1185579-AB (1185580-AB)" and "51207042AA" hold one or more part numbers; a two-letter
  // revision (-AA) may be written or not.
  const bare = (k) => k.replace(/A[A-F]$/, "");
  function matches(part) {
    const names = clean(part).split(/[\/(),&+]|\s{1,}/).map(key).filter((x) => x.length > 3); const whole = key(part); if (whole) names.push(whole);
    const live = forms.filter((t) => t.active && key(t.partNo) !== "BLANK");
    const exact = live.filter((t) => names.includes(key(t.partNo)));
    return exact.length ? exact : live.filter((t) => names.some((x) => bare(x) === bare(key(t.partNo))));
  }
  const stepsOf = (tag) => (tag.rows || []).map((r, i) => ({ i, text: [r.process === "↑" ? "" : r.process, r.sub === "↑" ? "" : r.sub].filter(Boolean).join(" · ") })).filter((s) => s.text);
  // The line of the form that was just made: by "2/3" in its name, else by the kind of machine.
  function guessRow(tag, step, machine) {
    const s = stepsOf(tag), n = /\d+(?:-\d+)?\s*\/\s*\d+/.exec(step || "")?.[0].replace(/\s/g, "");
    const kind = /^sw|\brw\b|weld|spot/i.test(machine) ? /weld/i : /^rv|rivet/i.test(machine) ? /rivet|reving/i : /bend/i.test(machine) ? /bend/i : /cnc/i.test(machine) ? /cnc/i : /^\d+\s*#/.test(machine) ? /stamp/i : null;
    const same = kind ? s.filter((x) => kind.test(x.text)) : s;
    return ((n && (same.find((x) => x.text.includes(n)) || (!kind && s.find((x) => x.text.includes(n))))) || same[0] || s[0] || { i: 0 }).i;
  }
  const shortMachine = (m) => /^\d+\s*#/.exec(clean(m))?.[0].replace(/\s/g, "") || clean(m);
  // The top cell of a joined cell holds its text.
  const topOf = (rows, i, k) => { while (i > 0 && rows[i][k] === "↑") i--; return i; };

  function tagFrom(form, v) {
    const tag = {};
    for (const k of ["form", "group", "partNo", "productName", "label", "perPage", "topRows", "columns", "shiftLabel", "blankRows", "note", "photoId"]) tag[k] = form[k];
    tag.templateId = form.id; tag.rows = (form.rows || []).map((r) => ({ ...r, qty: /\d/.test(r.qty || "") ? r.qty.replace(/\d[\d,]*/, "{q}") : r.qty }));
    if (key(form.partNo) === "BLANK") { tag.partNo = ""; tag.productName = ""; }
    if (v.partNo !== undefined) tag.partNo = v.partNo; if (v.productName !== undefined) tag.productName = v.productName;
    Object.assign(tag, { productionDate: v.date, shift: v.shift, machine: v.machine, operator: v.operator, orderNo: v.order, materialBatch: v.batch, submissionId: v.sub || "", activeRow: v.row, model: v.model });
    const row = tag.rows[v.row]; if (!row) return tag;
    const top = tag.topRows.split(","), set = (k, x) => { if (x) tag.rows[topOf(tag.rows, v.row, k)][k] = x; };
    tag.step = stepsOf(tag).find((s) => s.i === v.row)?.text || "";
    set("date", v.date); set("shift", v.shift); set("machine", shortMachine(v.machine)); set("operator", v.operator); set("inspector", v.inspector);
    const at = topOf(tag.rows, v.row, "qty"); if (!clean(tag.rows[at].qty)) tag.rows[at].qty = "{q}";
    if (tag.form === "flow" || !top.includes("order")) set("order", v.order);
    if (tag.form !== "flow" && !top.includes("batch") && tag.columns.includes("batch")) set("batch", v.batch);
    return tag;
  }
  // Total 100, 30 per tag → 30, 30, 30, 10. Without a total every tag has the full pack (or stays blank).
  function plan(total, pack, count) {
    const n = count || (total && pack ? Math.ceil(total / pack) : 1), out = [];
    if (!pack && total) return n === 1 ? [total] : Array(n).fill("");
    let left = total;
    for (let i = 0; i < n; i++) { if (total === null) out.push(pack ?? ""); else { const q = i === n - 1 ? Math.max(0, left) : Math.min(pack, left); out.push(q); left -= q; } }
    return out;
  }

  // ---------- editing on the paper ----------
  function bindPaper(box, tag, one, changed) {
    P.fit(box);
    const fit = () => { const p = box.querySelector(".paper"); if (p) { p.style.zoom = 1; p.style.zoom = Math.min(1, Math.max(.72, (box.clientWidth - 22) / p.offsetWidth)); } };
    fit();
    box.oninput = (e) => {
      const el = e.target.closest("[data-f]"); if (!el) return;
      const text = clean(el.innerText), f = el.dataset.f.split(".");
      if (f[0] !== "rows") { if (tag[f[0]] !== undefined || f[0]) tag[f[0]] = text; }
      else {
        const i = +f[1]; while (tag.rows.length <= i) { tag.rows.push({}); tag.blankRows = Math.max(0, tag.blankRows - 1); }
        const iso = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
        tag.rows[i][f[2]] = f[2] === "date" ? (iso ? `${iso[3]}-${iso[2].padStart(2, "0")}-${iso[1].padStart(2, "0")}` : /_/.test(text) ? "" : text) : text;
      }
      changed?.(f);
    };
    box.onkeydown = (e) => { if (e.key === "Enter" && e.target.closest("[data-f]")) { e.preventDefault(); e.target.blur(); } else if ((e.key === " " || e.key === "Enter") && e.target.closest("[data-model]")) { e.preventDefault(); e.target.click(); } };
    box.onpaste = (e) => { if (!e.target.closest("[data-f]")) return; e.preventDefault(); document.execCommand("insertText", false, clean(e.clipboardData.getData("text/plain"))); };
    box.onclick = (e) => { const m = e.target.closest("[data-model]"); if (!m) return; tag.model = tag.model === m.dataset.model ? "" : m.dataset.model; changed?.(["model"]); box.querySelectorAll("[data-model]").forEach((x) => { const on = x.dataset.model === tag.model; x.firstChild.textContent = on ? "✓" : ""; x.setAttribute("aria-checked", on); }); };
  }
  async function drawPaper(box, tag, one, edit, changed) {
    box.innerHTML = P.html(tag, one, { edit, photo: tag.photoId ? await photo(tag.photoId) : "" });
    bindPaper(box, tag, one, changed);
  }

  // ---------- printing and Excel ----------
  async function sheets(tags) { return Promise.all(tags.map(async (t) => ({ ...t, no: Number(t.no), total: Number(t.total), photo: await photo(t.tag.photoId) }))); }
  async function printTags(tags) {
    say("กำลังเตรียมพิมพ์… / Preparing to print…");
    $("g-print").innerHTML = P.pages(await sheets(tags));
    await Promise.all([...$("g-print").querySelectorAll("img")].map((i) => i.decode().catch(() => {})));
    $("g-print").className = "measure"; P.fit($("g-print")); $("g-print").className = "";
    say(""); window.print();
  }
  async function excelTags(tags) {
    say("กำลังสร้างไฟล์ Excel… / Making the Excel file…");
    try {
      const a = document.createElement("a"); a.href = URL.createObjectURL(await P.excel(await sheets(tags)));
      a.download = `JRTL-tag-${tags[0].tag.partNo.replace(/[^\w-]+/g, "_") || "blank"}-${tags.length > 1 ? tags[0].setId : tags[0].id}.xlsx`; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000); say("ดาวน์โหลดแล้ว เปิดแก้ไขใน Excel ได้ / Downloaded, you can edit it in Excel", "success");
    } catch { say("สร้างไฟล์ Excel ไม่ได้ / Could not make the Excel file", "error"); }
  }
  const outputs = (id) => `<button type="button" class="rp-btn rp-btn-primary" data-do="print" data-id="${esc(id)}">🖨 พิมพ์ใบแท็ก / Print tags</button><button type="button" class="rp-btn" data-do="excel" data-id="${esc(id)}">ดาวน์โหลด Excel (แก้ไขได้) / Download Excel (editable)</button>`;

  // ---------- tab: new tags ----------
  const asked = Q.get("part") ? { part: clean(Q.get("part")), name: clean(Q.get("name")), step: clean(Q.get("step")), machine: clean(Q.get("machine")), date: Q.get("date") || "", shift: Q.get("shift") || "", qty: Q.get("qty") || "", all: Q.get("all") || "", by: clean(Q.get("by")), sub: Q.get("sub") || "", order: clean(Q.get("order")) } : null;
  let draft = null; // { form, tag, v, edited }
  const letter = (shift, label) => !/D\s*\/\s*N/i.test(label || "D/N") ? "" : shift === "day" ? "D" : shift === "night" ? "N" : "";

  function pickView(list, note) {
    main.innerHTML = `<section class="rp-panel"><h2>เลือกงานที่จะทำแท็ก / Choose the part</h2>${note ? `<p class="tg-warn">${note}</p>` : ""}
      <div class="tg-row"><label class="rp-field grow"><span>ค้นหา Part No. หรือชื่องาน / Search part no. or name</span><input type="search" id="p-find" autocomplete="off"></label>
      <label class="rp-field"><span>กลุ่ม / Group</span><select id="p-group"><option value="">ทุกกลุ่ม / All groups</option>${[...new Set(forms.filter((t) => t.active).map((t) => t.group))].filter(Boolean).sort().map((g) => `<option>${esc(g)}</option>`).join("")}</select></label></div>
      <div class="tg-list" id="p-list"></div></section>`;
    const draw = () => {
      const q = key($("p-find").value), g = $("p-group").value;
      const show = (list && !q && !g ? list : forms.filter((t) => t.active && (!g || t.group === g) && (!q || key(t.partNo + t.productName).includes(q)))).slice().sort((a, b) => (key(b.partNo) === "BLANK") - (key(a.partNo) === "BLANK"));
      $("p-list").innerHTML = show.map(item).join("") || `<p class="tg-hint">${forms.length ? "ไม่พบแบบใบแท็ก ใช้ “ใบเปล่า” แล้วพิมพ์ Part No. เองได้ / No form found: use the blank form and type the part no." : "กำลังโหลดแบบใบแท็ก… / Loading tag forms…"}</p>`;
    };
    $("p-find").oninput = $("p-group").oninput = draw; draw();
    $("p-list").onclick = (e) => { const b = e.target.closest("[data-form]"); if (b) startDraft(forms.find((t) => t.id === b.dataset.form)); };
  }
  const item = (t) => `<button type="button" class="tg-item${t.active ? "" : " off"}" data-form="${esc(t.id)}"><span><b>${esc(t.partNo)}</b><small>${esc([t.productName, t.label].filter(Boolean).join(" · "))}</small><small>${esc(t.group)} · ${esc(stepsOf(t).map((s) => s.text).join(" → ") || "—")}</small></span>${t.active ? "" : '<span class="tg-pill bad">ปิดใช้ / Off</span>'}${t.packQty ? `<span class="tg-pill">${esc(t.packQty)} ชิ้นต่อใบ / pcs per tag</span>` : ""}</button>`;

  function startDraft(form, fallback) {
    const a = asked && (fallback || matches(asked.part).includes(form) || key(form.partNo) === "BLANK") ? asked : null, blank = key(form.partNo) === "BLANK";
    const row = guessRow(form, a?.step, a?.machine || "");
    const v = { date: a?.date || today(), shift: a ? letter(a.shift, form.shiftLabel) : "", machine: a?.machine || (/^[\/-]?$/.test(clean(form.rows[row]?.machine).replace("↑", "")) ? "" : form.rows[row].machine), operator: a?.by || (session.employee ? `${session.displayName} (${session.username})` : ""), inspector: "", order: a?.order || "", batch: "", row, model: "", sub: a?.sub || "" };
    if (blank) { v.partNo = a?.part || ""; v.productName = a?.name || ""; }
    draft = { form, v, total: a && isQty(a.qty) ? a.qty : "", pack: form.packQty, count: "", by: session.displayName ? clean(session.employee ? `${session.displayName} (${session.username})` : session.displayName) : a?.by || store.get(BY), edited: false, requestId: "" };
    draft.tag = tagFrom(form, v); draftView(a, blank);
  }
  function qtys() {
    const total = qtyOf(draft.total), pack = qtyOf(draft.pack), count = qtyOf(draft.count);
    return plan(total, pack, count ? Math.min(count, 500) : null);
  }
  function draftView(a, blank) {
    const { form, v } = draft, field = (id, label, value, extra = "") => `<label class="rp-field"><span>${label}</span><input id="${id}" value="${esc(value)}" autocomplete="off" ${extra}></label>`;
    const ab = !/D\s*\/\s*N/i.test(form.shiftLabel || "D/N");
    main.innerHTML = `<section class="rp-panel"><div class="tg-chosen"><div><b>${esc(blank ? a?.part || "ใบเปล่า / Blank form" : form.partNo)}</b><span>${esc(blank ? a?.name || "" : [form.productName, form.label].filter(Boolean).join(" · "))}</span></div><button type="button" class="rp-btn" id="d-change">เปลี่ยนงาน / Change part</button></div><p class="tg-warn" id="d-before" hidden></p></section>
      <section class="rp-panel"><h2>ข้อมูลบนใบแท็ก / Tag details</h2><div class="rp-grid">
        ${blank ? field("f-partNo", "Part No. <b>*</b>", v.partNo) + field("f-productName", "ชื่องาน / Product name", v.productName) : ""}
        <label class="rp-field"><span>ขั้นตอนที่ผลิตเสร็จ / Finished step</span><select id="f-row">${stepsOf(form).map((s) => `<option value="${s.i}"${s.i === v.row ? " selected" : ""}>${esc(s.text)}</option>`).join("")}</select></label>
        ${field("f-date", "วันที่ผลิต / Production date", v.date, 'type="date"')}
        <label class="rp-field"><span>กะ / Shift</span><select id="f-shift">${["", ...(ab ? ["A", "B"] : ["D", "N"])].map((x) => `<option value="${x}"${x === v.shift ? " selected" : ""}>${{ "": "— ไม่ระบุ / None —", D: "D · กลางวัน / Day", N: "N · กลางคืน / Night", A: "A", B: "B" }[x]}</option>`).join("")}</select></label>
        ${field("f-machine", "เครื่องจักร / Machine", v.machine)}${field("f-operator", "ผู้ปฏิบัติงาน / Operator", v.operator)}${field("f-inspector", "ผู้ตรวจสอบ (ถ้ามี) / Inspector (if any)", v.inspector)}
        ${field("f-order", "Production Order No. (ถ้ามี / if any)", v.order, 'placeholder="MO-"')}${field("f-batch", "Batch วัตถุดิบ (ถ้ามี) / Material batch (if any)", v.batch)}
      </div>${form.lastOrderNo ? `<p class="tg-hint">เลขออเดอร์ในไฟล์แบบเดิม / Order no. in the original file: <button type="button" class="tg-link" id="d-order">${esc(form.lastOrderNo)}</button></p>` : ""}</section>
      <section class="rp-panel"><h2>จำนวนต่อใบ / Pieces per tag</h2><div class="tg-row">
        ${field("d-total", "ยอดที่จะแบ่งลงแท็ก / Total to put on tags", draft.total, 'inputmode="numeric"')}${field("d-pack", "จำนวนต่อใบ / Pieces per tag", draft.pack, 'inputmode="numeric"')}${field("d-count", "จำนวนใบ / Number of tags", draft.count, 'inputmode="numeric"')}</div>
        ${a && isQty(a.qty) ? `<p class="tg-hint">งานดีที่ส่งแล้ว / Good output sent: <button type="button" class="tg-link" data-total="${esc(a.qty)}">รอบนี้ / this round ${fmt(a.qty)}</button>${isQty(a.all) && a.all !== a.qty ? ` · <button type="button" class="tg-link" data-total="${esc(a.all)}">รวมทั้งกะ / whole shift ${fmt(a.all)}</button>` : ""}</p>` : ""}
        <p class="tg-plan" id="d-plan"></p>${form.remark ? `<p class="tg-hint">${esc(form.remark)}</p>` : ""}</section>
      <section class="rp-panel"><h2>ตัวอย่างใบแท็ก / Preview</h2><p class="tg-hint">แตะช่องสีเหลืองเพื่อแก้ไขบนใบได้เลย เลขแท็กและ QR จะออกเมื่อกดสร้าง / Tap a yellow cell to edit it. The tag number and QR appear once the tags are created</p>
        <div class="tg-paper" id="d-paper" data-no-lang></div>
        <div class="tg-row" style="margin-top:10px">${field("d-by", "ผู้ทำแท็ก / Made by <b>*</b>", draft.by)}</div>
        <div class="tg-actions"><button type="button" class="rp-btn rp-btn-primary" id="d-make">✔ สร้างใบแท็ก / Create tags</button></div></section>`;
    const paint = () => { const list = qtys(); void drawPaper($("d-paper"), draft.tag, { qty: list[0], no: 1, total: list.length }, true, (f) => { draft.edited = true; if (f[0] === "orderNo") $("f-order").value = v.order = draft.tag.orderNo; if (f[0] === "materialBatch") $("f-batch").value = v.batch = draft.tag.materialBatch; }); };
    const planText = () => {
      const list = qtys(), bad = [draft.total, draft.pack, draft.count].some((x) => clean(x) && !isQty(x)) || (clean(draft.count) && qtyOf(draft.count) < 1) || (clean(draft.pack) && qtyOf(draft.pack) < 1);
      const runs = []; list.forEach((q) => { const r = runs.at(-1); if (r && r.q === q) r.n++; else runs.push({ q, n: 1 }); });
      const total = qtyOf(draft.total), over = total !== null && qtyOf(draft.pack) && list.at(-1) > qtyOf(draft.pack), none = total !== null && list.some((q) => q === 0);
      $("d-plan").textContent = bad ? "กรุณาใส่ตัวเลขจำนวนเต็มมากกว่า 0 / Enter whole numbers above 0" : list.length > 200 ? `${fmt(list.length)} ใบ มากเกินไป ทำได้ครั้งละไม่เกิน 200 ใบ / Too many, at most 200 tags at a time`
        : none ? "จำนวนใบมากกว่ายอด มีใบที่ได้ 0 ชิ้น / More tags than pieces: some tags would have 0"
        : `${fmt(list.length)} ใบ / tags: ${runs.map((r) => r.q === "" ? `${r.n} × ไม่ระบุจำนวน เขียนเอง / blank` : `${r.n} × ${fmt(r.q)} ชิ้น / pcs`).join(" + ")}${over ? " · ใบสุดท้ายเกินจำนวนต่อใบ / the last tag is over the pack size" : ""}`;
      return !bad && !none && list.length <= 200;
    };
    const refill = () => { const keep = draft.tag; draft.tag = tagFrom(form, v); if (draft.edited) { draft.tag.note = keep.note; draft.tag.productName = v.productName ?? keep.productName; draft.tag.partNo = v.partNo ?? keep.partNo; draft.tag.model = keep.model; } paint(); };
    for (const k of ["partNo", "productName", "row", "date", "shift", "machine", "operator", "inspector", "order", "batch"]) if ($(`f-${k}`)) $(`f-${k}`).addEventListener("change", (e) => {
      // Cells typed on the paper would be lost by filling the form again.
      if (draft.edited && k === "row" && !confirm("เปลี่ยนขั้นตอนแล้ว ข้อความที่แก้ในตารางจะกลับเป็นค่าเริ่มต้น ทำต่อหรือไม่? / Changing the step resets the cells you edited in the table. Continue?")) { e.target.value = v.row; return; }
      const val = k === "row" ? +e.target.value : clean(e.target.value);
      if (k === "row" || !draft.edited) { v[k] = val; if (k === "row") { if (!a) v.machine = $("f-machine").value = /\w/.test(form.rows[val]?.machine || "") ? form.rows[val].machine : ""; draft.edited = false; } refill(); return; }
      v[k] = val; const t = tagFrom(form, v), old = draft.tag; // keep the edited cells, change only this field
      const cell = { date: "date", shift: "shift", machine: "machine", operator: "operator", inspector: "inspector", order: "order", batch: "batch" }[k];
      if (cell && t.rows[v.row]) { const i = topOf(t.rows, v.row, cell); old.rows[i][cell] = t.rows[i][cell]; }
      for (const f of ["productionDate", "shift", "machine", "operator", "orderNo", "materialBatch", ...(blank ? ["partNo", "productName"] : [])]) old[f] = t[f];
      paint();
    });
    for (const k of ["total", "pack", "count"]) $(`d-${k}`).addEventListener("input", (e) => { draft[k] = clean(e.target.value); planText(); paint(); });
    $("d-by").addEventListener("input", (e) => { draft.by = clean(e.target.value); });
    main.querySelectorAll("[data-total]").forEach((b) => b.onclick = () => { $("d-total").value = draft.total = b.dataset.total; planText(); paint(); });
    if ($("d-order")) $("d-order").onclick = () => { $("f-order").value = form.lastOrderNo; $("f-order").dispatchEvent(new Event("change")); };
    $("d-change").onclick = () => pickView(asked ? matches(asked.part) : null);
    $("d-make").onclick = async () => {
      if (!planText()) { say($("d-plan").textContent, "error"); return; }
      if (!clean(draft.tag.partNo)) { say("กรุณาใส่ Part No. / Part No. is required", "error"); return; }
      if (!draft.by) { say("กรุณาใส่ชื่อผู้ทำแท็ก / Enter who is making the tags", "error"); $("d-by").focus(); return; }
      const btn = $("d-make"), body = { tag: draft.tag, qtys: qtys(), by: draft.by }, print = JSON.stringify(body);
      // The same request sent again after a lost answer must not make a second set.
      if (draft.sentAs !== print) { draft.sentAs = print; draft.requestId = crypto.randomUUID?.() || `${Date.now()}-${Math.random()}`; }
      btn.disabled = true; say("กำลังบันทึกใบแท็กลง Google Sheet… / Saving the tags to Google Sheet…"); store.set(BY, draft.by);
      try {
        const { tags } = await post("createPartTags", { ...body, requestId: draft.requestId });
        doneView(tags.map((t) => ({ ...t, tag: draft.tag })));
      } catch (e) { say(`สร้างใบแท็กไม่สำเร็จ / Not created: ${why(e)}`, "error"); btn.disabled = false; }
    };
    planText(); paint(); void before();
  }
  // Tags already made for the same part, step and day: warn before the same pieces are tagged twice.
  async function before() {
    const { v, tag } = draft, mine = draft; if (!v.date || !tag.partNo) return;
    try {
      const { tags } = await get({ action: "partTags", date: v.date, q: tag.partNo, limit: 300 }), same = (tags || []).filter((t) => t.status !== "void" && key(t.partNo) === key(tag.partNo) && t.step === tag.step && (!v.shift || !t.shift || t.shift === v.shift) && (!v.machine || !t.machine || t.machine === v.machine));
      if (draft !== mine || !$("d-before") || !same.length) return;
      $("d-before").hidden = false; $("d-before").textContent = `งานและขั้นตอนนี้ของวันที่ ${dmy(v.date)} ทำแท็กไปแล้ว ${same.length} ใบ รวม ${fmt(same.reduce((s, t) => s + Number(t.qty || 0), 0))} ชิ้น ระวังทำซ้ำ / Already tagged that day: ${same.length} tags, ${fmt(same.reduce((s, t) => s + Number(t.qty || 0), 0))} pcs. Check before making more`;
    } catch {}
  }
  function doneView(tags) {
    const t = tags[0]; say(`สร้างแล้ว ${tags.length} ใบ บันทึกใน Google Sheet แล้ว / ${tags.length} tags created and saved in Google Sheet`, "success");
    main.innerHTML = `<section class="rp-panel"><h2>ใบแท็กพร้อมพิมพ์ / Tags ready to print</h2><div class="tg-chosen"><div><b>${esc(t.partNo)}</b><span>${esc(t.setId)} · ${tags.length} ใบ / tags · ${fmt(tags.reduce((s, x) => s + Number(x.qty || 0), 0))} ชิ้น / pcs</span></div></div>
      <div class="tg-actions">${outputs(t.setId)}<button type="button" class="rp-btn" id="n-more">+ ทำแท็กงานอื่น / More tags</button></div></section>
      <section class="rp-panel"><div class="tg-paper" id="n-paper" data-no-lang></div></section>`;
    main.onclick = (e) => { const b = e.target.closest("[data-do]"); if (b) void (b.dataset.do === "print" ? printTags(tags) : excelTags(tags)); };
    $("n-more").onclick = () => { main.onclick = null; say(""); pickView(); };
    void drawPaper($("n-paper"), t.tag, { ...t, no: Number(t.no), total: Number(t.total) }, false); scrollTo({ top: 0 });
  }
  async function newTab() {
    main.onclick = null;
    if (!asked) { pickView(); if (!fresh) { await loading; if ($("p-list")) pickView(); } return; }
    if (!forms.length || !fresh) { main.innerHTML = '<section class="rp-panel"><p class="tg-hint">กำลังโหลดแบบใบแท็ก… / Loading tag forms…</p></section>'; try { await loading; } catch (e) { if (!forms.length) throw e; } }
    const found = matches(asked.part), blank = forms.find((t) => key(t.partNo) === "BLANK");
    if (found.length === 1) startDraft(found[0]);
    else if (found.length) pickView(found, `Part ${esc(asked.part)} มีแบบใบแท็กมากกว่า 1 แบบ กรุณาเลือก / This part has more than one form, please choose`);
    else if (blank) { startDraft(blank, true); say("งานนี้ยังไม่มีแบบใบแท็ก ใช้ใบเปล่าให้ก่อน / This part has no tag form yet, so the blank form is used"); }
    else pickView();
  }

  // ---------- tab: tags made ----------
  async function madeTab() {
    main.onclick = null;
    main.innerHTML = `<section class="rp-panel"><div class="tg-row"><label class="rp-field"><span>วันที่ผลิต / Production date</span><input type="date" id="m-date"></label><label class="rp-field grow"><span>ค้นหาเลขแท็ก Part No. ออเดอร์ / Search tag, part or order no.</span><input type="search" id="m-find" autocomplete="off"></label><button type="button" class="rp-btn" id="m-go">ค้นหา / Search</button></div><div class="tg-list" id="m-list"></div></section>`;
    let req = 0;
    const load = async () => {
      const mine = ++req; $("m-list").innerHTML = '<p class="tg-hint">กำลังโหลด… / Loading…</p>';
      try {
        const { tags } = await get({ action: "partTags", date: $("m-date").value, q: clean($("m-find").value), limit: 300 }); if (mine !== req || !$("m-list")) return;
        const sets = new Map(); (tags || []).forEach((t) => { if (!sets.has(t.setId)) sets.set(t.setId, []); sets.get(t.setId).push(t); });
        $("m-list").innerHTML = [...sets.values()].map((l) => { const t = l[0], live = l.filter((x) => x.status !== "void"); return `<div class="tg-item" style="cursor:default;flex-wrap:wrap"><span><b>${esc(t.partNo)}</b><small>${esc(t.setId)} · ${esc([t.step, t.machine, dmy(t.productionDate), t.shift].filter(Boolean).join(" · "))}</small><small>ผู้ทำแท็ก / Made by ${esc(t.createdBy)} · ${esc(t.createdAt.slice(0, 16).replace("T", " "))}</small></span><span class="tg-pill${live.length ? "" : " bad"}">${live.length ? `${live.length} ใบ / tags · ${fmt(live.reduce((s, x) => s + Number(x.qty || 0), 0))} ชิ้น / pcs` : "ยกเลิก / Cancelled"}</span><a class="rp-btn" href="?id=${encodeURIComponent(l.at(-1).id)}">เปิด / Open</a>${live.length ? `<button type="button" class="rp-btn" data-do="print" data-id="${esc(t.setId)}">พิมพ์ซ้ำ / Reprint</button><button type="button" class="rp-btn" data-do="excel" data-id="${esc(t.setId)}">Excel</button>` : ""}</div>`; }).join("") || '<p class="tg-hint">ยังไม่มีใบแท็กตามที่เลือก / No tags for this selection</p>';
      } catch (e) { if (mine === req && $("m-list")) $("m-list").innerHTML = `<p class="tg-hint">${esc(why(e))}</p>`; }
    };
    $("m-go").onclick = load; $("m-date").onchange = load; $("m-find").onkeydown = (e) => { if (e.key === "Enter") void load(); };
    main.onclick = async (e) => {
      const b = e.target.closest("[data-do]"); if (!b) return; b.disabled = true; say("กำลังโหลดใบแท็ก… / Loading the tags…");
      try { const { tags } = await get({ action: "partTags", set: b.dataset.id }), live = tags.filter((t) => t.status !== "void" && t.tag); await (b.dataset.do === "print" ? printTags(live) : excelTags(live)); } catch (x) { say(why(x), "error"); } finally { b.disabled = false; }
    };
    await load();
  }

  // ---------- one tag (scanned QR) ----------
  async function tagView(id) {
    $("g-tabs").hidden = false; main.onclick = null; main.innerHTML = '<section class="rp-panel"><p class="tg-hint">กำลังเปิดใบแท็ก… / Opening the tag…</p></section>';
    let t; try { t = (await get({ action: "partTag", id })).tag; } catch (e) { main.innerHTML = `<section class="rp-panel"><p class="tg-warn">${esc(why(e))}</p><button type="button" class="rp-btn" id="t-again">ลองอีกครั้ง / Try again</button></section>`; $("t-again").onclick = () => void tagView(id); return; }
    if (!t || !t.tag) { main.innerHTML = `<section class="rp-panel"><p class="tg-warn">ไม่พบใบแท็กเลข ${esc(id)} / Tag ${esc(id)} was not found</p></section>`; return; }
    show(t, false);
  }
  function show(t, edit) {
    const off = t.status === "void", tag = structuredClone(t.tag), fact = (a, b) => `<div><span>${a}</span><b>${esc(b || "—")}</b></div>`;
    $("g-title").hidden = false; $("g-title").textContent = t.id;
    main.innerHTML = `<section class="rp-panel"><div class="tg-chosen"><div><b>${esc(t.partNo)}</b><span>${esc(t.productName)}</span></div>${off ? '<span class="tg-pill bad">ยกเลิกแล้ว ห้ามใช้ / Cancelled, do not use</span>' : ""}</div>
      <div class="tg-facts" style="margin-top:10px">${fact("จำนวน / Quantity", t.qty === "" ? "" : fmt(t.qty))}${fact("ใบที่ / Tag", `${t.no} / ${t.total}`)}${fact("ขั้นตอน / Step", t.step)}${fact("เครื่อง / Machine", t.machine)}${fact("วันที่ผลิต / Production date", `${dmy(t.productionDate)}${t.shift ? ` · ${t.shift}` : ""}`)}${fact("ผู้ปฏิบัติงาน / Operator", t.operator)}${fact("Production Order No.", t.orderNo)}${fact("Batch วัตถุดิบ / Material batch", t.materialBatch)}${fact("ผู้ทำแท็ก / Made by", `${t.createdBy} · ${t.createdAt.slice(0, 16).replace("T", " ")}`)}${t.updatedAt ? fact("แก้ไขล่าสุด / Last changed", `${t.updatedBy} · ${t.updatedAt.slice(0, 16).replace("T", " ")}`) : ""}</div></section>
      <section class="rp-panel"><h2>ใบแท็ก / Tag</h2>${edit ? `<p class="tg-hint">แตะช่องสีเหลืองเพื่อแก้ไข หรือเติมขั้นตอนถัดไป / Tap a yellow cell to correct it or fill in the next step</p><div class="tg-row"><label class="rp-field"><span>จำนวนในใบนี้ / Pieces on this tag</span><input id="t-qty" inputmode="numeric" value="${esc(t.qty)}"></label><label class="rp-field"><span>ผู้แก้ไข / Changed by <b>*</b></span><input id="t-by" value="${esc(session.displayName || store.get(BY))}"></label></div>` : ""}
        <div class="tg-paper" id="t-paper" data-no-lang></div>
        <div class="tg-actions">${off ? "" : edit ? '<button type="button" class="rp-btn rp-btn-primary" id="t-save">บันทึก / Save</button><button type="button" class="rp-btn" id="t-stop">ไม่บันทึก / Discard</button>' : `<button type="button" class="rp-btn rp-btn-primary" id="t-edit">แก้ไข / เติมขั้นตอนถัดไป · Edit or add next step</button>${outputs(t.id)}<button type="button" class="rp-btn" id="t-void">ยกเลิกใบแท็กนี้ / Cancel this tag</button>`}${t.productionDate ? `<a class="rp-btn" href="./warehouse-report.html?date=${encodeURIComponent(t.productionDate)}">ดูยอดผลิตวันนั้น / That day's output</a>` : ""}</div></section>`;
    const one = { id: t.id, qty: t.qty, no: Number(t.no), total: Number(t.total) };
    const put = () => void drawPaper($("t-paper"), tag, one, edit); put();
    main.onclick = (e) => { const b = e.target.closest("[data-do]"); if (b) void (b.dataset.do === "print" ? printTags([t]) : excelTags([t])); };
    if ($("t-edit")) $("t-edit").onclick = () => { say(""); show(t, true); };
    if ($("t-stop")) $("t-stop").onclick = () => { say(""); show(t, false); };
    if (edit) $("t-qty").oninput = (e) => { one.qty = clean(e.target.value); put(); };
    const send = async (payload, btn, done) => {
      btn.disabled = true; say("กำลังบันทึก… / Saving…");
      try { const { tag: next } = await post("updatePartTag", { id: t.id, ...payload }); say(done, "success"); show(next, false); }
      catch (e) { say(`บันทึกไม่สำเร็จ / Not saved: ${why(e)}`, "error"); btn.disabled = false; }
    };
    if ($("t-save")) $("t-save").onclick = (e) => {
      const by = clean($("t-by").value); if (!by) { say("กรุณาใส่ชื่อผู้แก้ไข / Enter your name", "error"); return; }
      if (one.qty !== "" && !isQty(one.qty)) { say("จำนวนต้องเป็นเลขจำนวนเต็ม / Quantity must be a whole number", "error"); return; }
      store.set(BY, by); void send({ tag, qty: one.qty, by, seenUpdatedAt: t.updatedAt }, e.target, "บันทึกแล้ว / Saved");
    };
    if ($("t-void")) $("t-void").onclick = (e) => {
      const by = clean(session.displayName || store.get(BY) || prompt("ชื่อผู้ยกเลิก / Your name")); if (!by || !confirm(`ยกเลิกใบแท็ก ${t.id}? ใบที่พิมพ์แล้วจะแสดงว่าถูกยกเลิกเมื่อสแกน / Cancel tag ${t.id}? The printed tag will show as cancelled when scanned`)) return;
      void send({ void: true, by }, e.target, "ยกเลิกใบแท็กแล้ว / Tag cancelled");
    };
  }

  // ---------- tab: tag forms ----------
  async function formsTab() {
    main.onclick = null;
    if (!fresh) { main.innerHTML = '<section class="rp-panel"><p class="tg-hint">กำลังโหลดแบบใบแท็ก… / Loading tag forms…</p></section>'; await loading; }
    main.innerHTML = `<section class="rp-panel"><div class="tg-row"><label class="rp-field grow"><span>ค้นหาแบบ / Search forms</span><input type="search" id="o-find" autocomplete="off"></label><button type="button" class="rp-btn rp-btn-primary" id="o-new">+ แบบใหม่ / New form</button></div><p class="tg-hint">ทั้งหมด ${forms.length} แบบ เก็บใน Google Sheet แท็บ “ใบแท็ก-แบบ” และ “ใบแท็ก-ขั้นตอน” แก้ในชีตได้เช่นกัน / ${forms.length} forms, kept in Google Sheet, where they can be edited too</p><div class="tg-list" id="o-list"></div></section>`;
    const draw = () => { const q = key($("o-find").value); $("o-list").innerHTML = forms.filter((t) => !q || key(t.partNo + t.productName).includes(q)).map(item).join("") || '<p class="tg-hint">ไม่พบ / Not found</p>'; };
    $("o-find").oninput = draw; draw();
    $("o-list").onclick = (e) => { const b = e.target.closest("[data-form]"); if (b) formView(structuredClone(forms.find((t) => t.id === b.dataset.form))); };
    $("o-new").onclick = () => formView({ id: "", active: true, group: "", partNo: "", productName: "", label: "", form: "tracking", packQty: "", perPage: 3, topRows: "batch", columns: "batch,order", shiftLabel: "Shift D/N", blankRows: 5, note: "", remark: "", photoId: "", lastOrderNo: "", rows: [{ process: "stamping" }] });
  }
  const COLS = [["process", "ขั้นตอน / Process"], ["sub", "ขั้นย่อย / Sub-step"], ["name", "ชื่อชิ้นส่วน / Assembly name"], ["part", "เลขชิ้นส่วน / Assembly no."], ["machine", "เครื่อง / Machine"], ["qty", "จำนวน / Qty"]];
  function formView(t) {
    let newPhoto = ""; say("");
    const f = (k, label, extra = "") => `<label class="rp-field"><span>${label}</span><input data-k="${k}" value="${esc(t[k])}" autocomplete="off" ${extra}></label>`;
    const sel = (k, label, opts) => `<label class="rp-field"><span>${label}</span><select data-k="${k}">${opts.map(([v, n]) => `<option value="${v}"${String(t[k]) === v ? " selected" : ""}>${n}</option>`).join("")}</select></label>`;
    main.innerHTML = `<section class="rp-panel"><h2>${t.id ? "แก้ไขแบบใบแท็ก / Edit tag form" : "แบบใบแท็กใหม่ / New tag form"}</h2><div class="rp-grid">
        ${f("partNo", "Part No. <b>*</b>")}${f("productName", "ชื่องาน / Product name")}${f("group", "กลุ่ม / Group", 'list="o-groups"')}${f("label", "สีหรือข้อความกำกับ / Colour or label")}
        ${sel("form", "แบบฟอร์ม / Form", [["tracking", "JR Quality Tracking List"], ["flow", "Initial Flow Management (มีรูป / with picture)"]])}${f("packQty", "จำนวนต่อใบ / Pieces per tag", 'inputmode="numeric"')}
        ${sel("perPage", "ใบต่อ A4 / Tags per A4", [["1", "1"], ["2", "2"], ["3", "3"], ["4", "4"]])}${f("blankRows", "บรรทัดว่าง / Blank lines", 'inputmode="numeric"')}${f("note", "Note ท้ายใบ / Note")}
      </div><datalist id="o-groups">${[...new Set(forms.map((x) => x.group))].map((g) => `<option value="${esc(g)}">`).join("")}</datalist>
      <label class="tg-check"><input type="checkbox" id="o-active"${t.active ? " checked" : ""}>เปิดให้ใช้งาน / In use</label></section>
      <section class="rp-panel"><h2>ขั้นตอนบนใบ / Steps on the tag</h2><p class="tg-hint">ใส่ ↑ ในช่องที่รวมกับช่องบน / Put ↑ in a cell that is joined with the one above</p><div class="tg-scroll" id="o-rows"></div><div class="tg-actions"><button type="button" class="rp-btn" id="o-add">+ เพิ่มขั้นตอน / Add step</button></div></section>
      <section class="rp-panel" id="o-pic"><h2>รูปชิ้นงาน / Part picture</h2><label class="rp-field"><span>เลือกรูปใหม่ (ถ้าต้องการเปลี่ยน) / Choose a new picture (to replace it)</span><input type="file" id="o-file" accept="image/*"></label></section>
      <section class="rp-panel"><h2>ตัวอย่าง / Preview</h2><div class="tg-paper" id="o-paper" data-no-lang></div><div class="tg-row" style="margin-top:10px"><label class="rp-field"><span>ผู้แก้ไข / Changed by <b>*</b></span><input id="o-by" value="${esc(session.displayName || store.get(BY))}"></label></div>
        <div class="tg-actions"><button type="button" class="rp-btn rp-btn-primary" id="o-save">บันทึกแบบ / Save form</button><button type="button" class="rp-btn" id="o-back">กลับ ไม่บันทึก / Back without saving</button></div></section>`;
    const paint = async () => { $("o-pic").hidden = t.form !== "flow"; const pic = newPhoto || await photo(t.photoId); if (!$("o-paper")) return; $("o-paper").innerHTML = P.html({ ...t, blankRows: Number(t.blankRows) || 0 }, { qty: "" }, { photo: pic }); bindPaper($("o-paper"), t, {}); };
    const rows = () => { $("o-rows").innerHTML = `<table class="tg-rows"><thead><tr><th>#</th>${COLS.map(([, n]) => `<th>${n}</th>`).join("")}<th></th></tr></thead><tbody>${t.rows.map((r, i) => `<tr><td>${i + 1}</td>${COLS.map(([k, n]) => `<td><input data-r="${i}" data-c="${k}" value="${esc(r[k])}" aria-label="${n} ${i + 1}"></td>`).join("")}<td><button type="button" class="rp-icon" data-del="${i}" aria-label="ลบขั้นตอน ${i + 1} / Remove step ${i + 1}">✕</button></td></tr>`).join("")}</tbody></table>`; };
    rows(); void paint();
    main.onchange = (e) => {
      const el = e.target;
      if (el.dataset.k) t[el.dataset.k] = clean(el.value); else if (el.dataset.c) t.rows[+el.dataset.r][el.dataset.c] = clean(el.value); else if (el.id === "o-active") t.active = el.checked;
      else if (el.id === "o-file" && el.files[0]) { void shrink(el.files[0]).then((d) => { newPhoto = d; void paint(); }).catch(() => say("เปิดรูปนี้ไม่ได้ / This picture cannot be opened", "error")); return; } else return;
      void paint();
    };
    main.onclick = (e) => { const d = e.target.closest("[data-del]"); if (d && t.rows.length > 1) { t.rows.splice(+d.dataset.del, 1); rows(); void paint(); } };
    const leave = () => { main.onchange = main.onclick = null; void formsTab(); };
    $("o-add").onclick = () => { if (t.rows.length < 20) { t.rows.push({ process: "" }); t.blankRows = Math.max(0, Number(t.blankRows || 0) - 1); main.querySelector('[data-k="blankRows"]').value = t.blankRows; rows(); void paint(); } };
    $("o-back").onclick = leave;
    $("o-save").onclick = async (e) => {
      const by = clean($("o-by").value); if (!t.partNo || !by) { say(t.partNo ? "กรุณาใส่ชื่อผู้แก้ไข / Enter your name" : "กรุณาใส่ Part No. / Part No. is required", "error"); return; }
      if (t.packQty && !isQty(t.packQty)) { say("จำนวนต่อใบต้องเป็นเลขจำนวนเต็ม / Pieces per tag must be a whole number", "error"); return; }
      e.target.disabled = true; say("กำลังบันทึก… / Saving…"); store.set(BY, by);
      try {
        const { template } = await post("savePartTagTemplate", { template: t, photo: newPhoto || undefined, by });
        const at = forms.findIndex((x) => x.id === template.id); if (at < 0) forms.push(template); else forms[at] = template; store.set(TPL, JSON.stringify(forms));
        leave(); say("บันทึกแบบแล้ว / Form saved", "success");
      } catch (x) { say(`บันทึกไม่สำเร็จ / Not saved: ${why(x)}`, "error"); e.target.disabled = false; }
    };
  }
  async function shrink(file) {
    const img = new Image(), url = URL.createObjectURL(file);
    try {
      await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
      for (let side = 420, q = .85; ; side *= .85, q -= .08) {
        const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas"), g = c.getContext("2d");
        c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k)); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        const d = c.toDataURL("image/jpeg", Math.max(.4, q)); if (d.length < 44000) return d;
      }
    } finally { URL.revokeObjectURL(url); }
  }

  // ---------- start ----------
  const TABS = { new: newTab, made: madeTab, forms: formsTab };
  async function open(tab) {
    say(""); main.onchange = null; $("g-title").hidden = true;
    document.querySelectorAll("#g-tabs button").forEach((b) => b.setAttribute("aria-current", b.dataset.tab === tab));
    try { await TABS[tab](); } catch (e) { say(why(e), "error"); }
  }
  // Employees who sign in with their ID make and reprint tags; the forms are kept by the office.
  if (session.employee) document.querySelector('[data-tab="forms"]').hidden = true;
  $("g-tabs").onclick = (e) => { const b = e.target.closest("[data-tab]"); if (b) void open(b.dataset.tab); };
  if (asked && history.length > 1 && /machine-time-sheet/.test(document.referrer)) { $("g-back").textContent = "← กลับใบลงเวลา / Back to time sheet"; $("g-back").onclick = (e) => { e.preventDefault(); history.back(); }; }
  if (Q.get("id")) void tagView(clean(Q.get("id")).toUpperCase()); else void open(TABS[Q.get("tab")] ? Q.get("tab") : "new");
})();
