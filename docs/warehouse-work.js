// Warehouse work (warehouse-work.html): record packing, loading and other warehouse work, control the jobs, and
// see the statistics. Data and rules: google-sheet/WarehouseWork.gs. Every write answers with the fresh data.
(() => {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const USER = "jrtl-warehouse-user-v1", MAIN = "oee-production-session-v1", TAB = "jrtl-warehouse-tab", CREW = "jrtl-warehouse-crew";
  const $ = (id) => document.getElementById(id), dlg = $("w-dlg");
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const raw = (v) => `<span data-no-lang>${esc(v)}</span>`;
  const fmt = (n, d = 0) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: d });
  const key = (v) => String(v ?? "").toUpperCase().replace(/[^0-9A-Z\u0E00-\u0E7F\u4E00-\u9FFF]/g, "");
  const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  // Times are Bangkok wall-clock text ("2026-12-28T09:30:00"), as the sheet keeps them.
  const bkk = (ms = Date.now()) => new Date(ms + 7 * 36e5).toISOString().slice(0, 19);
  const ms = (t) => Date.parse(`${String(t).length === 16 ? `${t}:00` : t}Z`) - 7 * 36e5;
  const workDay = () => bkk(Date.now() - 8 * 36e5).slice(0, 10); // from 08:00
  const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  const dm = (t) => `${t.slice(8, 10)}/${t.slice(5, 7)}`, when = (t) => t ? `${dm(t)} ${t.slice(11, 16)}` : "";
  const hm = (min) => `${Math.floor(min / 60)}:${String(Math.floor(min % 60)).padStart(2, "0")}`;
  const nameOf = (label) => String(label).replace(/\s*\([^()]*\)\s*$/, ""), idOf = (label) => (/\(([^()]+)\)\s*$/.exec(label)?.[1] || label).trim().toLowerCase();
  const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

  const TYPES = { pack: "แพ็คงาน / Packing", label: "ติดป้าย / Labelling", pick: "เบิก-จัดของ / Picking", ship: "โหลดส่งขาย / Loading for sale", receive: "รับของเข้า / Receiving", store: "จัดเก็บ-ย้าย / Storing, moving", count: "นับสต็อก / Stock count", other: "อื่น ๆ / Other" };
  const STATES = { wait: ["รอทำ / Waiting", "idle"], work: ["กำลังทำ / Working", ""], part: ["ทำแล้วบางส่วน / Partly done", "warn"], check: ["รอตรวจนับ / To be checked", "warn"], end: ["เสร็จ / Finished", "good"], off: ["ยกเลิก / Cancelled", "idle"] };
  const stateOf = (j) => j.status === "cancelled" ? "off" : j.status === "checked" || (j.status === "done" && !j.needCheck) ? "end" : j.status === "done" ? "check" : j.running ? "work" : j.rounds ? "part" : "wait";
  const active = (j) => ["wait", "work", "part"].includes(stateOf(j)), late = (j) => active(j) && j.dueAt && j.dueAt < bkk();
  const byNeed = (a, b) => (b.priority === "urgent") - (a.priority === "urgent") || (a.dueAt || "9").localeCompare(b.dueAt || "9") || a.id.localeCompare(b.id);
  const options = (first) => `${first ? `<option value="">${first}</option>` : ""}${Object.entries(TYPES).map(([k, t]) => `<option value="${k}">${t}</option>`).join("")}`;

  let me = "", tab = "work", data = null, stats = null, chip = "active", busy = false, asked = 0, askedStats = 0;
  const say = (text, kind = "") => { $("w-msg").textContent = text; $("w-msg").className = `rp-status-msg ${kind}`; };
  const range = () => ({ from: addDays(workDay(), -1), to: workDay() });

  // ---------- server ----------
  async function call(init, params = {}) {
    const url = new URL(API); for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 60000);
    try {
      const ans = await (await fetch(url, { cache: "no-store", signal: ctl.signal, ...init })).json();
      if (ans.ok === false) throw Object.assign(new Error(ans.error), { said: true });
      if (!Array.isArray(ans.jobs)) throw new Error("answer");
      return ans;
    } finally { clearTimeout(t); }
  }
  const NET = "ติดต่อระบบไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง / Could not reach the system, check the internet and try again";
  const reason = (e) => !e.said ? NET : /unknown action/i.test(e.message) ? "ระบบเก็บข้อมูลยังไม่ได้อัปเดต / The data system has not been updated yet" : e.message;
  async function load(quiet) {
    const n = ++asked; if (!quiet) say("กำลังโหลดข้อมูล… / Loading…");
    try { const d = await call({}, { action: "warehouseWork", ...range() }); if (n !== asked) return; data = d; if (!quiet) say(""); render(); }
    catch (e) { if (n === asked && (!quiet || !data)) say(reason(e), "error"); }
  }
  async function send(action, payload) {
    const d = await call({ method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ action, payload: { ...payload, by: me, ...range() } }) });
    asked++; data = d; stats = null; render(); if (tab === "stats") void loadStats();
  }

  // ---------- cards ----------
  const jobOf = (id) => data.jobs.find((j) => j.id === id);
  const people = (list) => list.map((p) => raw(nameOf(p))).join(", ");
  const btn = (act, id, label, cls = "") => `<button type="button" class="rp-btn ${cls}" data-do="${act}" data-id="${esc(id)}">${label}</button>`;
  function jobHead(j) {
    const [t, c] = STATES[stateOf(j)];
    return `<header><span class="rp-chip">${TYPES[j.type] || esc(j.type)}</span><span class="rp-chip ${c}">${t}</span>${j.priority === "urgent" && active(j) ? '<span class="rp-chip bad">ด่วน / Urgent</span>' : ""}${late(j) ? '<span class="rp-chip bad">เกินกำหนด / Late</span>' : ""}<span class="ww-id" data-no-lang>${esc(j.id)}</span></header>
      <h3 data-no-lang>${esc(j.partNo || j.docNo || j.partName || j.note)}</h3>${j.partNo && j.partName ? `<p>${raw(j.partName)}</p>` : ""}`;
  }
  const facts = (j) => { const l = [j.customer && `ลูกค้า / Customer ${raw(j.customer)}`, j.docNo && j.partNo && `เอกสาร / Doc. ${raw(j.docNo)}`, j.moNo && `MO ${raw(j.moNo)}`, j.lot && `Lot ${raw(j.lot)}`].filter(Boolean); return l.length ? `<p><small>${l.join(" · ")}</small></p>` : ""; };
  const progress = (j) => `<p>ทำแล้ว / Done <b>${fmt(j.good)}</b>${j.qtyPlan ? ` / ${fmt(j.qtyPlan)}` : ""} ชิ้น / pcs${j.ng ? ` · เสีย / NG <b>${fmt(j.ng)}</b>` : ""}</p>${j.qtyPlan ? `<div class="ww-bar"><i style="width:${Math.min(100, j.good / j.qtyPlan * 100)}%"></i></div>` : ""}`;
  function jobCard(j, control) {
    const s = stateOf(j), a = [];
    if (active(j)) a.push(btn("start", j.id, s === "work" ? "เพิ่มคนเข้างาน / Join" : "▶ เริ่ม / Start", "rp-btn-primary"));
    if (s === "check") a.push(btn("check", j.id, "ตรวจนับ / Check", "rp-btn-primary"));
    if (control && active(j)) a.push(btn("edit", j.id, "แก้ไข / Edit"));
    if (control && s === "part") a.push(btn("close", j.id, "ปิดงาน / Close"));
    if (control && s === "wait") a.push(btn("cancel", j.id, "ยกเลิก / Cancel"));
    return `<article class="ww-card${late(j) ? " late" : ""}">${jobHead(j)}${facts(j)}${progress(j)}
      ${j.dueAt ? `<p>กำหนดเสร็จ / Due <b>${when(j.dueAt)}</b></p>` : ""}${j.assignees.length ? `<p>มอบหมาย / Assigned: ${people(j.assignees)}</p>` : ""}
      ${j.note && (j.partNo || j.docNo || j.partName) ? `<p><small>${raw(j.note)}</small></p>` : ""}
      ${active(j) && j.checkNote ? `<p class="ww-warn">ส่งกลับแก้ไข / Sent back: ${raw(j.checkNote)}</p>` : ""}
      ${j.finishNote && !active(j) ? `<p><small>เหตุผล / Reason: ${raw(j.finishNote)}</small></p>` : ""}
      ${j.checkedBy ? `<p><small>ตรวจโดย / Checked by ${raw(nameOf(j.checkedBy))} ${when(j.checkedAt)}</small></p>` : ""}
      ${a.length ? `<div class="ww-act">${a.join("")}</div>` : ""}</article>`;
  }
  const minutes = (l) => Math.max(0, (Date.now() - ms(l.startAt)) / 60000);
  const none = (t) => `<p class="rp-hint">${t}</p>`;
  function renderWork() {
    const mine = idOf(me), has = (list) => list.some((p) => idOf(p) === mine);
    const run = data.logs.filter((l) => l.status === "running").sort((a, b) => has(b.people) - has(a.people) || a.startAt.localeCompare(b.startAt));
    $("w-running").innerHTML = run.map((l) => { const j = jobOf(l.jobId), m = minutes(l); return j ? `<article class="ww-card">${jobHead(j)}<p class="ww-clock${m > 720 ? " long" : ""}" data-clock="${esc(l.startAt)}">${hm(m)}</p><p><small>เริ่ม / Started ${when(l.startAt)}</small></p><p>${people(l.people)}</p>${progress(j)}<div class="ww-act">${btn("finish", l.id, "■ จบงาน ใส่ยอด / Finish", "rp-btn-primary")}${btn("void", l.id, "กดผิด / Void")}</div></article>` : ""; }).join("") || none("ยังไม่มีคนเริ่มงาน / Nobody is working yet");
    const wait = data.jobs.filter((j) => active(j) && !j.running).sort((a, b) => has(b.assignees) - has(a.assignees) || byNeed(a, b));
    $("w-waiting").innerHTML = wait.map((j) => jobCard(j)).join("") || none("ไม่มีงานรอทำ / No waiting jobs");
    const from = range().from, recent = data.logs.filter((l) => l.status === "done" && l.workDate >= from).sort((a, b) => b.endAt.localeCompare(a.endAt));
    $("w-recent").innerHTML = recent.length ? `<div class="ww-scroll"><table class="ww-t"><thead><tr><th>เวลา / Time</th><th>งาน / Work</th><th>คน / People</th><th class="n">นาที / min</th><th class="n">ดี / Good</th><th class="n">เสีย / NG</th><th class="n">กล่อง / Boxes</th><th></th></tr></thead><tbody>${recent.map((l) => { const j = jobOf(l.jobId) || {}; return `<tr><td>${dm(l.startAt)}<small>${l.startAt.slice(11, 16)}–${l.endAt.slice(11, 16)}</small></td><td>${raw(j.partNo || j.docNo || j.partName || j.note)}<small>${TYPES[l.type] || ""}${l.note ? ` · ${raw(l.note)}` : ""}</small></td><td>${people(l.people)}</td><td class="n">${fmt(l.minutes)}</td><td class="n"><b>${fmt(l.goodQty)}</b></td><td class="n">${fmt(l.ngQty)}</td><td class="n">${fmt(l.boxes)}</td><td>${j.status === "checked" ? "" : `<button type="button" class="ww-link" data-do="void" data-id="${esc(l.id)}">ยกเลิก / Void</button>`}</td></tr>`; }).join("")}</tbody></table></div>` : none("ยังไม่มีบันทึก / No records yet");
  }

  // ---------- job control ----------
  const CHIPS = [["active", "งานที่เปิดอยู่ / Open jobs", active], ["late", "เกินกำหนด / Late", late], ["work", STATES.work[0], (j) => stateOf(j) === "work"], ["check", STATES.check[0], (j) => stateOf(j) === "check"], ["end", "เสร็จ วันนี้และเมื่อวาน / Finished, today and yesterday", (j) => stateOf(j) === "end"]];
  function renderControl() {
    const today = workDay(), done = data.logs.filter((l) => l.status === "done" && l.workDate === today), run = data.logs.filter((l) => l.status === "running");
    const open = data.jobs.filter(active), count = (f) => data.jobs.filter(f).length;
    const manMin = done.reduce((a, l) => a + l.minutes * l.headcount, 0), packed = done.filter((l) => l.type === "pack").reduce((a, l) => a + l.goodQty, 0);
    $("c-kpis").innerHTML = [["งานที่เปิดอยู่ / Open jobs", open.length, ""], ["เกินกำหนด / Late", count(late), count(late) ? "bad" : ""], ["คนกำลังทำงาน / People working", new Set(run.flatMap((l) => l.people.map(idOf))).size, ""], ["รอตรวจนับ / To be checked", count((j) => stateOf(j) === "check"), ""], ["แพ็ควันนี้ / Packed today", fmt(packed), "", "ชิ้น / pcs"], ["ชั่วโมงคนวันนี้ / Man-hours today", fmt(manMin / 60, 1), "", "ชม. / h"]].map(([t, v, c, u]) => `<div class="${c}"><span>${t}</span><b>${v}</b>${u ? `<small>${u}</small>` : ""}</div>`).join("");
    const words = $("c-find").value.trim().split(/\s+/).map(key).filter(Boolean), type = $("c-type").value;
    const at = new Map(); data.logs.forEach((l) => at.set(l.jobId, `${at.get(l.jobId) || ""} ${l.people.join(" ")}`));
    const all = data.jobs.filter((j) => (!type || j.type === type) && words.every((w) => key([j.id, j.partNo, j.partName, j.moNo, j.customer, j.docNo, j.lot, j.note, ...j.assignees, at.get(j.id)].join(" ")).includes(w)));
    $("c-chips").innerHTML = CHIPS.map(([c, t, f]) => `<button type="button" data-chip="${c}" aria-pressed="${c === chip}">${t} <b>${all.filter(f).length}</b></button>`).join("");
    const list = all.filter(CHIPS.find((c) => c[0] === chip)[2]).sort(chip === "end" ? (a, b) => b.finishedAt.localeCompare(a.finishedAt) : byNeed);
    $("c-jobs").innerHTML = list.map((j) => jobCard(j, true)).join("") || none("ไม่มีงานตามที่เลือก / No jobs for this selection");
    const on = new Map(); run.forEach((l) => l.people.forEach((p) => on.set(idOf(p), { p, l })));
    const crew = team().map((p) => window.JRTL_STAFF.label(p)), extra = [...on.values()].map((x) => x.p).filter((p) => !crew.some((c) => idOf(c) === idOf(p)));
    $("c-people").innerHTML = `<div class="ww-people">${[...crew, ...extra].sort((a, b) => on.has(idOf(b)) - on.has(idOf(a))).map((p) => { const x = on.get(idOf(p)); return `<span class="${x ? "on" : ""}">${raw(nameOf(p))}<small>${x ? `${TYPES[x.l.type]} · ${hm(minutes(x.l))}` : "ไม่มีงานที่บันทึก / No work recorded"}</small></span>`; }).join("")}</div>` + (crew.length ? "" : none("กำลังโหลดรายชื่อ… / Loading people…"));
  }

  // ---------- statistics ----------
  async function loadStats() {
    const from = $("s-from").value, to = $("s-to").value, n = ++askedStats; if (!from || !to || from > to) return say("ช่วงวันที่ไม่ถูกต้อง / The dates are not valid", "error");
    say("กำลังโหลดข้อมูล… / Loading…"); $("s-excel").disabled = true;
    try { const d = await call({}, { action: "warehouseWork", from, to }); if (n !== askedStats) return; stats = d; say(""); renderStats(); } catch (e) { if (n === askedStats) say(reason(e), "error"); }
  }
  const chosen = () => { const type = $("s-type").value; return stats.logs.filter((l) => l.status === "done" && l.workDate >= stats.from && l.workDate <= stats.to && (!type || l.type === type)); };
  // Pieces per man-hour: pieces divided by the time of everyone on the job. A person's share is an equal part of the round.
  function sum(logs) { return logs.reduce((t, l) => { t.n++; t.min += l.minutes * l.headcount; t.good += l.goodQty; t.ng += l.ngQty; t.boxes += l.boxes; t.pallets += l.pallets; return t; }, { n: 0, min: 0, good: 0, ng: 0, boxes: 0, pallets: 0 }); }
  const rate = (t) => t.min ? fmt(t.good / (t.min / 60), 1) : "—", ngRate = (t) => t.good + t.ng ? `${(t.ng / (t.good + t.ng) * 100).toFixed(2)}%` : "—";
  const group = (logs, of) => { const m = new Map(); for (const l of logs) for (const k of [].concat(of(l))) { if (!m.has(k)) m.set(k, []); m.get(k).push(l); } return m; };
  const table = (title, head, rows, note = "") => `<div class="rp-panel"><h2>${title}</h2><div class="ww-scroll"><table class="ww-t"><thead><tr><th>${head}</th><th class="n">รอบ / Rounds</th><th class="n">ชม.-คน / Man-hours</th><th class="n">ดี / Good</th><th class="n">เสีย / NG</th><th class="n">% NG</th><th class="n">กล่อง / Boxes</th><th class="n">ชิ้น/ชม.-คน / Pcs per man-hour</th></tr></thead><tbody>${rows.map(([k, t]) => `<tr><td>${k}</td><td class="n">${fmt(t.n)}</td><td class="n">${fmt(t.min / 60, 1)}</td><td class="n">${fmt(t.good)}</td><td class="n">${fmt(t.ng)}</td><td class="n">${ngRate(t)}</td><td class="n">${fmt(t.boxes)}</td><td class="n"><b>${rate(t)}</b></td></tr>`).join("")}</tbody></table></div>${note ? none(note) : ""}</div>`;
  function renderStats() {
    const logs = chosen(), t = sum(logs), type = $("s-type").value, jobs = new Map(stats.jobs.map((j) => [j.id, j]));
    $("s-excel").disabled = !logs.length;
    if (!logs.length) { $("s-body").innerHTML = `<div class="rp-panel">${none("ไม่มีบันทึกในช่วงนี้ / No records in this period")}</div>`; return; }
    const due = stats.jobs.filter((j) => j.dueAt && j.finishedAt && ["done", "checked"].includes(j.status) && (!type || j.type === type) && bkk(ms(j.finishedAt) - 8 * 36e5).slice(0, 10) >= stats.from && bkk(ms(j.finishedAt) - 8 * 36e5).slice(0, 10) <= stats.to), ok = due.filter((j) => j.finishedAt.slice(0, 16) <= j.dueAt.slice(0, 16)).length;
    const kpi = (a, b, c = "") => `<div><span>${a}</span><b>${b}</b><small>${c}</small></div>`;
    // Pieces of different kinds of work are often the same pieces, so they are only added up within one kind.
    const top = [...(type ? [kpi("งานดี / Good", fmt(t.good), "ชิ้น / pcs"), kpi("ชิ้น/ชม.-คน / Pcs per man-hour", rate(t)), kpi("งานเสีย / NG", fmt(t.ng), ngRate(t))] : []), kpi("ชั่วโมงคน / Man-hours", fmt(t.min / 60, 1), `${fmt(t.n)} รอบ / rounds`), kpi("กล่อง / Boxes", fmt(t.boxes), `พาเลท / Pallets ${fmt(t.pallets)}`), kpi("เสร็จทันกำหนด / Finished on time", due.length ? `${Math.round(ok / due.length * 100)}%` : "—", `${ok} / ${due.length} งาน / jobs`)];
    const days = []; for (let d = stats.from; d <= stats.to && days.length < 400; d = addDays(d, 1)) days.push(d);
    const perDay = group(logs, (l) => l.workDate), val = (d) => { const x = sum(perDay.get(d) || []); return type ? x.good : x.min / 60; }, max = Math.max(...days.map(val)), unit = type ? "ชิ้น / pcs" : "ชม. / h";
    const chart = `<div class="rp-panel"><h2>${type ? "งานดีต่อวัน / Good pieces per day" : "ชั่วโมงคนต่อวัน / Man-hours per day"}</h2><div class="ww-chart">${days.map((d) => `<div tabindex="0" data-tip="${dm(d)} · ${fmt(val(d), 1)} ${unit}" aria-label="${dm(d)} ${fmt(val(d), 1)} ${unit}"><i style="height:${max ? val(d) / max * 100 : 0}%"></i></div>`).join("")}</div><p class="ww-axis"><span>${dm(days[0])}</span><span>สูงสุด / Highest ${fmt(max, 1)} ${unit}</span><span>${dm(days.at(-1))}</span></p></div>`;
    const by = (of, label, order = (a, b) => b[1].good - a[1].good) => [...group(logs, of)].map(([k, l]) => [k, sum(l)]).sort(order).map(([k, x]) => [label(k), x]);
    const names = new Map(); logs.forEach((l) => l.people.forEach((p) => names.set(idOf(p), nameOf(p))));
    const person = [...group(logs, (l) => l.people.map(idOf))].map(([k, list]) => [k, sum(list.map((l) => ({ ...l, headcount: 1, goodQty: l.goodQty / l.headcount, ngQty: l.ngQty / l.headcount, boxes: l.boxes / l.headcount })))]).sort((a, b) => b[1].min - a[1].min).map(([k, x]) => [`${raw(names.get(k))} <small data-no-lang>${esc(k)}</small>`, x]);
    $("s-body").innerHTML = `<div class="ww-kpis">${top.join("")}</div>${chart}`
      + (type ? "" : table("ตามประเภทงาน / By type of work", "ประเภท / Type", by((l) => l.type, (k) => TYPES[k] || esc(k), (a, b) => b[1].min - a[1].min), "แต่ละประเภทอาจเป็นชิ้นงานชุดเดียวกัน จึงไม่รวมจำนวนชิ้นข้ามประเภท / Different types can be the same pieces, so pieces are not added up across types"))
      + (type ? table("ตามพนักงาน / By person", "พนักงาน / Person", person, "งานที่ทำหลายคน แบ่งยอดเท่ากันทุกคน / Work done together is shared equally")
        + table("ตาม Part / By part", "Part No.", by((l) => jobs.get(l.jobId)?.partNo || "—", raw))
        + table("ตามลูกค้า / By customer", "ลูกค้า / Customer", by((l) => jobs.get(l.jobId)?.customer || "—", raw))
        + table("ตามวัน / By day", "วันที่ / Date", by((l) => l.workDate, dm, (a, b) => b[0].localeCompare(a[0]))) : none("เลือกประเภทงานเพื่อดูสถิติรายคน ราย Part รายลูกค้า และรายวัน / Choose a type of work to see people, parts, customers and days"));
  }
  function excel() {
    const jobs = new Map(stats.jobs.map((j) => [j.id, j]));
    const rows = chosen().sort((a, b) => a.startAt.localeCompare(b.startAt)).map((l) => { const j = jobs.get(l.jobId) || {}; return [l.workDate, l.shift === "D" ? "กลางวัน / Day" : "กลางคืน / Night", l.jobId, TYPES[l.type] || l.type, j.partNo || "", j.partName || "", j.moNo || "", j.customer || "", j.docNo || "", j.lot || "", l.people.join(", "), l.headcount, when(l.startAt), when(l.endAt), l.breakMin, l.minutes, Math.round(l.minutes * l.headcount / 6) / 10, l.goodQty, l.ngQty, l.boxes, l.pallets, l.minutes ? Math.round(l.goodQty / (l.minutes * l.headcount / 60) * 10) / 10 : "", l.note]; });
    const head = ["วันที่ / Date", "กะ / Shift", "เลขงาน / Job", "ประเภทงาน / Type of work", "Part No.", "ชื่องาน / Part name", "MO", "ลูกค้า / Customer", "เลขเอกสาร / Document no.", "Lot", "ผู้ปฏิบัติงาน / People", "จำนวนคน / Headcount", "เริ่ม / Start", "จบ / End", "พัก (นาที) / Break (min)", "ทำงาน (นาที) / Work (min)", "ชม.-คน / Man-hours", "ดี / Good", "เสีย / NG", "กล่อง / Boxes", "พาเลท / Pallets", "ชิ้น/ชม.-คน / Pcs per man-hour", "หมายเหตุ / Note"];
    const a = document.createElement("a"); a.href = URL.createObjectURL(window.JRTL_XLSX({ name: "Warehouse work", head: 2, widths: [12, 16, 14, 24, 20, 26, 20, 18, 18, 14, 34, 10, 13, 13, 10, 10, 10, 10, 10, 10, 10, 12, 30], rows: [[`งานคลังสินค้า / Warehouse work ${stats.from} – ${stats.to}`], head, ...rows] }));
    a.download = `JRTL-warehouse-work-${stats.from}-${stats.to}.xlsx`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }

  // ---------- forms ----------
  const team = () => window.JRTL_STAFF.all().filter((p) => /warehouse/i.test(p.section));
  const field = (name, label, attrs = "", value = "", cls = "") => `<label class="rp-field ${cls}"><span>${label}</span><input name="${name}" value="${esc(value)}" autocomplete="off" ${attrs}></label>`;
  const NUM = 'type="text" inputmode="numeric"';
  const jobFields = (j = {}, plan = false) => `<fieldset><legend>ประเภทงาน / Type of work</legend><div class="ww-people" data-types>${Object.entries(TYPES).map(([k, t]) => `<button type="button" data-type="${k}" aria-pressed="${k === (j.type || "pack")}">${t}</button>`).join("")}</div></fieldset>
    <p><button type="button" class="rp-btn" data-mo>เลือกจากใบสั่งผลิต (MO) / Choose from an order (MO)</button></p>
    <div class="rp-grid">${field("partNo", "Part No.", "", j.partNo)}${field("partName", "ชื่องาน / Part name", "", j.partName)}${field("moNo", "เลข MO / Order no. (MO)", "", j.moNo)}${field("customer", "ลูกค้า / Customer", 'list="ww-customers"', j.customer)}${field("docNo", "เลขใบส่งของ-Invoice / Delivery or invoice no.", "", j.docNo)}${field("lot", "Lot", "", j.lot)}${field("qtyPlan", "จำนวนที่ต้องทำ (ชิ้น) / Planned pieces", NUM, j.qtyPlan || "")}
    ${plan ? field("dueAt", "กำหนดเสร็จ / Due", 'type="datetime-local"', (j.dueAt || "").slice(0, 16)) : ""}</div>
    ${plan ? `<label class="ww-check"><input type="checkbox" name="urgent" ${j.priority === "urgent" ? "checked" : ""}>งานด่วน / Urgent</label>` : ""}
    ${field("jobNote", "รายละเอียดงาน / Job details", "", j.note)}<datalist id="ww-customers">${[...new Set([...(data?.jobs || []), ...(stats?.jobs || [])].map((x) => x.customer).filter(Boolean))].map((c) => `<option value="${esc(c)}">`).join("")}</datalist>`;
  const peopleField = (label) => `<fieldset><legend>${label}</legend><div class="ww-people" data-people></div><div class="ww-add"><input data-person type="text" autocomplete="off" autocapitalize="characters" placeholder="รหัสพนักงานคนอื่น / Another employee ID"><button type="button" class="rp-btn" data-add>เพิ่ม / Add</button></div></fieldset>`;
  const resultFields = (left) => `<div class="rp-grid">${field("goodQty", "งานดี (ชิ้น) / Good pieces", NUM, "", "big")}${field("ngQty", "งานเสีย (ชิ้น) / NG pieces", NUM)}${field("boxes", "จำนวนกล่อง / Boxes", NUM)}${field("pallets", "จำนวนพาเลท / Pallets", NUM)}${field("breakMin", "เวลาพัก (นาที) / Break (min)", NUM)}</div>${left ? none(left) : ""}
    ${field("note", "หมายเหตุ / เหตุผลถ้ายอดไม่ตรงแผน · Note, or reason if not as planned")}<label class="ww-check"><input type="checkbox" name="close" checked>งานนี้เสร็จทั้งหมดแล้ว / This job is completely finished</label>`;
  const jobValues = (f, plan) => ({ type: f.querySelector("[data-type][aria-pressed=true]").dataset.type, ...Object.fromEntries(["partNo", "partName", "moNo", "customer", "docNo", "lot", "qtyPlan"].map((k) => [k, f.elements[k].value.trim()])), note: f.elements.jobNote.value.trim(), ...(plan ? { dueAt: f.elements.dueAt.value, priority: f.elements.urgent.checked ? "urgent" : "normal" } : {}) });
  const results = (f) => ({ ...Object.fromEntries(["goodQty", "ngQty", "boxes", "pallets", "breakMin", "note"].map((k) => [k, f.elements[k].value.trim()])), close: f.elements.close.checked });

  // One dialog for all forms. go(form, picked people) → [action, payload]; the same requestId is sent on a retry.
  function open({ title, body, button, go, picked = null, danger }) {
    const requestId = uid(), chosenPeople = new Map((picked || []).map((p) => [idOf(p), p]));
    dlg.innerHTML = `<form novalidate><h2>${title}</h2>${body}<p class="rp-status-msg" role="status"></p><div class="ww-foot"><button type="submit" class="rp-btn rp-btn-primary">${button}</button>${danger ? `<button type="button" class="rp-btn" data-danger>${danger.label}</button>` : ""}<button type="button" class="rp-btn" data-x>ปิด / Close</button></div></form>`;
    const f = dlg.firstElementChild, msg = f.querySelector(".rp-status-msg"), box = f.querySelector("[data-people]");
    const tell = (t, bad) => { msg.textContent = t; msg.className = `rp-status-msg ${bad ? "error" : ""}`; };
    const crew = new Map(chosenPeople);
    const draw = () => { if (!box) return; team().forEach((p) => { const l = window.JRTL_STAFF.label(p); if (!crew.has(idOf(l))) crew.set(idOf(l), l); }); box.innerHTML = [...crew].map(([k, p]) => `<button type="button" data-p="${esc(k)}" aria-pressed="${chosenPeople.has(k)}" data-no-lang>${esc(nameOf(p))}</button>`).join(""); };
    draw(); if (box) void window.JRTL_STAFF.load().then(() => { if (f.isConnected) draw(); });
    const add = async () => {
      const i = f.querySelector("[data-person]"), id = i.value.trim(); if (!id) return true;
      await window.JRTL_STAFF.load(); const p = window.JRTL_STAFF.find(id); if (!p) { tell("ไม่พบรหัสพนักงานนี้ / Employee ID not found", true); return false; }
      const l = window.JRTL_STAFF.label(p); crew.set(idOf(l), l); chosenPeople.set(idOf(l), l); i.value = ""; tell(""); draw(); return true;
    };
    async function submit(make) {
      if (busy) return; busy = true;
      const buttons = f.querySelectorAll(".ww-foot button"); buttons.forEach((b) => { b.disabled = true; });
      try {
        if (box && !(await add())) return; // an ID typed but not added yet
        const [action, payload] = make(f, [...chosenPeople.values()]); tell("กำลังบันทึก… / Saving…");
        await send(action, { ...payload, requestId }); dlg.close(); say("บันทึกแล้ว / Saved", "success");
      } catch (e) { tell(reason(e), true); if (!e.said) void load(true); } finally { busy = false; buttons.forEach((b) => { b.disabled = false; }); }
    }
    f.addEventListener("submit", (e) => { e.preventDefault(); void submit(go); });
    f.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.matches("[data-person]")) { e.preventDefault(); void add(); } });
    f.addEventListener("click", async (e) => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.x !== undefined) { if (!busy) dlg.close(); }
      else if (b.dataset.danger !== undefined) void submit(danger.go);
      else if (b.dataset.add !== undefined) void add();
      else if (b.dataset.type) f.querySelectorAll("[data-type]").forEach((x) => x.setAttribute("aria-pressed", x === b));
      else if (b.dataset.p) { const k = b.dataset.p; if (chosenPeople.has(k)) chosenPeople.delete(k); else chosenPeople.set(k, crew.get(k)); b.setAttribute("aria-pressed", chosenPeople.has(k)); }
      else if (b.dataset.mo !== undefined) {
        const r = await window.JRTL_MO.choose({ part: f.elements.partNo.value, value: f.elements.moNo.value }); if (!r) return;
        f.elements.moNo.value = r.mo; const o = r.order; if (!o) return;
        f.elements.partNo.value = o.spec || o.code; f.elements.partName.value = o.name; if (!f.elements.qtyPlan.value && o.qty) f.elements.qtyPlan.value = o.qty;
      }
    });
    if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0;
  }
  dlg.addEventListener("cancel", (e) => { if (busy) e.preventDefault(); });

  const brief = (j) => `<div class="ww-card">${jobHead(j)}${facts(j)}${progress(j)}</div><br>`;
  const leftOf = (j) => j.qtyPlan ? `เหลือตามแผน / Left to plan <b>${fmt(Math.max(0, j.qtyPlan - j.good))}</b> ชิ้น / pcs` : "";
  // Who worked last on this device, or the person signed in when they belong to the warehouse.
  const crewNow = (j) => { const on = new Set(data.logs.filter((l) => l.status === "running").flatMap((l) => l.people.map(idOf))); const mine = team().some((p) => String(p.id).toLowerCase() === idOf(me)) ? [me] : []; return (j?.assignees.length ? j.assignees : store.get(CREW) || mine).filter((p) => !on.has(idOf(p))); };
  const keepCrew = (p) => { store.set(CREW, p); return p; };
  const DO = {
    new: () => open({ title: "เปิดงาน / New job", body: jobFields({}, true) + peopleField("มอบหมายให้ (ถ้ามี) / Assign to (optional)"), button: "เปิดงาน / Open job", go: (f, p) => ["saveWhJob", { job: { ...jobValues(f, true), assignees: p } }] }),
    edit: (id) => { const j = jobOf(id); open({ title: "แก้ไขงาน / Edit job", body: jobFields(j, true) + peopleField("มอบหมายให้ (ถ้ามี) / Assign to (optional)"), picked: j.assignees, button: "บันทึก / Save", go: (f, p) => ["saveWhJob", { job: { ...jobValues(f, true), assignees: p, id: j.id, seenUpdatedAt: j.updatedAt } }] }); },
    start: (id) => { const j = id && jobOf(id); open({ title: "เริ่มงาน / Start work", body: (j ? brief(j) : jobFields()) + peopleField("ผู้ปฏิบัติงาน / People doing the work"), picked: crewNow(j), button: "▶ เริ่มจับเวลา / Start the clock", go: (f, p) => ["startWhWork", { ...(j ? { jobId: j.id } : { job: jobValues(f) }), people: keepCrew(p) }] }); },
    past: () => {
      const jobs = data.jobs.filter(active).sort(byNeed), now = bkk();
      open({
        title: "ลงบันทึกย้อนหลัง / Add finished work", picked: crewNow(), button: "บันทึก / Save",
        body: `<label class="rp-field"><span>งาน / Job</span><select name="jobId"><option value="">งานใหม่ / New job</option>${jobs.map((j) => `<option value="${esc(j.id)}" data-no-lang>${esc([j.id, j.partNo || j.docNo || j.partName || j.note, j.customer].filter(Boolean).join(" · "))}</option>`).join("")}</select></label><div data-new>${jobFields()}</div>${peopleField("ผู้ปฏิบัติงาน / People doing the work")}
          <div class="rp-grid">${field("date", "วันที่เริ่ม / Start date", 'type="date"', now.slice(0, 10))}${field("t1", "เวลาเริ่ม / Start time", 'type="time"')}${field("t2", "เวลาจบ / End time", 'type="time"')}</div>${none("ถ้าเวลาจบน้อยกว่าเวลาเริ่ม ระบบนับเป็นวันถัดไป / An end before the start counts as the next day")}${resultFields()}`,
        go: (f, p) => { const d = f.elements.date.value, a = f.elements.t1.value, b = f.elements.t2.value; if (!d || !a || !b) throw Object.assign(new Error("กรุณาใส่วันที่และเวลา / Enter the date and times"), { said: true }); return ["addWhPast", { ...(f.elements.jobId.value ? { jobId: f.elements.jobId.value } : { job: jobValues(f) }), people: keepCrew(p), startAt: `${d}T${a}`, endAt: `${b < a ? addDays(d, 1) : d}T${b}`, ...results(f) }]; },
      });
      dlg.querySelector("[name=jobId]").addEventListener("change", (e) => { dlg.querySelector("[data-new]").hidden = !!e.target.value; });
    },
    finish: (id) => {
      const l = data.logs.find((x) => x.id === id), j = jobOf(l.jobId), long = minutes(l) > 720, others = data.logs.some((x) => x.jobId === j.id && x.status === "running" && x.id !== id);
      open({ title: "จบงาน / Finish work", body: `${brief(j)}<p>${people(l.people)} · เริ่ม / Started <b>${when(l.startAt)}</b></p>${resultFields(leftOf(j))}<label class="rp-field"><span>เวลาจบจริง ถ้าลืมกดจบ / Real end time, if you forgot to finish</span><input type="datetime-local" name="endAt"></label>${long ? '<p class="ww-warn">จับเวลาเกิน 12 ชั่วโมง กรุณาตรวจเวลาจบ / More than 12 hours: check the end time</p>' : ""}`, button: "■ จบและบันทึก / Finish and save", go: (f) => ["finishWhWork", { logId: id, endAt: f.elements.endAt.value, ...results(f) }] });
      if (others) { const c = dlg.querySelector("[name=close]"); c.checked = false; c.disabled = true; c.parentElement.insertAdjacentHTML("afterend", none("ยังมีคนอื่นทำงานนี้อยู่ คนสุดท้ายเป็นผู้ปิดงาน / Others are still on this job: the last one closes it")); }
    },
    void: (id) => open({ title: "ยกเลิกบันทึก / Void record", body: field("reason", "เหตุผล / Reason"), button: "ยกเลิกบันทึก / Void record", go: (f) => ["voidWhLog", { logId: id, reason: f.elements.reason.value }] }),
    close: (id) => { const j = jobOf(id); open({ title: "ปิดงาน / Close job", body: brief(j) + field("note", "หมายเหตุ / เหตุผลถ้ายอดไม่ตรงแผน · Note, or reason if not as planned"), button: "ปิดงาน / Close job", go: (f) => ["closeWhJob", { id, note: f.elements.note.value }] }); },
    cancel: (id) => open({ title: "ยกเลิกงาน / Cancel job", body: brief(jobOf(id)) + field("reason", "เหตุผล / Reason"), button: "ยกเลิกงาน / Cancel job", go: (f) => ["cancelWhJob", { id, reason: f.elements.reason.value }] }),
    // The recorded quantity is left out of this dialog, so the checker enters what was counted.
    check: (id) => { const j = jobOf(id); open({ title: "ตรวจนับก่อนส่ง / Check before shipping", body: `<div class="ww-card">${jobHead(j)}${facts(j)}</div><br>${none("นับของจริงแล้วใส่จำนวน ผู้ตรวจต้องไม่ใช่คนที่ทำงานนี้ / Count the goods and enter the number. The checker must not be one of the people who did the work")}${field("qty", "จำนวนที่นับได้ (ชิ้น) / Counted pieces", NUM, "", "big")}${field("note", "หมายเหตุ / เหตุผลที่ส่งกลับ · Note, or why it goes back")}`, button: "✓ ตรวจผ่าน / Pass", go: (f) => ["checkWhJob", { id, pass: true, qty: f.elements.qty.value, note: f.elements.note.value }], danger: { label: "↩ ส่งกลับแก้ไข / Send back", go: (f) => ["checkWhJob", { id, pass: false, note: f.elements.note.value }] } }); },
  };

  // ---------- page ----------
  function render() { if (!data) return; if (tab === "work") renderWork(); else if (tab === "control") renderControl(); }
  function show(t) {
    tab = ["work", "control", "stats"].includes(t) ? t : "work"; store.set(TAB, tab);
    document.querySelectorAll("#w-tabs button").forEach((b) => b.setAttribute("aria-current", b.dataset.tab === tab));
    for (const x of ["work", "control", "stats"]) $(`t-${x}`).hidden = x !== tab;
    render(); if (tab === "stats") { if (stats) renderStats(); else void loadStats(); }
  }
  function enter(label) {
    me = label; $("w-user").textContent = label; $("w-login").hidden = true; $("w-app").hidden = false;
    $("c-type").innerHTML = options("ทุกประเภท / All types"); $("s-type").innerHTML = options("ทุกประเภท / All types"); $("s-type").value = "pack";
    $("s-to").value = workDay(); $("s-from").value = addDays(workDay(), -6);
    show(store.get(TAB)); void load(); void window.JRTL_STAFF.load().then(render);
  }
  $("w-login-form").addEventListener("submit", async (e) => {
    e.preventDefault(); const id = $("w-id").value.trim(), go = $("w-go"), tell = (t, bad) => { $("w-login-msg").textContent = t; $("w-login-msg").className = `rp-status-msg ${bad ? "error" : ""}`; };
    if (go.disabled) return; if (!id) return tell("กรุณาใส่รหัสพนักงาน / Enter your employee ID", true);
    go.disabled = true; tell("กำลังตรวจสอบรหัส… / Checking ID…");
    try { await window.JRTL_STAFF.load(); const p = window.JRTL_STAFF.find(id); if (!p) return tell(window.JRTL_STAFF.ready() ? "ไม่พบรหัสพนักงานนี้ / Employee ID not found" : "โหลดรายชื่อพนักงานไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วเปิดหน้านี้ใหม่ / Employee list could not load. Check the internet and reopen this page", true); const l = window.JRTL_STAFF.label(p); store.set(USER, l); tell(""); enter(l); }
    finally { go.disabled = false; }
  });
  $("w-out").addEventListener("click", () => { localStorage.removeItem(USER); me = ""; $("w-app").hidden = true; $("w-login").hidden = false; $("w-id").value = ""; $("w-id").focus(); });
  $("w-reload").addEventListener("click", () => { void load(); if (tab === "stats") void loadStats(); });
  $("w-tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) show(b.dataset.tab); });
  $("w-app").addEventListener("click", (e) => {
    const b = e.target.closest("[data-do]"); if (b) { if (data) DO[b.dataset.do](b.dataset.id); return; }
    const c = e.target.closest("[data-chip]"); if (c) { chip = c.dataset.chip; renderControl(); return; }
    const d = e.target.closest("[data-days]"); if (d) { $("s-to").value = workDay(); $("s-from").value = addDays(workDay(), 1 - d.dataset.days); void loadStats(); }
  });
  $("c-find").addEventListener("input", render); $("c-type").addEventListener("change", render);
  for (const id of ["s-from", "s-to"]) $(id).addEventListener("change", () => void loadStats());
  $("s-type").addEventListener("change", () => { if (stats) renderStats(); }); $("s-excel").addEventListener("click", excel);
  setInterval(() => document.querySelectorAll("[data-clock]").forEach((x) => { x.textContent = hm(minutes({ startAt: x.dataset.clock })); }), 15000);
  setInterval(() => { if (me && !document.hidden && !busy) void load(true); }, 60000);
  document.addEventListener("visibilitychange", () => { if (me && !document.hidden && !busy) void load(true); });

  // Signed in here before, or in JRTL-PS with an employee ID ("name (ID)" as elsewhere).
  const main = store.get(MAIN), saved = store.get(USER) || (main?.employee && main.username ? `${main.displayName || main.username} (${main.username})` : "");
  if (saved) enter(saved); else { $("w-login").hidden = false; $("w-id").focus(); void window.JRTL_STAFF.load(); }
})();
