// Per-machine 2-hour monitor: output against a target for every 2-hour block of the shift,
// read from the time sheet records (machine-time-sheet.html). Refreshes every minute so it
// can stay open on a screen beside the machine.
(() => {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const BLOCK_MIN = 120;
  // Target per block = speed × cavity × available minutes × 85% (the same factor as Dashboard targets).
  // Available minutes = 120 minus planned stops (X) and meeting / 5S / shift change (H).
  const TARGET_FACTOR = 0.85;
  const PLANNED_CODES = ["X", "H"];
  const REFRESH_MS = 60000;
  const CODES = {
    A: ["ผลิตงาน", "Run"], B: ["เปลี่ยนรุ่น", "Changeover"], C: ["ตรวจสอบ", "Inspection"], D: ["ซ่อมเครื่อง", "Machine repair"],
    E: ["ซ่อมแม่พิมพ์", "Mold repair"], F: ["เปลี่ยนวัตถุดิบ", "Material change"], G: ["หยุดไม่ทราบสาเหตุ", "Unknown stop"],
    H: ["ประชุม / 5S / เปลี่ยนกะ", "Meeting / 5S / shift change"], X: ["หยุดตามแผน", "Planned stop"], N: ["ทดลองงานใหม่", "New model trial"],
  };

  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const clean = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
  const num = (v) => { const n = Number(String(v ?? "").replace(/,/g, "")); return Number.isFinite(n) ? n : 0; };
  const fmt = (v) => Math.round(v).toLocaleString("en-US");
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = (v) => String(v).padStart(2, "0");
  const clockOf = (m) => `${pad(Math.floor(((m % 1440) + 1440) % 1440 / 60))}:${pad(((m % 1440) + 1440) % 1440 % 60)}`;
  const minutesOf = (t) => { const m = String(t || "").match(/^(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
  const bkk = (d = new Date()) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
    return { date: `${p.year}-${p.month}-${p.day}`, minute: +p.hour * 60 + +p.minute, time: `${p.hour}:${p.minute}` };
  };
  const currentShift = () => {
    const now = bkk();
    if (now.minute >= 480 && now.minute < 1200) return { date: now.date, shift: "day" };
    if (now.minute >= 1200) return { date: now.date, shift: "night" };
    return { date: bkk(new Date(Date.now() - 864e5)).date, shift: "night" };
  };
  const parseCsv = (csv) => {
    const out = []; let row = [], field = "", q = false;
    for (let i = 0; i < csv.length; i++) { const ch = csv[i];
      if (q) { if (ch === '"' && csv[i + 1] === '"') { field += '"'; i++; } else if (ch === '"') q = false; else field += ch; }
      else if (ch === '"') q = true;
      else if (ch === "," ) { row.push(field); field = ""; }
      else if (ch === "\n" || ch === "\r") { if (ch === "\r" && csv[i + 1] === "\n") i++; row.push(field); if (row.some(Boolean)) out.push(row); row = []; field = ""; }
      else field += ch; }
    row.push(field); if (row.some(Boolean)) out.push(row);
    const hd = (out.shift() || []).map((x) => x.replace(/^﻿/, ""));
    return out.map((v) => Object.fromEntries(hd.map((k, i) => [k, v[i] || ""])));
  };

  // embed=1: shown inside the dashboard (dashboard-2h-monitor.js) — compact header, reports its height.
  const embed = params.get("embed") === "1";
  if (embed) document.documentElement.classList.add("mon-embed");
  const SAVED_KEY = "jrtl-2h-monitor-machine";
  const saved = () => { try { return JSON.parse(localStorage.getItem(SAVED_KEY) || "null") || {}; } catch { return {}; } };
  let machines = [], products = [], machine = { id: clean(params.get("id")), name: clean(params.get("name")) };
  if (!machine.id && !machine.name) machine = { id: clean(saved().id), name: clean(saved().name) };
  let rows = [], source = "", loadedAt = null, loading = false, request = 0;

  const base = (shift) => shift === "night" ? 1200 : 480;
  const blockIndex = (startTime, shift) => {
    const m = minutesOf(startTime); if (m === null) return -1;
    const off = (m - base(shift) + 1440) % 1440;
    return off < 720 ? Math.floor(off / BLOCK_MIN) : -1;
  };

  async function fetchRows(date, shift) {
    const ask = async (action) => {
      const url = new URL(API);
      Object.entries({ action, machineId: machine.id, machineName: machine.name, date, shift }).forEach(([k, v]) => url.searchParams.set(k, v));
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 45000);
      try { const ans = await (await fetch(url, { cache: "no-store", signal: ctl.signal })).json(); if (ans.ok === false) throw new Error(ans.error || "error"); return ans; }
      finally { clearTimeout(t); }
    };
    // New submissions are in the 2-hour block sheet; ones sent before it existed are only in the
    // older per-interval sheet (quantities on the first row of each submission). Use both, never the same submission twice.
    const [blocks, legacy] = await Promise.all([ask("shiftBlocks").catch(() => ({})), ask("timeSheetStatus")]);
    const blockRows = Array.isArray(blocks.rows) ? blocks.rows : [];
    const seen = new Set(blockRows.map((r) => clean(r.submissionId)).filter(Boolean));
    const older = (legacy.entries || []).filter((r) => !seen.has(clean(r.submissionId)));
    return { rows: blockRows.concat(older), source: older.length ? "legacy" : "blocks" };
  }

  // Sums the records into the six blocks of the shift.
  function summarize(list, shift) {
    const blocks = Array.from({ length: 6 }, (_, i) => {
      const from = base(shift) + i * BLOCK_MIN;
      return { i, from, label: `${clockOf(from)}–${clockOf(from + BLOCK_MIN)}`, good: 0, ng: 0, test: 0, codes: {}, runMin: 0, speedMin: 0, cavity: 0, parts: new Set(), rows: 0, users: new Set() };
    });
    for (const r of list) {
      let i = -1;
      const lbl = clean(r.block).match(/^(\d{1,2}:\d{2})/);
      if (lbl) i = blockIndex(lbl[1], shift);
      if (i < 0) i = blockIndex(r.startTime, shift);
      if (i < 0) continue;
      const b = blocks[i], code = clean(r.activityCode).toUpperCase(), min = num(r.minutes);
      b.rows++; b.good += num(r.goodQty); b.ng += num(r.ngQty); b.test += num(r.testQty);
      b.codes[code] = (b.codes[code] || 0) + min;
      if (code === "A" && num(r.machineSpeed) > 0) { b.runMin += min; b.speedMin += num(r.machineSpeed) * min; }
      if (num(r.cavityQty) > 0) b.cavity = num(r.cavityQty);
      if (clean(r.partNo)) b.parts.add(clean(r.partNo) + (clean(r.productName) ? ` · ${clean(r.productName)}` : ""));
      if (clean(r.entryUser)) b.users.add(clean(r.entryUser));
    }
    // Speed and cavity: the block's own run, otherwise the nearest block before (or after) it,
    // otherwise the last run of this machine from the product list.
    const own = blocks.map((b) => b.runMin > 0 ? { speed: b.speedMin / b.runMin, cavity: b.cavity || 0 } : null);
    const fallback = (() => {
      const p = [...products].filter((x) => num(x.machineSpeed) > 0).sort((a, b) => String(b.lastDate).localeCompare(String(a.lastDate)))[0];
      return p ? { speed: num(p.machineSpeed), cavity: num(p.cavityQty) || 1, part: p.partNo } : null;
    })();
    blocks.forEach((b, i) => {
      let spec = own[i];
      for (let k = i - 1; !spec && k >= 0; k--) spec = own[k];
      for (let k = i + 1; !spec && k < 6; k++) spec = own[k];
      b.estimated = !own[i];
      if (spec && !spec.cavity) spec = { ...spec, cavity: blocks.find((x) => x.cavity)?.cavity || 1 };
      if (!spec && fallback) { spec = fallback; b.fromProducts = true; }
      b.speed = spec ? spec.speed : 0; b.cavityUsed = spec ? spec.cavity || 1 : 0;
      const planned = PLANNED_CODES.reduce((a, c) => a + (b.codes[c] || 0), 0);
      b.available = Math.max(0, BLOCK_MIN - planned);
      b.target = b.speed > 0 ? Math.round(b.speed * b.cavityUsed * b.available * TARGET_FACTOR) : null;
      b.output = b.good + b.ng;
      b.stops = Object.entries(b.codes).filter(([c, m]) => c !== "A" && m > 0).sort((x, y) => y[1] - x[1]);
    });
    return blocks;
  }

  function stateOf(b, date, shift) {
    const now = bkk(), cur = currentShift();
    if (date !== cur.date || shift !== cur.shift) {
      // A past shift is over; a future one has not started.
      const past = `${date}${shift === "night" ? "2" : "1"}` < `${cur.date}${cur.shift === "night" ? "2" : "1"}`;
      return past ? (b.rows ? "done" : "missing") : "future";
    }
    const off = (now.minute - base(shift) + 1440) % 1440, start = b.i * BLOCK_MIN;
    if (off < start) return "future";
    if (off < start + BLOCK_MIN) return "current";
    return b.rows ? "done" : "missing";
  }
  const STATE_TEXT = { done: "ส่งยอดแล้ว / Submitted", missing: "ยังไม่ส่งยอด / Not submitted", current: "ช่วงปัจจุบัน / Now", future: "ยังไม่ถึง / Upcoming" };
  const tone = (pct) => pct === null ? "none" : pct >= 1 ? "good" : pct >= 0.85 ? "warn" : "bad";

  function render() {
    const date = $("m-date").value, shift = $("m-shift").value;
    const blocks = summarize(rows, shift), now = bkk(), cur = currentShift();
    const live = date === cur.date && shift === cur.shift;
    const elapsed = live ? Math.min(720, (now.minute - base(shift) + 1440) % 1440) : 720;
    let toNowTarget = 0, out = 0, good = 0, ng = 0, shiftTarget = 0, submitted = 0;
    blocks.forEach((b) => {
      b.state = stateOf(b, date, shift);
      out += b.output; good += b.good; ng += b.ng; if (b.rows) submitted++;
      if (b.target !== null) {
        shiftTarget += b.target;
        const done = Math.max(0, Math.min(BLOCK_MIN, elapsed - b.i * BLOCK_MIN));
        toNowTarget += b.target * done / BLOCK_MIN;
      }
    });
    toNowTarget = Math.round(toNowTarget);
    const curBlock = live ? blocks.find((b) => b.state === "current") : null;
    const pctNow = toNowTarget > 0 ? out / toNowTarget : null;
    const remain = curBlock ? curBlock.i * BLOCK_MIN + BLOCK_MIN - elapsed : 0;

    $("m-kpis").innerHTML = [
      ["ยอดผลิตทั้งกะ / Shift output", fmt(out), `ดี / Good ${fmt(good)} · NG ${fmt(ng)}`, ""],
      [live ? "เป้าถึงตอนนี้ / Target so far" : "เป้าทั้งกะ / Shift target", toNowTarget ? fmt(live ? toNowTarget : shiftTarget) : "—", `เป้าทั้งกะ / Shift target ${shiftTarget ? fmt(shiftTarget) : "—"}`, ""],
      ["ถึงเป้า / Attainment", pctNow === null ? "—" : `${Math.round(pctNow * 100)}%`, pctNow === null ? "ยังไม่มีเป้า / No target yet" : out >= toNowTarget ? `เกินเป้า / Above +${fmt(out - toNowTarget)}` : `ขาดเป้า / Short −${fmt(toNowTarget - out)}`, tone(pctNow)],
      curBlock ? ["ช่วงนี้ / This block", curBlock.label, `เหลือ / Left ${Math.floor(remain / 60)}:${pad(remain % 60)} ชม. / h · ส่งแล้ว / Sent ${submitted}/6`, ""]
        : ["ช่วงที่ส่งแล้ว / Blocks sent", `${submitted}/6`, live ? "" : "กะนี้จบแล้วหรือยังไม่เริ่ม / Shift not running", ""],
    ].map(([label, value, note, t]) => `<div class="mon-kpi${t ? " mon-" + t : ""}"><span>${label}</span><strong>${value}</strong><small>${note}</small></div>`).join("");

    const maxVal = Math.max(1, ...blocks.map((b) => Math.max(b.output, b.target || 0)));
    $("m-blocks").innerHTML = blocks.map((b) => {
      const pct = b.target ? b.output / b.target : null, t = b.rows ? tone(pct) : "none";
      const fill = Math.min(100, b.output / maxVal * 100), mark = b.target ? Math.min(100, b.target / maxVal * 100) : null;
      return `<article class="mon-block mon-state-${b.state} mon-${t}">
        <header><b>${b.label}</b><span class="mon-chip">${STATE_TEXT[b.state]}</span></header>
        <div class="mon-plot" role="img" aria-label="${b.label}: ${fmt(b.output)} / ${b.target ?? "—"}">
          <i class="mon-bar" style="height:${fill}%"></i>${mark === null ? "" : `<i class="mon-target" style="bottom:${mark}%"></i>`}
        </div>
        <div class="mon-val"><strong>${b.rows ? fmt(b.output) : "—"}</strong><span>/ ${b.target === null ? "—" : fmt(b.target)} ชิ้น / pcs</span></div>
        <div class="mon-pct">${b.rows && pct !== null ? `${Math.round(pct * 100)}%` : b.state === "missing" ? "ยังไม่ส่ง / Not sent" : "&nbsp;"}</div>
        <dl class="mon-meta">
          <div><dt>ดี / Good · NG</dt><dd>${fmt(b.good)} · ${fmt(b.ng)}</dd></div>
          <div><dt>เดินเครื่อง / Run</dt><dd>${fmt(b.codes.A || 0)} นาที / min</dd></div>
          <div><dt>ความเร็ว / Speed</dt><dd>${b.speed ? `${+b.speed.toFixed(2)} × ${b.cavityUsed}` : "—"}${b.estimated && b.speed ? ` <em title="ใช้ค่าจากช่วงอื่น / taken from another block">*</em>` : ""}</dd></div>
        </dl>
        ${b.stops.length ? `<ul class="mon-stops">${b.stops.map(([c, m]) => `<li><span class="mon-code mon-code-${c}">${c}</span>${esc((CODES[c] || [c, c]).join(" / "))}<b>${fmt(m)} นาที / min</b></li>`).join("")}</ul>` : ""}
        ${b.parts.size ? `<p class="mon-part" title="${esc([...b.parts].join(", "))}">${esc([...b.parts].join(", "))}</p>` : ""}
      </article>`;
    }).join("");

    // Cumulative output against the cumulative target, block by block.
    let cOut = 0, cTgt = 0;
    const cum = blocks.map((b) => { cOut += b.output; cTgt += b.target || 0; return { label: b.label.slice(0, 5), out: cOut, tgt: cTgt, state: b.state }; });
    const cMax = Math.max(1, ...cum.map((c) => Math.max(c.out, c.tgt)));
    $("m-cum").innerHTML = `<h2>ยอดสะสมทั้งกะ / Shift cumulative <span><i class="mon-k-out"></i>ผลิตสะสม / Output <i class="mon-k-tgt"></i>เป้าสะสม / Target</span></h2>
      <div class="mon-cum-grid">${cum.map((c) => `<div class="mon-cum-col mon-state-${c.state}" title="${c.label} · ${fmt(c.out)} / ${fmt(c.tgt)}">
        <div class="mon-cum-plot"><i class="mon-cum-tgt" style="height:${c.tgt / cMax * 100}%"></i><i class="mon-cum-out" style="height:${c.out / cMax * 100}%"></i></div>
        <b>${fmt(c.out)}</b><small>/ ${c.tgt ? fmt(c.tgt) : "—"}</small><span>${c.label}</span></div>`).join("")}</div>`;

    const specNote = blocks.some((b) => b.fromProducts) ? " · ช่วงที่ยังไม่มีบันทึกใช้ความเร็วล่าสุดของเครื่อง / blocks without records use the machine's last speed" : "";
    $("m-note").textContent = `เป้าต่อช่วง = ความเร็ว × คาวิตี้ × นาทีที่ใช้ได้ (120 − หยุดตามแผน X − ประชุม/เปลี่ยนกะ H) × 85% / Block target = speed × cavity × available minutes (120 − planned stop X − meeting H) × 85% · ยอด = ดี + NG / Output = good + NG · * = ความเร็วจากช่วงอื่น / speed from another block${specNote} · รีเฟรชทุก 1 นาที / refreshes every minute${source === "legacy" ? " · ข้อมูลรูปแบบเดิม: ยอดอยู่ช่วงแรกของแต่ละรอบส่ง / older format: quantity sits in the first block of each submission" : ""}`;
  }

  async function load() {
    if (!machine.name && !machine.id) { $("m-kpis").innerHTML = `<p class="mon-empty">เลือกเครื่องด้านบน / Pick a machine above</p>`; $("m-blocks").innerHTML = ""; $("m-cum").innerHTML = ""; return; }
    const req = ++request; loading = true; $("m-updated").textContent = "กำลังโหลด… / Loading…";
    try {
      const ans = await fetchRows($("m-date").value, $("m-shift").value);
      if (req !== request) return;
      rows = ans.rows; source = ans.source; loadedAt = new Date();
      render();
      $("m-updated").textContent = `อัปเดต / Updated ${bkk(loadedAt).time}`;
    } catch (error) {
      if (req === request) { $("m-updated").textContent = "โหลดไม่สำเร็จ จะลองใหม่ / Load failed, retrying"; render(); }
    } finally { if (req === request) loading = false; }
  }

  function syncUrl() {
    const url = new URL(location.href);
    url.searchParams.set("name", machine.name); if (machine.id) url.searchParams.set("id", machine.id); else url.searchParams.delete("id");
    history.replaceState(null, "", url);
    $("m-name").textContent = machine.name || "เลือกเครื่อง / Pick a machine";
    $("m-sub").textContent = `${$("m-date").value.split("-").reverse().join("/")} · ${$("m-shift").value === "night" ? "กะกลางคืน / Night 20:00–08:00" : "กะกลางวัน / Day 08:00–20:00"}`;
    document.title = `${machine.name || "มอนิเตอร์"} · มอนิเตอร์ 2 ชม. / 2-hour monitor · JRTL-PS`;
    const entry = new URL("./machine-time-sheet.html", location.href);
    if (machine.id) entry.searchParams.set("id", machine.id); if (machine.name) entry.searchParams.set("name", machine.name);
    $("m-entry").href = entry.href;
    if (machine.name || machine.id) { try { localStorage.setItem(SAVED_KEY, JSON.stringify(machine)); } catch {} }
    tellParent();
  }

  function tellParent() {
    if (!embed || parent === window) return;
    try { parent.postMessage({ type: "jrtl-2h-monitor", height: Math.ceil(document.querySelector(".mon").getBoundingClientRect().height) + 2, machine }, location.origin); } catch {}
  }

  async function loadLists() {
    try {
      machines = parseCsv(await (await fetch("./assets/machine-time-sheet-machines.csv", { cache: "no-store" })).text());
      const m = machines.find((x) => x.id === machine.id) || machines.find((x) => clean(x.name).toLowerCase() === machine.name.toLowerCase());
      if (m) machine = { id: m.id, name: m.name };
      $("m-machine").innerHTML = `<option value="">— เลือกเครื่อง / Pick a machine —</option>` + machines.map((x) => `<option value="${esc(x.id)}"${x.id === machine.id ? " selected" : ""}>${esc(x.name)}</option>`).join("");
    } catch {}
    try {
      products = parseCsv(await (await fetch("./assets/machine-time-sheet-products.csv", { cache: "no-store" })).text())
        .filter((p) => p.machineId === machine.id || clean(p.machineName).toLowerCase() === machine.name.toLowerCase());
    } catch { products = []; }
  }

  function setCurrent() { const c = currentShift(); $("m-date").value = c.date; $("m-shift").value = c.shift; }

  async function init() {
    if (embed) { $("m-entry").target = "_blank"; new ResizeObserver(tellParent).observe(document.body); }
    if (params.get("date")) $("m-date").value = params.get("date"); else setCurrent();
    if (params.get("shift") === "day" || params.get("shift") === "night") $("m-shift").value = params.get("shift");
    await loadLists(); syncUrl(); void load();
    $("m-machine").addEventListener("change", async (e) => { const m = machines.find((x) => x.id === e.target.value); machine = m ? { id: m.id, name: m.name } : { id: "", name: "" }; await loadLists(); syncUrl(); rows = []; void load(); });
    for (const id of ["m-date", "m-shift"]) $(id).addEventListener("change", () => { syncUrl(); rows = []; void load(); });
    $("m-now").addEventListener("click", () => { setCurrent(); syncUrl(); void load(); });
    $("m-refresh").addEventListener("click", () => void load());
    const tick = () => { $("m-clock").textContent = bkk().time; };
    tick(); setInterval(tick, 15000);
    setInterval(() => { if (!document.hidden && !loading) { render(); void load(); } }, REFRESH_MS);
    document.addEventListener("visibilitychange", () => { if (!document.hidden && loadedAt && Date.now() - loadedAt > REFRESH_MS) void load(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true }); else init();
})();
