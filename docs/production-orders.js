// Production orders and warehouse stock (production-orders.html). Kingdee data as published for the factory's
// warehouse app about every 10 minutes, read by kingdee-worker.js, next to the output sent in this system.
// The last copy is kept on the device, so the page opens at once and works through a short loss of signal. Read only.
(() => {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const EVERY = 5 * 60000, OLD = 60 * 60000, STEP = 100, BOX = "jrtl-kingdee-v1", BOX_URL = "./kingdee-copy.json", DEPT = "jrtl-orders-dept";
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fmt = (n) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const key = (v) => String(v ?? "").toUpperCase().replace(/[^0-9A-Z\u0E00-\u0E7F\u4E00-\u9FFF]/g, "");
  const bare = (k) => k.replace(/A[A-F]$/, ""); // drawing revision (-AA) may be written or not
  const dmy = (d) => String(d).slice(0, 10).split("-").reverse().join("/");
  const bkk = (ms, day = 0) => new Date(ms + (7 - day) * 36e5).toISOString();
  const today = () => bkk(Date.now(), 8).slice(0, 10); // production day, from 08:00
  const ago = (n) => bkk(Date.now() - n * 864e5).slice(0, 10);
  const say = (t, kind = "") => { $("o-msg").textContent = t; $("o-msg").className = `rp-status-msg ${kind}`; };

  const { dept, kindOfDept, partKeys } = window.JRTL_MO;
  const STAGES = { draft: "รออนุมัติใบ / Awaiting approval", start: "ยังไม่มียอดรายงาน / Nothing reported", making: "กำลังผลิต / In production", qc: "รอ QC / Awaiting QC", recv: "รอรับเข้าคลัง / Awaiting receipt", close: "ครบแล้ว รอปิดใบ / Complete, not closed", done: "ปิดใบแล้ว / Closed" };
  // Good pieces. Kingdee's reported quantity includes the NG; its QC quantity does too in most reports, but not in all.
  const goodOf = (rep, qc, ng) => Math.max(0, Math.min(qc, rep - ng));
  function orderGood(o) { const l = o.lots || []; return Math.abs(l.reduce((a, x) => a + x[3], 0) - o.rep) < .01 ? l.reduce((a, x) => a + goodOf(x[3], x[4], x[5]), 0) : goodOf(o.rep, o.qc, o.scrap); }
  function stageOf(o) {
    if (o.task === "Complete") return "done"; if (o.doc !== "Approved") return "draft"; if (!(o.rep > 0)) return "start"; if (!o.qty || o.rep < o.qty) return "making";
    return o.good + o.scrap < o.rep - .001 ? "qc" : o.wh < o.rep - o.scrap - .001 ? "recv" : "close";
  }

  let data = null, orders = [], byCode = new Map(), output = new Map(), forOrder = new Map(), chip = "active", limit = STEP, stockLimit = STEP, open = "", fresh = new Set(), tab = "orders", checked = 0;
  let byProduct = new Map(), madeFrom = new Map(), usedIn = new Map(); // code → its orders; code → codes it is made from; code → codes made from it
  // Stock that production can still use: not sealed, defective or scrapped, and in good condition.
  const usable = (wh, status) => status === "Available" && !/sealed|defective|scrap/i.test(wh);
  function prepare(d) {
    data = d; byCode = new Map();
    for (const s of d.stock) { const wh = d.whs[s[1]]; let e = byCode.get(s[0]); if (!e) byCode.set(s[0], e = { use: 0, wh: new Map() }); if (usable(wh, s[6])) e.use += s[4]; e.wh.set(s[1], (e.wh.get(s[1]) || 0) + s[4]); }
    orders = d.orders.map((o) => {
      o.good = orderGood(o); const stage = stageOf(o), left = Math.max(0, o.qty - o.rep);
      const mats = o.mats.map(([code, unit, need, got]) => { const rest = Math.max(0, need - got), have = byCode.get(code)?.use || 0; return { code, unit, need, got, rest, have, short: rest > need * .01 && rest > have + .001 }; });
      const it = d.items[o.code] || ["", ""], need = mats.filter((m) => m.need > 0), full = need.filter((m) => m.rest <= m.need * .01).length;
      const issue = { n: need.length, full, done: need.length > 0 && full === need.length, pct: need.length ? Math.floor(need.reduce((a, m) => a + Math.min(1, m.got / m.need), 0) / need.length * 100) : 0 };
      return { ...o, stage, left, mats, issue, short: (stage === "start" || stage === "making") && mats.some((m) => m.short), find: key([o.mo, o.code, o.spec, o.name, it[0]].join(" ")) };
    });
    byProduct = new Map(); madeFrom = new Map(); usedIn = new Map();
    for (const o of orders) { if (!byProduct.has(o.code)) byProduct.set(o.code, []); byProduct.get(o.code).push(o); }
    const link = (map, a, b) => { if (!map.has(a)) map.set(a, new Set()); map.get(a).add(b); };
    for (const o of orders) for (const m of o.mats) if (m.code !== o.code && byProduct.has(m.code)) { link(madeFrom, o.code, m.code); link(usedIn, m.code, o.code); }
  }

  // ---------- output of this system (last 30 days) ----------
  function readOutput(p) {
    output = new Map();
    for (const r of p.rows || []) { if (!(r[4] || r[5])) continue; for (const k of partKeys(p.parts[r[3]][0])) { if (!output.has(k)) output.set(k, []); output.get(k).push({ day: r[0], shift: r[1], machine: p.machines[r[2]], good: r[4], ng: r[5] }); } }
  }
  const made = (o) => o.spec ? output.get(bare(key(o.spec))) || [] : [];
  function lastMade(o) {
    const re = kindOfDept(o.dept), rows = re ? made(o).filter((r) => re.test(r.machine.trim())) : []; if (!rows.length) return null;
    const day = rows.reduce((d, r) => r.day > d ? r.day : d, ""), at = new Map(); rows.filter((r) => r.day === day).forEach((r) => at.set(r.machine, (at.get(r.machine) || 0) + r.good));
    return { day, now: day === today(), machines: [...at].sort((a, b) => b[1] - a[1]) };
  }
  // Output the employees entered for the order itself (the MO chosen in the time sheet).
  const own = (o) => { const rows = forOrder.get(o.mo); return rows ? { rows, good: rows.reduce((a, r) => a + r[5], 0), ng: rows.reduce((a, r) => a + r[6], 0) } : null; };
  async function loadForOrder() {
    const url = new URL(API); url.searchParams.set("action", "orderOutput");
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 90000);
    try { const a = await (await fetch(url, { cache: "no-store", signal: ctl.signal })).json(); if (a.ok === false || !Array.isArray(a.rows)) return; forOrder = new Map(); for (const r of a.rows) { if (!forOrder.has(r[0])) forOrder.set(r[0], []); forOrder.get(r[0]).push(r); } if (data) render(); } catch {} finally { clearTimeout(t); }
  }
  async function loadOutput() {
    const url = new URL(API); url.searchParams.set("action", "productionDaily"); url.searchParams.set("from", ago(30)); url.searchParams.set("to", ago(-1));
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 90000);
    try { const a = await (await fetch(url, { cache: "no-store", signal: ctl.signal })).json(); if (a.ok === false || !a.rows) throw new Error(a.error); readOutput(a); if (data) render(); } catch {} finally { clearTimeout(t); }
  }

  // ---------- orders ----------
  const CHIPS = [["active", "ที่ต้องติดตาม / To follow"], ["draft", STAGES.draft], ["start", STAGES.start], ["making", STAGES.making], ["qc", STAGES.qc], ["recv", STAGES.recv], ["short", "วัตถุดิบไม่พอ / Material short"], ["now", "มียอดผลิตวันนี้ / Output today"], ["close", STAGES.close], ["done", STAGES.done]];
  const inChip = (o, c) => c === "active" ? !["close", "done"].includes(o.stage) : c === "short" ? o.short : c === "now" ? o.stage !== "done" && !!o.made?.now : o.stage === c;
  function filtered() {
    const words = $("o-find").value.trim().split(/\s+/).map(key).filter(Boolean), d = $("o-dept").value, days = +$("o-days").value, from = days ? ago(days) : "";
    return orders.filter((o) => (!d || dept(o.dept) === d) && (words.length ? words.every((w) => o.find.includes(w) || o.made?.machines.some((m) => key(m[0]).includes(w))) : o.day >= from));
  }
  // ---------- the steps of one order: issue → report → good / NG → warehouse ----------
  const YES = "ครบ / Full", NO = "ไม่ครบ / Not full";
  const bar = (p) => `<span class="po-bar"><i class="${p >= 100 ? "full" : ""}" style="width:${Math.max(0, Math.min(100, p))}%"></i></span>`;
  const flag = (ok, t) => `<em class="po-ok${ok ? " yes" : ""}">${t || (ok ? YES : NO)}</em>`;
  const share = (a, b) => b ? Math.floor(a / b * 100) : 0;
  function steps(o) {
    const i = o.issue, one = i.n === 1 ? o.mats.find((m) => m.need > 0) : null, short = o.mats.filter((m) => m.short).length;
    const waitQc = Math.max(0, o.rep - o.good - o.scrap), waitIn = Math.max(0, o.rep - o.scrap - o.wh), qcAll = o.rep > 0 && waitQc <= .001;
    return [
      { t: "เบิกวัตถุดิบ / Materials issued", v: !i.n ? "—" : one ? `${fmt(one.got)} <small>/ ${fmt(one.need)} ${esc(one.unit)}</small>` : `${i.full} <small>/ ${i.n} รายการ / items</small>`, p: i.pct, f: i.n ? flag(i.done) : "", x: short ? `<span class="po-bad">ของในคลังไม่พอ ${short} รายการ / ${short} short in stock</span>` : "" },
      { t: "รายงานผลิต / Reported", v: `${fmt(o.rep)}${o.qty ? ` <small>/ ${fmt(o.qty)}</small>` : ""}`, p: share(o.rep, o.qty), f: o.qty ? flag(o.rep >= o.qty) : "", x: o.left ? `เหลือผลิต / Left <b>${fmt(o.left)}</b>` : "" },
      { t: "งานดี · งานเสีย / Good · NG", v: `<span class="po-pair"><span class="po-good">${fmt(o.good)}</span> <small>ดี / Good</small></span><span class="po-pair"><span class="${o.scrap ? "po-bad" : ""}">${fmt(o.scrap)}</span> <small>เสีย / NG</small></span>`, p: share(o.good + o.scrap, o.rep), f: o.rep > 0 ? flag(qcAll, qcAll ? "ตรวจครบ / All checked" : `รอ QC ${fmt(waitQc)} / ${fmt(waitQc)} awaiting QC`) : "", x: o.scrap && o.rep ? `อัตราเสีย / NG rate ${(o.scrap / o.rep * 100).toFixed(1)}%` : "" },
      { t: "เข้าคลัง / Received", v: `${fmt(o.wh)}${o.qty ? ` <small>/ ${fmt(o.qty)}</small>` : ""}`, p: share(o.wh, o.qty), f: o.qty ? flag(o.wh >= o.qty - o.scrap - .001 && o.wh > 0) : "", x: waitIn > .001 ? `ผลิตแล้วรอเข้าคลัง / Made, to receive <b>${fmt(waitIn)}</b>` : "" },
    ];
  }
  const stepCell = (s) => `<td class="po-step">${lb(s.t)}<span class="po-num">${s.v}</span>${bar(s.p)}${s.f}${s.x ? `<small>${s.x}</small>` : ""}</td>`;
  function flowHtml(o, mine) {
    const end = o.stage === "done", list = steps(o);
    if (mine) list[2].x += `${list[2].x ? "<br>" : ""}พนักงานกรอกในระบบเรา / Entered in JRTL-PS: ดี / Good <b>${fmt(mine.good)}</b> · NG <b>${fmt(mine.ng)}</b>`;
    list.push({ t: "ปิดใบ / Closed", v: end ? "ปิดแล้ว / Closed" : "ยังไม่ปิด / Open", p: end ? 100 : 0, f: end ? "" : `<em class="po-ok">${STAGES[o.stage]}</em>`, x: "" });
    return `<ol class="po-flow">${list.map((s, n) => `<li class="${s.p >= 100 ? "ok" : s.p > 0 ? "now" : ""}"><span class="po-n">${n + 1}</span><b>${s.t}</b><span class="po-num">${s.v}</span>${bar(s.p)}${s.f}${s.x ? `<small>${s.x}</small>` : ""}</li>`).join("")}</ol>`;
  }
  // The way of the part from its first process to assembly, from what each order is made of. Depth is the longest path.
  const isLast = (code) => /assembly|packag/i.test(byProduct.get(code)?.[0].dept || "");
  function route(code) {
    const walk = (map, stop) => { const at = new Map(), go = (c, d, path) => { if (d > 8 || (d && stop && isLast(c))) return; for (const k of map.get(c) || []) { if (path.includes(k)) continue; if ((at.get(k) || 0) < d + 1) { at.set(k, d + 1); go(k, d + 1, [...path, k]); } } }; go(code, 0, [code]); return at; };
    const live = (c) => byProduct.get(c).filter((o) => o.stage !== "done").length;
    const before = [...walk(madeFrom)].sort((a, b) => b[1] - a[1]), after = isLast(code) ? [] : [...walk(usedIn, true)].sort((a, b) => a[1] - b[1] || live(b[0]) - live(a[0]));
    const ends = after.filter(([c]) => isLast(c)), shown = after.filter(([c]) => !isLast(c)).concat(ends.slice(0, 6));
    return { rows: [...before.map(([c]) => c), code, ...shown.map(([c]) => c)], more: ends.length - Math.min(6, ends.length) };
  }
  function routeHtml(o) {
    const { rows, more } = route(o.code); if (rows.length < 2) return "";
    const total = (l, k) => l.reduce((a, x) => a + x[k], 0);
    return `<h3>ทุกขั้นตอนของงานนี้จนจบ / Every step of this job to the end</h3>${table([["#"], ["ขั้นตอน / Step"], ["ใบที่ยังเปิด / Open orders", 1], ["สั่งผลิต / Ordered", 1], ["เบิกครบ / Issued in full", 1], ["รายงานผลิต / Reported", 1], ["ดี / Good", 1], ["เสีย / NG", 1], ["เข้าคลัง / Received", 1], ["คงคลัง / In stock", 1]], rows.map((c, n) => {
      const me = c === o.code, all = byProduct.get(c), l = me ? [o] : all.filter((x) => x.stage !== "done"), head = l[0] || all[0], stock = [...(byCode.get(c)?.wh.values() || [])].reduce((a, b) => a + b, 0), q = (k, cls = "") => `<td class="n ${cls}">${l.length ? fmt(total(l, k)) : "—"}</td>`;
      return `<tr class="${me ? "me" : ""}"><td>${n + 1}</td><td>${me ? '<b class="po-me">ใบนี้ / This order</b>' : ""}<b data-no-lang>${esc(head.name)}</b><small>${esc(dept(head.dept))} · <button type="button" class="po-open" data-code="${esc(c)}" data-no-lang>${esc(c)}</button></small></td><td class="n">${me ? `<span data-no-lang>${esc(o.mo)}</span>` : l.length ? `${l.length} ใบ / orders` : "ไม่มี / None"}</td>${q("qty")}<td class="n">${!l.length ? "—" : me ? (o.issue.n ? `${o.issue.pct}%` : "—") : `${l.filter((x) => x.issue.done).length} / ${l.length}`}</td>${q("rep")}${q("good", "po-good")}${q("scrap", total(l, "scrap") ? "po-bad" : "")}${q("wh")}<td class="n">${fmt(stock)}</td></tr>`;
    }).join(""))}<p class="rp-hint">${more ? `ยังใช้ในงานประกอบอีก ${more} รหัส / Used in ${more} more assemblies · ` : ""}แถวของขั้นตอนอื่นคือยอดรวมทุกใบที่ยังเปิดของขั้นตอนนั้น เพราะ Kingdee ไม่ได้ระบุว่าใบไหนต่อจากใบไหน / The other steps add up all their open orders, because Kingdee does not say which order continues which</p>`;
  }
  const pct = (o) => o.qty ? Math.min(100, Math.floor(o.rep / o.qty * 100)) : 0;
  const lb = (t) => `<i class="lb">${t}</i>`;
  function rowHtml(o) {
    const m = o.made, mine = own(o);
    return `<tr class="row${open === o.mo ? " on" : ""}${fresh.has(o.mo) ? " new" : ""}" data-mo="${esc(o.mo)}"><td><button type="button" class="po-open" aria-expanded="${open === o.mo}" data-no-lang>${esc(o.mo)}</button><small>${dmy(o.day)}${fresh.has(o.mo) ? " · เพิ่งเปลี่ยน / Just changed" : ""}</small></td>
      <td class="part wide"><b data-no-lang>${esc(o.spec || o.code)}</b><small data-no-lang>${esc(o.name)} · ${esc(o.code)}</small><small>${esc(dept(o.dept))}</small></td>
      <td class="n">${lb("สั่งผลิต / Ordered")}<b>${o.qty ? fmt(o.qty) : "—"}</b></td>
      ${steps(o).map(stepCell).join("")}
      <td>${lb("ในระบบเรา / In JRTL-PS")}${mine ? `<span class="po-own">ใบนี้ / This order <b>${fmt(mine.good)}</b>${mine.ng ? ` · NG ${fmt(mine.ng)}` : ""}</span>` : ""}${m ? `${m.machines.slice(0, 2).map(([a, q]) => `<span${m.now ? ' class="po-now"' : ""}><span data-no-lang>${esc(a)}</span> · ${fmt(q)}</span>`).join("<br>")}<small>${m.now ? "วันนี้ / Today" : dmy(m.day)}</small>` : mine ? "" : "—"}</td>
      <td><span class="po-st ${o.stage}">${STAGES[o.stage]}</span></td></tr>${open === o.mo ? `<tr class="more"><td colspan="9">${detail(o)}</td></tr>` : ""}`;
  }
  const table = (heads, rows) => `<div class="po-scroll"><table class="po-in"><thead><tr>${heads.map(([t, n]) => `<th${n ? ' class="n"' : ""}>${t}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;
  function detail(o) {
    const mine = own(o), stock = byCode.get(o.code), rows = made(o).slice().sort((a, b) => a.day < b.day ? 1 : a.day > b.day ? -1 : a.shift < b.shift ? 1 : -1).slice(0, 14);
    const mats = o.mats.slice().sort((a, b) => b.short - a.short || b.rest / (b.need || 1) - a.rest / (a.need || 1)), siblings = orders.filter((x) => x.mo !== o.mo && x.stage !== "done" && x.stage !== "close" && x.spec && x.spec === o.spec).slice(0, 8);
    return `<div class="po-d">${flowHtml(o, mine)}
      ${routeHtml(o)}
      <h3>คงคลังของรหัสนี้ / Stock of this code: ${fmt([...(stock?.wh.values() || [])].reduce((a, b) => a + b, 0))}</h3>
      ${stock ? `<p class="rp-hint">${[...stock.wh].sort((a, b) => b[1] - a[1]).map(([w, q]) => `<span data-no-lang>${esc(data.whs[w])}</span> ${fmt(q)}`).join(" · ")}</p>` : ""}
      ${!o.mats.length ? "" : `<h3>วัตถุดิบ / Materials</h3>${mats.length ? table([["รหัส / Code"], ["ชื่อ / Name"], ["ต้องใช้ / Needed", 1], ["เบิกแล้ว / Issued", 1], ["ค้างเบิก / To issue", 1], ["มีในคลัง / In stock", 1], [""]], mats.map((m) => { const it = data.items[m.code] || ["", ""]; return `<tr><td data-no-lang>${esc(m.code)}</td><td data-no-lang>${esc([it[0], it[1]].filter(Boolean).join(" · "))}</td><td class="n">${fmt(m.need)} ${esc(m.unit)}</td><td class="n">${fmt(m.got)}</td><td class="n">${fmt(m.rest)}</td><td class="n">${fmt(m.have)}</td><td>${m.short ? `<span class="po-bad">ขาด / Short ${fmt(m.rest - m.have)}</span>` : ""}</td></tr>`; }).join("")) + '<p class="rp-hint">“มีในคลัง” ไม่รวมของเสีย Scrap และคลังปิดผนึก และยังไม่ได้กันไว้ให้ใบใดใบหนึ่ง / “In stock” leaves out defective, scrap and sealed stock, and is not reserved for one order</p>' : '<p class="rp-hint">ไม่มีรายการวัตถุดิบ / No materials listed</p>'}`}
      <h3>รายงานผลิตใน Kingdee / Production reports in Kingdee</h3>${o.lots.length ? table([["เลขรายงาน / Report"], ["Lot"], ["เวลา / Time"], ["รายงาน / Reported", 1], ["ดี / Good", 1], ["เสีย / NG", 1], ["รับเข้า / Received", 1], ["สถานะ / Status"]], o.lots.slice().sort((a, b) => a[7] < b[7] ? 1 : -1).map((l) => `<tr><td data-no-lang>${esc(l[0])}</td><td data-no-lang>${esc(l[1])}</td><td>${esc(l[7])}</td><td class="n">${fmt(l[3])}</td><td class="n">${fmt(goodOf(l[3], l[4], l[5]))}</td><td class="n">${fmt(l[5])}</td><td class="n">${fmt(l[6])}</td><td>${l[2] ? "อนุมัติแล้ว / Approved" : "ยังไม่อนุมัติ / Not approved"}</td></tr>`).join("")) : '<p class="rp-hint">ยังไม่มีรายงาน / No reports yet</p>'}
      <h3>ยอดที่พนักงานกรอกให้ใบนี้ / Output entered for this order</h3>${mine ? `<p class="po-own">ดี / Good <b>${fmt(mine.good)}</b> · NG <b>${fmt(mine.ng)}</b></p>${table([["วันที่ / Date"], ["กะ / Shift"], ["เครื่อง / Machine"], ["Part No."], ["ดี / Good", 1], ["เสีย / NG", 1]], mine.rows.slice().sort((a, b) => a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : a[2] < b[2] ? 1 : -1).map((r) => `<tr><td>${dmy(r[1])}</td><td>${r[2] === "n" ? "กลางคืน / Night" : "กลางวัน / Day"}</td><td data-no-lang>${esc(r[3])}</td><td data-no-lang>${esc(r[4])}</td><td class="n">${fmt(r[5])}</td><td class="n">${fmt(r[6])}</td></tr>`).join(""))}` : '<p class="rp-hint">ยังไม่มียอดที่ระบุเลขใบนี้ เลือกใบสั่งผลิตในใบลงเวลาตอนกรอกยอด / No output names this order yet: choose the order in the time sheet when entering output</p>'}
      <h3>ยอดของ Part นี้จากใบลงเวลาในระบบเรา (ทุกเครื่อง 30 วัน) / Output of this part in JRTL-PS (all machines, 30 days)</h3>${rows.length ? table([["วันที่ / Date"], ["กะ / Shift"], ["เครื่อง / Machine"], ["ดี / Good", 1], ["เสีย / NG", 1]], rows.map((r) => `<tr><td>${dmy(r.day)}</td><td>${r.shift === "n" ? "กลางคืน / Night" : "กลางวัน / Day"}</td><td data-no-lang>${esc(r.machine)}</td><td class="n">${fmt(r.good)}</td><td class="n">${fmt(r.ng)}</td></tr>`).join("")) : '<p class="rp-hint">ไม่พบยอดของ Part นี้ / No output of this part</p>'}
      ${siblings.length ? `<h3>ใบอื่นของ Part เดียวกันที่ยังไม่จบ / Other open orders of this part</h3>${table([["MO"], ["กระบวนการ / Process"], ["สั่งผลิต / Ordered", 1], ["รายงาน / Reported", 1], ["สถานะ / Status"]], siblings.map((x) => `<tr><td><button type="button" class="po-open" data-go="${esc(x.mo)}" data-no-lang>${esc(x.mo)}</button></td><td>${esc(dept(x.dept))}</td><td class="n">${x.qty ? fmt(x.qty) : "—"}</td><td class="n">${fmt(x.rep)}</td><td>${STAGES[x.stage]}</td></tr>`).join(""))}` : ""}</div>`;
  }
  function renderOrders() {
    orders.forEach((o) => { o.made = o.stage === "done" ? null : lastMade(o); });
    const all = filtered(), list = all.filter((o) => inChip(o, chip));
    $("o-chips").innerHTML = CHIPS.map(([c, t]) => `<button type="button" data-chip="${c}" aria-pressed="${c === chip}"${c === "short" ? ' class="bad"' : ""}>${t} <b>${fmt(all.filter((o) => inChip(o, c)).length)}</b></button>`).join("");
    $("o-table").innerHTML = list.length ? `<table class="po-t"><thead><tr><th>ใบสั่งผลิต / Order</th><th>งาน / Part</th><th class="n">สั่งผลิต<br>Ordered</th><th>1. เบิกวัตถุดิบ<br>Materials issued</th><th>2. รายงานผลิต<br>Reported</th><th>3. งานดี · งานเสีย<br>Good · NG</th><th>4. เข้าคลัง<br>Received</th><th>ในระบบเรา / In JRTL-PS</th><th>สถานะ / Status</th></tr></thead><tbody>${list.slice(0, limit).map(rowHtml).join("")}</tbody></table>` : '<p class="rp-hint">ไม่มีใบสั่งผลิตตามที่เลือก / No orders for this selection</p>';
    $("o-more").hidden = list.length <= limit;
  }

  // ---------- stock ----------
  function stockRows() {
    const w = $("s-wh").value, words = $("s-find").value.trim().split(/\s+/).map(key).filter(Boolean);
    return data.stock.filter((s) => (w === "" || s[1] === +w) && (!words.length || words.every((q) => key([s[0], ...(data.items[s[0]] || []), s[2], s[3]].join(" ")).includes(q))));
  }
  function renderStock() {
    const rows = stockRows(), codes = new Set(rows.map((s) => s[0])).size;
    $("s-sum").textContent = `${fmt(rows.length)} รายการ / lines · ${fmt(codes)} รหัส / codes`;
    $("s-table").innerHTML = rows.length ? `<table class="po-t"><thead><tr><th>รหัส / ชื่อ · Code</th><th>Part No. / Spec</th><th>คลัง / Warehouse</th><th>ช่อง / Bin</th><th>Lot</th><th class="n">คงเหลือ<br>On hand</th></tr></thead><tbody>${rows.slice(0, stockLimit).map((s) => { const it = data.items[s[0]] || ["", ""]; return `<tr class="row" data-part="${esc(it[1] || s[0])}"><td class="part wide" data-no-lang><b>${esc(s[0])}</b><small>${esc(it[0])}</small></td><td class="wide" data-no-lang>${esc(it[1])}</td><td class="wide" data-no-lang>${esc(data.whs[s[1]])}</td><td>${lb("ช่อง / Bin")}<span data-no-lang>${esc(s[2] || "—")}</span></td><td>${lb("Lot")}<span data-no-lang>${esc(s[3] || "—")}</span></td><td class="n">${lb("คงเหลือ / On hand")}<b>${fmt(s[4])}</b> ${esc(s[5])}${s[6] !== "Available" ? `<small class="po-bad">${s[6] === "Defective" ? "ของเสีย / Defective" : s[6] === "Scrapped" ? "Scrap" : esc(s[6])}</small>` : ""}</td></tr>`; }).join("")}</tbody></table>` : '<p class="rp-hint">ไม่มีของตามที่เลือก / Nothing in stock for this selection</p>';
    $("s-more").hidden = rows.length <= stockLimit;
  }
  const render = () => tab === "stock" ? renderStock() : renderOrders();

  function options() {
    const d = $("o-dept").value || (() => { try { return localStorage.getItem(DEPT) || ""; } catch { return ""; } })(), w = $("s-wh").value, names = [...new Set(orders.map((o) => dept(o.dept)))].sort((a, b) => a.localeCompare(b, "th"));
    $("o-dept").innerHTML = `<option value="">ทุกแผนก / All lines</option>${names.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join("")}`; $("o-dept").value = names.includes(d) ? d : "";
    const count = data.stock.reduce((c, s) => { c[s[1]] = (c[s[1]] || 0) + 1; return c; }, {});
    $("s-wh").innerHTML = `<option value="">ทุกคลัง / All warehouses</option>${data.whs.map((n, i) => [n, i]).sort((a, b) => a[0].localeCompare(b[0])).map(([n, i]) => `<option value="${i}" data-no-lang>${esc(n)} (${fmt(count[i])})</option>`).join("")}`; $("s-wh").value = w;
  }
  function age() {
    if (!data) return; const t = Date.parse(data.at), old = Date.now() - t > OLD;
    $("o-fresh").textContent = `ข้อมูล Kingdee ณ / Kingdee data as of ${dmy(bkk(t))} ${bkk(t).slice(11, 16)}${old ? " · ยังไม่มีข้อมูลใหม่จากต้นทาง / no newer data from the source yet" : " · อัปเดตเอง / updates by itself"}`;
    $("o-fresh").className = `po-fresh${old ? " old" : ""}`;
  }
  // What changed since the copy on the screen, so a new receipt or order is noticed.
  function changes(old, now) {
    const was = new Map(old.orders.map((o) => [o.mo, o])), n = { add: 0, rep: 0, wh: 0, done: 0 }; fresh = new Set();
    for (const o of now.orders) { const a = was.get(o.mo); let hit = true; if (!a) n.add++; else { const r = o.rep > a.rep, w = o.wh > a.wh, c = o.task === "Complete" && a.task !== "Complete"; n.rep += r; n.wh += w; n.done += c; hit = r || w || c; } if (hit) fresh.add(o.mo); }
    return [n.add && `ใบใหม่ ${n.add} / ${n.add} new`, n.rep && `รายงานผลิตเพิ่ม ${n.rep} ใบ / ${n.rep} with more output`, n.wh && `รับเข้าคลังเพิ่ม ${n.wh} ใบ / ${n.wh} with new receipts`, n.done && `ปิดใบ ${n.done} / ${n.done} closed`].filter(Boolean).join(" · ");
  }

  // ---------- loading ----------
  let worker = null, wait = null;
  function ask(known) {
    if (wait) return wait;
    return (wait = new Promise((ok, no) => {
      worker ||= new Worker("./kingdee-worker.js?v=flow-20261229");
      worker.onmessage = (e) => e.data.error ? no(new Error(e.data.error)) : ok(e.data);
      worker.onerror = (e) => { worker.terminate(); worker = null; no(new Error(e.message || "worker")); };
      worker.postMessage({ known });
    }).finally(() => { wait = null; }));
  }
  const box = async (d) => { try { const c = await caches.open(BOX); if (d) await c.put(BOX_URL, new Response(JSON.stringify(d))); else { const r = await c.match(BOX_URL); return r ? await r.json() : null; } } catch { return null; } };
  function use(d) { prepare(d); options(); age(); render(); }
  async function refresh(byHand) {
    checked = Date.now(); $("o-reload").disabled = true; if (byHand || !data) say("กำลังโหลดข้อมูล Kingdee… / Loading Kingdee data…");
    void loadOutput(); void loadForOrder();
    try {
      const r = await ask(data?.mark || "");
      if (r.same) { if (byHand) say("เป็นข้อมูลล่าสุดแล้ว / Already the latest data", "success"); }
      else { const news = data ? changes(data, r.data) : ""; use(r.data); say(news ? `อัปเดตแล้ว / Updated: ${news}` : byHand ? "อัปเดตแล้ว / Updated" : "", "success"); void box(r.data); }
    } catch { say(data ? "โหลดข้อมูลใหม่ไม่ได้ แสดงข้อมูลเดิมไว้ก่อน / Could not load new data, showing the last copy" : "โหลดข้อมูล Kingdee ไม่ได้ กรุณากดรีเฟรช / Could not load Kingdee data, please refresh", "error"); }
    finally { $("o-reload").disabled = false; age(); }
  }

  // ---------- Excel ----------
  function save(blob, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); say("ดาวน์โหลดแล้ว / Downloaded", "success"); }
  const asOf = () => `ข้อมูล Kingdee ณ / Kingdee data as of ${dmy(bkk(Date.parse(data.at)))} ${bkk(Date.parse(data.at)).slice(11, 16)}`;
  $("o-excel").onclick = () => {
    if (!data) return; const list = filtered().filter((o) => inChip(o, chip));
    save(window.JRTL_XLSX({ name: "Orders", head: 3, widths: [22, 13, 22, 16, 40, 38, 11, 16, 14, 11, 11, 11, 11, 11, 26, 14, 34, 34], rows: [["ติดตามออเดอร์ผลิต / Production orders"], [asOf()],
      ["ใบสั่งผลิต / Order", "วันที่เปิดใบ / Opened", "Part No.", "รหัส / Code", "ชื่องาน / Name", "แผนกผลิต / Line", "สั่งผลิต / Ordered", "เบิกวัตถุดิบ (รายการที่ครบ) / Materials issued (items complete)", "เบิกครบไหม / Issued in full", "รายงานผลิต / Reported", "งานดี / Good", "ของเสีย / Scrap", "รับเข้าคลัง / Received", "เหลือผลิต / Left", "วัตถุดิบที่ไม่พอ / Short materials", "ยอดที่กรอกให้ใบนี้ / Entered for this order", "ยอดล่าสุดในระบบเรา / Latest in JRTL-PS", "สถานะ / Status"],
      ...list.map((o) => [o.mo, dmy(o.day), o.spec, o.code, o.name, dept(o.dept), o.qty || "", o.issue.n ? `${o.issue.full} / ${o.issue.n}` : "", o.issue.n ? (o.issue.done ? YES : NO) : "", o.rep, o.good, o.scrap, o.wh, o.qty ? o.left : "", o.short ? o.mats.filter((m) => m.short).map((m) => m.code).join(", ") : "", own(o)?.good ?? "", o.made ? `${dmy(o.made.day)}: ${o.made.machines.map(([a, q]) => `${a} ${fmt(q)}`).join(", ")}` : "", STAGES[o.stage]])] }), `JRTL-orders-${today()}.xlsx`);
  };
  $("s-excel").onclick = () => {
    if (!data) return;
    save(window.JRTL_XLSX({ name: "Stock", head: 3, widths: [16, 36, 26, 46, 14, 16, 12, 8, 12], rows: [["ของในคลัง / Stock"], [asOf()], ["รหัส / Code", "ชื่อ / Name", "Part No. / Spec", "คลัง / Warehouse", "ช่อง / Bin", "Lot", "คงเหลือ / On hand", "หน่วย / Unit", "สถานะ / Status"], ...stockRows().map((s) => { const it = data.items[s[0]] || ["", ""]; return [s[0], it[0], it[1], data.whs[s[1]], s[2], s[3], s[4], s[5], s[6]]; })] }), `JRTL-stock-${today()}.xlsx`);
  };

  // ---------- events ----------
  function show(t) { tab = t; document.querySelectorAll("#o-tabs button").forEach((b) => b.setAttribute("aria-current", b.dataset.tab === t)); $("o-orders").hidden = t !== "orders"; $("o-stock").hidden = t !== "stock"; if (data) render(); }
  $("o-tabs").onclick = (e) => { const b = e.target.closest("[data-tab]"); if (b) show(b.dataset.tab); };
  let typing = 0; const later = (f) => { clearTimeout(typing); typing = setTimeout(() => { if (data) f(); }, 180); };
  $("o-find").oninput = () => later(() => { limit = STEP; renderOrders(); });
  $("s-find").oninput = () => later(() => { stockLimit = STEP; renderStock(); });
  $("o-dept").onchange = (e) => { try { localStorage.setItem(DEPT, e.target.value); } catch {} limit = STEP; if (data) renderOrders(); };
  $("o-days").onchange = () => { limit = STEP; if (data) renderOrders(); };
  $("s-wh").onchange = () => { stockLimit = STEP; if (data) renderStock(); };
  $("o-more").onclick = () => { limit += STEP; renderOrders(); }; $("s-more").onclick = () => { stockLimit += STEP; renderStock(); };
  $("o-chips").onclick = (e) => { const b = e.target.closest("[data-chip]"); if (b) { chip = b.dataset.chip; limit = STEP; renderOrders(); } };
  $("o-table").onclick = (e) => {
    const code = e.target.closest("[data-code]"); if (code) { $("o-find").value = code.dataset.code; $("o-dept").value = ""; chip = "active"; open = ""; limit = STEP; renderOrders(); scrollTo({ top: 0 }); return; }
    const go = e.target.closest("[data-go]"); if (go) { $("o-find").value = go.dataset.go; chip = "active"; open = go.dataset.go; renderOrders(); return; }
    const r = e.target.closest("tr.row"); if (r && !String(getSelection())) { open = open === r.dataset.mo ? "" : r.dataset.mo; renderOrders(); }
  };
  // A stock line opens the orders of the same part.
  $("s-table").onclick = (e) => { const r = e.target.closest("[data-part]"); if (r && !String(getSelection())) { $("o-find").value = r.dataset.part; $("o-dept").value = ""; chip = "active"; limit = STEP; show("orders"); scrollTo({ top: 0 }); } };
  $("o-reload").onclick = () => void refresh(true);
  const tick = () => { age(); if (!document.hidden && Date.now() - checked > EVERY) void refresh(); };
  const q = new URLSearchParams(location.search); if (q.get("q")) $("o-find").value = q.get("q"); if (q.get("tab") === "stock") show("stock");
  // Nothing is loaded before the person is signed in (orders-app.js).
  void window.JRTL_ORDERS_SIGNED_IN.then(() => { setInterval(tick, 30000); document.addEventListener("visibilitychange", tick); return box(); }).then((d) => { if (d?.orders && !data) { try { use(d); } catch { data = null; } } }).finally(() => refresh());
})();
