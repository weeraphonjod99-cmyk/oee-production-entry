// Machine time sheet (2-hour blocks): employees record what the machine did in each 2-hour block
// with activity codes A–N and the output of each running activity, submit block by block, and
// print a one-page shift report (PDF). Totals still go through appendLog, so the dashboard and the
// OEE sheets keep working; each activity row is kept in the "บันทึกช่วงเวลา" tab of the separate time-record spreadsheet.
(() => {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const CODES = [
    ["A", "ผลิตงาน", "Running", null], ["B", "เปลี่ยนรุ่น", "Changeover", "changeoverMinutes"],
    ["C", "ตรวจสอบ", "Inspection", "inspectionMinutes"], ["D", "ซ่อมเครื่อง", "Machine repair", "equipmentRepairMinutes"],
    ["E", "ซ่อมแม่พิมพ์", "Mold repair", "moldRepairMinutes"], ["F", "เปลี่ยนวัตถุดิบ", "Material change", "materialChangeMinutes"],
    ["G", "หยุดไม่ทราบสาเหตุ", "Unplanned stop", "emergencyStopMinutes"], ["H", "ประชุม / 5S / เปลี่ยนกะ", "Meeting / 5S", "meetingMinutes"],
    ["X", "หยุดตามแผน", "Planned stop", "plannedStopMinutes"], ["N", "ทดลองงานใหม่", "New model", "newModelMinutes"],
  ];
  const PHOTOS = window.JRTL_STOP_PHOTOS; // stop-photos.js: pictures for codes D, E and G
  const LABEL = Object.fromEntries(CODES.map(([c, th]) => [c, th]));
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const clean = (v) => String(v == null ? "" : v).trim();
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const num = (v) => Number(v) || 0;
  const fmt = (v, d = 0) => Number.isFinite(v) ? v.toLocaleString("th-TH", { maximumFractionDigits: d, minimumFractionDigits: d }) : "—";
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `id-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const pad = (n) => String(n).padStart(2, "0");
  const bkk = (date = new Date()) => {
    const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
    const g = (t) => p.find((x) => x.type === t)?.value || "";
    return { date: `${g("year")}-${g("month")}-${g("day")}`, time: `${g("hour")}:${g("minute")}` };
  };
  const clockOf = (m) => `${pad(Math.floor((m % 1440) / 60))}:${pad(m % 60)}`;
  const minutesOf = (clock) => { const m = /^(\d{1,2}):(\d{2})/.exec(clean(clock)); return m ? +m[1] * 60 + +m[2] : null; };
  const dur = (m) => m < 60 ? `${m} นาที` : `${Math.floor(m / 60)} ชม.${m % 60 ? ` ${m % 60} นาที` : ""}`;
  const dateLabel = (d) => d ? d.split("-").reverse().join("/") : "—";
  const shiftLabel = (s) => s === "night" ? "กะกลางคืน 20:00–08:00" : "กะกลางวัน 08:00–20:00";

  let machineId = clean(params.get("id"));
  let machineName = clean(params.get("name"));
  let products = [];
  let specsLoaded = false;
  let lockWant = null;   // Step / Tooling No. to select once the history list is ready
  let blocks = [];
  let sent = [];          // server rows for this machine/date/shift
  let sentSource = "";    // "blocks" | "legacy" | "local" | ""
  let busy = false;
  // One request at a time per page: the block and "send all" controls share this lock.
  let sendingBlock = false;
  let saveTimer = 0;
  let statusRequest = 0;

  // ---------- shift geometry ----------
  const base = () => $("shift").value === "night" ? 1200 : 480;
  const toShift = (clock) => { const m = minutesOf(clock); if (m === null) return null; return $("shift").value === "night" && m < 480 ? m + 1440 : m; };
  const toShiftEnd = (clock) => { const m = minutesOf(clock); if (m === null) return null; return $("shift").value === "night" && m <= 480 ? m + 1440 : (m === 0 ? 1440 : m); };
  // Report slots (shift-slots.js): 08:00–10:00, 10:00–12:00, 13:00–15:00, 15:00–17:00, 17:30–20:00 (night: 20:00–22:00,
  // 22:00–00:00, 01:00–03:00, 03:00–05:00, 05:30–08:00). A slot also takes the break before it (binFrom), so work or a
  // stop in 12:00–13:00 can be recorded in 13:00–15:00; only the slot's own minutes count toward "complete".
  const SLOTS = window.JRTL_SHIFT_SLOTS, NB = SLOTS.COUNT;
  const blockList = () => SLOTS.slots($("shift").value).map((s) => ({ from: s.from, to: s.to, binFrom: s.binFrom, len: s.len, start: s.start, end: s.end, label: s.label }));
  const blockOfClock = (clock) => SLOTS.indexOf(clock, $("shift").value);

  // ---------- header defaults ----------
  const header = () => ({
    employee: clean($("employee").value), date: $("date").value, shift: $("shift").value,
    productName: clean($("product").value), partNo: clean($("part").value), step: lockedValue("step") || "-", toolingNo: lockedValue("tooling"),
    speed: clean($("speed").value), cavity: clean($("cavity").value), material: clean($("material").value),
  });
  const productForPart = (part) => products.find((p) => p.partNo.toLowerCase() === clean(part).toLowerCase());
  // Product name, Step, Tooling No. and cavity of a part: its last run on this machine (partSpecs), else defaults.
  // Product name of a part: this machine's history first (OEE tab via partSpecs / the product list), then
  // Production Capacity (this machine's tab, else any tab). A Part No. typed as the name is not a name.
  const pKey = (v) => String(v ?? "").toUpperCase().replace(/[^0-9A-Z\u0E00-\u0E7F]/g, "");
  const realName = (name, part) => { const n = clean(name); return n && pKey(n) !== pKey(part) ? n : ""; };
  const CAPN_KEY = "jrtl-capacity-names-v1";
  let capNames = null; // Map partKey -> [{ m: machineKey, name, part }]
  try { const c = JSON.parse(localStorage.getItem(CAPN_KEY) || "null"); if (c && Date.now() - c.at < 12 * 36e5 && Array.isArray(c.list)) capNames = new Map(c.list); } catch {}
  const historyPart = (part) => productForPart(part) || products.find((p) => pKey(p.partNo) === pKey(part) && pKey(part));
  function partInfo(part) {
    if (!pKey(part)) return { src: "" };
    const p = historyPart(part), own = realName(p?.productName, part);
    if (own) return { name: own, src: "history" };
    const list = capNames?.get(pKey(part)) || [], mine = list.find((x) => x.m === pKey(machineName));
    if (mine) return { name: mine.name, src: p ? "history" : "capacity" };
    if (list.length) return { name: list[0].name, src: p ? "history" : "other", other: list[0].machine };
    return { src: p ? "history" : "" };
  }
  const partNameHtml = (part) => {
    const x = partInfo(part); if (!x.src) return pKey(part) ? `<span class="pn-warn" title="ไม่พบในประวัติเครื่องนี้และ Production Capacity / Not in this machine's history or Production Capacity">⚠ ไม่พบ Part นี้ / Part not found</span>` : "";
    const name = x.name ? `<b>${esc(x.name)}</b>` : `<span class="pn-muted">ไม่มีชื่องาน / No product name</span>`;
    return x.src === "history" ? `<span title="ประวัติเครื่องนี้ / this machine's history">${name}</span>`
      : x.src === "capacity" ? `<span title="จาก Production Capacity ของเครื่องนี้ / from this machine's Production Capacity">${name} <span class="pn-muted">· Capacity</span></span>`
      : `<span title="ยังไม่เคยผลิตที่เครื่องนี้ มีที่ ${esc(x.other || "")} / not run on this machine before, listed on ${esc(x.other || "")}">${name} <span class="pn-warn">· ⚠ ใหม่ที่เครื่องนี้ / new here</span></span>`;
  };
  const refreshPartNames = () => document.querySelectorAll('[data-row] [data-k="partNo"]').forEach((inp) => { const t = inp.closest(".f-part")?.querySelector(".part-name"); if (t) t.innerHTML = partNameHtml(inp.value); });
  async function loadCapNames() {
    if (!capNames) {
      try {
        const url = new URL(API); url.searchParams.set("action", "productionCapacity");
        const ans = await (await fetch(url, { cache: "no-store" })).json(), map = new Map();
        (ans.capacity?.machines || []).forEach((m) => (m.records || []).forEach((r) => {
          const name = realName(r.productName, r.partNo); if (!name) return;
          String(r.partNo || "").split(/[\n,&]+/).map((x) => x.trim()).filter(Boolean).forEach((part) => {
            const k = pKey(part); if (!map.has(k)) map.set(k, []);
            map.get(k).push({ m: pKey(r.machineName || m.machineName), machine: clean(r.machineName || m.machineName), name, part });
          });
        }));
        if (!map.size) return;
        capNames = map;
        try { localStorage.setItem(CAPN_KEY, JSON.stringify({ at: Date.now(), list: [...map] })); } catch {}
      } catch { return; }
    }
    // Parts registered for this machine in Production Capacity join the Part No. list.
    const have = new Set(products.map((p) => pKey(p.partNo))), extra = [];
    capNames.forEach((list) => list.forEach((x) => { if (x.m === pKey(machineName) && !have.has(pKey(x.part))) { have.add(pKey(x.part)); extra.push(x); } }));
    if (extra.length) $("part-list").insertAdjacentHTML("beforeend", extra.map((x) => `<option value="${esc(x.part)}">${esc(x.name)} · Capacity</option>`).join(""));
    refreshPartNames();
  }
  const jobSpec = (part) => {
    const p = productForPart(part);
    return { productName: partInfo(part).name || "", step: clean(p?.step) || "-", toolingNo: clean(p?.toolingNo), cavity: num(p?.cavityQty) || 1 };
  };
  // The shift has no "main job" box any more: a new row takes the Part No. and speed of the latest
  // production row (draft or sent), so a running job carries on from slot to slot.
  const stepOf = (r) => clean(r.step) || jobSpec(clean(r.partNo)).step || "-";
  // ---------- mold (Tooling No.) of a row ----------
  // The same Part No. can run on several molds, so the mold is chosen per row: molds this machine ran for the
  // part (its Step first), then the tooling register. It is never guessed when there is more than one.
  const sameStep = (a, b) => (clean(a) || "-").toLowerCase() === (clean(b) || "-").toLowerCase();
  function moldOptions(part, step) {
    const p = historyPart(part), main = [], other = [], seen = new Set();
    const add = (list, no, extra) => { const k = pKey(no); if (!k || seen.has(k)) return; seen.add(k); list.push({ no: clean(no), ...extra }); };
    const combos = (Array.isArray(p?.combos) ? p.combos : []).filter((c) => clean(c.toolingNo)).sort((a, b) => String(b.lastDate || "").localeCompare(String(a.lastDate || "")));
    combos.filter((c) => sameStep(c.step, step)).forEach((c) => add(main, c.toolingNo, { last: c.lastDate }));
    combos.filter((c) => !sameStep(c.step, step)).forEach((c) => add(other, c.toolingNo, { step: clean(c.step) || "-" }));
    (p?.registeredTooling || []).forEach((t) => add(main, t, { registered: true }));
    return { main, other };
  }
  // The mold this shift ran for the part just before this row, else the only mold known for it, else "". Always optional: welding and similar jobs have no mold.
  function moldOf(r) {
    if (r.tooling !== undefined) return clean(r.tooling);
    const part = clean(r.partNo); if (!part) return "";
    const step = stepOf(r), same = (p, st) => pKey(p) === pKey(part) && sameStep(st, step), at = toShift(r.start) ?? 0;
    // Worked out each time, so correcting an earlier slot's mold also corrects the slots after it.
    const known = [...(sent || []).filter((x) => clean(x.toolingNo) && same(x.partNo, x.step)).map((x) => ({ from: toShift(x.startTime) ?? 0, no: clean(x.toolingNo) })),
      ...(blocks || []).flatMap((b) => b.rows).filter((x) => x !== r && clean(x.tooling) && same(x.partNo, stepOf(x))).map((x) => ({ from: toShift(x.start) ?? 0, no: clean(x.tooling) }))].sort((a, b) => a.from - b.from);
    const last = known.filter((x) => x.from <= at).pop() || known[0];
    if (last) return last.no;
    const { main } = moldOptions(part, step);
    return main.length === 1 ? main[0].no : "";
  }
  // ---------- production order (MO) of a row ----------
  // The order this output is made for, chosen by the employee (mo-orders.js). It carries on to the next rows of the
  // same part in the shift, and is never guessed from the order list. Always optional.
  const MO = window.JRTL_MO;
  function moOf(r) {
    if (r.mo !== undefined) return clean(r.mo);
    const part = clean(r.partNo); if (!part) return "";
    const step = stepOf(r), same = (p, st) => pKey(p) === pKey(part) && sameStep(st, step), at = toShift(r.start) ?? 0;
    const known = [...(sent || []).filter((x) => clean(x.moNo) && same(x.partNo, x.step)).map((x) => ({ from: toShift(x.startTime) ?? 0, mo: clean(x.moNo) })),
      ...(blocks || []).flatMap((b) => b.rows).filter((x) => x !== r && clean(x.mo) && same(x.partNo, stepOf(x))).map((x) => ({ from: toShift(x.start) ?? 0, mo: clean(x.mo) }))].sort((a, b) => a.from - b.from);
    return known.filter((x) => x.from <= at).pop()?.mo || "";
  }
  // Material code (Kingdee, e.g. 5001CY00030) of a row: as entered, else the one of the same job earlier in the shift,
  // else the code of the order chosen for it. Always optional.
  function matOf(r) {
    if (r.mat !== undefined) return MO.cleanMo(r.mat);
    const part = clean(r.partNo), step = stepOf(r), mo = moOf(r), at = toShift(r.start) ?? 0, same = (p, st, m) => part && pKey(p) === pKey(part) && sameStep(st, step) && m === mo;
    const known = [...(sent || []).filter((x) => clean(x.materialCode) && same(x.partNo, x.step, clean(x.moNo))).map((x) => ({ from: toShift(x.startTime) ?? 0, mat: clean(x.materialCode) })),
      ...(blocks || []).flatMap((b) => b.rows).filter((x) => x !== r && clean(x.mat) && same(x.partNo, stepOf(x), moOf(x))).map((x) => ({ from: toShift(x.start) ?? 0, mat: MO.cleanMo(x.mat) }))].sort((a, b) => a.from - b.from);
    return known.filter((x) => x.from <= at).pop()?.mat || MO.get(mo)?.code || "";
  }
  const lastJob = () => {
    const draft = (blocks || []).flatMap((b) => b.rows).filter((r) => r.code === "A" && clean(r.partNo) && (r.good !== "" || r.ng !== "" || r.test !== "")).pop();
    if (draft) return { partNo: clean(draft.partNo), step: stepOf(draft), speed: clean(draft.speed), cavity: clean(draft.cavity) };
    const s = [...(sent || [])].reverse().find((r) => r.activityCode === "A" && clean(r.partNo));
    return s ? { partNo: clean(s.partNo), step: clean(s.step) || "-", speed: clean(s.machineSpeed), cavity: num(s.cavityQty) > 0 ? String(num(s.cavityQty)) : "" } : { partNo: "", speed: "", cavity: "" };
  };
  const newRow = (b, from, to) => { const j = lastJob(); return { id: uid(), start: clockOf(from ?? b.from), end: clockOf(to ?? b.to), code: "A", partNo: j.partNo, step: j.step || (j.partNo ? jobSpec(j.partNo).step : "-"), speed: j.speed, cavity: j.cavity || (j.partNo ? String(jobSpec(j.partNo).cavity) : ""), good: "", ng: "", test: "", detail: "" }; };
  // Cavity of a row: as entered, else the part's last run on this machine, else 1.
  const cavOf = (r) => num(r.cavity) > 0 ? num(r.cavity) : jobSpec(clean(r.partNo)).cavity;
  const isDirty = (blk) => blk.rows.some((r) => r.good !== "" || r.ng !== "" || r.test !== "" || r.detail || r.code !== "A") || blk.rows.length > 1 || blk.touched;

  // ---------- quantities: latest total (cumulative) or this block only ----------
  // Operators often write the running total of the job (counter reading) in every block, which added the
  // same pieces again. In "total" mode (default) the quantity typed is the latest total of the job, and the
  // block's own quantity = this total − the job's previous total in the shift. A different Part No. run in
  // between (not at the same time) starts a new job, which counts from zero again.
  const QTY_KEYS = ["good", "ng", "test"];
  const qtyModeKey = () => `jrtl-shift-qty-mode:${machineName.toLowerCase()}`;
  // One rule for every device (the old per-device "This block only" choice let running totals be added up):
  // the quantity is always the job's running total; another job in between starts the count again.
  const qtyMode = () => "total";
  try { localStorage.removeItem(qtyModeKey()); } catch {}
  const jobKey = (p) => String(p || header().partNo || "").toUpperCase().replace(/[^0-9A-Z\u0E00-\u0E7F]/g, "");
  // Good is typed as the machine's counter (strokes) and saved as pieces = strokes × cavity. NG and trial are
  // counted piece by piece and stay as typed. Everything below works in pieces.
  const pcsOf = (r, k, v) => k === "good" ? v * cavOf(r) : v;
  const strokesOf = (r, k, v) => { if (k !== "good") return v; const c = cavOf(r); return c > 1 ? Math.round(v / c * 100) / 100 : v; };
  function computeQty() {
    const cum = qtyMode() === "total", out = new Map(), editing = new Set(blocks.map((b) => b.editing?.id).filter(Boolean));
    const items = [];
    sent.forEach((r) => { if (r.activityCode !== "A" || editing.has(r.submissionId)) return; const from = toShift(r.startTime), to = toShiftEnd(r.endTime); if (from === null || to === null) return; items.push({ sent: true, part: `${jobKey(r.partNo)}|${clean(r.step) || "-"}`, from, to, q: { good: num(r.goodQty), ng: num(r.ngQty), test: num(r.testQty) }, o: [0, 0] }); });
    blocks.forEach((b, bi) => b.rows.forEach((r, ri) => { if (r.code !== "A") return; const from = toShift(r.start), to = toShiftEnd(r.end); if (from === null || to === null) return; items.push({ row: r, part: `${jobKey(r.partNo)}|${stepOf(r)}`, from, to, o: [bi, ri + 1] }); }));
    items.sort((a, b) => a.from - b.from || a.o[0] - b.o[0] || a.o[1] - b.o[1]);
    const state = new Map(), done = [];
    for (const it of items) {
      let st = state.get(it.part);
      // Another job ran between this job's last record and this one: the counter starts again.
      if (st && done.some((x) => x.part !== it.part && x.from >= st.lastTo && x.from < it.from && !(x.from < it.to && it.from < x.to))) st = null;
      if (!st) { st = { good: 0, ng: 0, test: 0, lastTo: it.from }; state.set(it.part, st); }
      if (it.sent) { QTY_KEYS.forEach((k) => { st[k] += it.q[k]; }); }
      else {
        const r = it.row, res = { prev: {}, cum, err: "" };
        QTY_KEYS.forEach((k) => {
          res.prev[k] = st[k];
          // Editing a sent round: a quantity the employee did not change keeps exactly what was sent, so the
          // system never adds good, NG or trial pieces of its own.
          if (r.orig && !(r.typed && r.typed[k])) { res[k] = r.orig[k]; st[k] += r.orig[k]; return; }
          // Nothing typed is nothing made: an empty field is 0, never a value worked out by the system.
          if (r[k] === "" || r[k] == null) { res[k] = 0; return; }
          const v = pcsOf(r, k, num(r[k]));
          // A running total of 0 is "nothing made in this block", not a counter that went backwards.
          if (cum && v === 0) { res[k] = 0; return; }
          if (cum) { res[k] = v - st[k]; if (res[k] < 0 && !res.err) res.err = `${k === "good" ? "งานดี" : k.toUpperCase()} สะสม ${fmt(strokesOf(r, k, v))} น้อยกว่ายอดสะสมก่อนหน้าของงานนี้ ${fmt(strokesOf(r, k, st[k]))} — กรอกตัวเลขสะสมล่าสุดจากเครื่องนับ ถ้าเครื่องนับถูกรีเซ็ต ให้กรอก ยอดก่อนหน้า + ตัวเลขใหม่ / The running total is lower than the job's previous total — enter the latest counter total; if the counter was reset, enter previous total + new reading`; st[k] = v; }
          else { res[k] = v; st[k] += v; }
        });
        // Good is typed in strokes: more than the machine can stroke in these minutes means pieces were typed,
        // which would be multiplied by the cavity again.
        const cav = cavOf(r), speed = num(r.speed) || num(productForPart(clean(r.partNo))?.machineSpeed), maxStrokes = speed * (it.to - it.from) * 1.15;
        if (cav > 1 && speed > 0 && res.good > 0 && res.good / cav > maxStrokes && !res.err) res.err = `งานดี ${fmt(Math.round(res.good / cav))} ครั้ง เกินกว่าที่เครื่องปั๊มได้ (${fmt(speed)} ครั้ง/นาที × ${fmt(it.to - it.from)} นาที ≈ ${fmt(Math.round(speed * (it.to - it.from)))} ครั้ง) — ช่องงานดีให้กรอกจำนวนครั้งจากตัวนับ ระบบคูณคาวิตี้ ${fmt(cav)} ให้เอง ถ้ากรอกเป็นจำนวนชิ้นให้หารด้วยคาวิตี้ / Good ${fmt(Math.round(res.good / cav))} strokes is more than the machine can make (speed × minutes) — type the counter strokes, the system multiplies by cavity ${fmt(cav)}; if you typed pieces, divide by the cavity`;
        out.set(r.id, res);
        // An empty placeholder row is not a record of work: it neither extends the job nor breaks another.
        if (!QTY_KEYS.some((k) => r[k] !== "" && r[k] != null)) continue;
      }
      st.lastTo = Math.max(st.lastTo, it.to);
      done.push(it);
    }
    return out;
  }
  const qtyOf = (r, k, map) => { const d = (map || computeQty()).get(r.id); return d ? Math.max(0, d[k]) : pcsOf(r, k, num(r[k])); };
  const calcText = (r, map) => {
    const d = map.get(r.id); if (!d || r.code !== "A") return "";
    const cav = cavOf(r), hasGood = r.good !== "" && r.good != null;
    // Typed counter × cavity = pieces (shown whenever the cavity is above 1).
    const warn = d.err ? `<span class="qty-err">⚠ ${esc(d.err)}</span><br>` : "";
    const goodPcs = hasGood && cav > 1 ? `${fmt(num(r.good))} ครั้ง/strokes × ${fmt(cav)}` : "";
    if (!d.cum) return warn + (goodPcs ? `ดี / Good ${goodPcs} = <b>${fmt(d.good)}</b> ชิ้น / pcs` : "");
    const typed = QTY_KEYS.filter((k) => r[k] !== "" && r[k] != null);
    if (!typed.length) return warn + (d.prev.good || d.prev.ng ? `ยอดสะสมก่อนหน้า / Previous total: ดี ${fmt(d.prev.good)} · NG ${fmt(d.prev.ng)}` : "");
    return warn + typed.map((k) => `${k === "good" ? "ดี / Good" : k === "ng" ? "NG" : "ทดลอง / Trial"} ${k === "good" && goodPcs ? `(${goodPcs} = ${fmt(num(r.good) * cav)})` : fmt(num(r[k]))} − ${fmt(d.prev[k])} = <b>${fmt(d[k])}</b>`).join(" · ") + " ชิ้นในช่วงนี้ / pcs in this block";
  };

  // ---------- drafts ----------
  const draftKey = () => `jrtl-shift-blocks-v1:${machineName.toLowerCase()}:${$("date").value}:${$("shift").value}`;
  const formKey = `jrtl-shift-blocks-form-v1:${machineName.toLowerCase()}`;
  const saveDraft = () => {
    try {
      localStorage.setItem(draftKey(), JSON.stringify(blocks.map((b) => ({ rows: b.rows, touched: b.touched, pending: b.pending, editing: b.editing }))));
      const { date, shift, ...form } = header(); localStorage.setItem(formKey, JSON.stringify(form));
    } catch {}
  };
  const scheduleSave = () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveDraft, 300); };
  const loadDraft = () => {
    const list = blockList();
    let saved = null; try { saved = JSON.parse(localStorage.getItem(draftKey()) || "null"); } catch {}
    // A draft saved with the older six 2-hour blocks: move its rows to the slot of their start time.
    if (Array.isArray(saved) && saved.length !== list.length) {
      const moved = list.map(() => null);
      saved.forEach((s) => {
        if (!s || !(s.touched || (s.rows || []).some((r) => r.good !== "" || r.ng !== "" || r.test !== "" || r.detail || r.code !== "A"))) return;
        (s.rows || []).forEach((r) => { const i = blockOfClock(r.start); if (i < 0) return; moved[i] = moved[i] || { rows: [], touched: true, pending: [], editing: null }; moved[i].rows.push(r); });
      });
      saved = moved;
    }
    blocks = list.map((b, i) => {
      const s = Array.isArray(saved) ? saved[i] : null;
      return { ...b, rows: s?.rows?.length ? s.rows : [newRow(b)], touched: !!s?.touched, pending: s?.pending || [], editing: s?.editing || null, open: false };
    });
  };

  // ---------- evaluation ----------
  const sentRowsOf = (i) => sent.filter((r) => r._block === i);
  // Sent rows touching a slot's window (an older 2-hour row can cross a slot edge), cut to that window.
  const sentInWindow = (i) => { const b = blocks[i]; return b ? sent.filter((r) => { const f = toShift(r.startTime); let t = toShiftEnd(r.endTime); if (f === null || t === null) return r._block === i; if (t <= f) t += 1440; return f < b.to && t > b.binFrom; }) : []; };
  const clipTo = (x, from, to) => ({ ...x, from: Math.max(x.from, from), to: Math.min(x.to, to) });
  // A machine can have only one activity at a time, including production for different parts.
  const unionMin = (spans) => {
    const list = spans.filter((x) => x.to > x.from).sort((a, b) => a.from - b.from);
    let total = 0, end = -Infinity;
    for (const x of list) { if (x.from >= end) { total += x.to - x.from; end = x.to; } else if (x.to > end) { total += x.to - end; end = x.to; } }
    return total;
  };
  const sentSpans = (i, skipId) => sentInWindow(i).filter((r) => !skipId || r.submissionId !== skipId)
    .map((r) => ({ from: toShift(r.startTime), to: toShiftEnd(r.endTime), code: r.activityCode, part: r.partNo, n: -1 }))
    .filter((x) => x.from !== null && x.to !== null).map((x) => clipTo(x, blocks[i].binFrom, blocks[i].to));
  // Minutes of the slot's own time (from–to) that are recorded; the break before it does not count.
  const ownMin = (blk, spans) => Math.min(blk.len, unionMin(spans.map((x) => clipTo(x, blk.from, blk.to))));
  const sentMin = (i, f = () => true) => ownMin(blocks[i], sentSpans(i).filter(f));
  const coverMin = (blk, i) => ownMin(blk, draftSpans(blk).concat(sentSpans(i, blk.editing?.id)));
  const draftSpans = (blk) => blk.rows.map((r, n) => ({ from: toShift(r.start), to: toShiftEnd(r.end), code: r.code, part: r.partNo, n })).filter((x) => x.from !== null && x.to !== null);
  // Two jobs running at the same time (e.g. two parts made together): production (A) rows of different
  // Part Nos. may share minutes; each job keeps its own output and target. Anything else may not overlap.
  const parallelOk = (x, y) => x.code === "A" && y.code === "A" && jobKey(x.part) !== jobKey(y.part);
  const overlapsJob = (blk, r) => { if (r.code !== "A") return false; const f = toShift(r.start), t = toShiftEnd(r.end); if (f === null || t === null) return false; return blk.rows.some((o) => o !== r && o.code === "A" && jobKey(o.partNo) !== jobKey(r.partNo) && toShift(o.start) < t && f < toShiftEnd(o.end)); };
  const evaluateBlock = (blk, i) => {
    const errors = [];
    const spans = [];
    const qmap = computeQty();
    blk.rows.forEach((r, n) => { const d = qmap.get(r.id); if (d?.err) errors.push(`รายการ ${n + 1}: ${d.err}`); });
    blk.rows.forEach((r, n) => {
      const from = toShift(r.start), to = toShiftEnd(r.end);
      if (from === null || to === null) { errors.push(`รายการ ${n + 1}: ใส่เวลาเริ่มและสิ้นสุด / Row ${n + 1}: enter start and end`); return; }
      if (from < blk.binFrom || to > blk.to || to <= from) { errors.push(`รายการ ${n + 1}: เวลาต้องอยู่ใน ${blk.binFrom < blk.from ? `${clockOf(blk.binFrom)}–${blk.end} (รวมเวลาพักก่อนช่วง / incl. the break before)` : blk.label} / time must be inside this slot`); return; }
      if (r.code === "A") {
        if (!clean(r.partNo) && !clean(blk.editing?.partNo)) errors.push(`รายการ ${n + 1}: ผลิตงาน (A) ต้องมี Part No. / Row ${n + 1}: production (A) needs a Part No.`);
        if (!(num(r.speed) > 0)) errors.push(`รายการ ${n + 1}: ผลิตงาน (A) ต้องมีความเร็ว / Row ${n + 1}: production (A) needs a speed`);
      }
      for (const k of ["good", "ng", "test"]) { const v = r[k]; if (v !== "" && (!Number.isInteger(Number(v)) || Number(v) < 0)) errors.push(`รายการ ${n + 1}: ยอดต้องเป็นจำนวนเต็มไม่ติดลบ / Row ${n + 1}: quantities must be whole numbers ≥ 0`); }
      if (r.code !== "A" && (num(r.good) || num(r.ng))) errors.push(`รายการ ${n + 1}: ใส่ยอดได้เฉพาะรหัส A ผลิตงาน / Row ${n + 1}: only code A can have output`);
      spans.push({ from, to, n, code: r.code, part: r.partNo });
    });
    // One sent round belongs to one mold (its shots are counted per mold).
    if (blk.editing) {
      const molds = new Set(blk.rows.filter((r) => r.code === "A" && jobKey(r.partNo) === jobKey(blk.editing.partNo)).map((r) => pKey(moldOf(r))).filter(Boolean));
      if (molds.size > 1) errors.push("รอบที่แก้ไขใช้ได้แม่พิมพ์เดียว ให้บันทึกรอบนี้ก่อน แล้วเพิ่มอีกแม่พิมพ์เป็นรอบใหม่ / An edited round can have one mold only: save it first, then add the other mold as a new round");
      const orders = new Set(blk.rows.filter((r) => r.code === "A" && jobKey(r.partNo) === jobKey(blk.editing.partNo)).map(moOf));
      if (orders.size > 1) errors.push("รอบที่แก้ไขใช้ได้ใบสั่งผลิตเดียว ให้บันทึกรอบนี้ก่อน แล้วเพิ่มอีกใบเป็นรอบใหม่ / An edited round can have one order (MO) only: save it first, then add the other order as a new round");
      const mats = new Set(blk.rows.filter((r) => r.code === "A" && jobKey(r.partNo) === jobKey(blk.editing.partNo)).map(matOf));
      if (mats.size > 1) errors.push("รอบที่แก้ไขใช้ได้เลขวัสดุเดียว / An edited round can have one material code only");
    }
    // Do not overlap activities that were already sent for this block (unless we are editing that submission).
    spans.push(...sentSpans(i, blk.editing?.id));
    clash: for (let a = 0; a < spans.length; a++) for (let b = a + 1; b < spans.length; b++) {
      const x = spans[a], y = spans[b];
      if (x.n < 0 && y.n < 0) continue;
      if (parallelOk(x, y)) continue;
      if (x.from < y.to && y.from < x.to) {
        const pair = x.n < 0 || y.n < 0 ? "ช่วงเวลาทับกับรายการที่ส่งแล้ว / Overlaps a sent record" : `รายการ ${Math.min(x.n, y.n) + 1} กับ ${Math.max(x.n, y.n) + 1}: เวลาทับกัน / times overlap`;
        errors.push(pair);
        break clash;
      }
    }
    const minutes = unionMin(spans.filter((x) => x.n >= 0));
    return { errors: [...new Set(errors)], minutes };
  };

  // ---------- server ----------
  const call = async (body, timeout = 180000) => {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeout);
    try {
      const res = await fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body), signal: ctl.signal });
      const text = await res.text(); let ans; try { ans = JSON.parse(text); } catch { throw new Error("คำตอบจาก Google Sheet ไม่ถูกต้อง"); }
      if (!res.ok || ans.ok === false) throw new Error(ans.error || "ส่งข้อมูลไม่สำเร็จ");
      return ans;
    } finally { clearTimeout(t); }
  };
  // fetch() rejects with a TypeError ("Load failed" on iPhone, "Failed to fetch" elsewhere) or an abort when the
  // answer never arrives; an answer from Google Sheet with ok:false is a real refusal, not this.
  // Apps Script's LockService gave up waiting ("Lock timeout" / "หมดเวลาการล็อก"): nothing was saved, safe to resend.
  const lockBusy = (e) => /lock timeout|หมดเวลา.{0,10}ล็อก|holding the lock|lock.{0,20}timed out/i.test(String(e?.message || ""));
  const netError = (e) => e?.name === "AbortError" || e?.name === "TypeError" || /load failed|failed to fetch|network|เครือข่าย/i.test(String(e?.message || ""));
  const get = async (action, at) => {
    const url = new URL(API);
    Object.entries({ action, machineId, machineName, date: at?.date || $("date").value, shift: at?.shift || $("shift").value }).forEach(([k, v]) => url.searchParams.set(k, v));
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 30000);
    try { const res = await fetch(url, { cache: "no-store", signal: ctl.signal }); const ans = await res.json(); if (!res.ok || ans.ok === false) throw new Error(ans.error || "โหลดข้อมูลไม่ได้"); return ans; }
    finally { clearTimeout(t); }
  };
  const localKey = () => `jrtl-shift-blocks-sent-v1:${machineName.toLowerCase()}:${$("date").value}:${$("shift").value}`;
  const normalizeSent = (rows) => rows.map((r) => ({ ...r, startTime: clockOf(minutesOf(r.startTime) ?? 0), endTime: clockOf(minutesOf(r.endTime) ?? 0) }))
    // Each row is listed under the slot that holds most of its minutes (older 2-hour rows included).
    .map((r) => ({ ...r, _block: (SLOTS.place(r, $("shift").value).sort((a, b) => b.frac - a.frac)[0] || { i: -1 }).i }))
    .sort((a, b) => toShift(a.startTime) - toShift(b.startTime));
  async function loadSent() {
    const req = ++statusRequest, key = `${$("date").value}|${$("shift").value}`;
    let local = []; try { local = JSON.parse(localStorage.getItem(localKey()) || "[]"); } catch {}
    sent = normalizeSent(local); sentSource = local.length ? "local" : ""; renderAll();
    if (!machineName || !$("date").value) return;
    $("sum-note").textContent = "กำลังโหลดรายการที่ส่งแล้วจาก Google Sheet…";
    try {
      let rows, source;
      try { rows = (await get("shiftBlocks")).rows; source = "blocks"; if (!Array.isArray(rows)) throw new Error("no rows"); }
      catch {
        // Apps Script not updated yet: fall back to the older per-interval list (quantity on the first row of each submission).
        const entries = (await get("timeSheetStatus")).entries || [];
        rows = entries.map((e) => ({ ...e, version: e.submittedAt })); source = "legacy";
      }
      if (req !== statusRequest || key !== `${$("date").value}|${$("shift").value}`) return;
      sent = normalizeSent(rows); sentSource = source;
      void PHOTOS.loadSaved({ date: $("date").value, shift: $("shift").value, machineId, machineName });
      blocks.forEach((b) => { if (!isDirty(b) && !b.editing && b.rows.length === 1 && !clean(b.rows[0].partNo)) b.rows = [newRow(b, toShift(b.rows[0].start), toShiftEnd(b.rows[0].end))]; });
      renderAll();
    } catch {
      if (req === statusRequest) { sentSource = local.length ? "local" : "offline"; renderSummary(); }
    }
  }

  // ---------- submit ----------
  function groupsFor(blk) {
    const h = header();
    const fallback = clean(blk.editing?.partNo) || h.partNo || lastJob().partNo;
    const rows = blk.rows.map((r) => { const partNo = clean(r.partNo) || fallback; return { ...r, partNo, step: stepOf({ ...r, partNo }), speed: num(r.speed) || num(productForPart(partNo)?.machineSpeed), cavity: cavOf({ ...r, partNo }), tooling: moldOf({ ...r, partNo }), mo: moOf(r.partNo ? r : { ...r, partNo }), mat: matOf(r.partNo ? r : { ...r, partNo }) }; });
    const groups = [];
    const keyOf = (r) => `${r.partNo.toLowerCase()}|${r.step}|${r.speed}|${pKey(r.tooling)}|${r.mo}|${r.mat}`;
    rows.filter((r) => r.code === "A").forEach((r) => { let g = groups.find((x) => x.key === keyOf(r)); if (!g) groups.push(g = { key: keyOf(r), partNo: r.partNo, step: r.step, speed: r.speed, cavity: r.cavity, tooling: r.tooling, mo: r.mo, mat: r.mat, rows: [] }); g.rows.push(r); });
    rows.filter((r) => r.code !== "A").forEach((r) => {
      const same = groups.filter((x) => x.partNo.toLowerCase() === r.partNo.toLowerCase() && x.step === r.step);
      const g = same.find((x) => pKey(x.tooling) === pKey(r.tooling) && x.mo === r.mo && x.mat === r.mat) || same.find((x) => pKey(x.tooling) === pKey(r.tooling) && x.mo === r.mo) || same.find((x) => pKey(x.tooling) === pKey(r.tooling)) || same[0];
      if (g) g.rows.push(r); else groups.push({ key: keyOf(r), partNo: r.partNo, step: r.step, speed: r.speed, cavity: r.cavity, tooling: r.tooling, mo: r.mo, mat: r.mat, rows: [r] });
    });
    return groups;
  }
  function payloadFor(blk, g, id) {
    const h = header(), now = new Date(), t = bkk(now);
    // An edited round keeps its own step, tooling and name unless the edit changed its Part No.
    const pk = (v) => String(v || "").toUpperCase().replace(/[^0-9A-Z\u0E00-\u0E7F]/g, "");
    const ed = blk.editing && blk.editing.id === id && pk(blk.editing.partNo) === pk(g.partNo) ? blk.editing : null;
    const spec = { ...jobSpec(g.partNo), ...(ed ? { step: ed.step || "-", ...(ed.cavity ? { cavity: ed.cavity } : {}), ...(realName(ed.productName, g.partNo) ? { productName: ed.productName } : {}) } : {}) };
    const { productName } = spec, toolingNo = clean(g.tooling), toolingCleared = !!ed && !!ed.toolingNo && !toolingNo;
    const step = clean(g.step) || spec.step || "-", moNo = clean(g.mo), materialCode = clean(g.mat);
    const rows = [...g.rows].sort((a, b) => toShift(a.start) - toShift(b.start));
    const mins = (r) => toShiftEnd(r.end) - toShift(r.start);
    const qmap = computeQty(), q = (r, k) => qtyOf(r, k, qmap);
    const totals = Object.fromEntries(CODES.map(([c]) => [c, 0]));
    rows.forEach((r) => { totals[r.code] += mins(r); });
    const total = Object.values(totals).reduce((a, b) => a + b, 0);
    const nextDate = bkk(new Date(Date.parse(`${h.date}T08:00:00+07:00`) + 864e5)).date;
    const data = {
      id, recordDate: t.date, recordTime: t.time, entryUser: h.employee, submittedAt: `${t.date} ${t.time}`,
      timeIntervals: rows.map((r) => ({ start: r.start, end: r.end, code: r.code, minutes: mins(r), detail: clean(r.detail).replace(/\s+/g, " "), productName, partNo: g.partNo, machineSpeed: r.speed || g.speed })),
      blockRows: rows.map((r) => ({ block: blk.label, start: r.start, end: r.end, code: r.code, minutes: mins(r), productName, partNo: g.partNo, machineSpeed: r.speed || g.speed, goodQty: q(r, "good"), ngQty: q(r, "ng"), testQty: q(r, "test"), detail: clean(r.detail).replace(/\s+/g, " ") })),
      buttonDetails: [`ตารางเวลา 2 ชม. / Time Sheet | ${h.date} | ${h.shift} | ช่วง ${blk.label} | ผู้กรอก ${h.employee}${step && step !== "-" ? ` | Step ${step}` : ""}${toolingNo ? ` | แม่พิมพ์ / Tooling ${toolingNo}` : ""}${moNo ? ` | ใบสั่งผลิต / Order ${moNo}` : ""}${materialCode ? ` | เลขวัสดุ / Material code ${materialCode}` : ""}`,
        ...rows.map((r) => `${r.start}–${r.end} | ${r.code} ${LABEL[r.code]} | ${mins(r)} นาที | ${productName} / ${g.partNo} · ${r.speed || g.speed} ชิ้น/นาที | ดี ${q(r, "good")} · NG ${q(r, "ng")}${qmap.get(r.id)?.cum && r.good !== "" ? ` (สะสม / total ${num(r.good)})` : ""}${clean(r.detail) ? ` | ${clean(r.detail)}` : ""}`),
        `รวม ${total} นาที · A ${totals.A} นาที · หยุด ${total - totals.A} นาที`].join("\n"),
      date: h.date, shift: h.shift, shiftStartAt: `${h.date}T${h.shift === "night" ? "20:00" : "08:00"}:00+07:00`, shiftEndAt: h.shift === "night" ? `${nextDate}T08:00:00+07:00` : `${h.date}T20:00:00+07:00`,
      machineId, machineName, productName, partNo: g.partNo, step, toolingNo, moNo, materialCode, ...(toolingCleared ? { toolingCleared } : {}), materialOfProduction: h.material,
      workMinutes: total, timeSlots: Math.round(total / 5), minutesPerSlot: 5, normalMinutes: totals.A, machineSpeed: g.speed, cavityQty: num(g.cavity) || spec.cavity,
      goodQty: rows.reduce((a, r) => a + q(r, "good"), 0), ngQty: rows.reduce((a, r) => a + q(r, "ng"), 0), testQty: rows.reduce((a, r) => a + q(r, "test"), 0),
      note: "", createdAt: now.toISOString(), updatedAt: now.toISOString(), source: "google-sheet",
    };
    CODES.forEach(([c, , , field]) => { if (field) data[field] = totals[c]; });
    return data;
  }
  function validateHeader() {
    const h = header();
    if (!machineName) return "ไม่พบเครื่องจักร กรุณาเปิดจากบัตรเครื่องหรือ QR ประจำเครื่อง / Machine not found — open from the machine card or QR";
    if (h.employee.length < 2) return clean($("emp-id").value) ? "ไม่พบรหัสพนักงานนี้ กรุณาตรวจสอบ / Employee ID not found, please check" : "กรุณากรอกรหัสพนักงาน / Enter your employee ID";
    if (!h.date) return "กรุณาระบุวันที่ผลิต / Enter the production date";
    return "";
  }
  async function sendBlock(i, { quiet = false, fromSendAll = false } = {}) {
    if (sendingBlock || (busy && !fromSendAll)) return false;
    const blk = blocks[i];
    if (PHOTOS.status().preparing) { popup("error", "กำลังย่อรูป รอสักครู่แล้วส่งใหม่ / Photos are being prepared, try again in a moment", () => $(`block-${i}`)); return false; }
    const headErr = validateHeader(); if (headErr) { setStatus(headErr, "error"); popup("error", headErr, () => $(headErr.includes("พนักงาน") ? "emp-id" : "date")); return false; }
    // Slots are sent in order: an earlier slot with nothing sent must be sent first (a stopped machine records
    // its stop code there), so no slot of the shift is skipped. Editing a sent round is always allowed.
    if (!blk.editing) {
      const gap = blocks.findIndex((b, j) => j < i && !sentRowsOf(j).length && sentMin(j) === 0);
      if (gap >= 0) {
        const msg = `ต้องส่งช่วง ${blocks[gap].label} ก่อน ห้ามข้ามช่วงเวลา — ถ้าเครื่องหยุด ให้ลงรหัสหยุดในช่วงนั้น / Send slot ${blocks[gap].label} first; slots cannot be skipped — if the machine was stopped, record the stop code there`;
        setStatus(msg, "error"); blocks[gap].open = true; renderBlocks(); popup("error", msg, () => $(`block-${gap}`));
        return false;
      }
    }
    const ev = evaluateBlock(blk, i);
    if (ev.errors.length) {
      setStatus(`ช่วง ${blk.label}: ${ev.errors[0]}`, "error"); blk.open = true; renderBlocks();
      const row = /รายการ (\d+)/.exec(ev.errors[0]);
      const field = /ใบสั่งผลิต/.test(ev.errors[0]) ? "mo" : /เลขวัสดุ/.test(ev.errors[0]) ? "mat" : /แม่พิมพ์/.test(ev.errors[0]) ? "tooling" : /Part No\./.test(ev.errors[0]) ? "partNo" : /ความเร็ว/.test(ev.errors[0]) ? "speed" : /ยอด/.test(ev.errors[0]) ? "good" : /เวลา/.test(ev.errors[0]) ? "start" : "";
      popup("error", `ช่วง ${blk.label} / Slot ${blk.label}\n${ev.errors[0]}`, () => (row && document.querySelector(`#block-${i} [data-row="${+row[1] - 1}"]`)) || $(`block-${i}`), field === "start" ? '[data-tp="start"] select' : field ? `[data-k="${field}"]` : "");
      return false;
    }
    // "Latest job total" subtracts what was already sent for the job; without the sent list it cannot.
    if (qtyMode() === "total" && sentSource !== "blocks" && sentSource !== "legacy" && blk.rows.some((r) => r.code === "A" && r.good !== "" && num(r.good) > 0)) {
      const msg = "ยังโหลดยอดที่ส่งแล้วของกะนี้ไม่ได้ จึงหักยอดสะสมไม่ได้ รอสักครู่หรือรีเฟรชแล้วส่งใหม่ / The sent totals of this shift are not loaded yet, so the running total cannot be subtracted — wait or refresh, then send again";
      setStatus(msg, "error"); popup("error", msg, () => $(`block-${i}`)); void loadSent(); return false;
    }
    const groups = groupsFor(blk);
    // Editing a sent round: rows of its Part No. update that round (spelling and speed differences included);
    // rows of other Part Nos. in the same block are sent as new rounds.
    let edit = null, fresh = groups;
    if (blk.editing) {
      const key = (v) => String(v || "").toUpperCase().replace(/[^0-9A-Z\u0E00-\u0E7F]/g, "");
      const ek = key(blk.editing.partNo || groups[0]?.partNo);
      const same = (p) => { const k = key(p); return !!k && (k === ek || ek.startsWith(k) || k.startsWith(ek)); };
      const hits = groups.filter((g) => same(g.partNo) && g.step === (clean(blk.editing.step) || "-"));
      // A changed Part No. (or Step) moves the sent round to that part: the first job of the slot takes its place.
      if (!hits.length && groups.length) hits.push(groups[0]);
      const partNo = same(hits[0].partNo) ? blk.editing.partNo || hits[0].partNo : hits[0].partNo;
      edit = { ...hits[0], partNo, tooling: hits.map((g) => clean(g.tooling)).find(Boolean) || "", mo: hits.map((g) => clean(g.mo)).find(Boolean) || "", mat: hits.map((g) => clean(g.mat)).find(Boolean) || "", rows: hits.flatMap((g) => g.rows).map((r) => ({ ...r, partNo })) };
      fresh = groups.filter((g) => !hits.includes(g));
    }
    // Keep the same submission IDs across retries so a resend is never counted twice.
    if (blk.pending.length !== fresh.length) blk.pending = fresh.map(() => uid());
    saveDraft();
    sendingBlock = true; blk.sending = true; $("send-all").disabled = true; renderBlocks(); if (!quiet) setStatus(`กำลังส่งช่วง ${blk.label} …`);
    const remember = (payload) => { try { const list = JSON.parse(localStorage.getItem(localKey()) || "[]").filter((r) => r.submissionId !== payload.id); payload.blockRows.forEach((r) => list.push({ submissionId: payload.id, block: r.block, startTime: r.start, endTime: r.end, activityCode: r.code, minutes: r.minutes, productName: r.productName, partNo: r.partNo, step: payload.step, toolingNo: payload.toolingNo, moNo: payload.moNo, materialCode: payload.materialCode, machineSpeed: r.machineSpeed, goodQty: r.goodQty, ngQty: r.ngQty, testQty: r.testQty, detail: r.detail, entryUser: payload.entryUser, submittedAt: payload.submittedAt, version: payload.submittedAt })); localStorage.setItem(localKey(), JSON.stringify(list.slice(-300))); } catch {} };
    // A phone often loses the answer (screen locked, app switched, weak signal: Safari says "Load failed")
    // while Google Sheet still saves. Before calling it a failure, look in the sheet for these submission
    // IDs; then resend only what is missing (the server ignores a repeated ID, so nothing is counted twice).
    const state = { have: new Set(), editDone: false };
    const editInfo = edit ? { id: blk.editing.id, version: blk.editing.version } : null;
    const doSend = async () => {
      // New rounds first: a resend with the same ID is ignored by the server, so a retry after a failed edit is safe.
      for (let g = 0; g < fresh.length; g++) {
        if (state.have.has(blk.pending[g])) continue;
        const payload = payloadFor(blk, fresh[g], blk.pending[g]);
        await call({ action: "appendLog", payload });
        remember(payload); state.have.add(blk.pending[g]);
      }
      if (edit && !state.editDone) {
        const payload = payloadFor(blk, edit, blk.editing.id);
        await call({ action: "updateTimeSheetSubmission", payload: { ...payload, expectedSubmittedAt: blk.editing.version } });
        remember(payload); state.editDone = true;
      }
    };
    const check = async () => {
      try {
        const rows = (await get("shiftBlocks")).rows || [];
        rows.forEach((r) => state.have.add(r.submissionId));
        if (editInfo && rows.some((r) => r.submissionId === editInfo.id && String(r.version || r.submittedAt || "") !== String(editInfo.version))) state.editDone = true;
      } catch {}
      return blk.pending.every((id) => state.have.has(id)) && (!editInfo || state.editDone);
    };
    let lock = null; try { lock = await navigator.wakeLock?.request("screen"); } catch {}
    try {
      for (let attempt = 0, busyTries = 0; ; attempt++) {
        try { await doSend(); break; }
        catch (error) {
          // "Lock timeout": Google Sheet was busy saving other machines and wrote nothing; wait and send again.
          if (lockBusy(error) && busyTries < 4) {
            busyTries++; attempt--;
            const wait = 4000 + Math.round(Math.random() * 8000) * busyTries;
            setStatus(`ช่วง ${blk.label}: Google Sheet กำลังบันทึกของเครื่องอื่น รอคิวแล้วส่งใหม่อัตโนมัติ (${busyTries}/4)… / Google Sheet is busy with other machines — waiting to send again (${busyTries}/4)…`);
            await new Promise((r) => setTimeout(r, wait));
            continue;
          }
          if (!netError(error)) throw error;
          let ok = false;
          for (const wait of [3000, 8000, 15000]) {
            setStatus(`ช่วง ${blk.label}: สัญญาณหลุดระหว่างส่ง กำลังตรวจใน Google Sheet… / Connection lost — checking Google Sheet…`);
            await new Promise((r) => setTimeout(r, wait));
            if ((ok = await check())) break;
          }
          if (ok) break;
          if (attempt >= 1) throw error;
          setStatus(`ช่วง ${blk.label}: ยังไม่พบในชีต กำลังส่งซ้ำ… / Not in the sheet yet — sending again…`);
        }
      }
      const wasEdit = !!blk.editing;
      // The record is in the sheet: its photos follow in the background, so a slow upload never holds the entry.
      const photoRows = fresh.flatMap((g, n) => g.rows.map((r) => [r, blk.pending[n]])).concat(edit ? edit.rows.map((r) => [r, blk.editing.id]) : []);
      await PHOTOS.queue(photoRows.filter(([r]) => PHOTOS.has(r.code) && r.photos?.length).map(([r, id]) => ({ keys: r.photos, job: photoJob(r, id, blk.label) })));
      Object.assign(blk, { rows: [newRow(blk)], touched: false, pending: [], editing: null, sending: false, open: false });
      saveDraft();
      const okMsg = `${wasEdit ? "แก้ไข" : "ส่ง"}ช่วง ${blk.label} เข้า Google Sheet แล้ว · ${machineName} · ${header().employee} / Slot ${blk.label} ${wasEdit ? "updated" : "saved"}`;
      if (!quiet) setStatus(okMsg, "success");
      await loadSent();
      if (!quiet) popup("success", okMsg, () => $(`block-${i}`));
      return true;
    } catch (error) {
      blk.sending = false; saveDraft(); renderBlocks();
      const why = lockBusy(error) ? "Google Sheet มีเครื่องส่งพร้อมกันมาก รอคิวไม่ทัน / Google Sheet was too busy with other machines" : netError(error) ? "สัญญาณขาดและยังไม่พบรายการนี้ใน Google Sheet / connection lost and the record is not in Google Sheet" : (error.message || "เครือข่ายขัดข้อง / network error");
      const msg = `ช่วง ${blk.label} ยังส่งไม่ครบ: ${why} · ร่างยังอยู่ กรุณาตรวจสอบรายการที่ส่งแล้วก่อนส่งซ้ำ / Slot ${blk.label} was not fully saved — draft kept; check saved records before retrying`;
      setStatus(msg, "error"); popup("error", msg, () => $(`block-${i}`));
      return false;
    } finally {
      try { await lock?.release(); } catch {}
      sendingBlock = false; $("send-all").disabled = busy; renderBlocks();
    }
  }
  async function sendAll() {
    if (busy || sendingBlock) return; busy = true; $("send-all").disabled = true; renderBlocks();
    const todo = blocks.map((b, i) => i).filter((i) => isDirty(blocks[i]) && (blocks[i].rows.some((r) => r.good !== "" || r.ng !== "") || blocks[i].touched || blocks[i].editing));
    if (!todo.length) setStatus("ยังไม่มีช่วงที่กรอกยอดหรือแก้ไข", "error");
    let ok = 0;
    for (const i of todo) { if (await sendBlock(i, { quiet: true, fromSendAll: true })) ok++; else break; }
    if (!todo.length) popup("error", "ยังไม่มีช่วงที่กรอกยอดหรือแก้ไข / Nothing filled in yet", () => $("blocks"));
    if (todo.length && ok === todo.length) { setStatus(`ส่งแล้ว ${ok} ช่วง · ${machineName} / ${ok} slot(s) saved`, "success"); popup("success", `ส่งแล้ว ${ok} ช่วง · ${machineName} / ${ok} slot(s) saved`, () => $(`block-${todo[todo.length - 1]}`)); }
    busy = false; $("send-all").disabled = false; renderBlocks();
  }
  function beginEdit(i, submissionId) {
    const blk = blocks[i];
    const rows = sent.filter((r) => r.submissionId === submissionId);
    if (!rows.length) return;
    if (isDirty(blk) && !blk.editing && !confirm("ช่วงนี้มีร่างที่ยังไม่ส่ง ต้องการแทนที่ด้วยรายการที่จะแก้ไขหรือไม่?")) return;
    const legacy = sentSource === "legacy";
    blk.rows = rows.map((r, n) => ({ id: uid(), start: r.startTime, end: r.endTime, code: r.activityCode, partNo: r.partNo, step: clean(r.step) || "-", tooling: clean(r.toolingNo), mo: clean(r.moNo), mat: clean(r.materialCode), speed: clean(r.machineSpeed), cavity: num(r.cavityQty) > 0 ? String(num(r.cavityQty)) : "",
      good: legacy && n > 0 ? "" : clean(r.goodQty) === "" ? "" : String(strokesOf({ partNo: r.partNo, cavity: num(r.cavityQty) > 0 ? String(num(r.cavityQty)) : "" }, "good", num(r.goodQty))), ng: legacy && n > 0 ? "" : clean(r.ngQty), test: legacy && n > 0 ? "" : clean(r.testQty), detail: r.detail || "" }));
    const a = rows.find((r) => r.activityCode === "A") || rows[0];
    blk.editing = { id: submissionId, version: rows[0].version || rows[0].submittedAt || "", partNo: a.partNo || rows[0].partNo || "", step: clean(a.step) || "-", toolingNo: clean(a.toolingNo), cavity: num(a.cavityQty) || 0, productName: clean(a.productName) };
    blk.rows.forEach((r) => { if (!clean(r.partNo)) r.partNo = blk.editing.partNo; });
    blk.rows.forEach((r, n) => { r.orig = { good: num(rows[n].goodQty), ng: num(rows[n].ngQty), test: num(rows[n].testQty) }; r.typed = {}; });
    // In "latest total" mode show each sent quantity as the job's running total at that time.
    if (qtyMode() === "total" && !legacy) {
      const deltas = blk.rows.map((r) => Object.fromEntries(QTY_KEYS.map((k) => [k, r[k]])));
      blk.rows.forEach((r) => QTY_KEYS.forEach((k) => { r[k] = ""; }));
      // deltas hold the typed good (strokes); the running total is kept in pieces, shown again as strokes.
      // A quantity of 0 stays empty: the field shows only what was sent, never a total the employee did not type.
      blk.rows.forEach((r, n) => { const d = computeQty().get(r.id); QTY_KEYS.forEach((k) => { if (deltas[n][k] !== "" && num(deltas[n][k]) > 0) r[k] = String(strokesOf(r, k, pcsOf(r, k, num(deltas[n][k])) + (d?.prev[k] || 0))); }); });
    }
    blk.touched = true; blk.open = true; blk.pending = []; saveDraft(); renderBlocks();
    $(`block-${i}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    setStatus(`กำลังแก้ไขรอบที่ส่งแล้วในช่วง ${blk.label} · กด “บันทึกแก้ไข” เพื่อปรับยอดเดิม (ไม่บวกซ้ำ)`);
  }

  // ---------- popup ----------
  // Saved or not: a dialog says so; closing it scrolls to the slot or row concerned and flashes it.
  function popup(kind, message, target, focusSel = "") {
    let dlg = $("result-popup");
    if (!dlg) {
      dlg = document.createElement("dialog"); dlg.id = "result-popup"; dlg.className = "result-popup";
      dlg.innerHTML = `<div class="rp-icon"></div><h3></h3><p></p><button type="button" class="button primary">ตกลง / OK</button>`;
      document.body.append(dlg);
      dlg.querySelector("button").addEventListener("click", () => dlg.close());
      dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
      dlg.addEventListener("close", () => {
        const el = typeof dlg._target === "function" ? dlg._target() : null; if (!el) return;
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.remove("flash-ok", "flash-err"); void el.offsetWidth; el.classList.add(dlg._kind === "success" ? "flash-ok" : "flash-err");
        setTimeout(() => el.classList.remove("flash-ok", "flash-err"), 2600);
        if (dlg._kind !== "success") (el.matches("input,select") ? el : (dlg._focus && el.querySelector(dlg._focus)) || el.querySelector("input:not([type=hidden]):not(:disabled),select:not(:disabled)"))?.focus({ preventScroll: true });
      });
    }
    dlg._kind = kind; dlg._target = target;
    dlg.className = `result-popup ${kind}`;
    dlg.querySelector(".rp-icon").textContent = kind === "success" ? "✓" : "!";
    dlg.querySelector("h3").textContent = kind === "success" ? "บันทึกแล้ว / Saved" : "ยังบันทึกไม่ได้ / Not saved";
    dlg.querySelector("p").textContent = message;
    if (dlg.open) dlg.close();
    dlg._target = target; dlg._kind = kind; dlg._focus = focusSel;
    try { dlg.showModal(); } catch { dlg.setAttribute("open", ""); }
    dlg.querySelector("button").focus();
  }

  // ---------- render ----------
  function setStatus(message, kind = "") { $("status").textContent = message; $("status").className = `status ${kind}`; }
  const codeOptions = (sel) => CODES.map(([c, th]) => `<option value="${c}"${c === sel ? " selected" : ""}>${c} · ${th}</option>`).join("");
  // 24-hour time (Thai style, 00–23) instead of the browser's 12-hour AM/PM picker.
  // Hours are limited to the block's own hours, so a 22:00–00:00 block offers 22, 23, 00.
  function timePicker(k, value, blk, disabled) {
    const m = minutesOf(value), h = m === null ? null : Math.floor(m / 60) % 24, mm = m === null ? null : m % 60;
    const hours = []; for (let t = blk ? Math.floor(blk.binFrom / 60) * 60 : 0; t <= (blk ? blk.to : 1380); t += 60) hours.push(Math.floor((t % 1440) / 60));
    if (h !== null && !hours.includes(h)) hours.push(h);
    const mins = Array.from({ length: 12 }, (_, i) => i * 5); if (mm !== null && !mins.includes(mm)) mins.push(mm), mins.sort((a, b) => a - b);
    const opt = (v, sel) => `<option value="${pad(v)}"${v === sel ? " selected" : ""}>${pad(v)}</option>`;
    return `<span class="tp" data-tp="${k}"><select data-tp-part="h" aria-label="${k === "start" ? "ชั่วโมงเริ่ม / Start hour" : "ชั่วโมงสิ้นสุด / End hour"}"${disabled}>${h === null ? '<option value="">--</option>' : ""}${hours.map((v) => opt(v, h)).join("")}</select><b>:</b><select data-tp-part="m" aria-label="${k === "start" ? "นาทีเริ่ม / Start minute" : "นาทีสิ้นสุด / End minute"}"${disabled}>${mm === null ? '<option value="">--</option>' : ""}${mins.map((v) => opt(v, mm)).join("")}</select><input type="hidden" data-k="${k}" value="${esc(value)}"></span>`;
  }
  const OTHER_MOLD = "__other";
  function moldHtml(r, disabled) {
    const { main, other } = moldOptions(r.partNo, stepOf(r)), val = moldOf(r), all = [...main, ...other];
    const label = `<span>เลขแม่พิมพ์ (ถ้ามี) / Mold No. (if any)</span>`;
    if (r.moldTyped || !all.length) return `<label class="f f-mold">${label}<input data-k="tooling" value="${esc(val)}" maxlength="60" placeholder="เช่น D23.TL.138" autocomplete="off"${disabled}></label>`;
    const hit = all.find((o) => pKey(o.no) === pKey(val));
    const note = (o) => o.registered ? " · ทะเบียน / Register" : o.step ? ` · Step ${o.step}` : o.last ? ` · ล่าสุด / Last ${dateLabel(o.last)}` : "";
    const opt = (o) => `<option value="${esc(o.no)}"${o === hit ? " selected" : ""}>${esc(o.no)}${esc(note(o))}</option>`;
    return `<label class="f f-mold">${label}<select data-k="tooling"${disabled}><option value="">— ไม่ระบุ / None —</option>${val && !hit ? `<option value="${esc(val)}" selected>${esc(val)}</option>` : ""}${all.map(opt).join("")}<option value="${OTHER_MOLD}">พิมพ์เลขเอง / Type another</option></select></label>`;
  }
  const paintMold = (rowEl, r, off) => { const el = rowEl?.querySelector(".f-mold"); if (el && r) el.outerHTML = moldHtml(r, off ? " disabled" : ""); };
  // The machine's molds arrived (or changed): redraw the lists, except one being used.
  const refreshMolds = () => document.querySelectorAll("#blocks [data-row]").forEach((rowEl) => { const b = blocks[+rowEl.closest("[data-block]").dataset.block], r = b?.rows[+rowEl.dataset.row]; if (!rowEl.querySelector(".f-mold")?.contains(document.activeElement)) paintMold(rowEl, r, b?.sending); });
  // The order field: a button that opens the list of open orders.
  function moHtml(r, disabled) {
    const mo = moOf(r), o = MO.get(mo), other = o && clean(r.partNo) && !MO.partKeys(r.partNo).some((p) => o.parts.includes(p));
    return `<div class="f f-mo"><span>ใบสั่งผลิต MO (ถ้ามี) / Order MO (if any)</span><button type="button" class="mo-btn${mo ? " on" : ""}" data-act="mo" data-k="mo"${disabled}>${mo ? `<b data-no-lang>${esc(mo)}</b>${o ? `<small>${other ? `<i data-no-lang>${esc(o.spec)}</i> · ` : ""}${MO.brief(mo)}</small>` : ""}` : "เลือกใบสั่งผลิต / Choose order"}</button></div>`;
  }
  const matNote = (mat, r) => { const o = MO.forCode(mat)[0], order = MO.get(moOf(r)); return order && mat && mat !== MO.cleanMo(order.code) ? `<b class="pn-warn">⚠ ไม่ตรงกับใบ / Differs from the order: <span data-no-lang>${esc(order.code)}</span></b>` : o ? `<span data-no-lang>${esc(o.name)}</span>` : ""; };
  function matHtml(r, disabled) {
    const mat = matOf(r);
    return `<label class="f f-mat"><span>เลขวัสดุ (ถ้ามี) / Material code (if any)</span><input data-k="mat" list="mat-list" value="${esc(mat)}" maxlength="40" placeholder="เช่น / e.g. 5001CY00030" autocomplete="off" autocapitalize="characters"${disabled}><small>${matNote(mat, r)}</small></label>`;
  }
  // The codes offered while typing: those of the row's part first.
  function fillMatList(row) {
    let list = $("mat-list"); if (!list) { list = document.createElement("datalist"); list.id = "mat-list"; document.body.append(list); }
    list.innerHTML = MO.codes(clean(row.partNo), machineName).map((o) => `<option value="${esc(o.code)}">${esc(`${o.spec} · ${o.name}`)}</option>`).join("");
  }
  // A row without a part takes the part of the order or material code, spelled as this machine's history has it.
  function fillPart(rowEl, r, o) {
    if (!o?.spec || clean(r.partNo) || !rowEl) return;
    const { mo, mat } = r, known = products.find((p) => MO.partKeys(p.partNo).some((k) => o.parts.includes(k))), input = rowEl.querySelector('[data-k="partNo"]');
    input.value = known?.partNo || o.spec; input.dispatchEvent(new Event("change", { bubbles: true }));
    if (mo !== undefined) r.mo = mo; if (mat !== undefined) r.mat = mat;
  }
  const refreshMos = () => document.querySelectorAll("#blocks [data-row]").forEach((rowEl) => { const b = blocks[+rowEl.closest("[data-block]").dataset.block], r = b?.rows[+rowEl.dataset.row], el = rowEl.querySelector(".f-mo"); if (!el || !r) return; const off = b.sending || sendingBlock || busy ? " disabled" : ""; el.outerHTML = moHtml(r, off); const m = rowEl.querySelector(".f-mat"); if (!m.contains(document.activeElement)) m.outerHTML = matHtml(r, off); });
  async function chooseMo(blk, r) {
    const picked = await MO.choose({ part: clean(r.partNo), code: matOf(r), machine: machineName, parts: products.map((p) => p.partNo), value: moOf(r) });
    if (!picked || !blk.rows.includes(r) || blk.sending) return;
    // An edited round has one order: its other rows of the same part follow.
    for (const x of blk.editing ? blk.rows.filter((x) => jobKey(x.partNo) === jobKey(r.partNo)) : [r]) { x.mo = picked.mo; if (picked.order?.code) x.mat = picked.order.code; }
    blk.touched = true;
    const i = blocks.indexOf(blk), rowEl = $(`block-${i}`)?.querySelector(`[data-row="${blk.rows.indexOf(r)}"]`);
    fillPart(rowEl, r, picked.order);
    saveDraft(); refreshMos(); refreshBlockMeta(i); renderSummary();
  }
  function rowHtml(r, n, disabled, blk, qmap = computeQty()) {
    const isA = r.code === "A", tot = qtyMode() === "total", par = overlapsJob(blk, r);
    return `<div class="row${isA ? "" : " is-stop"}${par ? " is-together" : ""}" data-row="${n}">${par ? `<span class="together-chip">งานพร้อมกัน / Parallel job</span>` : ""}
      <div class="f f-time"><span>เริ่ม / Start</span>${timePicker("start", r.start, blk, disabled)}</div>
      <div class="f f-time"><span>ถึง / End</span>${timePicker("end", r.end, blk, disabled)}</div>
      <label class="f f-code"><span>รหัส / ทำอะไร</span><select data-k="code" class="code-${r.code}"${disabled}>${codeOptions(r.code)}</select></label>
      <label class="f f-part"><span>Part No.</span><input data-k="partNo" list="part-list" value="${esc(r.partNo)}" placeholder="Part No."${disabled}><small class="part-name">${partNameHtml(r.partNo)}</small></label>
      ${moHtml(r, disabled)}
      ${matHtml(r, disabled)}
      ${moldHtml(r, disabled)}
      <label class="f f-step"><span>Step</span><input data-k="step" value="${esc(stepOf(r))}" placeholder="เช่น 1/3" maxlength="30"${disabled}></label>
      <label class="f f-num" title="ครั้งต่อนาที / strokes per minute"><span>ความเร็ว / Speed</span><input data-k="speed" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(r.speed)}"${disabled}></label>
      <label class="f f-num f-cav" title="จำนวนชิ้นที่ได้ต่อ 1 ครั้งที่เครื่องปั๊ม / Pieces made per stroke"><span>คาวิตี้ / Cavity</span><input data-k="cavity" type="number" min="1" step="1" inputmode="numeric" value="${esc(r.cavity ?? "")}" placeholder="${esc(String(cavOf(r)))}"${disabled}></label>
      <label class="f f-num f-qty"><span>${tot ? "งานดีสะสม / Total good" : "งานดี / Good"}${cavOf(r) > 1 ? ` <i class="qty-unit">(ครั้ง × ${fmt(cavOf(r))} / strokes)</i>` : ""}</span><input data-k="good" type="number" min="0" step="1" inputmode="numeric" value="${esc(r.good)}" placeholder="${isA ? "0" : "–"}"${isA ? disabled : " disabled"}></label>
      <label class="f f-num"><span>${tot ? "NG สะสม / Total" : "NG"}</span><input data-k="ng" type="number" min="0" step="1" inputmode="numeric" value="${esc(r.ng)}" placeholder="${isA ? "0" : "–"}"${isA ? disabled : " disabled"}></label>
      <label class="f f-num f-trial"><span>งานทดลอง / Trial</span><input data-k="test" type="number" min="0" step="1" inputmode="numeric" value="${esc(r.test)}" placeholder="0"${disabled}></label>
      <label class="f f-detail"><span>${isA ? "หมายเหตุ" : "สาเหตุ / รายละเอียด"}</span><input data-k="detail" value="${esc(r.detail)}" maxlength="200" placeholder="${isA ? "ถ้ามี" : "เช่น ซ่อมเซนเซอร์"}"${disabled}></label>
      <button type="button" class="icon-btn" data-act="remove" aria-label="ลบรายการ ${n + 1}"${disabled}>✕</button>
      <p class="cum-calc" data-calc>${calcText(r, qmap)}</p>
      <div class="stop-photos" data-photos="${esc(r.id)}">${draftPhotosHtml(r, blk, !!disabled)}</div>
    </div>`;
  }
  // ---------- photos of a stop (codes D, E, G) ----------
  const addPhotoBtn = (attrs, off) => `<label class="photo-add${off ? " off" : ""}">📷 เพิ่มรูป / Add photo<input type="file" accept="image/*" multiple ${attrs}${off ? " disabled" : ""}></label>`;
  const savedThumb = (p) => `<a class="photo" href="${esc(PHOTOS.link(p.photoId))}" target="_blank" rel="noopener"><img src="${esc(PHOTOS.src(p.photoId))}" alt="รูป ${esc(p.code)} ${esc(p.startTime)} / Photo" loading="lazy" referrerpolicy="no-referrer"></a>`;
  // Photos belong to the row with their submission, code and start time; after an edit moved the time (or changed the
  // code) they stay with the first row of that submission that has the code, else its first row.
  const photosOfSent = (r) => {
    const mates = sent.filter((x) => x.submissionId === r.submissionId);
    const home = (p) => mates.find((x) => x.activityCode === p.code && x.startTime === p.startTime) || mates.find((x) => x.activityCode === p.code) || mates[0];
    const mine = (p) => p.submissionId === r.submissionId && home(p) === r;
    return { saved: PHOTOS.saved().filter(mine), waiting: PHOTOS.waiting().filter((x) => mine(x.job)) };
  };
  // Photos already sent for this code in the round being edited; they count toward the limit.
  const sentBefore = (r, blk) => blk?.editing ? PHOTOS.saved().filter((p) => p.submissionId === blk.editing.id && p.code === r.code).length : 0;
  function draftPhotosHtml(r, blk, off) {
    if (!PHOTOS.has(r.code)) return "";
    const own = (r.photos || []).map((k) => PHOTOS.get(k)).filter(Boolean);
    const before = sentBefore(r, blk);
    return `<b>รูปภาพ / Photos</b>${own.map((x) => `<span class="photo"><img src="${x.data}" alt="รูปที่จะส่ง / Photo to send"><button type="button" data-photo-del="${esc(x.key)}" aria-label="ลบรูป / Remove photo"${off ? " disabled" : ""}>✕</button></span>`).join("")}
      ${own.length + before < PHOTOS.MAX ? addPhotoBtn("data-photo-draft", off) : ""}<small class="${own.length || before ? "" : "need"}">${own.length ? `${own.length} / ${PHOTOS.MAX} รูป · ส่งพร้อมช่วงนี้ / photos, sent with this slot` : before ? `ส่งแล้ว ${before} รูป / ${before} sent` : "ยังไม่มีรูป ถ่ายรูปจุดที่เสียหรือที่ซ่อม / No photo yet, take one of the fault or repair"}</small>`;
  }
  function sentPhotosHtml(r) {
    const { saved, waiting } = photosOfSent(r), can = PHOTOS.has(r.activityCode) && sentSource === "blocks";
    if (!saved.length && !waiting.length && !can) return "";
    return `${saved.map(savedThumb).join("")}${waiting.map((x) => `<span class="photo wait" title="รอส่ง / Waiting to send"><img src="${x.data}" alt="รูปที่รอส่ง / Photo waiting"></span>`).join("")}${can && saved.length + waiting.length < PHOTOS.MAX ? addPhotoBtn("data-photo-sent") : ""}`;
  }
  const photoJob = (r, submissionId, block) => ({ submissionId, productionDate: $("date").value, shift: $("shift").value, machineId, machineName, block, startTime: r.startTime || r.start, endTime: r.endTime || r.end, code: r.activityCode || r.code, partNo: clean(r.partNo), detail: clean(r.detail), employeeName: header().employee || clean(r.entryUser) });
  // Only the photo areas are redrawn, so a field being typed in keeps its cursor.
  function paintPhotos() {
    document.querySelectorAll("[data-photos]").forEach((el) => {
      const blk = blocks[+el.closest("[data-block]").dataset.block], r = blk?.rows.find((x) => x.id === el.dataset.photos);
      if (r) el.innerHTML = draftPhotosHtml(r, blk, !!(blk.sending || sendingBlock || busy));
    });
    document.querySelectorAll("[data-sent-photos]").forEach((el) => { const r = sent[+el.dataset.sentPhotos]; if (r) el.innerHTML = sentPhotosHtml(r); });
    let bar = $("photo-status");
    if (!bar) { bar = document.createElement("p"); bar.id = "photo-status"; bar.setAttribute("role", "status"); $("blocks").before(bar); }
    const st = PHOTOS.status(), left = PHOTOS.waiting().length;
    bar.hidden = !left && !st.preparing;
    bar.className = `photo-status${left && !st.sending ? " late" : ""}`;
    bar.innerHTML = st.preparing ? "กำลังย่อรูป… / Preparing photos…" : st.sending ? `กำลังส่งรูป เหลือ ${left} รูป… / Sending photos, ${left} left…`
      : left ? `ยังส่งรูปไม่ได้ ${left} รูป (${esc(st.error)}) ระบบเก็บรูปไว้ในเครื่องนี้และจะส่งใหม่เอง / ${left} photo(s) not sent yet, kept on this device and sent again automatically <button type="button" class="button small" data-photo-retry>ส่งใหม่ / Retry</button>` : "";
    bar.querySelector("[data-photo-retry]")?.addEventListener("click", () => PHOTOS.retry());
  }
  async function onPhotoInput(e) {
    const input = e.target.closest("[data-photo-draft],[data-photo-sent]"); if (!input || !input.files.length) return;
    const files = [...input.files];
    let error;
    if (input.matches("[data-photo-sent]")) {
      const r = sent[+input.closest("[data-sent-photos]").dataset.sentPhotos], have = photosOfSent(r);
      ({ error } = await PHOTOS.add(files, PHOTOS.MAX - have.saved.length - have.waiting.length, photoJob(r, r.submissionId, r.block || blocks[r._block]?.label || "")));
    } else {
      const blk = blocks[+input.closest("[data-block]").dataset.block], r = blk.rows.find((x) => x.id === input.closest("[data-photos]").dataset.photos);
      const res = await PHOTOS.add(files, PHOTOS.MAX - (r.photos || []).length - sentBefore(r, blk));
      r.photos = (r.photos || []).concat(res.keys); blk.touched = true; error = res.error; saveDraft();
    }
    paintPhotos();
    if (error) setStatus(error, "error");
  }
  function onPhotoClick(e) {
    const del = e.target.closest("[data-photo-del]"); if (!del) return;
    const blk = blocks[+del.closest("[data-block]").dataset.block], r = blk.rows.find((x) => x.id === del.closest("[data-photos]").dataset.photos);
    r.photos = (r.photos || []).filter((k) => k !== del.dataset.photoDel); void PHOTOS.drop(del.dataset.photoDel);
    saveDraft(); paintPhotos();
  }
  // "Make tag": opens part-tags.html filled in with this sent row (and the shift's total of the same job).
  function tagLink(r) {
    if (r.activityCode !== "A" || !clean(r.partNo) || num(r.goodQty) <= 0 || sentSource === "legacy") return "";
    const job = (x) => `${clean(x.partNo).toUpperCase()}|${clean(x.step)}`;
    const all = sum(sent.filter((x) => x.activityCode === "A" && job(x) === job(r)), "goodQty");
    const q = new URLSearchParams({ part: clean(r.partNo), name: clean(r.productName), step: clean(r.step), machine: machineName, date: $("date").value, shift: $("shift").value, qty: num(r.goodQty), all, by: clean(r.entryUser), sub: r.submissionId || "", ...(clean(r.moNo) ? { order: clean(r.moNo) } : {}) });
    return `<a class="link-btn tag-link" href="./part-tags.html?${esc(q)}">🏷 ใบแท็ก / Tag</a> `;
  }
  function sentTable(rows) {
    if (!rows.length) return "";
    const ids = [...new Set(rows.map((r) => r.submissionId))];
    const legacy = sentSource === "legacy";
    return `<table class="sent"><thead><tr><th>เวลา</th><th>รหัส</th><th>Part No.</th><th>Step</th><th class="n">นาที</th><th class="n">งานดี</th><th class="n">NG</th><th class="n">ทดลอง / Trial</th><th class="n">คาวิตี้ / Cav.</th><th>ผู้กรอก / หมายเหตุ</th><th></th></tr></thead><tbody>${rows.map((r) => {
      const first = rows.find((x) => x.submissionId === r.submissionId) === r;
      const showQty = !legacy || first;
      return `<tr><td>${esc(r.startTime)}–${esc(r.endTime)}</td><td><span class="code-chip code-${esc(r.activityCode)}">${esc(r.activityCode)}</span> ${esc(LABEL[r.activityCode] || "")}</td><td><i class="lb">Part No.</i>${esc(r.partNo || "—")}</td><td><i class="lb">Step</i>${esc(clean(r.step) || "-")}</td><td class="n"><i class="lb">นาที / min</i>${fmt(num(r.minutes))}</td><td class="n">${(showQty) ? `<i class="lb">งานดี / Good</i>` : ""}${showQty ? fmt(num(r.goodQty)) : ""}</td><td class="n">${(showQty) ? `<i class="lb">NG</i>` : ""}${showQty ? fmt(num(r.ngQty)) : ""}</td><td class="n">${(showQty && num(r.testQty)) ? `<i class="lb">ทดลอง / Trial</i>` : ""}${showQty && num(r.testQty) ? fmt(num(r.testQty)) : ""}</td><td class="n">${(r.activityCode === "A" && num(r.cavityQty) > 0) ? `<i class="lb">คาวิตี้ / Cavity</i>` : ""}${r.activityCode === "A" && num(r.cavityQty) > 0 ? fmt(num(r.cavityQty)) : ""}</td><td class="muted">${clean(r.moNo) ? `<span class="sent-mold">ใบสั่งผลิต / Order <b data-no-lang>${esc(r.moNo)}</b></span> · ` : ""}${clean(r.materialCode) ? `<span class="sent-mold">เลขวัสดุ / Material code <b data-no-lang>${esc(r.materialCode)}</b></span> · ` : ""}${clean(r.toolingNo) ? `<span class="sent-mold">แม่พิมพ์ / Mold <b>${esc(r.toolingNo)}</b></span> · ` : ""}${esc(r.entryUser || "—")}${r.detail ? ` · ${esc(r.detail)}` : ""}</td><td>${tagLink(r)}${sentSource !== "local" ? `<button type="button" class="link-btn" data-act="edit" data-id="${esc(r.submissionId)}">แก้ไข / Edit</button>${first ? ` <button type="button" class="link-btn danger-link" data-act="delete-sent" data-id="${esc(r.submissionId)}">ลบ / Delete</button>` : ""}` : ""}</td></tr><tr class="photo-row"><td colspan="11"><div class="stop-photos" data-sent-photos="${sent.indexOf(r)}">${sentPhotosHtml(r)}</div></td></tr>`;
    }).join("")}</tbody></table>${legacy && ids.length ? `<p class="hint">ยอดแสดงรวมต่อรอบส่ง (อัปเดต Apps Script แล้วจะแยกยอดทุกรายการ)</p>` : ""}`;
  }
  // ---------- overtime slot ----------
  // The last slot (17:30–20:00 / 05:30–08:00) is overtime: it is not shown until the operator adds it for a
  // machine that works OT (or something is already entered or sent in it).
  const otIndex = () => blocks.length - 1;
  const otKey = () => `${draftKey()}:ot`;
  const otShown = () => {
    const i = otIndex(), b = blocks[i]; if (!b) return false;
    let added = false; try { added = localStorage.getItem(otKey()) === "1"; } catch {}
    return added || sentRowsOf(i).length > 0 || isDirty(b) || !!b.editing;
  };
  const shownCount = () => blocks.length - (otShown() ? 0 : 1);
  function renderBlocks() {
    const now = bkk(), h = header();
    const nowMin = h.date === now.date || (h.shift === "night" && now.date > h.date) ? toShift(now.time) : null;
    const ot = otShown();
    $("blocks").innerHTML = blocks.map((blk, i) => {
      if (i === otIndex() && !ot) return `<article class="block ot-add" id="block-${i}" data-block="${i}">
        <button type="button" class="button" data-act="add-ot">+ เพิ่มช่องโอที ${blk.label} / Add OT slot</button>
        <p class="hint">เพิ่มเฉพาะเมื่อเครื่องทำโอที แล้วกรอกเวลาและยอดตามจริง / Add only when the machine works overtime, then enter the real time and output</p></article>`;
      const done = sentRowsOf(i);
      const doneMin = sentMin(i);
      const doneGood = done.reduce((a, r) => a + num(r.goodQty), 0), doneNg = done.reduce((a, r) => a + num(r.ngQty), 0);
      const dirty = isDirty(blk);
      const ev = evaluateBlock(blk, i);
      const state = blk.editing ? "edit" : dirty ? "draft" : doneMin >= blk.len ? "done" : doneMin > 0 ? "partial" : nowMin !== null && nowMin >= blk.binFrom && nowMin < blk.to ? "now" : "empty";
      const badge = { edit: "กำลังแก้ไข", draft: "ร่าง ยังไม่ส่ง", done: "ส่งแล้ว ✓", partial: `ส่งแล้ว ${dur(doneMin)}`, now: "ช่วงปัจจุบัน", empty: "ยังไม่กรอก" }[state];
      const showForm = blk.open || dirty || (state !== "done" && state !== "partial");
      const disabled = (blk.sending || sendingBlock || busy) ? " disabled" : "";
      const qmap = computeQty(), draftGood = blk.rows.reduce((a, r) => a + qtyOf(r, "good", qmap), 0);
      return `<article class="block state-${state}" id="block-${i}" data-block="${i}">
        <header class="block-head">
          <div class="block-time"><strong>${blk.label}</strong>${i === otIndex() ? `<span class="badge ot-badge">โอที / OT</span>` : ""}<span class="badge">${badge}</span>${i === otIndex() && !done.length && !dirty && !blk.editing ? `<button type="button" class="link-btn" data-act="remove-ot">ไม่ทำโอที / No OT</button>` : ""}</div>
          <div class="block-stats">${doneMin ? `<span>ส่งแล้ว <b>${fmt(doneGood)}</b> ชิ้น${doneNg ? ` · NG ${fmt(doneNg)}` : ""}</span>` : ""}${dirty ? `<span>ร่าง <b>${fmt(draftGood)}</b> ชิ้น · ${dur(ev.minutes)}</span>` : ""}</div>
          ${!showForm && state === "partial" ? `<button type="button" class="button small" data-act="open">+ เพิ่มรายการในช่วงนี้</button>` : ""}
        </header>
        ${sentTable(done)}
        ${showForm ? `<div class="rows">${(() => { const qm = computeQty(); return blk.rows.map((r, n) => rowHtml(r, n, disabled, blk, qm)).join(""); })()}</div>
          ${ev.errors.length && dirty ? `<p class="block-err">${esc(ev.errors[0])}</p>` : ""}
          <div class="block-actions">
            <button type="button" class="button small" data-act="split"${disabled}>+ แบ่งช่วง / เพิ่มกิจกรรม</button>
            <button type="button" class="button small parallel-btn" data-act="parallel" title="เครื่องผลิตงานมากกว่า 1 Part No. ในเวลาเดียวกัน แต่ละงานแยกยอดและเป้า / The machine makes more than one Part No. at the same time — each job keeps its own output and target"${disabled}>+ งานพร้อมกัน / Parallel job</button>
            <span class="cover">${coverMin(blk, i)} / ${blk.len} นาที / min</span>
            ${blk.editing ? `<button type="button" class="button small" data-act="cancel"${disabled}>ยกเลิกแก้ไข</button>` : dirty ? `<button type="button" class="button small ghost-btn" data-act="reset"${disabled}>ล้างร่าง</button>` : ""}
            <button type="button" class="button primary small" data-act="send"${disabled}>${blk.sending ? "กำลังส่ง…" : blk.editing ? "บันทึกแก้ไข" : "ส่งช่วงนี้"}</button>
          </div>` : ""}
      </article>`;
    }).join("");
  }
  function renderSummary() {
    const h = header();
    const rows = sent;
    const sum = (k, f = () => true) => rows.filter(f).reduce((a, r) => a + num(r[k]), 0);
    const good = sum("goodQty"), ng = sum("ngQty"), test = sum("testQty");
    // Jobs made at the same time share their minutes: machine run time counts them once.
    const aMin = unionMin(rows.filter((r) => r.activityCode === "A").map((r) => ({ from: toShift(r.startTime), to: toShiftEnd(r.endTime) })).filter((x) => x.from !== null && x.to !== null));
    const stopMin = sum("minutes", (r) => r.activityCode !== "A");
    const speedTarget = rows.filter((r) => r.activityCode === "A").reduce((a, r) => a + (num(r.speedTargetQty) || num(r.machineSpeed) * num(r.minutes) * (num(r.cavityQty) || jobSpec(r.partNo).cavity)), 0);
    const doneBlocks = blocks.filter((b, i) => sentMin(i) >= b.len).length, NB_SHOWN = shownCount();
    const pct = speedTarget > 0 ? (good + ng) / speedTarget : null;
    const people = [...new Set(rows.map((r) => clean(r.entryUser)).filter(Boolean))];
    $("kpis").innerHTML = [
      ["งานดี / Good", fmt(good), "ชิ้น", `NG ${fmt(ng)} · ทดลอง / Trial ${fmt(test)}`],
      ["เวลาผลิต (A)", fmt(aMin / 60, 1), "ชม.", `หยุด/กิจกรรมอื่น ${fmt(stopMin / 60, 1)} ชม.`],
      ["เทียบความเร็วเครื่อง", pct === null ? "—" : fmt(pct * 100, 0) + "%", "", speedTarget ? `ยอดตามความเร็ว ${fmt(speedTarget)} ชิ้น` : "ยังไม่มีช่วงผลิต"],
      ["ช่วงที่ส่งครบ / Slots complete", `${doneBlocks}/${NB_SHOWN}`, "ช่วง", people.length ? `ผู้กรอก: ${people.join(", ")}` : "ยังไม่มีผู้ส่ง"],
    ].map(([l, v, u, s]) => `<div class="kpi"><span>${l}</span><strong>${v}${u ? ` <em>${u}</em>` : ""}</strong><small>${esc(s)}</small></div>`).join("");
    // Timeline: one cell per block, filled by the share of minutes already sent.
    const otOn = otShown();
    $("progress").innerHTML = blocks.map((b, i) => { if (i === otIndex() && !otOn) return ""; const m = sentMin(i); const a = Math.min(m, sentMin(i, (x) => x.code === "A")); return `<button type="button" class="tl" data-goto="${i}" title="${b.label}: ส่งแล้ว ${dur(m)}"><span class="tl-bar"><i class="tl-a" style="width:${a / b.len * 100}%"></i><i class="tl-s" style="width:${(m - a) / b.len * 100}%"></i></span><span class="tl-label">${b.start}</span></button>`; }).join("");
    const byCode = CODES.filter(([c]) => c !== "A").map(([c, th]) => [c, th, sum("minutes", (r) => r.activityCode === c)]).filter((x) => x[2] > 0).sort((a, b) => b[2] - a[2]);
    $("code-bar").innerHTML = byCode.length ? `<span class="hint">เวลาหยุด/กิจกรรมอื่น:</span>${byCode.map(([c, th, m]) => `<span class="pill"><span class="code-chip code-${c}">${c}</span> ${th} <b>${dur(m)}</b></span>`).join("")}` : "";
    const src = { blocks: "ข้อมูลจาก Google Sheet", legacy: "ข้อมูลจาก Google Sheet (รูปแบบเดิม)", local: "แสดงรายการที่ส่งจากเครื่องนี้", offline: "เชื่อมต่อ Google Sheet ไม่ได้", "": "" }[sentSource] || "";
    $("sum-note").textContent = `${dateLabel(h.date)} · ${shiftLabel(h.shift)}${src ? ` · ${src}` : ""}`;
    const session = adminSession(); $("admin-panel").hidden = !session && $("clear-auth").hidden; $("clear-shift").disabled = !sent.length || (sentSource !== "blocks" && sentSource !== "legacy");
  }
  function renderAll() { renderSummary(); renderBlocks(); }

  // ---------- report (print / save as PDF) ----------
  // Repair records (repair-entry.html) of this machine and shift, printed with the shift report.
  async function loadRepairs() {
    const url = new URL(API);
    Object.entries({ action: "repairRecords", machine: machineName, date: $("date").value, shift: $("shift").value, signatures: "1" }).forEach(([k, v]) => url.searchParams.set(k, v));
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
    try { const ans = await (await fetch(url, { cache: "no-store", signal: ctl.signal })).json(); return Array.isArray(ans?.records) ? ans.records : null; }
    catch { return null; } finally { clearTimeout(t); }
  }
  const repairSection = (repairs) => {
    if (repairs === null) return `<h2>บันทึกการซ่อม / Repair records</h2><p class="ft">โหลดบันทึกการซ่อมไม่ได้ / Could not load repair records</p>`;
    if (!repairs.length) return `<h2>บันทึกการซ่อม / Repair records</h2><p class="ft">ไม่มีการซ่อมในกะนี้ / No repairs in this shift</p>`;
    const total = repairs.reduce((a, r) => a + num(r.minutes), 0);
    const rows = repairs.map((r) => `<tr><td>${r.type === "mold" ? "แม่พิมพ์ / Mold" : "เครื่อง / Machine"}</td><td>${esc(r.startTime)}–${esc(r.endTime || "…")}${r.repairLocation ? `<br><small>📍 ${esc(r.repairLocation)}</small>` : ""}</td><td class="n">${r.minutes == null ? "—" : fmt(num(r.minutes))}</td><td>${esc(r.partNo || "")}${r.toolingNo ? `<br><small>${esc(r.toolingNo)}</small>` : ""}</td><td>${esc(r.problem)}${r.cause ? `<br><small>สาเหตุ / Cause: ${esc(r.cause)}</small>` : ""}</td><td>${(r.repairItems || []).filter(Boolean).map(esc).join("<br>")}${r.partsUsed ? `<br><small>อะไหล่ / Parts: ${esc(r.partsUsed)}</small>` : ""}</td><td>${esc(r.repairer)}${r.signature && /^data:image\/png;base64,/.test(r.signature) ? `<br><img class="sig" src="${r.signature}" alt="">` : ""}</td><td>${esc(r.checkedBy || "")}</td><td>${r.status === "open" ? "ยังไม่เสร็จ / Open" : "เสร็จ / Done"}</td></tr>`).join("");
    const pics = repairs.flatMap((r) => (r.photoIds || []).map((id) => `<figure><img src="https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w400" alt=""><figcaption>${r.type === "mold" ? "แม่พิมพ์ / Mold" : "เครื่อง / Machine"} ${esc(r.startTime)}</figcaption></figure>`));
    const dMin = sum(sent.filter((x) => x.activityCode === "D"), "minutes"), eMin = sum(sent.filter((x) => x.activityCode === "E"), "minutes");
    return `<h2>บันทึกการซ่อม / Repair records · ${repairs.length} รายการ / items · ${fmt(total)} นาที / min</h2>
      <table><thead><tr><th>ประเภท / Type</th><th>เวลา / Time</th><th class="n">นาที / min</th><th>Part No.</th><th>อาการ / Problem</th><th>รายการซ่อม / Repair items</th><th>ผู้ซ่อม / Repaired by</th><th>ตรวจรับ / Checked</th><th>สถานะ / Status</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="ft">เทียบใบลงเวลา / Compare with the time sheet: D ซ่อมเครื่อง / Machine repair ${fmt(dMin)} นาที / min · E ซ่อมแม่พิมพ์ / Mold repair ${fmt(eMin)} นาที / min</p>
      ${pics.length ? `<div class="pics">${pics.join("")}</div>` : ""}`;
  };
  const sum = (list, k) => list.reduce((a, r) => a + num(r[k]), 0);
  async function printReport() {
    const h = header();
    const rows = sent;
    if (!rows.length && !confirm("กะนี้ยังไม่มีรายการที่ส่งเข้า Google Sheet ต้องการพิมพ์ใบรายงานเปล่าหรือไม่?")) return;
    setStatus("กำลังรวมบันทึกการซ่อม… / Adding repair records…");
    const repairs = await loadRepairs();
    const target = (r) => r.activityCode === "A" ? (num(r.speedTargetQty) || Math.round(num(r.machineSpeed) * num(r.minutes) * (num(r.cavityQty) || jobSpec(r.partNo).cavity))) : 0;
    const aRows = rows.filter((r) => r.activityCode === "A");
    const good = sum(rows, "goodQty"), ng = sum(rows, "ngQty"), test = sum(rows, "testQty");
    const spanOf = (list) => unionMin(list.map((r) => ({ from: toShift(r.startTime), to: toShiftEnd(r.endTime) })).filter((x) => x.from !== null && x.to !== null));
    // Jobs made at the same time share their minutes: count them once.
    const aMin = spanOf(aRows), allMin = spanOf(rows), tgt = aRows.reduce((a, r) => a + target(r), 0);
    const people = [...new Set(rows.map((r) => clean(r.entryUser)).filter(Boolean))];
    const legacy = sentSource === "legacy";
    const body = blocks.map((b, i) => {
      const list = sentRowsOf(i);
      if (!list.length) return `<tr class="empty"><td class="blk">${b.label}</td><td colspan="12">— ไม่มีบันทึก / No record —</td></tr>`;
      return list.map((r, n) => {
        const showQty = !legacy || rows.find((x) => x.submissionId === r.submissionId) === r;
        const t = target(r);
        return `<tr>${n === 0 ? `<td class="blk" rowspan="${list.length}">${b.label}</td>` : ""}<td>${esc(r.startTime)}–${esc(r.endTime)}</td><td class="c"><b>${esc(r.activityCode)}</b> ${esc(LABEL[r.activityCode] || "")}</td><td>${esc(r.partNo || "")}${clean(r.toolingNo) ? `<br><small>แม่พิมพ์ / Mold ${esc(r.toolingNo)}</small>` : ""}${clean(r.moNo) ? `<br><small>${esc(r.moNo)}</small>` : ""}${clean(r.materialCode) ? `<br><small>เลขวัสดุ / Material code ${esc(r.materialCode)}</small>` : ""}</td><td>${esc(clean(r.step) || "-")}</td><td class="n">${fmt(num(r.minutes))}</td><td class="n">${showQty ? fmt(num(r.goodQty)) : ""}</td><td class="n">${showQty ? fmt(num(r.ngQty)) : ""}</td><td class="n">${showQty && num(r.testQty) ? fmt(num(r.testQty)) : ""}</td><td class="n">${t ? fmt(t) : ""}</td><td class="n">${t && showQty && !legacy ? fmt((num(r.goodQty) + num(r.ngQty)) / t * 100, 0) + "%" : ""}</td><td>${esc(r.entryUser || "")}</td><td>${esc(r.detail || "")}</td></tr>`;
      }).join("");
    }).join("");
    const stops = CODES.filter(([c]) => c !== "A").map(([c, th]) => [c, th, sum(rows.filter((r) => r.activityCode === c), "minutes")]).filter((x) => x[2] > 0);
    const parts = [...new Set(aRows.map((r) => JSON.stringify([r.partNo, clean(r.step) || "-"])))].map((key) => { const [p, step] = JSON.parse(key); const l = rows.filter((r) => r.partNo === p && (clean(r.step) || "-") === step); return [p, step, l.find((r) => r.productName)?.productName || "", sum(l, "goodQty"), sum(l, "ngQty"), sum(l.filter((r) => r.activityCode === "A"), "minutes")]; });
    const orders = [...new Set(rows.map((r) => clean(r.moNo)).filter(Boolean))].map((mo) => { const l = rows.filter((r) => clean(r.moNo) === mo); return [mo, [...new Set(l.map((r) => r.partNo))].join(", "), [...new Set(l.map((r) => clean(r.materialCode)).filter(Boolean))].join(", "), sum(l, "goodQty"), sum(l, "ngQty")]; });
    const issued = bkk();
    const doc = `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>ใบรายงานกะ-${esc(machineName)}-${h.date}-${h.shift === "night" ? "กลางคืน" : "กลางวัน"}</title><style>
      @page{size:A4 portrait;margin:10mm}*{box-sizing:border-box}body{font-family:system-ui,"Segoe UI",Tahoma,sans-serif;color:#0f2a44;font-size:10.5px;margin:0}
      .hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #0f2a44;padding-bottom:6px}.hd h1{margin:0;font-size:19px}.hd p{margin:2px 0 0;color:#4a647d}.hd .r{text-align:right}
      .meta{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:8px 0}.meta div{border:1px solid #c9d8e8;border-radius:5px;padding:5px 7px}.meta span{display:block;color:#5b7690;font-size:9px}.meta b{font-size:12px}
      .kp{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-bottom:8px}.kp div{background:#f1f6fb;border-radius:5px;padding:6px 8px}.kp span{display:block;color:#5b7690;font-size:9px}.kp b{font-size:15px}
      table{width:100%;border-collapse:collapse;margin-top:4px}th,td{border:1px solid #c9d8e8;padding:3px 5px;vertical-align:top}th{background:#0f2a44;color:#fff;font-size:9.5px;text-align:left}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}td.blk{font-weight:700;background:#f1f6fb;white-space:nowrap}tr.empty td{color:#8aa0b5;text-align:center}tr.empty td.blk{text-align:left;color:#0f2a44}
      h2{font-size:12px;margin:10px 0 2px}.two{display:grid;grid-template-columns:1fr 1fr;gap:10px}.sign{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin-top:22px}.sign div{border-top:1px solid #0f2a44;padding-top:4px;text-align:center;color:#4a647d}
      .ft{margin-top:10px;color:#7890a6;font-size:9px}tfoot td{font-weight:700;background:#f1f6fb}img.sig{height:26px;margin-top:2px}.pics{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:6px}.pics figure{margin:0;break-inside:avoid}.pics img{width:100%;height:110px;object-fit:cover;border:1px solid #c9d8e8;border-radius:4px}.pics figcaption{font-size:8.5px;color:#5b7690}small{color:#5b7690}
    </style></head><body>
      <div class="hd"><div><h1>ใบรายงานการผลิตประจำกะ</h1><p>Shift Production Report · JRTL-PS</p></div><div class="r"><b>${esc(machineName)}</b><p>พิมพ์ ${dateLabel(issued.date)} ${issued.time}</p></div></div>
      <div class="meta"><div><span>เครื่องจักร</span><b>${esc(machineName)}</b></div><div><span>วันที่ผลิต</span><b>${dateLabel(h.date)}</b></div><div><span>กะ</span><b>${shiftLabel(h.shift)}</b></div><div><span>ผู้กรอก</span><b>${esc(people.join(", ") || h.employee || "—")}</b></div></div>
      <div class="kp"><div><span>งานดี</span><b>${fmt(good)}</b></div><div><span>NG</span><b>${fmt(ng)}</b>${test ? ` <small>ทดลอง / Trial ${fmt(test)}</small>` : ""}</div><div><span>เวลาผลิต (A)</span><b>${fmt(aMin / 60, 1)} ชม.</b></div><div><span>เวลาหยุด/อื่น ๆ</span><b>${fmt((allMin - aMin) / 60, 1)} ชม.</b></div><div><span>เทียบความเร็วเครื่อง</span><b>${tgt ? fmt((good + ng) / tgt * 100, 0) + "%" : "—"}</b></div></div>
      <table><thead><tr><th>ช่วง</th><th>เวลา</th><th>รหัส / กิจกรรม</th><th>Part No.</th><th>Step</th><th class="n">นาที</th><th class="n">งานดี</th><th class="n">NG</th><th class="n">ทดลอง / Trial</th><th class="n">ยอดตามความเร็ว</th><th class="n">%</th><th>ผู้กรอก</th><th>หมายเหตุ / สาเหตุ</th></tr></thead><tbody>${body}</tbody>
      <tfoot><tr><td colspan="5">รวมทั้งกะ</td><td class="n">${fmt(allMin)}</td><td class="n">${fmt(good)}</td><td class="n">${fmt(ng)}</td><td class="n">${fmt(test)}</td><td class="n">${tgt ? fmt(tgt) : ""}</td><td class="n">${tgt ? fmt((good + ng) / tgt * 100, 0) + "%" : ""}</td><td colspan="2"></td></tr></tfoot></table>
      <div class="two"><div><h2>สรุปตามรุ่นงาน</h2><table><thead><tr><th>Part No.</th><th>Step</th><th>รุ่น</th><th class="n">งานดี</th><th class="n">NG</th><th class="n">เวลาผลิต</th></tr></thead><tbody>${parts.map(([p, step, n, g, x, m]) => `<tr><td>${esc(p)}</td><td>${esc(step)}</td><td>${esc(n)}</td><td class="n">${fmt(g)}</td><td class="n">${fmt(x)}</td><td class="n">${dur(m)}</td></tr>`).join("") || `<tr class="empty"><td colspan="6">—</td></tr>`}</tbody></table></div>
      <div><h2>เวลาหยุด / กิจกรรมอื่น</h2><table><thead><tr><th>รหัส</th><th>กิจกรรม</th><th class="n">นาที</th></tr></thead><tbody>${stops.map(([c, th, m]) => `<tr><td><b>${c}</b></td><td>${th}</td><td class="n">${fmt(m)}</td></tr>`).join("") || `<tr class="empty"><td colspan="3">ไม่มีเวลาหยุด</td></tr>`}</tbody></table></div></div>
      ${orders.length ? `<h2>ยอดตามใบสั่งผลิต / Output by order (MO)</h2><table><thead><tr><th>MO</th><th>Part No.</th><th>เลขวัสดุ / Material code</th><th class="n">งานดี / Good</th><th class="n">NG</th></tr></thead><tbody>${orders.map(([mo, p, c, g, x]) => `<tr><td>${esc(mo)}</td><td>${esc(p)}</td><td>${esc(c)}</td><td class="n">${fmt(g)}</td><td class="n">${fmt(x)}</td></tr>`).join("")}</tbody></table>` : ""}
      ${repairSection(repairs)}
      <div class="sign"><div>ผู้กรอก / Operator</div><div>หัวหน้างาน / Leader</div><div>QC / ผู้ตรวจสอบ</div></div>
      <p class="ft">รหัส: ${CODES.map(([c, th]) => `${c} ${th}`).join(" · ")} · ยอดตามความเร็ว = ความเร็ว × นาทีผลิต (A) × คาวิตี้</p>
    </body></html>`;
    // Download a PDF file straight away; the print window is only the fallback.
    setStatus("กำลังสร้างไฟล์ PDF… / Making the PDF…");
    try {
      const name = await window.JRTL_PDF.download(doc, `ใบรายงานกะ-${machineName}-${h.date}-${h.shift === "night" ? "กลางคืน" : "กลางวัน"}`);
      setStatus(`ดาวน์โหลด PDF แล้ว / PDF downloaded: ${name}`, "success");
      return;
    } catch (e) { console.warn(e); }
    const frame = $("print-frame");
    frame.onload = () => { try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch { setStatus("เปิดหน้าพิมพ์ไม่ได้ กรุณาลองอีกครั้ง / Could not open print", "error"); } };
    frame.srcdoc = doc;
    setStatus("สร้าง PDF ไม่ได้ — เลือก “บันทึกเป็น PDF / Save as PDF” ในหน้าต่างพิมพ์แทน / Could not make the PDF; choose Save as PDF in the print window", "success");
  }

  // ---------- admin clear ----------
  function adminSession() { try { const s = JSON.parse(localStorage.getItem("oee-production-session-v1") || "null"); return s?.role === "admin" && s?.dieSyncToken ? s : null; } catch { return null; } }
  function tokenExpired(s) { try { const b = JSON.parse(atob(s.dieSyncToken.split(".")[0].replace(/-/g, "+").replace(/_/g, "/"))); return !Number.isFinite(b.e) || b.e <= Date.now(); } catch { return true; } }
  async function reauth() {
    const username = clean($("clear-auth-user").value).toLowerCase(), password = $("clear-auth-password").value;
    if (!username || !password) { $("clear-auth-status").textContent = "กรุณากรอกชื่อผู้ใช้และรหัสผ่าน"; return; }
    $("clear-auth-status").textContent = "กำลังยืนยันบัญชีผู้ดูแล…";
    try {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(password)); $("clear-auth-password").value = "";
      const passwordHash = Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, "0")).join("");
      const ans = await call({ action: "signIn", payload: { username, passwordHash } }, 30000);
      if (ans.session?.role !== "admin" || !ans.session?.dieSyncToken) throw new Error("บัญชีนี้ไม่มีสิทธิ์ผู้ดูแล");
      localStorage.setItem("oee-production-session-v1", JSON.stringify(ans.session)); $("clear-auth").hidden = true;
      setStatus("เข้าสู่ระบบผู้ดูแลแล้ว / Signed in as administrator", "success");
      renderAll();
      if (pendingDelete) { const [pi, pid] = pendingDelete; pendingDelete = null; void deleteSent(pi, pid); }
    } catch (e) { $("clear-auth-status").textContent = e.message || "ยืนยันบัญชีไม่สำเร็จ"; }
  }
  // Admin only: delete one sent round (all its rows) from the system and Google Sheet.
  // Anyone sees the button; deleting needs an administrator sign-in, asked for here when missing.
  let pendingDelete = null;
  function askAdmin(s, why) {
    $("admin-panel").hidden = false; $("clear-auth").hidden = false;
    $("clear-auth-title").textContent = why;
    if (s?.username) $("clear-auth-user").value = s.username;
    $("clear-auth").scrollIntoView({ behavior: "smooth", block: "center" }); $("clear-auth-user").focus();
  }
  async function deleteSent(i, id) {
    const s = adminSession();
    if (!s || tokenExpired(s)) { pendingDelete = [i, id]; askAdmin(s, "เข้าสู่ระบบผู้ดูแลเพื่อลบยอด / Sign in as administrator to delete"); setStatus("ต้องเข้าสู่ระบบผู้ดูแลก่อนลบ / Administrator sign-in needed to delete", "error"); return; }
    const rows = sent.filter((r) => r.submissionId === id); if (!rows.length) return;
    const tot = (k) => (sentSource === "legacy" ? num(rows[0][k]) : rows.reduce((t, r) => t + num(r[k]), 0));
    const good = tot("goodQty"), ng = tot("ngQty");
    const what = `${machineName} · ${blocks[i].label} · ${rows[0].partNo || ""} · ${rows.map((r) => `${r.startTime}–${r.endTime}`).join(", ")} · งานดี / Good ${fmt(good)}${ng ? ` · NG ${fmt(ng)}` : ""}`;
    if (!confirm(`ลบยอดรอบนี้ออกจากระบบและ Google Sheet ใช่หรือไม่? / Delete this sent round from the system and Google Sheet?\n\n${what}`)) return;
    if (prompt("พิมพ์ ลบ เพื่อยืนยัน / Type ลบ to confirm") !== "ลบ") return;
    setStatus("กำลังลบ… / Deleting…");
    try {
      await call({ action: "deleteTimeSheetSubmission", payload: { token: s.dieSyncToken, id } }, 90000);
      await loadSent();
      setStatus(`ลบยอดแล้ว / Deleted · ${what}`, "success");
    } catch (e) {
      if (String(e.message).includes("SYNC_LOGIN_REQUIRED")) { $("clear-auth").hidden = false; setStatus("สิทธิ์ผู้ดูแลหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง / Admin sign-in expired — please sign in again", "error"); }
      else if (/Unknown action|deleteTimeSheetSubmission/i.test(e.message || "")) setStatus("ต้องอัปเดต Apps Script ก่อน / Apps Script needs updating", "error");
      else setStatus(`ลบไม่สำเร็จ / Delete failed: ${e.message}`, "error");
    }
  }
  async function clearShift() {
    const s = adminSession(); if (!s) return;
    if (tokenExpired(s)) { $("clear-auth").hidden = false; $("clear-auth-user").value = s.username || ""; return; }
    const target = `${machineName} · ${dateLabel($("date").value)} · ${shiftLabel($("shift").value)}`;
    if (!confirm(`ล้างยอดและช่วงเวลาทั้งหมดของ ${target} ใช่หรือไม่?`) || prompt(`พิมพ์ ลบ เพื่อยืนยันการล้างรายงานของ ${target}`) !== "ลบ") return;
    try {
      const ans = await call({ action: "deleteTimeSheetReport", payload: { token: s.dieSyncToken, machineId, machineName, date: $("date").value, shift: $("shift").value } }, 60000);
      try { localStorage.removeItem(localKey()); } catch {}
      await loadSent(); const d = ans.deleted?.deleted || {};
      setStatus(`ล้างรายงานแล้ว · ${target} · ยอด ${fmt(num(d.productionLogs))} รายการ · ช่วงเวลา ${fmt(num(d.timeIntervals))} แถว`, "success");
    } catch (e) {
      if (String(e.message).includes("SYNC_LOGIN_REQUIRED")) { $("clear-auth").hidden = false; setStatus("สิทธิ์ผู้ดูแลหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง", "error"); }
      else setStatus(`ล้างรายงานไม่สำเร็จ: ${e.message}`, "error");
    }
  }

  // ---------- data files ----------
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
  async function loadMachineData() {
    try {
      const machines = parseCsv(await (await fetch("./assets/machine-time-sheet-machines.csv", { cache: "no-store" })).text());
      const m = machines.find((x) => x.id === machineId) || machines.find((x) => [x.name, ...String(x.aliases || "").split("|")].some((n) => clean(n) && clean(n).toLowerCase() === machineName.toLowerCase()));
      if (m) {
        const old = machineName.toLowerCase(), now = clean(m.name).toLowerCase();
        machineId = m.id; machineName = m.name;
        // Opened by an older name (SW7 LC 600 → SW7 LC/NLC BOX): drafts, quantity mode and the form saved under
        // the old name move to the new one, so nothing typed is lost.
        if (old && old !== now) try {
          for (let k = localStorage.length - 1; k >= 0; k--) {
            const key = localStorage.key(k); if (!key || !key.startsWith("jrtl-shift-")) continue;
            const to = key.replace(`:${old}:`, `:${now}:`).replace(new RegExp(`:${old.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`), `:${now}`);
            if (to !== key && localStorage.getItem(to) == null) localStorage.setItem(to, localStorage.getItem(key));
          }
        } catch {}
      }
    } catch {}
    setMachineLabels();
    try {
      products = parseCsv(await (await fetch("./assets/machine-time-sheet-products.csv", { cache: "no-store" })).text())
        .filter((p) => p.machineId === machineId || clean(p.machineName).toLowerCase() === machineName.toLowerCase());
      $("product-list").innerHTML = [...new Set(products.map((p) => p.productName))].map((n) => `<option value="${esc(n)}"></option>`).join("");
      $("part-list").innerHTML = products.map((p) => `<option value="${esc(p.partNo)}">${esc(p.productName)}</option>`).join("");
    } catch {}
    void loadPartSpecs().then(() => loadCapNames());
    $("blocks").addEventListener("focusin", (e) => { if (e.target.matches('[data-k="mat"]')) fillMatList(blocks[+e.target.closest("[data-block]").dataset.block].rows[+e.target.closest("[data-row]").dataset.row]); });
    MO.onChange(refreshMos); void MO.load().catch(() => {});
  }
  // Latest speed / cavity per Part No. straight from this machine's Google Sheet tab
  // (the CSV above holds a snapshot; the live values win when Apps Script answers).
  async function loadPartSpecs() {
    try {
      const url = new URL(API);
      Object.entries({ action: "partSpecs", machineId, machineName }).forEach(([k, v]) => url.searchParams.set(k, v));
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 30000);
      let ans; try { ans = await (await fetch(url, { cache: "no-store", signal: ctl.signal })).json(); } finally { clearTimeout(t); }
      if (!ans || ans.ok === false || !Array.isArray(ans.parts)) return;
      for (const sp of ans.parts) {
        const part = clean(sp.partNo); if (!part) continue;
        let p = products.find((x) => x.partNo.toLowerCase() === part.toLowerCase());
        if (!p) { p = { machineId, machineName, productName: clean(sp.productName), partNo: part, step: clean(sp.step) || "-" }; products.push(p); }
        if (!(p.lastDate > (sp.lastDate || ""))) Object.assign(p, { machineSpeed: String(sp.machineSpeed || ""), cavityQty: String(sp.cavityQty || ""), lastDate: sp.lastDate || "", step: clean(sp.step) || p.step || "-", toolingNo: clean(sp.toolingNo) }, sp.productName && !p.productName ? { productName: clean(sp.productName) } : {});
        p.combos = Array.isArray(sp.combos) ? sp.combos : [];
        p.registeredTooling = Array.isArray(sp.registeredTooling) ? sp.registeredTooling.map(clean).filter(Boolean) : [];
      }
      specsLoaded = true;
      refreshLocks(); refreshPartNames(); refreshMolds();
      $("product-list").innerHTML = [...new Set(products.map((p) => p.productName))].map((n) => `<option value="${esc(n)}"></option>`).join("");
      $("part-list").innerHTML = products.map((p) => `<option value="${esc(p.partNo)}">${esc(p.productName)}</option>`).join("");
    } catch {}
  }
  const specText = (p) => p && num(p.machineSpeed) > 0
    ? `ความเร็ว ${p.machineSpeed} ชิ้น/นาที${num(p.cavityQty) > 0 ? ` · คาวิตี้ ${p.cavityQty}` : ""} จากครั้งล่าสุดที่ผลิต${p.lastDate ? ` (${p.lastDate.split("-").reverse().join("/")})` : ""} · แก้ได้ถ้าไม่ตรง / Filled from the last run of this part on this machine · editable`
    : "";
  function setMachineLabels() {
    $("machine").value = machineName; $("machine-name").textContent = machineName || "ไม่พบเครื่องจักร";
    document.title = `${machineName || "ใบลงเวลา"} · ใบลงเวลา 2 ชม. · JRTL-PS`;
    const mon = $("monitor-link");
    if (mon) { const u = new URL("./machine-2h-monitor.html", location.href); if (machineId) u.searchParams.set("id", machineId); if (machineName) u.searchParams.set("name", machineName); mon.href = u.href; }
    for (const [id, page, extra] of [["repair-machine-link", "./repair-entry.html", { type: "machine" }], ["repair-mold-link", "./repair-entry.html", { type: "mold" }], ["archive-link", "./shift-report-archive.html", {}]]) {
      const a = $(id); if (!a) continue;
      const u = new URL(page, location.href); Object.entries(extra).forEach(([k, v]) => u.searchParams.set(k, v));
      if (machineId) u.searchParams.set("id", machineId); if (machineName) u.searchParams.set("name", machineName);
      a.href = u.href;
    }
    if (!machineName) setStatus("กรุณาเปิดจากบัตรเครื่องหรือสแกน QR ประจำเครื่อง", "error");
  }
  // ---------- Step / Tooling No. locked to this machine's history for the chosen Part No. ----------
  const uniq = (list) => { const seen = new Set(); return list.filter((v) => { const k = clean(v).toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; }); };
  function lockedValue(kind) { const sel = $(`${kind}-select`); return clean(sel && !sel.hidden ? sel.value : $(kind).value); }
  function lockOptions() {
    const p = productForPart($("part").value);
    const combos = Array.isArray(p?.combos) ? p.combos : [];
    const steps = uniq(combos.map((c) => clean(c.step) || "-"));
    const step = lockedValue("step");
    const forStep = combos.filter((c) => (clean(c.step) || "-").toLowerCase() === (step || "-").toLowerCase());
    const history = uniq((forStep.some((c) => clean(c.toolingNo)) ? forStep : combos).map((c) => clean(c.toolingNo)));
    const registry = uniq((p?.registeredTooling || []).filter((t) => !history.some((h) => h.toLowerCase() === t.toLowerCase())));
    return { p, combos, steps, history, registry };
  }
  function fillSelect(sel, options, want, placeholder) {
    const keep = options.find((o) => o.value.toLowerCase() === clean(want).toLowerCase());
    sel.innerHTML = (placeholder ? `<option value="">${esc(placeholder)}</option>` : "") + options.map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join("");
    sel.value = keep ? keep.value : (placeholder ? "" : options[0]?.value || "");
  }
  function refreshLocks() {
    const stepSel = $("step-select"), toolSel = $("tooling-select"), hint = $("lock-hint");
    const want = lockWant || { step: lockedValue("step"), tooling: lockedValue("tooling") };
    lockWant = null;
    const { p, steps } = lockOptions();
    const stepLocked = steps.length > 0;
    stepSel.hidden = !stepLocked; $("step").hidden = stepLocked;
    if (stepLocked) {
      const latest = clean(p.combos[0]?.step) || "-";
      fillSelect(stepSel, steps.map((v) => ({ value: v, label: v })), steps.some((v) => v.toLowerCase() === clean(want.step).toLowerCase()) ? want.step : latest, "");
    } else $("step").value = clean(want.step) || clean(p?.step) || "-";
    const { history, registry } = lockOptions();
    const toolLocked = history.length + registry.length > 0;
    toolSel.hidden = !toolLocked; $("tooling").hidden = toolLocked;
    if (toolLocked) {
      const opts = [...history.map((v) => ({ value: v, label: v })), ...registry.map((v) => ({ value: v, label: `${v} · ทะเบียนแม่พิมพ์ / registry` }))];
      fillSelect(toolSel, opts, want.tooling || (history.length === 1 && !registry.length ? history[0] : ""), "— เลือกแม่พิมพ์ / Choose tooling —");
    } else $("tooling").value = clean(want.tooling);
    if (!clean($("part").value) || !specsLoaded) { hint.hidden = true; return; }
    hint.hidden = false;
    hint.classList.toggle("warn", !stepLocked);
    hint.textContent = stepLocked
      ? `🔒 Step${toolLocked ? " และแม่พิมพ์" : ""} เลือกได้เฉพาะที่เคยผลิต Part นี้บนเครื่องนี้ / Step${toolLocked ? " and tooling" : ""} limited to this part's history on this machine${toolLocked ? "" : " · ยังไม่มีประวัติแม่พิมพ์ กรอกเองได้ / no tooling history yet, type it"}`
      : "ยังไม่มีประวัติ Part นี้บนเครื่องนี้ กรอก Step และแม่พิมพ์เองได้ / No history for this part on this machine yet, type Step and tooling";
  }
  function applyCombo() {
    const p = productForPart($("part").value); if (!Array.isArray(p?.combos) || !p.combos.length) return;
    const step = (lockedValue("step") || "-").toLowerCase(), tool = lockedValue("tooling").toLowerCase();
    const c = p.combos.find((x) => (clean(x.step) || "-").toLowerCase() === step && clean(x.toolingNo).toLowerCase() === tool)
      || (tool ? null : p.combos.find((x) => (clean(x.step) || "-").toLowerCase() === step));
    if (!c) return;
    if (num(c.cavityQty) > 0) $("cavity").value = c.cavityQty;
    // Through "change" so blocks not filled in yet follow the new speed.
    if (num(c.machineSpeed) > 0 && $("speed").value !== String(c.machineSpeed)) { $("speed").value = c.machineSpeed; $("speed").dispatchEvent(new Event("change")); }
    const note = specText({ machineSpeed: c.machineSpeed, cavityQty: c.cavityQty, lastDate: c.lastDate });
    if (note) { $("product-hint").textContent = note; for (const id of ["speed", "cavity"]) { $(id).classList.remove("auto-filled"); void $(id).offsetWidth; $(id).classList.add("auto-filled"); } }
  }
  function lockError() {
    const toolSel = $("tooling-select");
    if (!toolSel.hidden && !toolSel.value) return "กรุณาเลือกหมายเลขแม่พิมพ์จากรายการ / Choose the tooling number from the list";
    return "";
  }
  function matchProduct(changed) {
    const prod = clean($("product").value).toLowerCase(), part = clean($("part").value).toLowerCase();
    const m = changed === "part" ? products.find((p) => p.partNo.toLowerCase() === part) : products.find((p) => p.productName.toLowerCase() === prod && (!part || p.partNo.toLowerCase() === part)) || products.find((p) => p.productName.toLowerCase() === prod);
    if (!m) { refreshLocks(); return; }
    $("product").value = m.productName; $("part").value = m.partNo;
    lockWant = { step: m.step || "-", tooling: clean(m.toolingNo) };
    refreshLocks();
    // Fill the speed and cavity this machine last used for the part; the operator can still change them.
    if (num(m.machineSpeed) > 0) $("speed").value = m.machineSpeed;
    if (num(m.cavityQty) > 0) $("cavity").value = m.cavityQty;
    const note = specText(m);
    if (note) { $("product-hint").textContent = note; for (const id of ["speed", "cavity"]) { $(id).classList.remove("auto-filled"); void $(id).offsetWidth; $(id).classList.add("auto-filled"); } }
  }

  // ---------- events ----------
  // Update a block in place while typing: re-rendering here would replace the button the user is
  // about to click (blur fires "change" between mousedown and click) and swallow that click.
  function refreshBlockMeta(i) {
    const blk = blocks[i], el = $(`block-${i}`); if (!el) return;
    const ev = evaluateBlock(blk, i), done = sentRowsOf(i);
    const doneMin = sentMin(i);
    const doneGood = done.reduce((a, r) => a + num(r.goodQty), 0), doneNg = done.reduce((a, r) => a + num(r.ngQty), 0);
    const qmap = computeQty(), draftGood = blk.rows.reduce((a, r) => a + qtyOf(r, "good", qmap), 0);
    const stats = el.querySelector(".block-stats");
    if (stats) stats.innerHTML = `${doneMin ? `<span>ส่งแล้ว <b>${fmt(doneGood)}</b> ชิ้น${doneNg ? ` · NG ${fmt(doneNg)}` : ""}</span>` : ""}<span>ร่าง <b>${fmt(draftGood)}</b> ชิ้น · ${dur(ev.minutes)}</span>`;
    const cover = el.querySelector(".cover"); if (cover) cover.textContent = `${coverMin(blk, i)} / ${blk.len} นาที / min`;
    // Later blocks depend on this one's totals: refresh every block's calculation line.
    const qm = computeQty();
    blocks.forEach((b, bi) => { const be = $(`block-${bi}`); if (!be) return; be.querySelectorAll("[data-row]").forEach((rowEl) => { const r = b.rows[+rowEl.dataset.row]; const c = rowEl.querySelector("[data-calc]"); if (r && c) c.innerHTML = calcText(r, qm); }); });
    let err = el.querySelector(".block-err");
    if (ev.errors.length) { if (!err) { err = document.createElement("p"); err.className = "block-err"; el.querySelector(".rows")?.after(err); } err.textContent = ev.errors[0]; }
    else err?.remove();
    if (!el.classList.contains("state-edit")) { el.className = "block state-draft"; const badge = el.querySelector(".badge"); if (badge) badge.textContent = "ร่าง ยังไม่ส่ง"; }
  }
  function onBlockInput(e) {
    const tp = e.target.closest("[data-tp]");
    if (tp) { const [hh, mm] = [...tp.querySelectorAll("select")].map((x) => x.value); tp.querySelector("[data-k]").value = hh && mm ? `${hh}:${mm}` : ""; }
    const el = tp ? tp.querySelector("[data-k]") : e.target.closest("[data-k]"); if (!el) return;
    const blkEl = el.closest("[data-block]"), rowEl = el.closest("[data-row]");
    const i = +blkEl.dataset.block, blk = blocks[i], row = blk.rows[+rowEl.dataset.row];
    if (el.dataset.k === "tooling" && el.value === OTHER_MOLD) {
      Object.assign(row, { tooling: "", moldTyped: true }); blk.touched = true; scheduleSave();
      paintMold(rowEl, row); rowEl.querySelector('[data-k="tooling"]').focus(); refreshBlockMeta(i); return;
    }
    row[el.dataset.k] = el.value; blk.touched = true; scheduleSave();
    if (el.dataset.k === "tooling" && e.type === "change") {
      if (!clean(el.value)) delete row.moldTyped; // an emptied field shows the list again
      // The speed and cavity this mold last ran with, unless output is already entered.
      const c = (historyPart(row.partNo)?.combos || []).find((x) => pKey(x.toolingNo) === pKey(el.value) && pKey(el.value) && sameStep(x.step, stepOf(row)));
      if (c && !row.orig && !row.good) for (const [k, v] of [["speed", num(c.machineSpeed)], ["cavity", num(c.cavityQty)]]) {
        const q = rowEl.querySelector(`[data-k="${k}"]`); if (!(v > 0) || !q || num(row[k]) === v) continue;
        row[k] = q.value = String(v); q.classList.remove("auto-filled"); void q.offsetWidth; q.classList.add("auto-filled");
      }
      if (!row.moldTyped) paintMold(rowEl, row);
      refreshMolds();
    }
    if (el.dataset.k === "mat" && e.type === "change") {
      for (const x of blk.editing ? blk.rows.filter((x) => jobKey(x.partNo) === jobKey(row.partNo)) : [row]) x.mat = MO.cleanMo(el.value);
      el.value = row.mat; el.nextElementSibling.innerHTML = matNote(row.mat, row);
      fillPart(rowEl, row, MO.forCode(row.mat)[0]); refreshMos();
    }
    // A changed quantity (or cavity, which changes the good pieces) is the employee's own figure from now on.
    if (row.orig && ["good", "ng", "test", "cavity"].includes(el.dataset.k)) { row.typed = row.typed || {}; row.typed[el.dataset.k === "cavity" ? "good" : el.dataset.k] = true; }
    if (el.dataset.k === "partNo") { const t = rowEl.querySelector(".part-name"); if (t) t.innerHTML = partNameHtml(el.value); }
    if (el.dataset.k === "partNo" && e.type === "change") {
      const sp = productForPart(el.value);
      row.step = clean(sp?.step) || "-";
      const stepInput = rowEl.querySelector('[data-k="step"]'); if (stepInput) stepInput.value = row.step;
      if (sp) { row.cavity = String(num(sp.cavityQty) || 1); const c = rowEl.querySelector('[data-k="cavity"]'); if (c) { c.value = row.cavity; c.classList.remove("auto-filled"); void c.offsetWidth; c.classList.add("auto-filled"); } }
      if (sp && num(sp.machineSpeed) > 0) { row.speed = sp.machineSpeed; const q = rowEl.querySelector('[data-k="speed"]'); if (q) { q.value = sp.machineSpeed; q.title = specText(sp); q.classList.remove("auto-filled"); void q.offsetWidth; q.classList.add("auto-filled"); } }
    }
    if (["partNo", "step"].includes(el.dataset.k) && e.type === "change") { delete row.tooling; delete row.moldTyped; delete row.mo; delete row.mat; paintMold(rowEl, row); refreshMos(); }
    if (el.dataset.k === "code") paintMold(rowEl, row);
    if (el.dataset.k === "code") {
      const isA = el.value === "A";
      el.className = `code-${el.value}`; rowEl.classList.toggle("is-stop", !isA);
      for (const k of ["good", "ng"]) { const q = rowEl.querySelector(`[data-k="${k}"]`); if (!isA) { row[k] = ""; q.value = ""; } q.disabled = !isA || !!blk.sending; q.placeholder = isA ? "0" : "–"; }
      const d = rowEl.querySelector('[data-k="detail"]'); d.previousElementSibling.textContent = isA ? "หมายเหตุ" : "สาเหตุ / รายละเอียด"; d.placeholder = isA ? "ถ้ามี" : "เช่น ซ่อมเซนเซอร์";
      paintPhotos();
    }
    refreshBlockMeta(i);
    if (e.type === "change") renderSummary();
  }
  function onBlockClick(e) {
    const btn = e.target.closest("[data-act]"); if (!btn) return;
    const i = +btn.closest("[data-block]").dataset.block, blk = blocks[i];
    const act = btn.dataset.act;
    if (act === "add-ot" || act === "remove-ot") {
      try { if (act === "add-ot") localStorage.setItem(otKey(), "1"); else localStorage.removeItem(otKey()); } catch {}
      renderAll(); if (act === "add-ot") $(`block-${i}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); return;
    }
    if (act === "mo") { void chooseMo(blk, blk.rows[+btn.closest("[data-row]").dataset.row]); return; }
    if (act === "send") { void sendBlock(i); return; }
    if (act === "edit") { beginEdit(i, btn.dataset.id); return; }
    if (act === "delete-sent") { void deleteSent(i, btn.dataset.id); return; }
    if (act === "open") { blk.open = true; const used = sentRowsOf(i).reduce((a, r) => Math.max(a, toShiftEnd(r.endTime) || 0), blk.from); blk.rows = [newRow(blk, Math.min(used, blk.to - 5), blk.to)]; }
    if (act === "split") {
      const last = blk.rows[blk.rows.length - 1];
      const lastStart = toShift(last.start) ?? blk.from, lastEnd = toShiftEnd(last.end) ?? blk.to;
      let cut = lastEnd;
      if (lastEnd >= blk.to) { cut = Math.max(lastStart + 5, Math.round((lastStart + (lastEnd - lastStart) / 2) / 5) * 5); last.end = clockOf(cut); }
      if (cut >= blk.to) { setStatus(`ช่วง ${blk.label} เต็มแล้ว แก้เวลาสิ้นสุดของรายการก่อนหน้าก่อน / The slot is full — shorten the previous row first`, "error"); return; }
      const r = newRow(blk, cut, blk.to); r.code = "B"; r.partNo = last.partNo; r.step = stepOf(last); r.tooling = last.tooling; r.mo = last.mo; r.mat = last.mat; r.speed = last.speed; blk.rows.push(r);
    }
    if (act === "parallel") {
      // Same minutes as the last production row (else the whole slot), for another Part No.
      const a = [...blk.rows].reverse().find((x) => x.code === "A") || blk.rows[blk.rows.length - 1];
      const from = toShift(a?.start) ?? blk.from, to = toShiftEnd(a?.end) ?? blk.to;
      const r = newRow(blk, from, to); Object.assign(r, { code: "A", partNo: "", step: "-", tooling: undefined, mo: undefined, mat: undefined, speed: "", cavity: "", good: "", ng: "", test: "", detail: "" }); blk.rows.push(r);
      blk.touched = true; saveDraft(); renderBlocks(); renderSummary();
      document.querySelector(`#block-${i} [data-row="${blk.rows.length - 1}"] [data-k="partNo"]`)?.focus();
      return;
    }
    if (act === "remove") { const n = +btn.closest("[data-row]").dataset.row; blk.rows.splice(n, 1); if (!blk.rows.length) blk.rows = [newRow(blk)]; }
    if (act === "reset") { if (!confirm(`ล้างร่างของช่วง ${blk.label}?`)) return; Object.assign(blk, { rows: [newRow(blk)], touched: false, pending: [], open: false }); }
    if (act === "cancel") Object.assign(blk, { rows: [newRow(blk)], touched: false, pending: [], editing: null, open: false });
    blk.touched = act === "split" || act === "remove" ? true : blk.touched;
    saveDraft(); renderBlocks(); renderSummary();
  }
  function renderQtyMode() {
    let box = $("qty-mode");
    if (!box) { box = document.createElement("div"); box.id = "qty-mode"; box.className = "qty-mode"; $("blocks").before(box); }
    box.innerHTML = `<span class="qty-mode-label">วิธีกรอกยอด / How to enter quantities</span><b class="qty-rule">ยอดสะสมล่าสุดของงาน / Latest job total</b>
      <p class="hint">กรอกตัวเลขสะสมล่าสุดจากเครื่องนับ ระบบหักยอดที่ส่งไปแล้วของงานเดียวกัน (Part No. เดียวกัน) ให้เอง · ถ้าเปลี่ยนเป็นงานอื่น งานใหม่เริ่มนับจาก 0 · กลับมาทำงานเดิมหลังทำงานอื่น = เริ่มนับใหม่ / Enter the latest counter total: the system subtracts what was already sent for the same job (same Part No.) · a different job starts from 0 · coming back to a job after another one starts the count again</p>`;
  }
  function onShiftChange() { saveDraft(); loadDraft(); renderAll(); void loadSent(); renderShiftBar(); }

  // ---------- previous / current shift ----------
  // Reports are often finished after the shift has ended. Within LATE_HOURS of the end, a shift that is not
  // fully sent opens first, and the bar keeps one tap between the previous and the current shift.
  const LATE_HOURS = 6;
  const shiftNow = () => {
    const now = bkk(), hour = +now.time.slice(0, 2);
    const shift = hour >= 20 || hour < 8 ? "night" : "day";
    return { date: shift === "night" && hour < 8 ? bkk(new Date(Date.now() - 864e5)).date : now.date, shift, minute: hour * 60 + +now.time.slice(3, 5) };
  };
  const dayBefore = (date) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
  const shiftBefore = (c) => c.shift === "night" ? { date: c.date, shift: "day" } : { date: dayBefore(c.date), shift: "night" };
  const minutesSinceShiftStart = (c) => (c.minute - (c.shift === "night" ? 1200 : 480) + 1440) % 1440;
  const sameShift = (a, b) => a.date === b.date && a.shift === b.shift;
  const shiftText = (c) => `${dateLabel(c.date)} · ${c.shift === "night" ? "กะกลางคืน / Night" : "กะกลางวัน / Day"}`;
  const goShift = (c) => { saveDraft(); $("date").value = c.date; $("shift").value = c.shift; loadDraft(); renderAll(); void loadSent(); renderShiftBar(); };
  let prevMissing = null;
  function renderShiftBar() {
    let bar = $("shift-bar");
    if (!bar) {
      bar = document.createElement("section"); bar.id = "shift-bar"; bar.className = "panel shift-bar";
      document.querySelector(".setup")?.before(bar);
      bar.addEventListener("click", (e) => { const b = e.target.closest("[data-go]"); if (b) goShift(b.dataset.go === "prev" ? shiftBefore(shiftNow()) : shiftNow()); });
    }
    const cur = shiftNow(), prev = shiftBefore(cur), viewing = { date: $("date").value, shift: $("shift").value };
    const onPrev = sameShift(viewing, prev), onCur = sameShift(viewing, cur);
    const note = onPrev
      ? `กำลังแสดงกะที่แล้ว / Showing the previous shift ${shiftText(prev)}${prevMissing ? ` · ส่งแล้ว / Sent ${NB - 1 - prevMissing}/${NB - 1} ช่วง / blocks` : ""} · ส่งเพิ่มหรือแก้ไขได้ตามปกติ / you can still send and edit`
      : onCur ? `กะปัจจุบัน / Current shift ${shiftText(cur)}${prevMissing ? ` · ⚠ กะที่แล้วยังส่งไม่ครบ / Previous shift not complete ${NB - 1 - prevMissing}/${NB - 1} ช่วง / blocks` : ""}`
      : `กำลังแสดงกะย้อนหลัง / Showing an earlier shift ${shiftText(viewing)} · แก้ไขได้ / editable`;
    bar.className = `panel shift-bar${onPrev || (!onCur) ? " shift-bar-past" : ""}${onCur && prevMissing ? " shift-bar-warn" : ""}`;
    bar.innerHTML = `<p>${esc(note)}</p><div class="shift-bar-btns"><button type="button" class="button small${onPrev ? " primary" : ""}" data-go="prev">◀ กะที่แล้ว / Previous shift<small>${esc(shiftText(prev))}</small></button><button type="button" class="button small${onCur ? " primary" : ""}" data-go="cur">กะปัจจุบัน / Current shift<small>${esc(shiftText(cur))}</small></button></div>`;
  }
  // How many of a shift's five slots have nothing sent yet (server first, then this device's own record).
  async function missingBlocks(c) {
    const covered = new Set();
    const add = (r) => SLOTS.place(r, c.shift).forEach((p) => covered.add(p.i));
    try { ((await get("shiftBlocks", c)).rows || []).forEach(add); }
    catch { try { JSON.parse(localStorage.getItem(`jrtl-shift-blocks-sent-v1:${machineName.toLowerCase()}:${c.date}:${c.shift}`) || "[]").forEach(add); } catch {} }
    // Overtime (the last slot) is optional and is not counted as missing.
    return (NB - 1) - [...covered].filter((i) => i < NB - 1).length;
  }
  async function checkPreviousShift(autoOpen) {
    const cur = shiftNow(), prev = shiftBefore(cur);
    prevMissing = await missingBlocks(prev);
    const hasDraft = (() => { try { const d = JSON.parse(localStorage.getItem(`jrtl-shift-blocks-v1:${machineName.toLowerCase()}:${prev.date}:${prev.shift}`) || "null"); return Array.isArray(d) && d.some((b) => b && (b.touched || (b.pending || []).length || (b.rows || []).some((r) => r.good !== "" || r.ng !== "" || r.detail))); } catch { return false; } })();
    // Open the previous shift when it was worked on (something sent or a draft) but is not complete.
    if (autoOpen && prevMissing > 0 && (prevMissing < NB - 1 || hasDraft) && minutesSinceShiftStart(cur) < LATE_HOURS * 60 && sameShift({ date: $("date").value, shift: $("shift").value }, cur)) {
      goShift(prev);
      setStatus(`กะที่แล้วยังส่งไม่ครบ — เปิดกะ ${shiftText(prev)} ให้ส่งต่อได้เลย / The previous shift is not complete — opened it so you can finish`, "success");
    } else renderShiftBar();
  }

  function init() {
    const now = bkk(), hour = +now.time.slice(0, 2);
    $("shift").value = hour >= 20 || hour < 8 ? "night" : "day";
    $("date").value = $("shift").value === "night" && hour < 8 ? bkk(new Date(Date.now() - 864e5)).date : now.date;
    // Opened from the report archive: ?date=YYYY-MM-DD&shift=day|night[&report=1]
    if (/^\d{4}-\d{2}-\d{2}$/.test(params.get("date") || "")) $("date").value = params.get("date");
    if (params.get("shift") === "day" || params.get("shift") === "night") $("shift").value = params.get("shift");
    // The reporter is entered by employee ID; the report saves "ชื่อ (รหัส)". Older saved forms with a typed
    // name only (no ID) ask for the ID again.
    const STAFF = window.JRTL_STAFF;
    try { const f = JSON.parse(localStorage.getItem(`jrtl-shift-blocks-form-v1:${machineName.toLowerCase()}`) || "null"); if (f && f.employee) $("emp-id").value = STAFF.idFromLabel(f.employee); } catch {}
    const qr = sessionStorage.getItem(`jrtl-time-sheet-employee:${machineName.toLowerCase()}`);
    if (qr) { try { const q = JSON.parse(qr); if (q && q.id) $("emp-id").value = clean(q.id); } catch {} sessionStorage.removeItem(`jrtl-time-sheet-employee:${machineName.toLowerCase()}`); }
    else if (/^[A-Za-z0-9_-]{2,20}$/.test(params.get("employee") || "")) $("emp-id").value = params.get("employee");
    // Signed in to the app with an employee ID (staff-login.js): that person is the reporter, not the last one who used this device.
    else { try { const u = JSON.parse(localStorage.getItem("oee-production-session-v1") || "null"); if (u?.employee && u.username) $("emp-id").value = clean(u.username); } catch {} }
    let staffTried = false;
    const resolveEmployee = () => {
      const id = clean($("emp-id").value), p = id ? STAFF.find(id) : null, card = $("who-card");
      // The people list could not be loaded at all: the ID alone still identifies the reporter.
      $("employee").value = p ? STAFF.label(p) : id && staffTried && !STAFF.ready() ? `พนักงาน (${id})` : "";
      card.hidden = !id;
      if (!id) return;
      if (p) {
        const ph = STAFF.photo(p);
        card.className = "who-card";
        card.innerHTML = `<span class="who-av">${ph ? `<img src="${esc(ph)}" alt="" referrerpolicy="no-referrer">` : esc([...clean(p.name).replace(/^(นาย|นางสาว|นาง)\s*/, "")].slice(0, 2).join(""))}</span><span><b>${esc(p.name)}</b><small>${esc(p.id)}${p.section ? ` · ${esc(p.section)}` : ""}</small></span>`;
      } else {
        card.className = "who-card bad";
        card.textContent = STAFF.ready() ? "ไม่พบรหัสพนักงานนี้ / Employee ID not found" : staffTried ? "โหลดรายชื่อไม่ได้ ใช้รหัสนี้บันทึก / Names could not load; this ID is used" : "กำลังโหลดรายชื่อ… / Loading names…";
      }
    };
    resolveEmployee();
    STAFF.load().then(() => { staffTried = true; resolveEmployee(); renderSummary(); });
    $("emp-id").addEventListener("input", () => { resolveEmployee(); scheduleSave(); renderSummary(); });
    renderQtyMode();
    $("code-legend").innerHTML = CODES.map(([c, th]) => `<span><span class="code-chip code-${c}">${c}</span>${th}</span>`).join("");
    setMachineLabels(); loadDraft(); renderAll();
    $("blocks").addEventListener("input", onBlockInput); $("blocks").addEventListener("change", onBlockInput); $("blocks").addEventListener("click", onBlockClick);
    $("blocks").addEventListener("change", onPhotoInput); $("blocks").addEventListener("click", onPhotoClick); PHOTOS.onChange(paintPhotos); void PHOTOS.ready.then(paintPhotos);
    $("progress").addEventListener("click", (e) => { const t = e.target.closest("[data-goto]"); if (t) $(`block-${t.dataset.goto}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); });
    $("send-all").addEventListener("click", sendAll); $("report").addEventListener("click", printReport);
    $("date").addEventListener("change", onShiftChange); $("shift").addEventListener("change", onShiftChange);
    $("product").addEventListener("change", () => { matchProduct("product"); scheduleSave(); renderBlocks(); });
    $("part").addEventListener("change", () => { matchProduct("part"); scheduleSave(); renderBlocks(); });
    for (const id of ["employee", "step", "tooling", "speed", "cavity", "material"]) $(id).addEventListener("change", () => { scheduleSave(); renderSummary(); });
    $("step-select").addEventListener("change", () => { refreshLocks(); applyCombo(); scheduleSave(); renderSummary(); });
    $("tooling-select").addEventListener("change", () => { applyCombo(); scheduleSave(); renderSummary(); });
    // New, untouched blocks follow the shift's main job.
    for (const id of ["part", "speed"]) $(id).addEventListener("change", () => { blocks.forEach((b) => { if (!isDirty(b)) b.rows = [newRow(b)]; }); saveDraft(); renderBlocks(); });
    $("clear-shift").addEventListener("click", clearShift); $("clear-auth-submit").addEventListener("click", reauth);
    window.addEventListener("beforeunload", saveDraft);
    // Back: the page the operator came from; opened in its own tab or from a scanned link, the main page.
    $("back-link").addEventListener("click", (e) => {
      saveDraft();
      let from = ""; try { from = new URL(document.referrer).origin; } catch {}
      if (from !== location.origin || history.length < 2 || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      const stay = setTimeout(() => { location.href = $("back-link").href; }, 800);
      window.addEventListener("pagehide", () => clearTimeout(stay), { once: true });
      history.back();
    });
    const askedShift = /^\d{4}-\d{2}-\d{2}$/.test(params.get("date") || "") || params.get("shift") === "day" || params.get("shift") === "night";
    renderShiftBar();
    void loadMachineData().then(() => { loadDraft(); renderAll(); return Promise.all([loadSent(), checkPreviousShift(!askedShift).catch(() => renderShiftBar())]); }).then(() => { if (params.get("report") === "1") void printReport(); });
  }
  init();
})();


