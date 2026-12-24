// Daily output for the warehouse (warehouse-report.html): what was made on one production day (08:00 to 08:00),
// on which machine, and how many good, NG and trial pieces, from the 2-hour time sheet. Read only.
(() => {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const clean = (v) => String(v ?? "").trim().replace(/\s+/g, " ");
  const num = (v) => { const n = Number(String(v ?? "").replace(/,/g, "")); return Number.isFinite(n) ? n : 0; };
  const fmt = (n) => Math.round(n).toLocaleString("en-US");
  const key = (v) => String(v ?? "").toUpperCase().replace(/[^0-9A-Z\u0E00-\u0E7F]/g, "");
  const dmy = (d) => d.split("-").reverse().join("/");
  const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  const today = () => new Date(Date.now() + 7 * 36e5 - 8 * 36e5).toISOString().slice(0, 10); // Bangkok; the day starts at 08:00
  const GROUPS = ["ปั๊ม / Press", "พับ / Bending", "CNC", "เชื่อม / Welding", "ย้ำรีเวท / Riveting", "อื่น ๆ / Other"];
  const groupOf = (name) => { const n = clean(name); return /^(?:[1-9]|1[0-3])\s*#/.test(n) ? 0 : /^bending\b/i.test(n) ? 1 : /^cnc/i.test(n) ? 2 : /^sw|^#\s*\d+\s*rw\b/i.test(n) ? 3 : /^rv\d|^riveting\b/i.test(n) ? 4 : 5; };
  // "2/3" is in process, "3/3" (or a row that includes it) is the last step; anything else is unknown.
  const stepKind = (step) => { const t = [...clean(step).matchAll(/(\d+)\s*\/\s*(\d+)/g)].filter((m) => +m[1] >= 1 && +m[1] <= +m[2]); return !t.length ? "" : t.some((m) => m[1] === m[2]) ? "last" : "wip"; };

  // ---------- data ----------
  let data = null, request = 0;
  async function get(params) {
    const url = new URL(API); Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 90000);
    try { const ans = await (await fetch(url, { cache: "no-store", signal: ctl.signal })).json(); if (ans.ok === false) throw new Error(ans.error); return ans; }
    finally { clearTimeout(t); }
  }
  async function fetchDay(date) {
    const [d, n] = await Promise.all(["day", "night"].map((shift) => get({ action: "shiftActivity", date, shift })));
    const rows = [["day", d], ["night", n]].flatMap(([shift, a]) => (a.blocks || []).map((r) => ({ shift, machine: clean(r.machineName), part: clean(r.partNo).replace(/\s*-\s*/g, "-"), name: clean(r.productName), step: clean(r.step) || "-", good: num(r.goodQty), ng: num(r.ngQty), test: num(r.testQty), mo: clean(r.moNo), code: clean(r.materialCode), at: String(r.submittedAt || "") })));
    if (rows.length) return { date, rows, old: false };
    // Days before the 2-hour time sheet: the daily totals of the production log (no step).
    const p = await get({ action: "productionDaily", from: date, to: date });
    return { date, old: true, rows: (p.rows || []).map((r) => ({ shift: r[1] === "n" ? "night" : "day", machine: clean(p.machines[r[2]]), part: clean(p.parts[r[3]][0]), name: clean(p.parts[r[3]][1]), step: "-", good: num(r[4]), ng: num(r[5]), test: num(r[6]), at: "" })) };
  }

  // One entry per part, one line per machine and step. Spelling differences (spaces, dashes, case) are the same part.
  function build(day) {
    const parts = new Map(), idle = new Set(), busy = new Set();
    for (const r of day.rows) {
      if (!(r.good || r.ng || r.test)) { if (r.machine) idle.add(r.machine); continue; }
      busy.add(r.machine);
      const k = key(r.part) || "?";
      if (!parts.has(k)) parts.set(k, { spell: new Map(), names: new Map(), lines: new Map() });
      const p = parts.get(k), q = r.good + r.ng + r.test;
      p.spell.set(r.part || "—", (p.spell.get(r.part || "—") || 0) + q);
      if (r.name && key(r.name) !== k) p.names.set(r.name, (p.names.get(r.name) || 0) + q);
      const lk = `${r.machine}|${r.step}`;
      if (!p.lines.has(lk)) p.lines.set(lk, { machine: r.machine, step: r.step, kind: stepKind(r.step), group: groupOf(r.machine), day: 0, night: 0, good: 0, ng: 0, test: 0, orders: new Set(), codes: new Set() });
      const l = p.lines.get(lk); if (r.mo) l.orders.add(r.mo); if (r.code) l.codes.add(r.code); l[r.shift] += r.good; l.good += r.good; l.ng += r.ng; l.test += r.test;
    }
    const top = (m) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
    const list = [...parts.values()].map((p) => ({ part: top(p.spell), name: top(p.names), lines: [...p.lines.values()].sort((a, b) => a.group - b.group || a.step.localeCompare(b.step, "en", { numeric: true }) || a.machine.localeCompare(b.machine, "en", { numeric: true })) }))
      .sort((a, b) => a.lines[0].group - b.lines[0].group || a.part.localeCompare(b.part, "en", { numeric: true }));
    return { list, idle: [...idle].filter((m) => !busy.has(m)).sort((a, b) => a.localeCompare(b, "en", { numeric: true })) };
  }
  // Lines are added up only when they are the same work: same step on machines of the same kind.
  const canSum = (lines) => lines.length > 1 && lines.every((l) => l.group === lines[0].group && l.step === lines[0].step);
  const total = (lines) => lines.reduce((t, l) => { for (const k of ["day", "night", "good", "ng", "test"]) t[k] += l[k]; return t; }, { day: 0, night: 0, good: 0, ng: 0, test: 0 });
  function shown() {
    const all = build(data), q = key($("w-find").value), last = $("w-step").value === "last";
    const list = all.list.map((p) => { const hit = !q || key(p.part).includes(q) || key(p.name).includes(q); return { ...p, lines: p.lines.filter((l) => (hit || key(l.machine).includes(q)) && !(last && l.kind === "wip")) }; }).filter((p) => p.lines.length);
    return { ...all, list };
  }

  // ---------- screen ----------
  const say = (text, kind = "") => { $("w-msg").textContent = text; $("w-msg").className = `rp-status-msg ${kind}`; };
  const cell = (label, v, cls = "") => `<td class="n ${cls}${v ? "" : " zero"}"><i class="lb">${label}</i>${fmt(v)}</td>`;
  const cells = (l) => cell("กลางวัน / Day", l.day) + cell("กลางคืน / Night", l.night) + cell("ดีรวม / Good", l.good, "good") + cell("เสีย / NG", l.ng, l.ng ? "bad" : "") + cell("ทดลอง / Trial", l.test);
  const stepHtml = (l) => `<span class="wh-step">${esc(l.step)}${l.kind === "last" ? "<i>ขั้นสุดท้าย / Last step</i>" : l.kind === "wip" ? '<i class="wip">ระหว่างผลิต / In process</i>' : ""}</span>`;
  function render() {
    const { list, idle } = shown(), lines = list.flatMap((p) => p.lines), t = total(lines);
    $("w-title").textContent = `วันที่ผลิต / Production date ${dmy(data.date)}`;
    $("w-kpis").innerHTML = [["งานที่ผลิต / Parts made", list.length, "รายการ / parts"], ["เครื่องที่มียอด / Machines", new Set(lines.map((l) => l.machine)).size, "เครื่อง / machines"], ["งานดี / Good", t.good, "ทุกเครื่องและทุกขั้นตอน / all machines and steps"], ["งานเสีย / NG", t.ng, `ทดลอง / Trial ${fmt(t.test)}`]]
      .map(([a, b, c]) => `<div><span>${a}</span><b>${fmt(b)}</b><small>${c}</small></div>`).join("");
    const note = $("w-note"), sentAt = data.rows.map((r) => r.at).sort().pop();
    note.hidden = !(data.date === today() || data.old);
    note.textContent = data.old ? "วันนี้ไม่มีใบลงเวลา 2 ชม. ใช้ยอดรวมจากบันทึกการผลิต จึงไม่มีขั้นตอน / No 2-hour time sheet on this day: totals come from the production log, without steps"
      : `วันผลิตนี้ยังไม่จบ ยอดจะเพิ่มขึ้นอีก / This production day is not finished, the numbers will still grow${sentAt ? ` · ส่งล่าสุด / Last sent ${sentAt.slice(11, 16)}` : ""}`;
    $("w-table").innerHTML = !list.length ? `<p class="rp-hint">ไม่มียอดผลิตตามที่เลือก / No output for this selection</p>`
      : `<table class="wh-t"><thead><tr><th>#</th><th>Part No. / ชื่องาน · Part</th><th>เครื่อง / Machine</th><th>ขั้นตอน / Step</th><th class="n">กลางวัน<br>Day</th><th class="n">กลางคืน<br>Night</th><th class="n">ดีรวม<br>Good</th><th class="n">เสีย<br>NG</th><th class="n">ทดลอง<br>Trial</th></tr></thead>${list.map((p, i) => {
        const sum = canSum(p.lines), rows = p.lines.length + (sum ? 1 : 0);
        return `<tbody>${p.lines.map((l, n) => `<tr>${n ? "" : `<td class="no" rowspan="${rows}">${i + 1}</td><td class="part" rowspan="${rows}"><b>${esc(p.part)}</b><small>${esc(p.name || "—")}</small></td>`}<td class="mach">${esc(l.machine)}<small>${GROUPS[l.group]}</small>${l.orders.size ? `<small class="wh-mo">ใบสั่งผลิต / Order <b data-no-lang>${[...l.orders].map(esc).join(", ")}</b></small>` : ""}${l.codes.size ? `<small class="wh-code">เลขวัสดุ / Material code <b data-no-lang>${[...l.codes].map(esc).join(", ")}</b></small>` : ""}</td><td class="step"><i class="lb">ขั้นตอน / Step</i>${stepHtml(l)}</td>${cells(l)}</tr>`).join("")}${sum ? `<tr class="sub"><td class="mach" colspan="2">รวมทุกเครื่อง / All machines</td>${cells(total(p.lines))}</tr>` : ""}</tbody>`;
      }).join("")}</table>`;
    $("w-idle").hidden = !idle.length;
    $("w-idle").innerHTML = `เครื่องที่มีบันทึกแต่ไม่มียอด / Machines with records but no output: <b>${idle.map(esc).join(", ")}</b>`;
  }
  async function load(date, first) {
    const req = ++request;
    $("w-date").value = date; $("w-next").disabled = date >= today();
    say("กำลังโหลดข้อมูล… / Loading…"); $("w-table").style.opacity = data ? .45 : 1;
    for (const id of ["w-excel", "w-print", "w-copy"]) $(id).disabled = true;
    try {
      let day = await fetchDay(date);
      // Opened early in the morning: nothing sent yet, so show the day that just ended.
      if (first && !day.rows.some((r) => r.good || r.ng || r.test)) { const before = await fetchDay(addDays(date, -1)); if (before.rows.length) day = before; }
      if (req !== request) return;
      data = day; $("w-date").value = day.date; $("w-next").disabled = day.date >= today();
      const url = new URL(location.href); url.searchParams.set("date", day.date); history.replaceState(null, "", url);
      render(); say("");
      for (const id of ["w-excel", "w-print", "w-copy"]) $(id).disabled = false;
    } catch {
      if (req === request) { if (data) $("w-date").value = data.date; say("โหลดข้อมูลไม่ได้ กรุณากดรีเฟรช / Could not load, please refresh", "error"); if (data) for (const id of ["w-excel", "w-print", "w-copy"]) $(id).disabled = false; }
    } finally { if (req === request) $("w-table").style.opacity = 1; }
  }

  // ---------- Excel (.xlsx without a library: stored zip) ----------
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = ~0; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  function zip(files) {
    const enc = new TextEncoder(), out = [], dir = []; let at = 0;
    const head = (sig, extra, name, body) => { const h = new DataView(new ArrayBuffer(extra)); h.setUint32(0, sig, true); return { h, name, body }; };
    for (const [n, text] of files) {
      const name = enc.encode(n), body = enc.encode(text), sum = crc(body);
      const a = head(0x04034b50, 30).h; a.setUint16(4, 20, true); a.setUint16(6, 0x800, true); a.setUint16(12, 33, true); a.setUint32(14, sum, true); a.setUint32(18, body.length, true); a.setUint32(22, body.length, true); a.setUint16(26, name.length, true);
      const c = head(0x02014b50, 46).h; c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(14, 33, true); c.setUint32(16, sum, true); c.setUint32(20, body.length, true); c.setUint32(24, body.length, true); c.setUint16(28, name.length, true); c.setUint32(42, at, true);
      out.push(a.buffer, name, body); dir.push(c.buffer, name); at += 30 + name.length + body.length;
    }
    const size = dir.reduce((s, x) => s + x.byteLength, 0), e = head(0x06054b50, 22).h;
    e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
    return new Blob([...out, ...dir, e.buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }
  function workbook() {
    const { list } = shown(), T = (v, s = 0) => `<c t="inlineStr" s="${s}"><is><t xml:space="preserve">${esc(v)}</t></is></c>`, N = (v) => `<c s="2"><v>${v}</v></c>`;
    const kind = { last: "ขั้นสุดท้าย / Last step", wip: "ระหว่างผลิต / In process", "": "" };
    const rows = [[T("ยอดผลิตรายวันสำหรับคลังสินค้า / Daily output for warehouse", 3)], [T(`วันที่ผลิต / Production date ${dmy(data.date)}`, 3)], [],
      ["ลำดับ / No.", "Part No.", "ชื่องาน / Part name", "เครื่อง / Machine", "กระบวนการ / Process", "ขั้นตอน / Step", "สถานะขั้นตอน / Step status", "งานดี กลางวัน / Good day", "งานดี กลางคืน / Good night", "งานดีรวม / Good total", "งานเสีย / NG", "ทดลอง / Trial", "ใบสั่งผลิต / Order (MO)", "เลขวัสดุ / Material code"].map((x) => T(x, 1)),
      ...list.flatMap((p, i) => p.lines.map((l) => [N(i + 1), T(p.part), T(p.name), T(l.machine), T(GROUPS[l.group]), T(l.step), T(kind[l.kind]), N(l.day), N(l.night), N(l.good), N(l.ng), N(l.test), T([...l.orders].join(", ")), T([...l.codes].join(", "))]))];
    const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${[8, 24, 30, 20, 20, 14, 24, 14, 14, 14, 12, 12, 26, 20].map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.join("")}</row>`).join("")}</sheetData><autoFilter ref="A4:N${rows.length}"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>`;
    const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = "http://schemas.openxmlformats.org", R = `${M}/officeDocument/2006/relationships`, P = `${M}/package/2006`, CT = "application/vnd.openxmlformats-officedocument.spreadsheetml";
    return zip([
      ["[Content_Types].xml", `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${CT}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${CT}.styles+xml"/></Types>`],
      ["_rels/.rels", `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ["xl/workbook.xml", `${X}<workbook xmlns="${M}/spreadsheetml/2006/main" xmlns:r="${R}"><sheets><sheet name="${data.date}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
      ["xl/_rels/workbook.xml.rels", `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
      ["xl/styles.xml", `${X}<styleSheet xmlns="${M}/spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="Tahoma"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font><font><b/><sz val="14"/><name val="Tahoma"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F2A44"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
      ["xl/worksheets/sheet1.xml", sheet],
    ]);
  }
  function asText() {
    const q = (l) => `ดี / Good ${fmt(l.good)} · เสีย / NG ${fmt(l.ng)}${l.test ? ` · ทดลอง / Trial ${fmt(l.test)}` : ""}`;
    return [`ยอดผลิตรายวัน / Daily output ${dmy(data.date)}`, data.date === today() ? "(ยังไม่จบวันผลิต / day not finished)" : "", ...shown().list.map((p, i) => [`\n${i + 1}. ${p.part}${p.name ? ` · ${p.name}` : ""}`, ...p.lines.map((l) => `   • ${l.machine}${l.step !== "-" ? ` (Step ${l.step})` : ""}: ${q(l)}`), ...(canSum(p.lines) ? [`   = รวม / Total: ${q(total(p.lines))}`] : [])].join("\n"))].filter(Boolean).join("\n");
  }

  // ---------- events ----------
  $("w-date").addEventListener("change", (e) => { if (e.target.value) void load(e.target.value); });
  $("w-prev").addEventListener("click", () => void load(addDays($("w-date").value, -1)));
  $("w-next").addEventListener("click", () => void load(addDays($("w-date").value, 1)));
  $("w-reload").addEventListener("click", () => void load($("w-date").value || today()));
  for (const id of ["w-find", "w-step"]) $(id).addEventListener("input", () => { if (data) render(); });
  $("w-print").addEventListener("click", () => window.print());
  $("w-excel").addEventListener("click", () => {
    const a = document.createElement("a"); a.href = URL.createObjectURL(workbook()); a.download = `JRTL-warehouse-${data.date}.xlsx`; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000); say("ดาวน์โหลดแล้ว / Downloaded", "success");
  });
  $("w-copy").addEventListener("click", async () => {
    const text = asText();
    try { await navigator.clipboard.writeText(text); }
    catch { const x = document.createElement("textarea"); x.value = text; document.body.append(x); x.select(); const ok = document.execCommand("copy"); x.remove(); if (!ok) { say("คัดลอกไม่ได้ในเบราว์เซอร์นี้ / Copying is blocked in this browser", "error"); return; } }
    say("คัดลอกแล้ว นำไปวางใน LINE หรืออีเมลได้ / Copied, paste it into LINE or e-mail", "success");
  });
  // The running day keeps itself up to date.
  setInterval(() => { if (!document.hidden && data?.date === today() && $("w-date").value === data.date) void load(data.date); }, 5 * 60000);
  const asked = new URLSearchParams(location.search).get("date");
  if (/^\d{4}-\d{2}-\d{2}$/.test(asked || "")) void load(asked); else void load(today(), true);
})();
