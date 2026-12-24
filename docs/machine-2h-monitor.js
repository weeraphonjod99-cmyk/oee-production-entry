// Per-machine 2-hour monitor: output against a target for every 2-hour block of the shift,
// read from the time sheet records (machine-time-sheet.html). Refreshes every minute so it
// can stay open on a screen beside the machine.
(() => {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  // Target per block = the part's KPI 85% rate from Production Capacity (pieces per minute, the same source as the
  // Dashboard targets) × available minutes. A part not in Production Capacity falls back to
  // speed × cavity × available minutes × 85%. Available minutes = 120 minus planned stops (X) and meeting / 5S / shift change (H).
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
  const rowView = params.get("view") === "row";
  if (rowView) document.documentElement.classList.add("mon-rowview");
  const SAVED_KEY = "jrtl-2h-monitor-machine-v2";
  const saved = () => { try { return JSON.parse(localStorage.getItem(SAVED_KEY) || "null") || {}; } catch { return {}; } };
  // "All active machines": every machine with a time record in the shift, found without picking one. The default.
  const ALL = "__all__", ALL_NAME = "ทุกเครื่องที่กำลังผลิต / All active machines";
  const allMachines = () => ({ id: ALL, name: ALL_NAME });
  let machines = [], allProducts = [], products = [], machine = { id: clean(params.get("id")), name: clean(params.get("name")) };
  if (!machine.id && !machine.name) machine = { id: clean(saved().id), name: clean(saved().name) };
  if (!machine.id && !machine.name || machine.id === ALL) machine = allMachines();
  const isAll = () => machine.id === ALL;
  const productsFor = (id, name) => allProducts.filter((p) => (id && p.machineId === id) || clean(p.machineName).toLowerCase() === clean(name).toLowerCase());
  // "Both shifts": the day and the night of the chosen date, one under the other. viewShift is the shift being
  // drawn at the moment; every reader of the shift goes through shiftNow().
  const BOTH = "both";
  let viewShift = null, bothData = null;
  const isBoth = () => $("m-shift").value === BOTH && !rowView;
  const shiftNow = () => viewShift || ($("m-shift").value === BOTH ? "day" : $("m-shift").value);
  let rows = [], activity = [], source = "", loadedAt = null, loading = false, request = 0, needsDeploy = false;
  let sorting = [];   // sorting department (แผนกคัดงาน) block reports of the shift; null = could not load

  // Production Capacity: KPI 85% pieces per minute by machine + Part No. (+ Step). Kept in the browser for 12 hours.
  const CAP_KEY = "jrtl-2h-monitor-capacity-v1", CAP_MAX_AGE = 12 * 36e5;
  const capKey = (v) => String(v ?? "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  let capacity = null; // Map partKey -> [{ m: machineKey, s: step, r: rate }]
  const setCapacity = (list) => { capacity = new Map(); list.forEach((x) => { if (!capacity.has(x.p)) capacity.set(x.p, []); capacity.get(x.p).push(x); }); };
  try { const c = JSON.parse(localStorage.getItem(CAP_KEY) || "null"); if (c && Date.now() - c.at < CAP_MAX_AGE && Array.isArray(c.list)) setCapacity(c.list); } catch {}
  async function loadCapacity(force) {
    if (capacity && !force) return;
    try {
      const url = new URL(API); url.searchParams.set("action", "productionCapacity");
      const ans = await (await fetch(url, { cache: "no-store" })).json();
      const list = [];
      (ans.capacity?.machines || []).forEach((m) => (m.records || []).forEach((r) => {
        const rate = Number(r.kpi85PerMinute);
        if (r.partNo && rate > 0) String(r.partNo).split(/[\n,&]+/).map(capKey).filter(Boolean).forEach((p) => list.push({ p, m: capKey(r.machineName || m.machineName), s: String(r.step || "").trim(), r: rate }));
      }));
      if (!list.length) return;
      setCapacity(list);
      try { localStorage.setItem(CAP_KEY, JSON.stringify({ at: Date.now(), list })); } catch {}
      render();
    } catch {}
  }
  // KPI 85% rate for a part: this machine first (matching Step when given), else the same part on another machine.
  // A press never takes a "Sorting …" line's rate. When the exact spelling is missing, a Part No. that only adds or
  // drops a suffix ("51207042-AA" ↔ "51207042") still counts, this machine first.
  function capacityRate(machineName, partNo, step) {
    if (!capacity) return null;
    const key = capKey(partNo); if (!key) return null;
    const mk = capKey(machineName), st = String(step || "").trim();
    const sortingMachine = mk.startsWith("SORTING");
    const usable = (x) => sortingMachine || !x.m.startsWith("SORTING");
    const pick = (list) => (st && st !== "-" && list.find((x) => x.s.split(/[-,\s]+/).includes(st))) || list[0];
    const exact = (capacity.get(key) || []).filter(usable);
    const near = [];
    if (key.length >= 6) capacity.forEach((list, k) => { if (k !== key && k.length >= 6 && (k.startsWith(key) || key.startsWith(k))) list.forEach((x) => { if (usable(x)) near.push(x); }); });
    for (const [list, other] of [[exact.filter((x) => x.m === mk), false], [near.filter((x) => x.m === mk), false], [exact, true], [near, true]]) {
      if (list.length) return { rate: pick(list).r, other };
    }
    return null;
  }

  // Sorting target: the part's KPI 85% rate on a "Sorting …" line of Production Capacity (pieces per minute).
  // "2567475-AD 1/3" style names also try the Part No. without the trailing set number.
  function sortingRate(partNo) {
    const keys = [capKey(partNo), capKey(String(partNo || "").replace(/\s*\d+\s*\/\s*\d+\s*$/, ""))];
    for (const k of keys) { const hit = (capacity?.get(k) || []).find((x) => x.m.startsWith("SORTING")); if (hit) return hit.r; }
    return null;
  }

  const base = (shift) => shift === "night" ? 1200 : 480;
  // Report slots (shift-slots.js): 08:00–10:00, 10:00–12:00, 13:00–15:00, 15:00–17:00, 17:30–20:00 and the night mirror.
  const SLOTS = window.JRTL_SHIFT_SLOTS;
  const NB = SLOTS.COUNT;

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

  // All machines of one shift in one request (Apps Script action shiftActivity), grouped by machine.
  async function fetchActivity(date, shift) {
    const url = new URL(API);
    Object.entries({ action: "shiftActivity", date, shift }).forEach(([k, v]) => url.searchParams.set(k, v));
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 45000);
    let ans;
    try { ans = await (await fetch(url, { cache: "no-store", signal: ctl.signal })).json(); } finally { clearTimeout(t); }
    if (ans.ok === false) throw new Error(ans.error || "error");
    if (!Array.isArray(ans.blocks)) { const e = new Error("deploy"); e.deploy = true; throw e; }
    const seen = new Set(ans.blocks.map((r) => clean(r.submissionId)).filter(Boolean));
    const list = ans.blocks.concat((ans.intervals || []).filter((r) => !seen.has(clean(r.submissionId))));
    const groups = new Map();
    for (const r of list) {
      const key = clean(r.machineId) || clean(r.machineName).toLowerCase();
      if (!key) continue;
      // The machine list's name (its sheet tab) wins over an older name saved in the record (SW7 LC 600 → SW7 LC/NLC BOX).
      const known = clean(r.machineId) && machines.find((m) => m.id === clean(r.machineId));
      if (!groups.has(key)) groups.set(key, { id: clean(r.machineId), name: clean(known?.name) || clean(r.machineName) || clean(r.machineId), rows: [] });
      groups.get(key).rows.push(r);
    }
    return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, "th", { numeric: true, sensitivity: "base" }));
  }

  // Sums the records into the five report slots of the shift.
  // ---------- who reported: photo + employee ID ----------
  // The time sheet keeps the typed name only; it is matched to the people system (staffRoster) by name.
  let staffById = new Map(), staffByName = new Map(), staffList = [], staffAt = 0;
  const nameKey = (v) => clean(v).replace(/^(นาย|นางสาว|นาง|น\.ส\.|mr\.?|ms\.?|mrs\.?|miss)\s*/i, "").replace(/\s+/g, "").toLowerCase();
  async function loadStaff() {
    if (Date.now() - staffAt < 10 * 60000) return;
    staffAt = Date.now();
    try {
      const url = new URL(API); url.searchParams.set("action", "staffRoster");
      const ans = await (await fetch(url, { cache: "no-store" })).json();
      if (!ans || ans.ok === false || !Array.isArray(ans.people)) return;
      staffList = ans.people; staffById = new Map(); staffByName = new Map();
      for (const p of staffList) {
        staffById.set(clean(p.id).toLowerCase(), p);
        for (const n of [p.name, p.englishName]) { const k = nameKey(n); if (k && !staffByName.has(k)) staffByName.set(k, p); }
      }
      render();
    } catch { staffAt = 0; }
  }
  // A typed name: exact (without title and spaces), else the one person whose name starts with it.
  const staffOf = (name, id) => {
    // Reports entered by employee ID save "ชื่อ (รหัส)".
    const tagged = /\(([^()]+)\)\s*$/.exec(clean(name)); if (!clean(id) && tagged) { id = tagged[1]; name = clean(name).replace(/\s*\([^()]+\)\s*$/, ""); }
    if (clean(id) && staffById.has(clean(id).toLowerCase())) return staffById.get(clean(id).toLowerCase());
    const k = nameKey(name); if (k.length < 2) return null;
    if (staffByName.has(k)) return staffByName.get(k);
    const hits = staffList.filter((p) => nameKey(p.name).startsWith(k) || (nameKey(p.englishName) && nameKey(p.englishName).startsWith(k)) || nameKey(p.nickname) === k);
    if (hits.length === 1) return hits[0];
    if (hits.length) return null;
    // A typo ("เฉลิเฉลิมวุฒิ" for "เฉลิมวุฒิ"): the one clearly closest name, at most about a third different.
    let best = null, d1 = Infinity, d2 = Infinity;
    for (const p of staffList) {
      const n = nameKey(p.name); if (!n || Math.abs(n.length - k.length) > Math.ceil(k.length * 0.4)) continue;
      const d = editDistance(k, n);
      if (d < d1) { d2 = d1; d1 = d; best = p; } else if (d < d2) d2 = d;
    }
    return best && d1 <= Math.ceil(Math.max(k.length, nameKey(best.name).length) * 0.34) && d2 - d1 >= 3 ? best : null;
  };
  const editDistance = (a, b) => {
    const x = [...a], y = [...b]; let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
    for (let i = 1; i <= x.length; i++) {
      const cur = [i];
      for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[y.length];
  };
  const initialsOf = (name) => [...clean(name).replace(/^(นาย|นางสาว|นาง|น\.ส\.)\s*/, "")].slice(0, 2).join("") || "?";
  // Up to three reporters as photo + ID; more are counted.
  const whoHtml = (people) => {
    // The same person typed two ways counts once.
    const seen = new Set(), list = people.filter((p) => { if (!clean(p.name)) return false; const s = staffOf(p.name, p.id), k = s ? s.id : nameKey(p.name); if (seen.has(k)) return false; seen.add(k); return true; });
    if (!list.length) return "";
    const shown = list.slice(0, 3).map((p) => {
      const s = staffOf(p.name, p.id), id = clean(p.id) || (s && s.id) || "", photo = s && String(s.photoUrl || "").replace(/([?&]sz=)w\d+/, "$1w160");
      return `<span class="mon-who" title="${esc(`${clean(p.name)}${id ? ` · ${id}` : ""}${s && s.section ? ` · ${s.section}` : ""}`)}">
        <span class="mon-who-av">${photo ? `<img src="${esc(photo)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : esc(initialsOf(p.name))}</span>
        <small class="mon-who-id${id ? "" : " none"}">${id ? esc(id) : "ไม่พบรหัส<br>No ID"}</small></span>`;
    }).join("");
    return `<span class="mon-whos">${shown}${list.length > 3 ? `<small class="mon-who-more">+${list.length - 3}</small>` : ""}</span>`;
  };

  // Sorting department reports (sorting-entry.html) of one shift, every group (Apps Script action sortingBlocks).
  async function fetchSorting(date, shift) {
    const url = new URL(API);
    Object.entries({ action: "sortingBlocks", date, shift }).forEach(([k, v]) => url.searchParams.set(k, v));
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 45000);
    try { const ans = await (await fetch(url, { cache: "no-store", signal: ctl.signal })).json(); if (ans.ok === false) throw new Error(ans.error || "error"); return Array.isArray(ans.rows) ? ans.rows : []; }
    finally { clearTimeout(t); }
  }
  // One row per person who reported (sorting-entry.html): sorted / good / NG per report slot, their group and the problem written.
  function sortingHtml(date, shift) {
    const title = (extra) => `<h2 class="mon-sort-title">🔍 แผนกคัดงาน / Sorting department${extra}</h2>`;
    if (sorting === null) return title("") + `<p class="mon-empty">โหลดรายงานคัดงานไม่ได้ จะลองใหม่ / Could not load sorting reports, retrying</p>`;
    const groups = new Map();
    for (const r of sorting) {
      // A person is their employee ID with their name (two people can share a name, one person a group).
      const g = `${clean(r.employeeName) || "ไม่ระบุชื่อ / No name"}${clean(r.employeeId) ? ` · ${clean(r.employeeId)}` : ""}`;
      if (!groups.has(g)) groups.set(g, SLOTS.slots(shift).map((sl) => ({ binFrom: sl.binFrom, to: sl.to, label: sl.label, ot: sl.i === SLOTS.COUNT - 1, rows: 0, sorted: 0, good: 0, ng: 0, target: 0, noTarget: 0, parts: new Set(), users: new Set(), problems: [] })));
      const at = SLOTS.place(r, shift).sort((a, b) => b.frac - a.frac)[0]; if (!at) continue;
      const c = groups.get(g)[at.i];
      c.rows++; c.sorted += num(r.sortedQty); c.good += num(r.goodQty); c.ng += num(r.ngQty);
      // Target = KPI 85% pieces per minute × the minutes of this part row (sorted pieces are compared with it).
      const clk = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || "")); return m ? +m[1] * 60 + +m[2] : null; };
      const a0 = clk(r.startTime), z0 = clk(r.endTime), span = a0 === null || z0 === null ? 0 : (z0 - a0 + 1440) % 1440;
      const rate = sortingRate(r.partNo), mins = num(r.minutes) || span;
      if (rate && mins) c.target += rate * mins; else c.noTarget++;
      if (clean(r.partNo)) c.parts.add(clean(r.partNo)); if (clean(r.sortingGroup)) c.users.add(clean(r.sortingGroup));
      for (const t of [r.problem, r.ngReason]) if (clean(t) && !c.problems.includes(clean(t))) c.problems.push(clean(t));
    }
    const all = [...groups.values()].flat(), tot = (k) => all.reduce((a, c) => a + c[k], 0);
    const sorted = tot("sorted"), ng = tot("ng");
    const head = title(groups.size ? ` <small>${fmt(groups.size)} คน / people · คัด / Sorted ${fmt(sorted)} · ดี / Good ${fmt(tot("good"))} · NG ${fmt(ng)}${sorted ? ` (${(ng / sorted * 100).toFixed(1)}%)` : ""}</small>` : "");
    if (!groups.size) return head + `<p class="mon-empty">ยังไม่มีรายงานคัดงานในกะนี้ / No sorting report in this shift yet</p>`;
    const slotHead = SLOTS.slots(shift).map((sl) => `<span>${sl.label}</span>`).join("");
    return head + `<div class="mon-board-head"><span>ผู้รายงาน / กลุ่ม · งาน · Reporter / group · job</span><span>คัด · ดี · NG / Sorted · good · NG</span>${slotHead}</div>` +
      [...groups].sort((a, b) => a[0].localeCompare(b[0], "th")).map(([g, cells]) => {
        cells.forEach((c) => { c.state = stateOf(c, date, shift); });
        const s = cells.reduce((a, c) => a + c.sorted, 0), gd = cells.reduce((a, c) => a + c.good, 0), n = cells.reduce((a, c) => a + c.ng, 0);
        const tg = cells.reduce((a, c) => a + c.target, 0), tgSorted = cells.reduce((a, c) => a + (c.target ? c.sorted : 0), 0);
        const pctTxt = (got, t) => t ? `${Math.round(got / t * 100)}%` : "";
        const users = [...new Set(cells.flatMap((c) => [...c.users]))], last = [...cells].reverse().find((c) => c.parts.size);
        const missing = cells.some((c) => c.state === "missing");
        const link = new URL("./sorting-entry.html", location.href); Object.entries({ group: users[0] || "", date, shift, view: "1" }).forEach(([k, v]) => link.searchParams.set(k, v));
        return `<a class="mon-row mon-sort-row mon-${missing ? "bad" : "good"}" href="${esc(link.href)}" target="_blank" rel="noopener" title="เปิดรายงานคัดงานของกลุ่มนี้ / Open this group's sorting report">
          <span class="mon-row-name mon-has-who"><span class="mon-row-text"><b>${esc(g.split(" · ")[0])}</b>${users.length ? `<small class="mon-row-users">กลุ่ม / Group: ${esc(users.join(", "))}</small>` : ""}<small>${esc(last ? [...last.parts].join(" + ") : "—")}</small></span>${whoHtml([{ name: g.split(" · ")[0], id: g.split(" · ")[1] || "" }])}</span>
          <span class="mon-row-total"><b>${fmt(s)}</b><small>ดี / Good ${fmt(gd)}</small><em class="${n ? "mon-sort-ng" : ""}">NG ${fmt(n)}${s ? ` · ${(n / s * 100).toFixed(1)}%` : ""}</em><i class="mon-sort-tgt mon-tgt-${tone(tg ? tgSorted / tg : null)}">${tg ? `เป้า / Target ${fmt(Math.round(tg))} · ${pctTxt(tgSorted, tg)}` : capacity ? "ไม่มีเป้า / No target" : "เป้า… / Target…"}</i></span>
          ${cells.map((c) => `<span class="mon-cell mon-state-${c.state} mon-${c.rows ? (c.target ? tone(c.sorted / c.target) : "good") : "none"}" data-slot="${c.label}"${c.target ? ` style="--p:${barPct(c.sorted / c.target)}"` : ""} title="${esc(`${c.label} · คัด / Sorted ${fmt(c.sorted)}${c.target ? ` · เป้า / Target ${fmt(Math.round(c.target))} (${pctTxt(c.sorted, c.target)})` : " · ไม่มีเป้าใน Production Capacity / No target in Production Capacity"} · ดี / Good ${fmt(c.good)} · NG ${fmt(c.ng)}${c.parts.size ? ` · ${[...c.parts].join(", ")}` : ""}${c.users.size ? ` · กลุ่ม / Group ${[...c.users].join(", ")}` : ""}${c.problems.length ? "\n" + c.problems.join("; ") : ""}`)}">${c.rows
            ? `<b>${fmt(c.sorted)}</b>${c.target ? `<small class="mon-sort-cell-tgt">เป้า / Tgt ${fmt(Math.round(c.target))} · ${pctTxt(c.sorted, c.target)}</small>` : (capacity ? `<small class="mon-sort-cell-tgt">ไม่มีเป้า / No target</small>` : "")}<small>NG ${fmt(c.ng)}${c.sorted ? ` · ${(c.ng / c.sorted * 100).toFixed(1)}%` : ""}</small>${c.problems.length ? `<span class="mon-why-note">⚠ ${esc(c.problems[0])}</span>` : ""}`
            : c.state === "missing" ? "<small>ยังไม่ส่ง<br>Not sent</small>" : c.state === "current" ? "<small>ช่วงนี้<br>Now</small>" : c.state === "ot" ? "<small>โอที<br>No OT</small>" : ""}</span>`).join("")}
        </a>`;
      }).join("");
  }

  function summarize(list, shift, prods = products, machineName = machine.name) {
    const blocks = SLOTS.slots(shift).map((s) => ({ i: s.i, from: s.from, to: s.to, binFrom: s.binFrom, len: s.len, label: s.label, good: 0, ng: 0, test: 0, codes: {}, jobs: new Map(), byPart: new Map(), orders: new Map(), aSpans: [], spans: [], cavity: 0, parts: new Set(), rows: 0, users: new Set(), notes: new Map(), ot: s.i === SLOTS.COUNT - 1 }));
    // Each record goes to the slot of its own time; one saved with the older 2-hour blocks that crosses
    // a slot edge is split by minutes (its quantities too).
    for (const r0 of list) for (const { i, frac } of SLOTS.place(r0, shift)) {
      const r = frac === 1 ? r0 : { ...r0, minutes: num(r0.minutes) * frac, goodQty: num(r0.goodQty) * frac, ngQty: num(r0.ngQty) * frac, testQty: num(r0.testQty) * frac };
      const b = blocks[i], code = clean(r.activityCode).toUpperCase(), min = num(r.minutes);
      b.rows++; b.good += num(r.goodQty); b.ng += num(r.ngQty); b.test += num(r.testQty);
      // Output per job (Part No.), so a model change shows each job against its own target.
      if (clean(r.partNo) && (num(r.goodQty) || num(r.ngQty))) {
        const k = clean(r.partNo).toLowerCase(), o = b.byPart.get(k) || { partNo: clean(r.partNo), name: clean(r.productName), out: 0 };
        o.out += num(r.goodQty) + num(r.ngQty); b.byPart.set(k, o);
      }
      // The production order (MO) the employee chose for this output, and its pieces.
      if (clean(r.moNo) || clean(r.materialCode)) { const k = `${clean(r.moNo)}|${clean(r.materialCode)}`; b.orders.set(k, (b.orders.get(k) || 0) + num(r.goodQty) + num(r.ngQty)); }
      b.codes[code] = (b.codes[code] || 0) + min;
      // The time the operator entered in this slot (any activity), for the slot's target.
      { let f = SLOTS.onShift(r.startTime, shift), t = SLOTS.onShiftEnd(r.endTime, shift);
        if (f !== null && t !== null) { if (t <= f) t += 1440; f = Math.max(f, b.binFrom); t = Math.min(t, b.to); if (t > f) b.spans.push([f, t]); } }
      // Speed per job (Part No.): a machine can make several parts in the same minutes, each with its own target.
      if (code === "A" && num(r.machineSpeed) > 0) {
        const key = clean(r.partNo).toLowerCase() || "-";
        const j = b.jobs.get(key) || { runMin: 0, speedMin: 0, cavity: 0, partNo: clean(r.partNo), name: clean(r.productName), step: clean(r.step) };
        j.runMin += min; j.speedMin += num(r.machineSpeed) * min; if (num(r.cavityQty) > 0) j.cavity = num(r.cavityQty);
        b.jobs.set(key, j);
        const f = minutesOf(r.startTime), t = minutesOf(r.endTime);
        let from = SLOTS.onShift(r.startTime, shift), to = SLOTS.onShiftEnd(r.endTime, shift);
        if (f !== null && t !== null) { if (to <= from) to += 1440; from = Math.max(from, b.binFrom); to = Math.min(to, b.to); if (to > from) b.aSpans.push([from, to]); }
      }
      if (num(r.cavityQty) > 0) b.cavity = num(r.cavityQty);
      if (clean(r.partNo)) b.parts.add(clean(r.partNo) + (clean(r.productName) ? ` · ${clean(r.productName)}` : ""));
      if (clean(r.entryUser)) b.users.add(clean(r.entryUser));
      // What the operator wrote about this time (stop reason / problem), kept per activity code.
      const note = clean(r.detail);
      if (note && !/^(-|–|—|ok|ปกติ|step\s*\d+|ขั้นตอน\s*\d+)$/i.test(note)) { const list = b.notes.get(code) || []; if (!list.includes(note)) list.push(note); b.notes.set(code, list); }
    }
    // Speed and cavity: the block's own run, otherwise the nearest block before (or after) it,
    // otherwise the last run of this machine from the product list.
    // Each job's weight = its run minutes / the block's production minutes counted once. Jobs made at the same
    // time (same minutes) both weigh 1, so their targets add up; jobs made one after another share the block.
    const unionOf = (spans) => { let total = 0, end = -Infinity; [...spans].sort((a, b) => a[0] - b[0]).forEach(([f, t]) => { if (f >= end) { total += t - f; end = t; } else if (t > end) { total += t - end; end = t; } }); return total; };
    const own = blocks.map((b) => {
      if (!b.jobs.size) return null;
      const jobs = [...b.jobs.values()], sumRun = jobs.reduce((a, j) => a + j.runMin, 0);
      const runOnce = unionOf(b.aSpans) || sumRun;
      b.runOnce = Math.min(b.len, runOnce);
      return jobs.map((j) => ({ partNo: j.partNo, name: j.name, speed: j.speedMin / j.runMin, cavity: j.cavity || b.cavity || 0, weight: Math.min(1, j.runMin / runOnce), cap: capacityRate(machineName, j.partNo, j.step) }));
    });
    const fallback = (() => {
      const p = [...prods].filter((x) => num(x.machineSpeed) > 0).sort((a, b) => String(b.lastDate).localeCompare(String(a.lastDate)))[0];
      return p ? { speed: num(p.machineSpeed), cavity: num(p.cavityQty) || 1, part: p.partNo, cap: capacityRate(machineName, p.partNo, p.step) } : null;
    })();
    blocks.forEach((b, i) => {
      let spec = own[i];
      for (let k = i - 1; !spec && k >= 0; k--) spec = own[k];
      for (let k = i + 1; !spec && k < NB; k++) spec = own[k];
      b.estimated = !own[i];
      if (spec) spec = spec.map((x) => x.cavity ? x : { ...x, cavity: blocks.find((y) => y.cavity)?.cavity || 1 });
      if (!spec && fallback) { spec = [fallback]; b.fromProducts = true; }
      b.specs = spec || [];
      b.speed = b.specs.length ? b.specs[0].speed : 0; b.cavityUsed = b.specs.length ? b.specs[0].cavity || 1 : 0;
      b.speedText = b.specs.map((x) => `${+x.speed.toFixed(2)} × ${x.cavity || 1}`).join(" + ");
      b.rateText = b.specs.map((x) => x.cap ? `${+x.cap.rate.toFixed(2)}${x.cap.other ? "†" : ""}` : `${+(x.speed * (x.cavity || 1) * TARGET_FACTOR).toFixed(2)}‡`).join(" + ");
      b.capacityMissing = b.specs.some((x) => !x.cap);
      // Available = the time entered in the slot minus planned stops (X, H), at most the slot's length, so the
      // shift never passes 630 minutes. A slot with nothing entered (not sent yet) counts its whole length.
      const planned = PLANNED_CODES.reduce((a, c) => a + (b.codes[c] || 0), 0);
      const entered = b.spans.length ? unionOf(b.spans) : (b.rows ? b.len + (b.from - b.binFrom) : b.to - b.binFrom);
      b.available = Math.max(0, Math.min(b.len, entered - planned));
      // Jobs made at the same time each get the full available minutes, so their targets add up.
      const rateOf = (x) => (x.cap ? x.cap.rate : x.speed * (x.cavity || 1) * TARGET_FACTOR) * (x.weight ?? 1);
      b.ratePerMin = b.specs.length ? b.specs.reduce((a, x) => a + rateOf(x), 0) : null;
      // Each job of the slot with its own output and target (the slot's target is their sum).
      const lines = new Map();
      if (!b.estimated) b.specs.forEach((x) => lines.set(clean(x.partNo).toLowerCase() || "-", { partNo: clean(x.partNo), name: x.name || "", out: 0, target: Math.round(rateOf(x) * b.available) }));
      b.byPart.forEach((v, k) => { const l = lines.get(k) || { partNo: v.partNo, name: v.name, out: 0, target: null }; l.out += v.out; if (!l.name) l.name = v.name; lines.set(k, l); });
      b.jobLines = [...lines.values()].filter((l) => l.partNo && (l.out || l.target));
      b.perHour = b.ratePerMin === null ? null : Math.round(b.ratePerMin * 60);
      b.target = b.ratePerMin === null ? null : Math.round(b.ratePerMin * b.available);
      b.output = b.good + b.ng;
      b.stops = Object.entries(b.codes).filter(([c, m]) => c !== "A" && m > 0).sort((x, y) => y[1] - x[1]);
    });
    // A slot shows its jobs by name when it has more than one, or when its job differs from the slot before.
    let prevKeys = null;
    blocks.forEach((b) => {
      if (!b.jobLines.length) return;
      const keys = b.jobLines.map((l) => l.partNo.toLowerCase()).sort().join("|");
      b.jobChanged = b.jobLines.length > 1 || (prevKeys !== null && keys !== prevKeys);
      prevKeys = keys;
    });
    return blocks;
  }

  function stateOf(b, date, shift) {
    const now = bkk(), cur = currentShift();
    // Overtime (the last slot: 17:30–20:00 / 05:30–08:00) is added by the operator only when the machine
    // works OT; with nothing entered it is not expected and has no target.
    if (b.ot && !b.rows) return "ot";
    if (date !== cur.date || shift !== cur.shift) {
      // A past shift is over; a future one has not started.
      const past = `${date}${shift === "night" ? "2" : "1"}` < `${cur.date}${cur.shift === "night" ? "2" : "1"}`;
      return past ? (b.rows ? "done" : "missing") : "future";
    }
    const m = now.minute + (shift === "night" && now.minute < 480 ? 1440 : 0);
    if (m < b.binFrom) return "future";
    if (m < b.to) return "current";
    return b.rows ? "done" : "missing";
  }
  const STATE_TEXT = { done: "ส่งยอดแล้ว / Submitted", missing: "ยังไม่ส่งยอด / Not submitted", current: "ช่วงปัจจุบัน / Now", future: "ยังไม่ถึง / Upcoming", ot: "โอที ไม่ได้ทำ / No OT" };
  // The block's main problem: the longest stop (not planned stops) with its note, else any note, else the NG count.
  const problemOf = (b) => {
    const stops = b.stops.filter(([c]) => !PLANNED_CODES.includes(c));
    const items = stops.map(([c, m]) => ({ c, m, label: CODES[c] || [c, c], note: (b.notes.get(c) || []).join("; ") }));
    const extra = [...b.notes].filter(([c]) => !PLANNED_CODES.includes(c) && !stops.some(([s]) => s === c)).map(([c, list]) => ({ c, m: 0, label: CODES[c] || [c, c], note: list.join("; ") }));
    const all = items.concat(extra);
    const ngPct = b.output ? b.ng / b.output : 0;
    const tip = all.map((x) => `${x.c} ${x.label[0]} / ${x.label[1]}${x.m ? ` ${fmt(x.m)} นาที / min` : ""}${x.note ? ` – ${x.note}` : ""}`)
      .concat(b.ng ? [`NG ${fmt(b.ng)} ชิ้น / pcs (${Math.round(ngPct * 100)}%)`] : []);
    return { main: all[0] || null, more: Math.max(0, all.length - 1), ng: b.ng, ngPct, tip: tip.join("\n") };
  };
  const tone = (pct) => pct === null ? "none" : pct >= 1 ? "good" : pct >= 0.85 ? "warn" : "bad";

  // Small problem line inside a board cell: code chip, short reason, minutes; the note goes on a second line.
  const whyHtml = (b, p) => {
    const pr = problemOf(b), x = pr.main;
    // A note written on production time (code A) is shown as the note alone, without a stop chip.
    if (x && x.c === "A") return `<span class="mon-why-note mon-why-a">⚠ ${esc(x.note)}</span>`;
    if (x) return `<span class="mon-why"><i class="mon-code mon-code-${esc(x.c)}">${esc(x.c)}</i>${esc(x.label[0])}${x.m ? ` ${fmt(x.m)}น.` : ""}${pr.more ? ` +${pr.more}` : ""}</span>${x.note ? `<span class="mon-why-note">${esc(x.note)}</span>` : ""}`;
    if (pr.ng && pr.ngPct >= 0.02) return `<span class="mon-why mon-why-ng">NG ${fmt(pr.ng)}</span>`;
    if (p !== null && p < 0.85) return `<span class="mon-why mon-why-none">ไม่ระบุสาเหตุ / No reason</span>`;
    return "";
  };

  // End-of-shift summary under the board: the whole shift against its target, the problems that cost the most
  // minutes, and one line per machine. Shown once the selected shift is over; a running shift gets a short note.
  function shiftSummaryHtml(list, date, shift, live) {
    const cur = currentShift();
    const over = !live && `${date}${shift === "night" ? "2" : "1"}` < `${cur.date}${cur.shift === "night" ? "2" : "1"}`;
    const title = `<h2 class="mon-sum-title">📋 สรุปการทำงานของกะ / Shift summary <small>${esc(date)} · ${shift === "night" ? "กะกลางคืน / Night" : "กะกลางวัน / Day"}</small></h2>`;
    if (!over) return `<section class="mon-sum">${title}<p class="mon-empty">สรุปจะแสดงเมื่อจบกะ (${shift === "night" ? "08:00" : "20:00"}) — ระหว่างกะดูตัวเลขจากตารางด้านบน / The summary appears when the shift ends — meanwhile follow the board above</p></section>`;
    const stopLabel = (c) => (CODES[c] || [c, c]).join(" / ");
    const rows = list.map((m) => {
      const good = m.blocks.reduce((a, b) => a + b.good, 0), ng = m.blocks.reduce((a, b) => a + b.ng, 0);
      const stops = {}, notes = [];
      for (const b of m.blocks) {
        for (const [c, min] of b.stops) if (!PLANNED_CODES.includes(c)) stops[c] = (stops[c] || 0) + min;
        for (const [c, l] of b.notes) if (!PLANNED_CODES.includes(c)) for (const n of l) if (!notes.includes(n)) notes.push(n);
      }
      const missing = m.blocks.filter((b) => b.state === "missing").length;
      return { m, good, ng, stops: Object.entries(stops).sort((a, b) => b[1] - a[1]), notes, missing, stopMin: Object.values(stops).reduce((a, x) => a + x, 0) };
    });
    const tot = (f) => rows.reduce((a, r) => a + f(r), 0);
    const out = tot((r) => r.m.out), good = tot((r) => r.good), ng = tot((r) => r.ng), target = tot((r) => r.m.toNow);
    const pct = target ? out / target : null, missing = tot((r) => r.missing), stopMin = tot((r) => r.stopMin);
    const reached = rows.filter((r) => r.m.pct !== null && r.m.pct >= 1).length, behind = rows.filter((r) => r.m.pct !== null && r.m.pct < 0.85).length;
    const byCode = {};
    for (const r of rows) for (const [c, min] of r.stops) { const x = byCode[c] || (byCode[c] = { min: 0, machines: [] }); x.min += min; x.machines.push(r.m.name); }
    const top = Object.entries(byCode).sort((a, b) => b[1].min - a[1].min), maxMin = Math.max(1, ...top.map(([, x]) => x.min));
    const kpi = (label, value, note, t = "") => `<div class="mon-kpi${t ? " mon-" + t : ""}"><span>${label}</span><strong>${value}</strong><small>${note}</small></div>`;
    const kpis = `<div class="mon-kpis mon-sum-kpis">${[
      kpi("ยอดผลิตรวม / Total output", fmt(out), `ดี / Good ${fmt(good)} · NG ${fmt(ng)}${out ? ` (${(ng / out * 100).toFixed(1)}%)` : ""}`),
      kpi("เป้าทั้งกะ / Shift target", target ? fmt(target) : "—", out >= target ? `เกินเป้า / Above +${fmt(out - target)}` : `ขาดเป้า / Short −${fmt(target - out)}`),
      kpi("ถึงเป้า / Attainment", pct === null ? "—" : Math.round(pct * 100) + "%", `ถึงเป้า / On target ${fmt(reached)} · ต่ำกว่า 85% / Below 85% ${fmt(behind)} จาก / of ${fmt(rows.length)} เครื่อง / machines`, tone(pct)),
      kpi("เวลาหยุด / Stop time", `${fmt(stopMin)} <small>นาที / min</small>`, `ไม่รวมหยุดตามแผน / excl. planned · ช่วงที่ไม่ส่งยอด / slots not sent ${fmt(missing)}`, stopMin || missing ? "warn" : "good"),
    ].join("")}</div>`;
    const problems = top.length ? `<div class="mon-sum-problems"><h3>ปัญหาที่เสียเวลามากที่สุด / Problems that cost the most time</h3>${top.map(([c, x]) => `
      <div class="mon-sum-bar"><span><i class="mon-code mon-code-${esc(c)}">${esc(c)}</i>${esc(stopLabel(c))}</span><span class="mon-sum-track"><i style="width:${x.min / maxMin * 100}%"></i></span><b>${fmt(x.min)} นาที / min</b><small>${esc(x.machines.join(", "))}</small></div>`).join("")}</div>`
      : `<p class="mon-empty">ไม่มีเวลาหยุดนอกแผนในกะนี้ / No unplanned stops this shift</p>`;
    const table = `<div class="mon-sum-scroll"><table class="mon-sum-table"><thead><tr>
      <th>เครื่อง / Machine</th><th>งาน / Job</th><th>ยอด / Output</th><th>ดี / Good</th><th>NG</th><th>เป้า / Target</th><th>ถึงเป้า / Att.</th><th>เป้า/ชม. / Target/h</th><th>ไม่ส่ง / Not sent</th><th>ปัญหา / Problems</th>
      </tr></thead><tbody>${[...rows].sort((a, b) => (a.m.pct ?? 9) - (b.m.pct ?? 9)).map((r) => `<tr class="mon-${tone(r.m.pct)}">
        <td><b>${esc(r.m.name)}</b></td><td>${esc(r.m.part || "—")}${ordersHtml(r.m.blocks)}</td><td class="n">${fmt(r.m.out)}</td><td class="n">${fmt(r.good)}</td>
        <td class="n${r.m.out && r.ng / r.m.out >= 0.02 ? " mon-sum-ng" : ""}">${fmt(r.ng)}</td><td class="n">${r.m.toNow ? fmt(r.m.toNow) : "—"}</td>
        <td class="n mon-sum-pct">${r.m.pct === null ? "—" : Math.round(r.m.pct * 100) + "%"}</td><td class="n">${r.m.perHour === null ? "—" : fmt(r.m.perHour)}</td>
        <td class="n">${r.missing ? `<span class="mon-sum-miss">${r.missing}</span>` : "0"}</td>
        <td>${r.stops.map(([c, min]) => `<span class="mon-sum-stop"><i class="mon-code mon-code-${esc(c)}">${esc(c)}</i>${esc(stopLabel(c))} ${fmt(min)} น./min</span>`).join(" ")}${r.notes.length ? `<div class="mon-sum-note">${esc(r.notes.join("; "))}</div>` : ""}${!r.stops.length && !r.notes.length ? (r.m.pct !== null && r.m.pct < 0.85 ? `<span class="mon-sum-none">ไม่ระบุสาเหตุ / No reason</span>` : "—") : ""}</td>
      </tr>`).join("")}</tbody></table></div>`;
    return `<section class="mon-sum">${title}${kpis}${problems}<h3>รายเครื่อง / By machine <small>เรียงจากถึงเป้าน้อยไปมาก / lowest attainment first</small></h3>${table}</section>`;
  }

  // Every machine with records in the shift: its slots, output, target so far and reporters.
  function boardList(date, shift) {
    return activity.map((g) => {
      const blocks = summarize(g.rows, shift, productsFor(g.id, g.name), g.name);
      let out = 0, toNow = 0, total = 0, sent = 0;
      blocks.forEach((b) => {
        b.state = stateOf(b, date, shift); out += b.output; if (b.rows) sent++;
        if (b.target !== null && b.state !== "ot") { total += b.target; if (b.rows || b.state === "missing" || b.state === "done") toNow += b.target; }
      });
      const last = [...blocks].reverse().find((b) => b.parts.size);
      const users = [...new Set(blocks.flatMap((b) => [...b.users]))];
      const rated = [...blocks].reverse().find((b) => b.perHour !== null);
      return { ...g, blocks, out, toNow: Math.round(toNow), total, sent, users, perHour: rated ? rated.perHour : null, part: last ? [...last.parts].join(" + ") : "", pct: toNow > 0 ? out / Math.round(toNow) : null };
    });
  }

  // The jobs of a slot after a model change: name, then output / target · % for each when there are several.
  function jobLinesHtml(b) {
    if (!b.jobChanged || !b.rows) return "";
    const one = b.jobLines.length === 1;
    return `<span class="mon-jobs">${b.jobLines.map((l) => {
      const p = l.target ? Math.round(l.out / l.target * 100) : null;
      const name = `${esc(l.partNo)}${l.name && l.name !== l.partNo ? ` · ${esc(l.name)}` : ""}`;
      return `<span class="mon-job mon-${l.target ? tone(l.out / l.target) : "none"}" title="${name} · ${fmt(l.out)} / ${l.target === null ? "—" : fmt(l.target)}${p === null ? "" : ` (${p}%)`}">${one ? `<i>เปลี่ยนเป็น / Now</i> ` : ""}<em>${name}</em>${one ? "" : `<span>${fmt(l.out)} / ${l.target === null ? "—" : fmt(l.target)}${p === null ? "" : ` · ${p}%`}</span>`}</span>`;
    }).join("")}</span>`;
  }

  // Production orders of these slots: number, pieces made here, and what Kingdee has ordered and left.
  function ordersHtml(blocks) {
    const all = new Map(); blocks.forEach((b) => b.orders.forEach((q, k) => all.set(k, (all.get(k) || 0) + q)));
    if (!all.size) return "";
    void window.JRTL_MO.load().catch(() => {}); // at most every 20 minutes, and only when an order is on the screen
    return `<span class="mon-orders">${[...all].map(([k, q]) => { const [mo, code] = k.split("|"), brief = window.JRTL_MO.brief(mo); return `<span>${mo ? `<b data-no-lang>${esc(mo)}</b> ` : ""}${code ? `<small>เลขวัสดุ / Material code <span data-no-lang>${esc(code)}</span></small>` : ""}<i>ทำได้ / Made ${fmt(q)}</i>${brief ? `<small>${brief}</small>` : ""}</span>`; }).join("")}</span>`;
  }

  // Shift totals per job when the machine made more than one (the machine total adds them up).
  function jobTotalsHtml(blocks) {
    const map = new Map();
    blocks.forEach((b) => (b.jobLines || []).forEach((l) => {
      const k = l.partNo.toLowerCase(), o = map.get(k) || { partNo: l.partNo, out: 0, target: 0 };
      o.out += l.out; if (l.target && b.state !== "ot" && (b.rows || b.state === "missing" || b.state === "done")) o.target += l.target;
      map.set(k, o);
    }));
    if (map.size < 2) return "";
    return `<span class="mon-job-totals">${[...map.values()].map((o) => `<span class="mon-${o.target ? tone(o.out / o.target) : "none"}" title="${esc(o.partNo)} · ${fmt(o.out)} / ${o.target ? fmt(Math.round(o.target)) : "—"}">${esc(o.partNo)}: ${fmt(o.out)} / ${o.target ? fmt(Math.round(o.target)) : "—"}${o.target ? ` · ${Math.round(o.out / o.target * 100)}%` : ""}</span>`).join("")}</span>`;
  }

  // Width of a progress bar: 100% at the target and above.
  const barPct = (p) => `${p === null ? 0 : Math.max(0, Math.min(100, Math.round(p * 100)))}%`;
  function boardRowHtml(m) {
      const t = tone(m.pct);
      return `<button type="button" class="mon-row mon-${t}" data-id="${esc(m.id)}" data-name="${esc(m.name)}" title="ดูรายละเอียด / Open detail">
        <span class="mon-row-name mon-has-who"><span class="mon-row-text"><b>${esc(m.name)}</b><small>${esc(m.part || "—")}</small>${ordersHtml(m.blocks)}${m.users.length ? `<small class="mon-row-users">ผู้ส่ง / Sent by: ${esc(m.users.map((n) => { const st = staffOf(n); return st && !/\([^()]+\)\s*$/.test(n) ? `${n} (${st.id})` : n; }).join(", "))}</small>` : ""}</span>${whoHtml(m.users.map((n) => ({ name: n })))}</span>
        <span class="mon-row-total"><b>${fmt(m.out)}</b><small>/ ${m.toNow ? fmt(m.toNow) : "—"}</small><span class="mon-row-pct"><i style="--p:${barPct(m.pct)}"></i><em>${m.pct === null ? "—" : Math.round(m.pct * 100) + "%"}</em></span><small class="mon-per-hour" title="เป้าต่อชั่วโมงของงานล่าสุด (KPI 85%) / Hourly target of the latest job (KPI 85%)">เป้า/ชม. · Target/h ${m.perHour === null ? "—" : fmt(m.perHour)}</small>${jobTotalsHtml(m.blocks)}</span>
        ${m.blocks.map((b) => {
          const p = b.target ? b.output / b.target : null;
          return `<span class="mon-cell mon-state-${b.state} mon-${b.rows ? tone(p) : "none"}" data-slot="${b.label}" style="--p:${barPct(p)}" title="${b.label} · ${fmt(b.output)} / ${b.target === null ? "—" : fmt(b.target)}${b.users.size ? ` · ผู้ส่ง / Sent by ${esc([...b.users].join(", "))}` : ""}${b.rows && problemOf(b).tip ? "\n" + esc(problemOf(b).tip) : ""}">${b.rows ? `<b>${fmt(b.output)}<i class="mon-cell-tgt"> / ${b.target === null ? "—" : fmt(b.target)}</i></b><small class="mon-cell-rate">${p === null ? "" : `<span class="mon-cell-pct">${Math.round(p * 100)}%</span>`}${b.perHour === null ? "" : ` <span class="mon-cell-ph">${fmt(b.perHour)}/ชม.·h</span>`}</small>${jobLinesHtml(b)}${whyHtml(b, p)}` : b.state === "missing" ? "<small>ยังไม่ส่ง<br>Not sent</small>" : b.state === "current" ? "<small>ช่วงนี้<br>Now</small>" : b.state === "ot" ? "<small>โอที<br>No OT</small>" : ""}</span>`;
        }).join("")}
      </button>`;
  }
  const boardHead = (shift) => `<div class="mon-board-head"><span>เครื่อง / งาน · Machine / job</span><span>ยอด / เป้า · Output / target · เป้า/ชม. Target/h</span>${summarize([], shift, []).map((b) => `<span>${b.label}</span>`).join("")}</div>`;

  // view=row: only this machine's board row (shown inside its time sheet).
  function renderRow() {
    const date = $("m-date").value, shift = shiftNow();
    $("m-blocks").className = "mon-board";
    $("m-kpis").innerHTML = ""; $("m-cum").innerHTML = ""; $("m-note").textContent = "";
    if (needsDeploy) { $("m-blocks").innerHTML = `<p class="mon-empty">ต้องอัปเดต Apps Script ก่อน / Apps Script needs updating</p>`; tellParent(); return; }
    const key = (v) => clean(v).toLowerCase();
    const m = boardList(date, shift).find((x) => (machine.id && x.id === machine.id) || key(x.name) === key(machine.name));
    $("m-blocks").innerHTML = m ? boardHead(shift) + boardRowHtml(m)
      : `<p class="mon-empty">ยังไม่มียอดของเครื่องนี้ในกะนี้ — ส่งช่วงแรกแล้วจะแสดงที่นี่ / No output for this machine in this shift yet — it shows here after the first slot is sent</p>`;
    tellParent();
  }

  // Group known machine families without changing the underlying records or totals.
  function monitorMachineGroup(name) {
    const n = String(name || '').trim();
    if (/^(?:[1-9]|1[0-3])\s*#/.test(n)) return 0;
    if (/^bending\b/i.test(n)) return 1;
    if (/^cnc\b|^cnc[-\s]/i.test(n)) return 2;
    if (/^sw|^#\s*\d+\s*rw\b/i.test(n)) return 3;
    if (/^rv\d|^riveting\b/i.test(n)) return 4;
    return 5;
  }
  const monitorGroupNames = ["เครื่องปั๊ม / Press", "เครื่องพับ / Bending", "เครื่อง CNC", "เครื่องเชื่อม / Welding", "เครื่องย้ำรีเวท / Riveting", "เครื่องอื่น ๆ / Other"];
  function groupedMonitorRows(list) {
    const sorted = [...list].sort((a, b) => monitorMachineGroup(a.name) - monitorMachineGroup(b.name) || a.name.localeCompare(b.name, "th", { numeric: true, sensitivity: "base" }));
    let last = -1;
    return sorted.map((m) => {
      const group = monitorMachineGroup(m.name);
      const heading = group === last ? "" : `<div role="heading" aria-level="2" class="mon-group">${monitorGroupNames[group]}</div>`;
      last = group;
      return heading + boardRowHtml(m);
    }).join("");
  }

  // One row per machine: shift output against the target so far, and the five slots as small cells.
  function renderAll() {
    const date = $("m-date").value, shift = shiftNow(), cur = currentShift();
    const live = date === cur.date && shift === cur.shift;
    $("m-blocks").className = "mon-board";
    $("m-cum").innerHTML = "";
    if (needsDeploy) {
      $("m-kpis").innerHTML = `<p class="mon-empty">ต้องอัปเดต Apps Script ก่อนจึงจะแสดงทุกเครื่องได้ — เลือกเครื่องจากรายการด้านบนแทนได้ / Apps Script needs the latest deploy to show all machines — pick a machine above meanwhile</p>`;
      $("m-blocks").innerHTML = `<section class="mon-sort">${sortingHtml(date, shift)}</section>`; return;
    }
    const list = boardList(date, shift);
    const sum = (k) => list.reduce((a, m) => a + m[k], 0);
    const out = sum("out"), toNow = sum("toNow"), pct = toNow > 0 ? out / toNow : null;
    const behind = list.filter((m) => m.pct !== null && m.pct < 0.85).length;
    $("m-kpis").innerHTML = [
      ["เครื่องที่ส่งยอด / Machines reporting", fmt(list.length), live ? "ในกะนี้ / this shift" : "ในกะที่เลือก / selected shift", ""],
      ["ยอดผลิตรวม / Total output", fmt(out), "ดี + NG / Good + NG", ""],
      ["ถึงเป้า / Attainment", pct === null ? "—" : Math.round(pct * 100) + "%", `เป้าช่วงที่ครบกำหนด / Target due ${toNow ? fmt(toNow) : "—"}`, tone(pct)],
      ["ต่ำกว่า 85% / Below 85%", fmt(behind), behind ? "เครื่องที่ต้องตาม / machines to follow up" : "ทุกเครื่องตามเป้า / all on track", behind ? "bad" : list.length ? "good" : ""],
    ].map(([label, value, note, t]) => `<div class="mon-kpi${t ? " mon-" + t : ""}"><span>${label}</span><strong>${value}</strong><small>${note}</small></div>`).join("");
    if (!list.length) {
      $("m-blocks").innerHTML = `<p class="mon-empty">ยังไม่มีเครื่องส่งยอดในกะนี้ — เครื่องจะขึ้นเองเมื่อกรอกยอดในใบลงเวลา / No machine has reported in this shift yet — machines appear once output is entered in the time sheet</p><section class="mon-sort">${sortingHtml(date, shift)}</section>`;
      return;
    }
    $("m-blocks").innerHTML = boardHead(shift) + groupedMonitorRows(list) + shiftSummaryHtml(list, date, shift, live) + `<section class="mon-sort">${sortingHtml(date, shift)}</section>`;
    $("m-note").textContent = "แผนกคัดงาน: แยกรายคนที่รายงาน ยอดคัด ดี NG ต่อช่วง กดที่ชื่อเพื่อเปิดรายงาน / Sorting: one row per reporter, sorted, good and NG per slot, tap a name to open the report · แสดงทุกเครื่องที่มีบันทึกเวลาในกะนี้ แยกตามประเภทเครื่อง · กดที่เครื่องเพื่อดูรายละเอียด · % = ยอดเทียบเป้า (KPI 85% จาก Production Capacity × นาทีที่ใช้ได้; งานที่ไม่มีใน Capacity ใช้ความเร็ว × คาวิตี้ × 85%) นับเฉพาะช่วงที่ส่งแล้วหรือเลยเวลาแล้ว / Every machine with a time record in this shift, grouped by machine type · tap a machine for its detail · % = output vs target (Production Capacity KPI 85% × available minutes; parts not in Capacity use speed × cavity × 85%) over blocks reported or already past · รีเฟรชทุก 1 นาที / refreshes every minute";
  }

  const SHIFT_TITLE = { day: "กะกลางวัน / Day 08:00–20:00", night: "กะกลางคืน / Night 20:00–08:00" };
  // Draw each shift with the normal view, then keep its parts in one section per shift.
  function renderBoth() {
    if (!bothData) return;
    const parts = ["day", "night"].map((s) => {
      const d = bothData[s]; viewShift = s;
      ({ activity, sorting, rows, source, needsDeploy } = d);
      try { if (d.failed) return `<section class="mon-shift-part" data-shift="${s}"><h2 class="mon-shift-h">${SHIFT_TITLE[s]}</h2><p class="mon-empty">โหลดไม่สำเร็จ จะลองใหม่ / Load failed, retrying</p></section>`;
        isAll() ? renderAll() : render();
        return `<section class="mon-shift-part" data-shift="${s}"><h2 class="mon-shift-h">${SHIFT_TITLE[s]}</h2><div class="mon-kpis">${$("m-kpis").innerHTML}</div><div class="${$("m-blocks").className}">${$("m-blocks").innerHTML}</div>${$("m-cum").innerHTML ? `<div class="mon-cum">${$("m-cum").innerHTML}</div>` : ""}</section>`;
      } finally { viewShift = null; }
    });
    $("m-kpis").innerHTML = ""; $("m-cum").innerHTML = "";
    $("m-blocks").className = "mon-both"; $("m-blocks").innerHTML = parts.join("");
    tellParent();
  }
  // Photos the operators took of a stop (codes D, E, G; see google-sheet/StopPhotos.gs), one machine and shift.
  let stopPhotos = [], stopPhotosFor = "";
  async function loadStopPhotos(date, shift) {
    const key = [date, shift, machine.id, machine.name].join("|");
    if (key !== stopPhotosFor) { stopPhotosFor = key; stopPhotos = []; }
    try {
      const url = new URL(API);
      Object.entries({ action: "stopPhotos", date, shift, machineId: machine.id, machineName: machine.name }).forEach(([k, v]) => url.searchParams.set(k, v || ""));
      const ans = await (await fetch(url, { cache: "no-store" })).json();
      if (key !== stopPhotosFor || !Array.isArray(ans.photos) || JSON.stringify(ans.photos) === JSON.stringify(stopPhotos)) return;
      stopPhotos = ans.photos; if (!isAll() && !isBoth() && rows.length) render();
    } catch {}
  }
  const stopPhotosHtml = (b, code, shift) => {
    const list = stopPhotos.filter((p) => p.code === code && rows.some((r) => r.submissionId === p.submissionId) && SLOTS.place(p, shift).some((x) => x.i === b.i));
    return list.length ? `<span class="mon-photos">${list.map((p) => `<a href="https://drive.google.com/file/d/${encodeURIComponent(p.photoId)}/view" target="_blank" rel="noopener" title="${esc(`${p.startTime}–${p.endTime} · ${p.detail || "รูป / Photo"}`)}"><img src="https://drive.google.com/thumbnail?id=${encodeURIComponent(p.photoId)}&sz=w240" alt="รูป / Photo ${esc(p.code)} ${esc(p.startTime)}" loading="lazy" referrerpolicy="no-referrer"></a>`).join("")}</span>` : "";
  };

  function render() {
    if (rowView) return renderRow();
    if (isBoth() && !viewShift) return renderBoth();
    if (isAll()) return renderAll();
    $("m-blocks").className = "mon-blocks";
    const date = $("m-date").value, shift = shiftNow();
    const blocks = summarize(rows, shift), now = bkk(), cur = currentShift();
    const live = date === cur.date && shift === cur.shift;
    const elapsed = live ? Math.min(720, (now.minute - base(shift) + 1440) % 1440) : 720;
    let toNowTarget = 0, out = 0, good = 0, ng = 0, shiftTarget = 0, submitted = 0;
    blocks.forEach((b) => {
      b.state = stateOf(b, date, shift);
      out += b.output; good += b.good; ng += b.ng; if (b.rows) submitted++;
      if (b.target !== null && b.state !== "ot") {
        shiftTarget += b.target;
        // Count a block once it is reported or over: the block in progress is usually entered when it ends.
        if (b.rows || b.state === "missing" || b.state === "done") toNowTarget += b.target;
      }
    });
    toNowTarget = Math.round(toNowTarget);
    const curBlock = live ? blocks.find((b) => b.state === "current") : null;
    const pctNow = toNowTarget > 0 ? out / toNowTarget : null;
    const remain = curBlock ? Math.max(0, curBlock.to - base(shift) - elapsed) : 0;

    $("m-kpis").innerHTML = [
      ["ยอดผลิตทั้งกะ / Shift output", fmt(out), `ดี / Good ${fmt(good)} · NG ${fmt(ng)}`, ""],
      [live ? "เป้าถึงตอนนี้ / Target so far" : "เป้าทั้งกะ / Shift target", toNowTarget ? fmt(live ? toNowTarget : shiftTarget) : "—", `เป้าทั้งกะ / Shift target ${shiftTarget ? fmt(shiftTarget) : "—"}`, ""],
      ["ถึงเป้า / Attainment", pctNow === null ? "—" : `${Math.round(pctNow * 100)}%`, pctNow === null ? "ยังไม่มีเป้า / No target yet" : out >= toNowTarget ? `เกินเป้า / Above +${fmt(out - toNowTarget)}` : `ขาดเป้า / Short −${fmt(toNowTarget - out)}`, tone(pctNow)],
      curBlock ? ["ช่วงนี้ / This block", curBlock.label, `เหลือ / Left ${Math.floor(remain / 60)}:${pad(remain % 60)} ชม. / h · ส่งแล้ว / Sent ${submitted}/${NB}`, ""]
        : ["ช่วงที่ส่งแล้ว / Blocks sent", `${submitted}/${NB}`, live ? "" : "กะนี้จบแล้วหรือยังไม่เริ่ม / Shift not running", ""],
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
        <div class="mon-val"><strong>${b.rows ? fmt(b.output) : "—"}</strong><span>/ ${b.target === null ? "—" : fmt(b.target)} ชิ้น / pcs</span>${b.perHour === null ? "" : `<small class="mon-per-hour">เป้า/ชม. · Target/h ${fmt(b.perHour)}</small>`}${jobLinesHtml(b)}</div>
        <div class="mon-pct">${b.rows && pct !== null ? `${Math.round(pct * 100)}%` : b.state === "missing" ? "ยังไม่ส่ง / Not sent" : "&nbsp;"}</div>
        <dl class="mon-meta">
          <div><dt>ดี / Good · NG</dt><dd>${fmt(b.good)} · ${fmt(b.ng)}</dd></div>
          <div><dt>เดินเครื่อง / Run</dt><dd>${fmt(b.runOnce ?? (b.codes.A || 0))} นาที / min</dd></div>
          <div><dt>ความเร็ว / Speed</dt><dd>${b.speedText || "—"}${b.estimated && b.speed ? ` <em title="ใช้ค่าจากช่วงอื่น / taken from another block">*</em>` : ""}</dd></div>
          <div><dt>เป้า ชิ้น/นาที / Target pcs/min</dt><dd>${b.rateText || "—"}</dd></div>
          ${b.users.size ? `<div class="mon-users"><dt>ผู้ส่งยอด / Sent by</dt><dd>${esc([...b.users].join(", "))}</dd></div>` : ""}
        </dl>
        ${b.stops.length ? `<ul class="mon-stops">${b.stops.map(([c, m]) => `<li><span class="mon-code mon-code-${c}">${c}</span>${esc((CODES[c] || [c, c]).join(" / "))}<b>${fmt(m)} นาที / min</b>${b.notes.get(c) ? `<em class="mon-stop-note">${esc(b.notes.get(c).join("; "))}</em>` : ""}${stopPhotosHtml(b, c, shift)}</li>`).join("")}</ul>` : ""}
        ${(() => { const other = [...b.notes].filter(([c]) => !b.stops.some(([s]) => s === c)); return other.length ? `<p class="mon-notes"><b>ปัญหา / Problem:</b> ${esc(other.map(([, l]) => l.join("; ")).join("; "))}</p>` : ""; })()}
        ${b.parts.size ? `<p class="mon-part" title="${esc([...b.parts].join(", "))}">${esc([...b.parts].join(", "))}</p>` : ""}${ordersHtml([b])}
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
    $("m-note").textContent = `เป้าต่อช่วง = KPI 85% (ชิ้น/นาที) จาก Production Capacity × นาทีที่ใช้ได้ (ความยาวช่วง 120 หรือ 150 นาที − หยุดตามแผน X − ประชุม/เปลี่ยนกะ H; เวลาพักก่อนช่วงไม่นับ) · † = ค่าของ Part No. นี้จากเครื่องอื่น · ‡ = ไม่มีใน Capacity ใช้ความเร็ว × คาวิตี้ × 85% / Block target = Production Capacity KPI 85% (pcs/min) × available minutes (slot length 120 or 150 min − planned stop X − meeting H; the break before a slot is not counted) · † = this Part No.'s rate on another machine · ‡ = not in Capacity, speed × cavity × 85% · ยอด = ดี + NG / Output = good + NG · * = ความเร็วจากช่วงอื่น / speed from another block${specNote} · รีเฟรชทุก 1 นาที / refreshes every minute${source === "legacy" ? " · ข้อมูลรูปแบบเดิม: ยอดอยู่ช่วงแรกของแต่ละรอบส่ง / older format: quantity sits in the first block of each submission · ช่วงพัก 12:00–13:00 / 17:00–17:30 (กะดึก 00:00–01:00 / 05:00–05:30) นับรวมในช่วงถัดไป / breaks count in the next slot" : ""}`;
  }

  async function load() {
    if (!machine.name && !machine.id) { $("m-kpis").innerHTML = `<p class="mon-empty">เลือกเครื่องด้านบน / Pick a machine above</p>`; $("m-blocks").innerHTML = ""; $("m-cum").innerHTML = ""; return; }
    const req = ++request; loading = true; $("m-updated").textContent = "กำลังโหลด… / Loading…";
    try {
      if (isBoth()) {
        if (isAll()) void loadStaff();
        const date = $("m-date").value;
        const one = async (s) => {
          if (!isAll()) { const ans = await fetchRows(date, s); return { rows: ans.rows, source: ans.source, activity: [], sorting: [], needsDeploy: false }; }
          const sortP = fetchSorting(date, s).catch(() => null);
          let act = [], deploy = false;
          try { act = await fetchActivity(date, s); } catch (error) { if (!error.deploy) throw error; deploy = true; }
          return { activity: act, sorting: await sortP, rows: [], source: "", needsDeploy: deploy };
        };
        const got = await Promise.all(["day", "night"].map((s) => one(s).catch(() => ({ failed: true, activity: [], sorting: [], rows: [], source: "", needsDeploy: false }))));
        if (req !== request) return;
        if (got.every((g) => g.failed)) throw new Error("load");
        bothData = { day: got[0], night: got[1] };
        loadedAt = new Date(); render();
        $("m-updated").textContent = `อัปเดต / Updated ${bkk(loadedAt).time}`;
        return;
      }
      bothData = null;
      if (isAll() || rowView) {
        void loadStaff();
        const sortP = rowView ? Promise.resolve([]) : fetchSorting($("m-date").value, shiftNow()).catch(() => null);
        try { activity = await fetchActivity($("m-date").value, shiftNow()); needsDeploy = false; }
        catch (error) { if (!error.deploy) throw error; activity = []; needsDeploy = true; }
        sorting = await sortP;
        if (req !== request) return;
        loadedAt = new Date(); render();
        $("m-updated").textContent = `อัปเดต / Updated ${bkk(loadedAt).time}`;
        return;
      }
      void loadStopPhotos($("m-date").value, shiftNow());
      const ans = await fetchRows($("m-date").value, shiftNow());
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
    if (isAll()) { url.searchParams.set("id", ALL); url.searchParams.delete("name"); }
    else { url.searchParams.set("name", machine.name); if (machine.id) url.searchParams.set("id", machine.id); else url.searchParams.delete("id"); }
    history.replaceState(null, "", url);
    $("m-name").textContent = machine.name || "เลือกเครื่อง / Pick a machine";
    $("m-sub").textContent = `${$("m-date").value.split("-").reverse().join("/")} · ${isBoth() ? "ทั้ง 2 กะ / Both shifts 08:00–08:00" : $("m-shift").value === "night" ? "กะกลางคืน / Night 20:00–08:00" : "กะกลางวัน / Day 08:00–20:00"}`;
    document.title = `${machine.name || "มอนิเตอร์"} · มอนิเตอร์ 2 ชม. / 2-hour monitor · JRTL-PS`;
    const entry = new URL("./machine-time-sheet.html", location.href);
    if (machine.id) entry.searchParams.set("id", machine.id); if (machine.name) entry.searchParams.set("name", machine.name);
    $("m-entry").href = entry.href;
    $("m-entry").hidden = isAll();
    if (!rowView && (machine.name || machine.id)) { try { localStorage.setItem(SAVED_KEY, JSON.stringify(machine)); } catch {} }
    tellParent();
  }

  function tellParent() {
    if (!embed || parent === window) return;
    try { parent.postMessage({ type: "jrtl-2h-monitor", height: Math.ceil(document.querySelector(".mon").getBoundingClientRect().height) + 2, machine }, location.origin); } catch {}
  }

  async function loadLists() {
    try {
      machines = parseCsv(await (await fetch("./assets/machine-time-sheet-machines.csv", { cache: "no-store" })).text());
      const m = isAll() ? null : machines.find((x) => x.id === machine.id) || machines.find((x) => [x.name, ...String(x.aliases || "").split("|")].some((n) => clean(n) && clean(n).toLowerCase() === machine.name.toLowerCase()));
      if (m) machine = { id: m.id, name: m.name };
      $("m-machine").innerHTML = `<option value="${ALL}"${isAll() ? " selected" : ""}>★ ${ALL_NAME}</option>` + machines.map((x) => `<option value="${esc(x.id)}"${x.id === machine.id ? " selected" : ""}>${esc(x.name)}</option>`).join("");
    } catch {}
    try {
      if (!allProducts.length) allProducts = parseCsv(await (await fetch("./assets/machine-time-sheet-products.csv", { cache: "no-store" })).text());
    } catch { allProducts = []; }
    products = isAll() ? [] : productsFor(machine.id, machine.name);
  }

  function setCurrent() { const c = currentShift(); $("m-date").value = c.date; $("m-shift").value = c.shift; }

  async function init() {
    if (embed) { $("m-entry").target = "_blank"; new ResizeObserver(tellParent).observe(document.body); }
    window.addEventListener("message", (e) => { if (e.origin === location.origin && e.data?.type === "jrtl-2h-refresh") void load(); });
    if (params.get("date")) $("m-date").value = params.get("date"); else setCurrent();
    if (["day", "night", BOTH].includes(params.get("shift"))) $("m-shift").value = params.get("shift");
    await loadLists(); syncUrl(); void load(); void loadCapacity();
    const pick = async (next) => { machine = next; await loadLists(); syncUrl(); rows = []; activity = []; void load(); };
    $("m-machine").addEventListener("change", (e) => { const m = machines.find((x) => x.id === e.target.value); void pick(m ? { id: m.id, name: m.name } : allMachines()); });
    $("m-blocks").addEventListener("click", (e) => {
      const row = e.target.closest(".mon-row"); if (!row) return;
      if (rowView) { const u = new URL("./machine-2h-monitor.html", location.href); u.searchParams.set("id", row.dataset.id); u.searchParams.set("name", row.dataset.name); u.searchParams.set("date", $("m-date").value); u.searchParams.set("shift", row.closest("[data-shift]")?.dataset.shift || shiftNow()); window.open(u.href, "_blank", "noopener"); return; }
      const m = machines.find((x) => x.id === row.dataset.id) || machines.find((x) => clean(x.name).toLowerCase() === clean(row.dataset.name).toLowerCase());
      void pick(m ? { id: m.id, name: m.name } : { id: row.dataset.id, name: row.dataset.name });
    });
    for (const id of ["m-date", "m-shift"]) $(id).addEventListener("change", () => { syncUrl(); rows = []; sorting = []; bothData = null; void load(); });
    $("m-now").addEventListener("click", () => { setCurrent(); syncUrl(); void load(); });
    $("m-refresh").addEventListener("click", () => void load());
    const tick = () => { $("m-clock").textContent = bkk().time; };
    window.JRTL_MO.onChange(() => render()); // ordered and left of the orders on the screen
    tick(); setInterval(tick, 15000);
    setInterval(() => { if (!document.hidden && !loading) { render(); void load(); } }, REFRESH_MS);
    setInterval(() => { if (!document.hidden) void loadCapacity(true); }, CAP_MAX_AGE);
    document.addEventListener("visibilitychange", () => { if (!document.hidden && loadedAt && Date.now() - loadedAt > REFRESH_MS) void load(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true }); else init();
})();


