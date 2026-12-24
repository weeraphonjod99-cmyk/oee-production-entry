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

  const DEPTS = {
    "Electrical Stamping Production Line": "ปั๊มงานไฟฟ้า / Electrical stamping", "Automotive Stamping Production Line": "ปั๊มงานรถยนต์ / Automotive stamping",
    "Welding、Riveting、Tapping Production Line": "เชื่อม รีเวท ต๊าป / Welding, riveting, tapping", "Automotive Welding & Riveting Production Line": "เชื่อมและรีเวทงานรถยนต์ / Automotive welding & riveting", "Automotive welding and riveting production line": "เชื่อมและรีเวทงานรถยนต์ / Automotive welding & riveting", "Welding & Riveting Production Line": "เชื่อมและรีเวท / Welding & riveting",
    "Electrical Post-Processing Production Line": "งานหลังปั๊มงานไฟฟ้า / Electrical post-processing", "Automotive Post-Processing Production Line": "งานหลังปั๊มงานรถยนต์ / Automotive post-processing",
    "Painting Production Line": "พ่นสี / Painting", "Powder Coating Production Line": "พ่นสีฝุ่น / Powder coating",
    "Electrical Packaging Production Line": "แพ็คงานไฟฟ้า / Electrical packaging", "Automotive Packaging Production Line": "แพ็คงานรถยนต์ / Automotive packaging",
    "Aluminum Die Casting - Die Casting Production Line": "ฉีดอลูมิเนียม / Die casting", "Aluminum Die Casting - CNC Production line": "CNC งานอลูมิเนียม / Die casting CNC", "Aluminum Die Casting - Grinding and Shot Blasting Production Line": "เจียรและยิงทรายงานอลูมิเนียม / Die casting grinding & blasting", "Aluminum Die Casting - Post-Processing Production Line": "งานหลังฉีดอลูมิเนียม / Die casting post-processing", "Aluminum Die Casting - Packaging Production Line": "แพ็คงานอลูมิเนียม / Die casting packaging",
    "Assembly Production Line": "ประกอบ / Assembly", "H9 Assembly Production Line": "ประกอบ H9 / H9 assembly", "H1 Assembly Production Line": "ประกอบ H1 / H1 assembly", "PIU Assembly Production Line": "ประกอบ PIU / PIU assembly",
  };
  const dept = (d) => DEPTS[d] || d || "—";
  // The machines of this system that do the work of a Kingdee production line. Lines without machines here have none.
  const kindOfDept = (d) => /cnc/i.test(d) ? /^cnc/i : /stamping/i.test(d) ? /^(?:[1-9]|1[0-3])\s*#|^bending/i : /welding/i.test(d) ? /^sw|^#\s*\d+\s*rw\b|^rv|^riveting|^tapping|^spot/i : null;
  const STAGES = { draft: "รออนุมัติใบ / Awaiting approval", start: "ยังไม่มียอดรายงาน / Nothing reported", making: "กำลังผลิต / In production", qc: "รอ QC / Awaiting QC", recv: "รอรับเข้าคลัง / Awaiting receipt", close: "ครบแล้ว รอปิดใบ / Complete, not closed", done: "ปิดใบแล้ว / Closed" };
  function stageOf(o) {
    if (o.task === "Complete") return "done"; if (o.doc !== "Approved") return "draft"; if (!(o.rep > 0)) return "start"; if (!o.qty || o.rep < o.qty) return "making";
    return o.qc + o.scrap < o.rep - .001 ? "qc" : o.wh < o.rep - o.scrap - .001 ? "recv" : "close";
  }

  let data = null, orders = [], byCode = new Map(), output = new Map(), chip = "active", limit = STEP, stockLimit = STEP, open = "", fresh = new Set(), tab = "orders", checked = 0;
  // Stock that production can still use: not sealed, defective or scrapped, and in good condition.
  const usable = (wh, status) => status === "Available" && !/sealed|defective|scrap/i.test(wh);
  function prepare(d) {
    data = d; byCode = new Map();
    for (const s of d.stock) { const wh = d.whs[s[1]]; let e = byCode.get(s[0]); if (!e) byCode.set(s[0], e = { use: 0, wh: new Map() }); if (usable(wh, s[6])) e.use += s[4]; e.wh.set(s[1], (e.wh.get(s[1]) || 0) + s[4]); }
    orders = d.orders.map((o) => {
      const stage = stageOf(o), left = Math.max(0, o.qty - o.rep);
      const mats = o.mats.map(([code, unit, need, got]) => { const rest = Math.max(0, need - got), have = byCode.get(code)?.use || 0; return { code, unit, need, got, rest, have, short: rest > need * .01 && rest > have + .001 }; });
      const it = d.items[o.code] || ["", ""];
      return { ...o, stage, left, mats, short: (stage === "start" || stage === "making") && mats.some((m) => m.short), find: key([o.mo, o.code, o.spec, o.name, it[0]].join(" ")) };
    });
  }

  // ---------- output of this system (last 30 days) ----------
  // Part numbers may be written with a customer prefix or two in one: "NMS/BRU30889", "1185579-AB (1185580-AB)".
  const partKeys = (part) => [...new Set([part, ...String(part).split(/[\/(),&+]/)].map((x) => bare(key(x))).filter((x) => x.length > 3))];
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
  const pct = (o) => o.qty ? Math.min(100, Math.floor(o.rep / o.qty * 100)) : 0;
  const lb = (t) => `<i class="lb">${t}</i>`;
  function rowHtml(o) {
    const m = o.made, short = o.mats.filter((x) => x.short).length;
    return `<tr class="row${open === o.mo ? " on" : ""}${fresh.has(o.mo) ? " new" : ""}" data-mo="${esc(o.mo)}"><td><button type="button" class="po-open" aria-expanded="${open === o.mo}" data-no-lang>${esc(o.mo)}</button><small>${dmy(o.day)}${fresh.has(o.mo) ? " · เพิ่งเปลี่ยน / Just changed" : ""}</small></td>
      <td class="part wide"><b data-no-lang>${esc(o.spec || o.code)}</b><small data-no-lang>${esc(o.name)} · ${esc(o.code)}</small><small>${esc(dept(o.dept))}</small></td>
      <td class="n">${lb("สั่งผลิต / Ordered")}<b>${o.qty ? fmt(o.qty) : "—"}</b></td>
      <td class="wide">${lb("รายงานผลิต / Reported")}<b>${fmt(o.rep)}</b>${o.qty ? ` <span>(${pct(o)}%)</span>` : ""}<span class="po-bar"><i class="${o.qty && o.rep >= o.qty ? "full" : ""}" style="width:${pct(o)}%"></i></span><small>QC ${fmt(o.qc)} · รับเข้าคลัง / Received ${fmt(o.wh)}</small></td>
      <td class="n">${lb("เหลือผลิต / Left")}${o.qty ? fmt(o.left) : "—"}</td>
      <td>${lb("วัตถุดิบ / Materials")}${o.stage === "done" || !o.mats.length ? "—" : o.short ? `<span class="po-bad">ไม่พอ ${short} รายการ / ${short} short</span>` : o.mats.some((x) => x.rest > x.need * .01) ? "ยังเบิกไม่ครบ / Not all issued" : "เบิกครบ / All issued"}</td>
      <td>${lb("ในระบบเรา / In JRTL-PS")}${m ? `${m.machines.slice(0, 2).map(([a, q]) => `<span${m.now ? ' class="po-now"' : ""}><span data-no-lang>${esc(a)}</span> · ${fmt(q)}</span>`).join("<br>")}<small>${m.now ? "วันนี้ / Today" : dmy(m.day)}</small>` : "—"}</td>
      <td><span class="po-st ${o.stage}">${STAGES[o.stage]}</span></td></tr>${open === o.mo ? `<tr class="more"><td colspan="8">${detail(o)}</td></tr>` : ""}`;
  }
  const table = (heads, rows) => `<div class="po-scroll"><table class="po-in"><thead><tr>${heads.map(([t, n]) => `<th${n ? ' class="n"' : ""}>${t}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;
  function detail(o) {
    const fact = (a, b) => `<div><span>${a}</span><b>${b}</b></div>`, stock = byCode.get(o.code), rows = made(o).slice().sort((a, b) => a.day < b.day ? 1 : a.day > b.day ? -1 : a.shift < b.shift ? 1 : -1).slice(0, 14);
    const mats = o.mats.slice().sort((a, b) => b.short - a.short || b.rest / (b.need || 1) - a.rest / (a.need || 1)), siblings = orders.filter((x) => x.mo !== o.mo && x.stage !== "done" && x.stage !== "close" && x.spec && x.spec === o.spec).slice(0, 8);
    return `<div class="po-d"><div class="po-facts">${fact("สั่งผลิต / Ordered", o.qty ? fmt(o.qty) : "—")}${fact("รายงานผลิต / Reported", fmt(o.rep))}${fact("QC ผ่าน / QC passed", fmt(o.qc))}${fact("ของเสีย / Scrap", fmt(o.scrap))}${fact("รับเข้าคลัง / Received", fmt(o.wh))}${fact("เหลือผลิต / Left", o.qty ? fmt(o.left) : "—")}${fact("รหัสนี้คงคลัง / Stock of this code", fmt([...(stock?.wh.values() || [])].reduce((a, b) => a + b, 0)))}</div>
      ${stock ? `<p class="rp-hint">${[...stock.wh].sort((a, b) => b[1] - a[1]).map(([w, q]) => `<span data-no-lang>${esc(data.whs[w])}</span> ${fmt(q)}`).join(" · ")}</p>` : ""}
      ${o.stage === "done" ? "" : `<h3>วัตถุดิบ / Materials</h3>${mats.length ? table([["รหัส / Code"], ["ชื่อ / Name"], ["ต้องใช้ / Needed", 1], ["เบิกแล้ว / Issued", 1], ["ค้างเบิก / To issue", 1], ["มีในคลัง / In stock", 1], [""]], mats.map((m) => { const it = data.items[m.code] || ["", ""]; return `<tr><td data-no-lang>${esc(m.code)}</td><td data-no-lang>${esc([it[0], it[1]].filter(Boolean).join(" · "))}</td><td class="n">${fmt(m.need)} ${esc(m.unit)}</td><td class="n">${fmt(m.got)}</td><td class="n">${fmt(m.rest)}</td><td class="n">${fmt(m.have)}</td><td>${m.short ? `<span class="po-bad">ขาด / Short ${fmt(m.rest - m.have)}</span>` : ""}</td></tr>`; }).join("")) + '<p class="rp-hint">“มีในคลัง” ไม่รวมของเสีย Scrap และคลังปิดผนึก และยังไม่ได้กันไว้ให้ใบใดใบหนึ่ง / “In stock” leaves out defective, scrap and sealed stock, and is not reserved for one order</p>' : '<p class="rp-hint">ไม่มีรายการวัตถุดิบ / No materials listed</p>'}`}
      <h3>รายงานผลิตใน Kingdee / Production reports in Kingdee</h3>${o.lots.length ? table([["เลขรายงาน / Report"], ["Lot"], ["เวลา / Time"], ["รายงาน / Reported", 1], ["QC", 1], ["เสีย / Scrap", 1], ["รับเข้า / Received", 1], ["สถานะ / Status"]], o.lots.slice().sort((a, b) => a[7] < b[7] ? 1 : -1).map((l) => `<tr><td data-no-lang>${esc(l[0])}</td><td data-no-lang>${esc(l[1])}</td><td>${esc(l[7])}</td><td class="n">${fmt(l[3])}</td><td class="n">${fmt(l[4])}</td><td class="n">${fmt(l[5])}</td><td class="n">${fmt(l[6])}</td><td>${l[2] ? "อนุมัติแล้ว / Approved" : "ยังไม่อนุมัติ / Not approved"}</td></tr>`).join("")) : '<p class="rp-hint">ยังไม่มีรายงาน / No reports yet</p>'}
      <h3>ยอดจากใบลงเวลาในระบบเรา (ทุกเครื่อง 30 วัน) / Output in JRTL-PS (all machines, 30 days)</h3>${rows.length ? table([["วันที่ / Date"], ["กะ / Shift"], ["เครื่อง / Machine"], ["ดี / Good", 1], ["เสีย / NG", 1]], rows.map((r) => `<tr><td>${dmy(r.day)}</td><td>${r.shift === "n" ? "กลางคืน / Night" : "กลางวัน / Day"}</td><td data-no-lang>${esc(r.machine)}</td><td class="n">${fmt(r.good)}</td><td class="n">${fmt(r.ng)}</td></tr>`).join("")) : '<p class="rp-hint">ไม่พบยอดของ Part นี้ / No output of this part</p>'}
      ${siblings.length ? `<h3>ใบอื่นของ Part เดียวกันที่ยังไม่จบ / Other open orders of this part</h3>${table([["MO"], ["กระบวนการ / Process"], ["สั่งผลิต / Ordered", 1], ["รายงาน / Reported", 1], ["สถานะ / Status"]], siblings.map((x) => `<tr><td><button type="button" class="po-open" data-go="${esc(x.mo)}" data-no-lang>${esc(x.mo)}</button></td><td>${esc(dept(x.dept))}</td><td class="n">${x.qty ? fmt(x.qty) : "—"}</td><td class="n">${fmt(x.rep)}</td><td>${STAGES[x.stage]}</td></tr>`).join(""))}` : ""}</div>`;
  }
  function renderOrders() {
    orders.forEach((o) => { o.made = o.stage === "done" ? null : lastMade(o); });
    const all = filtered(), list = all.filter((o) => inChip(o, chip));
    $("o-chips").innerHTML = CHIPS.map(([c, t]) => `<button type="button" data-chip="${c}" aria-pressed="${c === chip}"${c === "short" ? ' class="bad"' : ""}>${t} <b>${fmt(all.filter((o) => inChip(o, c)).length)}</b></button>`).join("");
    $("o-table").innerHTML = list.length ? `<table class="po-t"><thead><tr><th>ใบสั่งผลิต / Order</th><th>งาน / Part</th><th class="n">สั่งผลิต<br>Ordered</th><th>รายงานผลิต / Reported</th><th class="n">เหลือผลิต<br>Left</th><th>วัตถุดิบ / Materials</th><th>ในระบบเรา / In JRTL-PS</th><th>สถานะ / Status</th></tr></thead><tbody>${list.slice(0, limit).map(rowHtml).join("")}</tbody></table>` : '<p class="rp-hint">ไม่มีใบสั่งผลิตตามที่เลือก / No orders for this selection</p>';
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
      worker ||= new Worker("./kingdee-worker.js?v=orders-20261226");
      worker.onmessage = (e) => e.data.error ? no(new Error(e.data.error)) : ok(e.data);
      worker.onerror = (e) => { worker.terminate(); worker = null; no(new Error(e.message || "worker")); };
      worker.postMessage({ known });
    }).finally(() => { wait = null; }));
  }
  const box = async (d) => { try { const c = await caches.open(BOX); if (d) await c.put(BOX_URL, new Response(JSON.stringify(d))); else { const r = await c.match(BOX_URL); return r ? await r.json() : null; } } catch { return null; } };
  function use(d) { prepare(d); options(); age(); render(); }
  async function refresh(byHand) {
    checked = Date.now(); $("o-reload").disabled = true; if (byHand || !data) say("กำลังโหลดข้อมูล Kingdee… / Loading Kingdee data…");
    void loadOutput();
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
    save(window.JRTL_XLSX({ name: "Orders", head: 3, widths: [22, 13, 22, 16, 40, 38, 11, 11, 11, 11, 11, 11, 26, 34, 34], rows: [["ติดตามออเดอร์ผลิต / Production orders"], [asOf()],
      ["ใบสั่งผลิต / Order", "วันที่เปิดใบ / Opened", "Part No.", "รหัส / Code", "ชื่องาน / Name", "แผนกผลิต / Line", "สั่งผลิต / Ordered", "รายงานผลิต / Reported", "QC ผ่าน / QC passed", "ของเสีย / Scrap", "รับเข้าคลัง / Received", "เหลือผลิต / Left", "วัตถุดิบที่ไม่พอ / Short materials", "ยอดล่าสุดในระบบเรา / Latest in JRTL-PS", "สถานะ / Status"],
      ...list.map((o) => [o.mo, dmy(o.day), o.spec, o.code, o.name, dept(o.dept), o.qty || "", o.rep, o.qc, o.scrap, o.wh, o.qty ? o.left : "", o.short ? o.mats.filter((m) => m.short).map((m) => m.code).join(", ") : "", o.made ? `${dmy(o.made.day)}: ${o.made.machines.map(([a, q]) => `${a} ${fmt(q)}`).join(", ")}` : "", STAGES[o.stage]])] }), `JRTL-orders-${today()}.xlsx`);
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
