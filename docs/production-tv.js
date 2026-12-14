// Production TV page (production-tv.html): the current shift, from the machines' 2-hour time sheets.
// Data: action=shiftActivity (2-hour blocks with quantities and speed targets), action=repairRecords (open
// repairs) and action=machines. Refreshes every 5 minutes. ?date=YYYY-MM-DD&shift=day|night shows another shift.
(() => {
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const REFRESH_MS = 5 * 60 * 1000;
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const num = (v) => Number(String(v ?? "").replace(/,/g, "")) || 0;
  const fmt = (v, d = 0) => (v == null || !Number.isFinite(v) ? "—" : Number(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }));
  const pct = (a, b) => (b > 0 ? (a / b) * 100 : null);
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const BLOCKS = {
    day: ["08:00", "10:00", "12:00", "14:00", "16:00", "18:00"],
    night: ["20:00", "22:00", "00:00", "02:00", "04:00", "06:00"],
  };
  const ACT = { A: "ผลิตงาน / Production", B: "เปลี่ยนรุ่น / Changeover", C: "ตรวจสอบ / Inspection", D: "ซ่อมเครื่อง / Machine repair", E: "ซ่อมแม่พิมพ์ / Mold repair", F: "เปลี่ยนวัตถุดิบ / Material change", G: "หยุดไม่ทราบสาเหตุ / Unknown stop", H: "ประชุม/5S/เปลี่ยนกะ / Meeting/5S", X: "หยุดตามแผน / Planned stop", N: "ทดลองงานใหม่ / New model" };

  // The shift on the wall right now: day 08:00–20:00; night 20:00–08:00 belongs to the date it started.
  function currentShift() {
    const q = new URLSearchParams(location.search);
    if (/^\d{4}-\d{2}-\d{2}$/.test(q.get("date") || "") && /^(day|night)$/.test(q.get("shift") || "")) return { date: q.get("date"), shift: q.get("shift"), fixed: true };
    const now = new Date(), h = now.getHours();
    if (h >= 8 && h < 20) return { date: iso(now), shift: "day" };
    const d = new Date(now); if (h < 8) d.setDate(d.getDate() - 1);
    return { date: iso(d), shift: "night" };
  }
  // Index of the 2-hour block the clock is in (or the last block for a past shift).
  function liveBlockIndex(sh) {
    if (sh.fixed) return 5;
    const h = new Date().getHours();
    const start = sh.shift === "day" ? 8 : 20;
    return Math.min(5, Math.max(0, Math.floor((((h - start) + 24) % 24) / 2)));
  }
  const blockIndex = (sh, row) => BLOCKS[sh.shift].indexOf(String(row.startTime || row.block || "").slice(0, 5).padStart(5, "0"));

  const tip = $("t-tip");
  const showTip = (e, html) => { tip.innerHTML = html; tip.hidden = false; const w = tip.offsetWidth, h = tip.offsetHeight; let x = e.clientX + 14, y = e.clientY + 14; if (x + w > innerWidth - 8) x = e.clientX - w - 14; if (y + h > innerHeight - 8) y = e.clientY - h - 14; tip.style.left = `${x}px`; tip.style.top = `${y}px`; };
  const NS = "http://www.w3.org/2000/svg";
  const node = (tag, a, p) => { const n = document.createElementNS(NS, tag); for (const k in a) n.setAttribute(k, a[k]); p && p.appendChild(n); return n; };
  const niceMax = (v) => { if (!(v > 0)) return 4; const e = Math.pow(10, Math.floor(Math.log10(v / 4))), f = v / 4 / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e * 4; };

  // bars: [{v, color}] per category, lines: [{values, color, dash}]
  function chart(host, { cats, bars, lines, marks, legend, tipFor }) {
    host.innerHTML = "";
    let top = 0;
    if (legend) { const lg = document.createElement("div"); lg.className = "tv-legend"; lg.innerHTML = legend; host.appendChild(lg); top = lg.offsetHeight + 4; }
    const W = host.clientWidth, H = host.clientHeight - top;
    const svg = node("svg", { viewBox: `0 0 ${W} ${H}` }, host);
    const m = { l: 64, r: 10, t: 12, b: 28 }, pw = W - m.l - m.r, ph = H - m.t - m.b;
    const all = [...(bars || []).map((b) => b.v), ...(marks || []), ...(lines || []).flatMap((l) => l.values)].filter((v) => v != null);
    const yMax = niceMax(Math.max(1, ...all) * 1.08);
    const y = (v) => m.t + ph - (v / yMax) * ph, band = pw / cats.length, cx = (i) => m.l + band * (i + 0.5);
    for (let k = 0; k <= 4; k++) {
      const v = (yMax / 4) * k;
      node("line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), stroke: k ? "#23395a" : "#3d5b82" }, svg);
      node("text", { x: m.l - 8, y: y(v) + 5, "text-anchor": "end", "font-size": 13, fill: css("--muted") }, svg).textContent = fmt(v);
    }
    cats.forEach((c, i) => { node("text", { x: cx(i), y: H - 8, "text-anchor": "middle", "font-size": 13, fill: css("--muted") }, svg).textContent = c; });
    const bw = Math.min(70, band * 0.6);
    (bars || []).forEach((b, i) => {
      if (!(b.v > 0)) return;
      const yy = y(b.v), h = m.t + ph - yy, x = cx(i) - bw / 2, r = Math.min(5, h);
      node("path", { d: `M${x},${yy + h}V${yy + r}Q${x},${yy} ${x + r},${yy}H${x + bw - r}Q${x + bw},${yy} ${x + bw},${yy + r}V${yy + h}Z`, fill: b.color }, svg);
      node("text", { x: cx(i), y: yy - 7, "text-anchor": "middle", "font-size": 15, "font-weight": 800, fill: css("--ink") }, svg).textContent = fmt(b.v);
    });
    (marks || []).forEach((v, i) => { if (v > 0) node("line", { x1: cx(i) - bw / 2 - 6, x2: cx(i) + bw / 2 + 6, y1: y(v), y2: y(v), stroke: css("--target"), "stroke-width": 3, "stroke-dasharray": "6 4" }, svg); });
    (lines || []).forEach((l) => {
      let d = "", pen = false;
      l.values.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? "L" : "M"}${cx(i)},${y(v)}`; pen = true; });
      node("path", { d, fill: "none", stroke: l.color, "stroke-width": 3, "stroke-dasharray": l.dash ? "8 6" : "" }, svg);
      l.values.forEach((v, i) => { if (v != null && !l.dash) node("circle", { cx: cx(i), cy: y(v), r: 5, fill: l.color, stroke: css("--card"), "stroke-width": 2 }, svg); });
    });
    const hit = node("rect", { x: m.l, y: m.t, width: pw, height: ph, fill: "transparent" }, svg);
    hit.addEventListener("pointermove", (e) => { const r = svg.getBoundingClientRect(); const i = Math.min(cats.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) * (W / r.width) - m.l) / band))); showTip(e, tipFor(i)); });
    hit.addEventListener("pointerleave", () => { tip.hidden = true; });
  }

  let lastData = null;
  function render() {
    if (!lastData) return;
    const { sh, blocks, repairs, machines } = lastData;
    const live = liveBlockIndex(sh);
    $("t-shift").textContent = `${sh.date} · ${sh.shift === "day" ? "กะกลางวัน / Day shift 08:00–20:00" : "กะกลางคืน / Night shift 20:00–08:00"}`;
    const cats = BLOCKS[sh.shift].map((s) => `${s}–${String((Number(s.slice(0, 2)) + 2) % 24).padStart(2, "0")}:00`);
    const per = cats.map(() => ({ fg: 0, ng: 0, target: 0, runMin: 0 }));
    const byMachine = new Map(), byPart = new Map();
    blocks.forEach((r) => {
      const i = blockIndex(sh, r);
      if (i < 0) return;
      const fg = num(r.goodQty), ng = num(r.ngQty), isA = r.activityCode === "A";
      const target = isA ? num(r.speedTargetQty) : 0, mins = num(r.minutes);
      per[i].fg += fg; per[i].ng += ng; per[i].target += target; if (isA) per[i].runMin += mins;
      const name = r.machineName;
      if (!byMachine.has(name)) byMachine.set(name, { fg: 0, ng: 0, target: 0, lastBlock: -1, last: [], part: "" });
      const mm = byMachine.get(name);
      mm.fg += fg; mm.ng += ng; mm.target += target;
      if (i > mm.lastBlock) { mm.lastBlock = i; mm.last = []; }
      if (i === mm.lastBlock) { mm.last.push(r); if (r.partNo) mm.part = `${r.partNo} · ${r.productName || ""}`; }
      const pk = r.partNo || "-";
      if (!byPart.has(pk)) byPart.set(pk, { name: r.productName || "", fg: 0, ng: 0, target: 0, machines: new Set() });
      const pp = byPart.get(pk); pp.fg += fg; pp.ng += ng; pp.target += target; if (fg + ng > 0 || isA) pp.machines.add(name);
    });
    const fg = per.reduce((s, p) => s + p.fg, 0), ng = per.reduce((s, p) => s + p.ng, 0), target = per.reduce((s, p) => s + p.target, 0);
    const ach = pct(fg + ng, target);
    const openRepair = new Set(repairs.filter((r) => r.status !== "done").map((r) => r.machineName));
    const status = (name, mm) => {
      if (openRepair.has(name)) return ["repair", "ซ่อม / Repair"];
      if (!mm || mm.lastBlock < live - 1) return ["stale", "ไม่อัปเดต / No entry"];
      const mins = {}; mm.last.forEach((r) => { mins[r.activityCode] = (mins[r.activityCode] || 0) + num(r.minutes); });
      const lastRow = [...mm.last].sort((a, b) => String(a.endTime).localeCompare(String(b.endTime), undefined, { numeric: true })).pop();
      if (lastRow?.activityCode === "A" || (!lastRow && mins.A > 0)) return ["run", "เดินงาน / Running"];
      return ["stop", ACT[lastRow?.activityCode] || "หยุด / Stopped"];
    };
    const running = [...byMachine.entries()].filter(([n, mm]) => status(n, mm)[0] === "run").length;
    const cls = (v) => (v == null ? "" : v >= 95 ? "good" : v >= 80 ? "warn" : "bad");
    $("t-kpis").innerHTML = [
      ["ยอดดี FG / Good", fmt(fg), "ชิ้น / pcs", "", css("--fg")],
      ["เป้า / Target", fmt(target), "ชิ้น / pcs (ช่วงที่บันทึกแล้ว / recorded blocks)"],
      ["% ทำได้ / Achieved", ach == null ? "—" : `${fmt(ach, 1)}%`, "(FG + NG) ÷ เป้า / target", cls(ach)],
      ["NG", fmt(ng), "ชิ้น / pcs", ng > 0 ? "bad" : "", css("--ng")],
      ["% NG", fg + ng ? `${fmt(pct(ng, fg + ng), 2)}%` : "—", "NG ÷ (FG + NG)"],
      ["เครื่องเดินงาน / Running", `${running}/${byMachine.size}`, `ซ่อม / Repair ${openRepair.size} · บันทึกแล้ว / with entries ${byMachine.size}`],
    ].map(([a, b, c, k, color]) => `<div class="tv-kpi ${k || ""}"><span>${color ? `<i style="background:${color}"></i>` : ""}${a}</span><strong>${b}</strong><small>${c}</small></div>`).join("");

    const tipFor = (i) => { const p = per[i]; return `<b>${cats[i]}</b>FG ${fmt(p.fg)} · NG ${fmt(p.ng)} ชิ้น / pcs<br>เป้า / Target ${fmt(p.target)} · ทำได้ / Achieved ${fmt(pct(p.fg + p.ng, p.target), 1)}%<br>นาทีผลิต / Production minutes ${fmt(p.runMin)}`; };
    const any = per.some((p) => p.fg + p.ng + p.target > 0);
    if (!any) { $("t-blocks").innerHTML = $("t-cum").innerHTML = `<div class="tv-empty">ยังไม่มีการบันทึกในกะนี้ / No entries for this shift yet</div>`; }
    else {
      chart($("t-blocks"), { cats, bars: per.map((p, i) => ({ v: p.fg, color: i === live && !sh.fixed ? css("--fg") : "#2a6db8" })), marks: per.map((p) => p.target),
        legend: `<span><i style="background:${css("--fg")}"></i>ยอดดี FG / Good</span><span><i class="dash"></i>เป้า / Target</span>`, tipFor });
      let cf = 0, ct = 0;
      const lastIdx = Math.max(...per.map((p, i) => (p.fg + p.ng + p.target > 0 ? i : -1)));
      const cumFg = per.map((p, i) => (i <= lastIdx ? (cf += p.fg + p.ng) : null));
      const cumT = per.map((p, i) => (i <= lastIdx ? (ct += p.target) : null));
      chart($("t-cum"), { cats, lines: [{ values: cumT, color: css("--target"), dash: true }, { values: cumFg, color: css("--fg") }],
        legend: `<span><i class="line" style="background:${css("--fg")}"></i>ยอดผลิตสะสม (FG + NG) / Cumulative output</span><span><i class="dash"></i>เป้าสะสม / Cumulative target</span>`,
        tipFor: (i) => `<b>${cats[i]}</b>สะสม / Cumulative ${fmt(cumFg[i])} ชิ้น / pcs<br>เป้าสะสม / Target ${fmt(cumT[i])}<br>ทำได้ / Achieved ${fmt(pct(cumFg[i], cumT[i]), 1)}%` });
    }

    const parts = [...byPart.entries()].filter(([, p]) => p.fg + p.ng > 0).sort((a, b) => b[1].fg - a[1].fg).slice(0, 8);
    $("t-models").innerHTML = parts.length ? `<table><thead><tr><th>Part No.</th><th>FG</th><th>% NG</th><th>% เป้า / Target</th><th>เครื่อง / Mc</th></tr></thead><tbody>${parts.map(([k, p]) => `<tr><td>${esc(k)}<small>${esc(p.name)}</small></td><td>${fmt(p.fg)}</td><td>${fmt(pct(p.ng, p.fg + p.ng), 2)}</td><td>${p.target ? fmt(pct(p.fg + p.ng, p.target), 0) : "—"}</td><td>${p.machines.size}</td></tr>`).join("")}</tbody></table>` : `<div class="tv-empty">ยังไม่มียอดผลิต / No output yet</div>`;

    const names = [...byMachine.keys()].sort(natural);
    $("t-machines").innerHTML = names.map((n) => {
      const mm = byMachine.get(n), [k, label] = status(n, mm), a = pct(mm.fg + mm.ng, mm.target);
      return `<div class="tv-m ${k}"><header><span class="tv-dot"></span>${esc(n)}<span class="st">${esc(label)}</span></header><p>${esc(mm.part || "—")}</p><div class="q"><strong>${fmt(mm.fg)}</strong><span>${a == null ? "" : `${fmt(a, 0)}%`}<small>เป้า / target</small></span></div><div class="tv-bar"><b style="width:${Math.min(100, a || 0)}%"></b></div><p>ล่าสุด / Last: ${mm.lastBlock >= 0 ? cats[mm.lastBlock] : "—"}${mm.ng ? ` · NG ${fmt(mm.ng)}` : ""}</p></div>`;
    }).join("") || `<div class="tv-empty">ยังไม่มีเครื่องบันทึกในกะนี้ / No machine has entries this shift</div>`;
    const missing = machines.filter((m) => !byMachine.has(m)).sort(natural);
    $("t-missing").textContent = missing.length ? `ยังไม่บันทึกตารางเวลากะนี้ (${missing.length} เครื่อง) / No time sheet this shift (${missing.length} machines): ${missing.join(", ")}` : "";
  }

  async function load() {
    const sh = currentShift();
    try {
      const get = (q) => fetch(`${API}?${q}&t=${Date.now()}`, { cache: "no-store" }).then((r) => r.json());
      const [act, rep, mac] = await Promise.all([
        get(`action=shiftActivity&date=${sh.date}&shift=${sh.shift}`),
        get(`action=repairRecords&date=${sh.date}&shift=${sh.shift}`).catch(() => ({ records: [] })),
        lastData?.machines?.length ? Promise.resolve({ machines: lastData.machines.map((name) => ({ name })) }) : get("action=machines").catch(() => ({ machines: [] })),
      ]);
      if (!act.ok) throw new Error(act.error || "bad response");
      lastData = { sh, blocks: act.blocks || [], repairs: rep.records || [], machines: (mac.machines || []).map((m) => m.name).filter(Boolean) };
      $("t-updated").textContent = `อัปเดต / Updated ${new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })} · ทุก 5 นาที / every 5 min`;
      render();
    } catch (e) {
      $("t-updated").textContent = `โหลดไม่สำเร็จ จะลองใหม่ / Load failed, retrying · ${e.message}`;
    }
  }

  const tick = () => { $("t-clock").textContent = new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", second: "2-digit" }); };
  tick(); setInterval(tick, 1000);
  $("t-full").addEventListener("click", () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()));
  let rt = 0; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(render, 150); });
  load();
  setInterval(load, REFRESH_MS);
})();
