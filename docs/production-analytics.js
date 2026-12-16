// Production analytics page (production-analytics.html).
// Data: Apps Script action=productionDaily — production logs added up per date × shift × machine × Part No.,
// with duplicates removed the same way as the KPI sheets. The last download is kept in localStorage so the
// page opens straight away; Refresh asks the server again.
(() => {
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const CACHE = "jrtl-production-daily-v1";
  const PREF = "jrtl-production-analytics-view-v1";
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (v, d = 0) => (v == null || !Number.isFinite(v) ? "—" : Number(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }));
  const pct = (a, b) => (b > 0 ? (a / b) * 100 : null);
  const natural = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true });
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const parseDate = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const SERIES = ["--s1", "--s2", "--s3", "--s4", "--s5"];

  let data = null;
  const state = Object.assign({ range: "30", from: "", to: "", period: "day", machine: "", part: "", shift: "", eff: "oee" },
    (() => { try { return JSON.parse(localStorage.getItem(PREF) || "{}"); } catch { return {}; } })());
  const save = () => { try { localStorage.setItem(PREF, JSON.stringify(state)); } catch {} };

  // ---------- periods ----------
  const PERIODS = {
    day: { key: (s) => s, label: (k) => { const d = parseDate(k); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`; }, step: (d) => d.setDate(d.getDate() + 1) },
    week: { key: (s) => { const d = parseDate(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); }, label: (k) => { const d = parseDate(k); return `W ${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getFullYear()).slice(2)}`; }, step: (d) => d.setDate(d.getDate() + 7) },
    month: { key: (s) => s.slice(0, 7), label: (k) => { const [y, m] = k.split("-"); return `${m}/${y}`; }, step: (d) => d.setMonth(d.getMonth() + 1) },
    quarter: { key: (s) => `${s.slice(0, 4)}-Q${Math.floor((Number(s.slice(5, 7)) - 1) / 3) + 1}`, label: (k) => k.replace(/(\d{4})-(Q\d)/, "$2/$1"), step: (d) => d.setMonth(d.getMonth() + 3) },
    year: { key: (s) => s.slice(0, 4), label: (k) => k, step: (d) => d.setFullYear(d.getFullYear() + 1) },
  };
  function periodKeys(from, to, p) {
    const out = [], seen = new Set(), d = parseDate(from), end = parseDate(to);
    if (p === "week") d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    if (p === "month" || p === "quarter" || p === "year") d.setDate(1);
    for (let i = 0; d <= end && i < 2000; i++) {
      const k = PERIODS[p].key(iso(d));
      if (!seen.has(k)) { seen.add(k); out.push(k); }
      PERIODS[p].step(d);
    }
    const last = PERIODS[p].key(to);
    if (!seen.has(last)) out.push(last);
    return out;
  }

  // ---------- range and filters ----------
  function resolveRange() {
    const latest = data?.rows?.length ? data.rows[data.rows.length - 1][0] : iso(new Date());
    const today = iso(new Date()) < latest ? latest : iso(new Date());
    const t = parseDate(today);
    if (state.range === "custom" && state.from && state.to) return state.from <= state.to ? [state.from, state.to] : [state.to, state.from];
    if (state.range === "month") return [iso(new Date(t.getFullYear(), t.getMonth(), 1)), today];
    if (state.range === "year") return [iso(new Date(t.getFullYear(), 0, 1)), today];
    const n = Number(state.range) || 30;
    const f = new Date(t); f.setDate(f.getDate() - (n - 1));
    return [iso(f), today];
  }
  function filtered(from, to) {
    const m = state.machine === "" ? -1 : data.machines.indexOf(state.machine);
    const q = state.part.trim().toLowerCase();
    const partOk = data.parts.map(([no, name]) => !q || String(no).toLowerCase().includes(q) || String(name).toLowerCase().includes(q));
    return data.rows.filter((r) => r[0] >= from && r[0] <= to && (m < 0 || r[2] === m) && partOk[r[3]] && (!state.shift || r[1] === state.shift));
  }

  // ---------- SVG chart ----------
  const tip = () => $("a-tip");
  function showTip(e, html) {
    const t = tip(); t.innerHTML = html; t.hidden = false;
    const w = t.offsetWidth, h = t.offsetHeight;
    let x = e.clientX + 14, y = e.clientY + 14;
    if (x + w > innerWidth - 8) x = e.clientX - w - 14;
    if (y + h > innerHeight - 8) y = e.clientY - h - 14;
    t.style.left = `${Math.max(8, x)}px`; t.style.top = `${Math.max(8, y)}px`;
  }
  const hideTip = () => { tip().hidden = true; };
  function niceMax(v) {
    if (!(v > 0)) return 1;
    const e = Math.pow(10, Math.floor(Math.log10(v))), f = v / e;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
  }
  const NS = "http://www.w3.org/2000/svg";
  const node = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.appendChild(n); return n; };

  // spec: { cats, stacks:[{name,color,values}], lines:[{name,color,values,dash,dots}], yMax, yFmt, valueLabel(i), tip(i), legend:[{name,color,kind}] }
  function chart(host, spec) {
    host.innerHTML = "";
    if (!spec.cats.length) { host.innerHTML = `<div class="pa-empty">ไม่มีข้อมูลในช่วงที่เลือก / No data in this range</div>`; return; }
    let top = 0;
    if (spec.legend?.length) {
      const lg = document.createElement("div");
      lg.className = "pa-legend";
      lg.innerHTML = spec.legend.map((l) => `<span><i class="${l.kind || ""}" style="background:${l.color}"></i>${esc(l.name)}</span>`).join("");
      host.appendChild(lg);
      top = lg.offsetHeight + 6;
    }
    const W = host.clientWidth, H = host.clientHeight - top;
    const svg = node("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": spec.title || "" }, host);
    const n = spec.cats.length;
    const longest = Math.max(...spec.cats.map((c) => String(c).length));
    const rotate = n * longest * 6.2 > W - 70;
    const m = { l: 56, r: 10, t: 14, b: rotate ? Math.min(78, 18 + longest * 5.2) : 26 };
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    const stackTotals = spec.cats.map((_, i) => (spec.stacks || []).reduce((s, st) => s + (st.values[i] || 0), 0));
    const lineMax = Math.max(0, ...(spec.lines || []).flatMap((l) => l.values.filter((v) => v != null)));
    const yMax = spec.yMax ?? niceMax((Math.max(...stackTotals, lineMax) * 1.08) / 4) * 4;
    const yMin = spec.yMin || 0;
    const y = (v) => m.t + ph - ((Math.max(v, yMin) - yMin) / (yMax - yMin)) * ph;
    const tickStep = (yMax - yMin) / 4;
    const tickDigits = tickStep >= 1 && Number.isInteger(tickStep) ? 0 : tickStep >= 0.1 && Number.isInteger(tickStep * 10) ? 1 : tickStep >= 0.01 && Number.isInteger(Math.round(tickStep * 1e6) / 1e4) ? 2 : 3;
    const band = pw / n, cx = (i) => m.l + band * (i + 0.5);
    const grid = css("--grid"), muted = css("--muted");
    for (let k = 0; k <= 4; k++) {
      const v = yMin + ((yMax - yMin) / 4) * k, yy = y(v);
      node("line", { x1: m.l, x2: W - m.r, y1: yy, y2: yy, stroke: k ? grid : "#b9c9da", "stroke-width": 1 }, svg);
      node("text", { x: m.l - 6, y: yy + 4, "text-anchor": "end", "font-size": 11, fill: muted }, svg).textContent = spec.yFmt ? spec.yFmt(v, tickDigits) : fmt(v, tickDigits);
    }
    const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(pw / (rotate ? 16 : longest * 6.5 + 8)))));
    spec.cats.forEach((c, i) => {
      if (i % every) return;
      const t = node("text", { x: cx(i), y: H - m.b + 15, "text-anchor": rotate ? "end" : "middle", "font-size": 11, fill: muted }, svg);
      if (rotate) t.setAttribute("transform", `rotate(-40 ${cx(i)} ${H - m.b + 15})`);
      t.textContent = c;
    });
    const hl = node("rect", { x: 0, y: m.t, width: band, height: ph, fill: "#2b7fd6", opacity: 0 }, svg);
    const bw = Math.max(2, Math.min(46, band * 0.68));
    (spec.stacks || []).length && spec.cats.forEach((_, i) => {
      let acc = 0;
      const segs = spec.stacks.map((st) => ({ v: st.values[i] || 0, color: st.color })).filter((s) => s.v > 0);
      segs.forEach((s, j) => {
        const y0 = j ? y(acc) : m.t + ph, y1 = y(acc + s.v);
        acc += s.v;
        const gap = j ? 2 : 0, h = Math.max(0, y0 - y1 - gap), x = cx(i) - bw / 2;
        if (j === segs.length - 1 && h > 4) {
          const r = Math.min(4, bw / 2);
          node("path", { d: `M${x},${y1 + h}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + bw - r}Q${x + bw},${y1} ${x + bw},${y1 + r}V${y1 + h}Z`, fill: s.color }, svg);
        } else node("rect", { x, y: y1, width: bw, height: h, fill: s.color }, svg);
      });
      const label = spec.valueLabel?.(i);
      if (label != null && acc > 0) node("text", { x: cx(i), y: y(acc) - 5, "text-anchor": "middle", "font-size": 10.5, "font-weight": 700, fill: css("--ink") }, svg).textContent = label;
    });
    (spec.lines || []).forEach((l) => {
      let d = "", pen = false;
      l.values.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? "L" : "M"}${cx(i)},${y(v)}`; pen = true; });
      node("path", { d, fill: "none", stroke: l.color, "stroke-width": 2, "stroke-dasharray": l.dash ? "6 4" : "", "stroke-linejoin": "round" }, svg);
      if (l.dots && n <= 120) l.values.forEach((v, i) => { if (v != null) node("circle", { cx: cx(i), cy: y(v), r: 4, fill: l.color, stroke: "#fff", "stroke-width": 2 }, svg); });
    });
    const hit = node("rect", { x: m.l, y: m.t, width: pw, height: ph, fill: "transparent" }, svg);
    hit.addEventListener("pointermove", (e) => {
      const r = svg.getBoundingClientRect();
      const i = Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - r.left) * (W / r.width) - m.l) / band)));
      hl.setAttribute("x", m.l + band * i); hl.setAttribute("opacity", 0.07);
      showTip(e, spec.tip(i));
    });
    hit.addEventListener("pointerleave", () => { hl.setAttribute("opacity", 0); hideTip(); });
  }

  // ---------- machine efficiency (OEE) ----------
  // Row: [date, shift, machine, part, good, ng, test, workMin, normalMin, targetQty]; targetQty = standard speed × working minutes.
  const EFF = {
    // OEE = Σ(Good ÷ ideal rate) ÷ Σ PPT (JRTL-PRD-PRO-OEE-001, mixed Part No.) = A × P × Q for one part.
    oee: { th: "OEE รวม", en: "Overall OEE", f: (s) => (s.workT > 0 ? (s.gIdeal / s.workT) * 100 : null) },
    a: { th: "เดินเครื่อง", en: "Availability", f: (s) => (s.work > 0 ? (s.run / s.work) * 100 : null) },
    p: { th: "ความเร็ว", en: "Performance", f: (s) => (s.runT > 0 ? (s.ideal / s.runT) * 100 : null) },
    q: { th: "คุณภาพ", en: "Quality", f: (s) => (s.good + s.ng > 0 ? (s.good / (s.good + s.ng)) * 100 : null) },
  };
  const effAcc = () => ({ work: 0, run: 0, good: 0, ng: 0, act: 0, tgt: 0, ideal: 0, gIdeal: 0, workT: 0, runT: 0 });
  // Ideal rate (pcs/min): the 100% speed of the Production Capacity master for the machine + Part No. (same as the
  // Dashboard), else the server's target ÷ working minutes (the speed × cavity entered on the records).
  const rateCache = new Map();
  function idealRate(r) {
    const key = `${r[2]}|${r[3]}`;
    // Embedded in the Dashboard (same-origin iframe): use the app's capacity master; standalone: entered speed.
    let g = globalThis; try { if (!g.__JRTL_IDEAL_RATE__ && window.parent !== window && window.parent.__JRTL_IDEAL_RATE__) g = window.parent; } catch {}
    const f = g.__JRTL_IDEAL_RATE__, cap = g.__JRTL_CAPACITY_CONTEXT__ || g.__JRTL_CAPACITY__ || null;
    let hit = rateCache.get(key);
    if (!hit || hit.cap !== cap) {
      const [partNo, productName] = data.parts[r[3]] || [];
      let v = 0;
      // No machineSpeed passed, so this is non-zero only when the capacity master matched.
      try { if (f) v = Number(f({ machineName: data.machines[r[2]], machineId: data.machines[r[2]], partNo, productName, step: "-", workMinutes: 480, normalMinutes: 480 })) || 0; } catch {}
      hit = { cap, v }; rateCache.set(key, hit);
    }
    return hit.v > 0 ? hit.v : r[7] > 0 && r[9] > 0 ? r[9] / r[7] : 0;
  }
  function effAdd(s, r) {
    s.work += r[7]; s.run += r[8]; s.good += r[4]; s.ng += r[5]; s.act += r[4] + r[5] + r[6];
    if (r[9] > 0) s.tgt += r[9];
    const q = idealRate(r);
    if (q > 0) { s.ideal += (r[4] + r[5] + r[6]) / q; s.gIdeal += r[4] / q; s.workT += r[7]; s.runT += r[8]; }
  }
  const pctTxt = (v, d = 1) => (v == null ? "—" : `${fmt(v, d)}%`);
  const heatColor = (v) => {
    const t = Math.max(0, Math.min(1, v / 100)), a = [238, 244, 251], b = [29, 79, 145];
    return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(",")})`;
  };
  function effTip(name, period, s) {
    return `<b>${esc(name)}${period ? ` · ${esc(period)}` : ""}</b>OEE <b style="display:inline">${pctTxt(EFF.oee.f(s))}</b><br>เดินเครื่อง / Availability ${pctTxt(EFF.a.f(s))}<br>ความเร็ว / Performance ${pctTxt(EFF.p.f(s))}<br>คุณภาพ / Quality ${pctTxt(EFF.q.f(s), 2)}<div class="f">เวลาตามแผน / Planned (ไม่รวมหยุดตามแผน / excl. planned stop) ${fmt(s.work / 60, 1)} ชม. / h · เดินเครื่อง / Running ${fmt(s.run / 60, 1)} ชม. / h<br>ผลิตจริง / Actual ${fmt(s.act)} · เป้า / Target ${fmt(s.tgt)} ชิ้น / pcs<br>FG ${fmt(s.good)} · NG ${fmt(s.ng)}</div>`;
  }
  function renderEff(rows, keys, P, cats) {
    const m = EFF[state.eff] || EFF.oee;
    const idx = new Map(keys.map((k, i) => [k, i]));
    const all = effAcc(), per = keys.map(effAcc), byM = new Map();
    rows.forEach((r) => {
      const i = idx.get(P.key(r[0]));
      if (i == null) return;
      const name = data.machines[r[2]];
      if (!byM.has(name)) byM.set(name, { s: effAcc(), per: keys.map(effAcc) });
      const mm = byM.get(name);
      [all, per[i], mm.s, mm.per[i]].forEach((s) => effAdd(s, r));
    });
    document.querySelectorAll("#a-eff button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.m === state.eff)));
    $("a-eff-kpis").innerHTML = Object.entries(EFF).map(([k, e]) => `<button type="button" data-m="${k}" aria-pressed="${k === state.eff}"><span>${e.th} / ${e.en}</span><strong>${pctTxt(e.f(all))}</strong></button>`).join("");
    const label = `${m.th} / ${m.en}`;
    const list = [...byM.entries()].map(([k, v]) => [k, v, m.f(v.s)]).filter((x) => x[2] != null).sort((a, b) => b[2] - a[2]);
    const avg = m.f(all);
    $("h-eff-machine").textContent = `${label} แยกเครื่อง เรียงจากมากไปน้อย / by machine, highest first`;
    const top = Math.max(100, ...list.map((x) => x[2]));
    chart($("c-eff-machine"), {
      title: `${label} by machine`, cats: list.map((x) => x[0]), yMax: top > 100 ? niceMax(top / 4) * 4 : 100,
      stacks: [{ name: label, color: css("--fg"), values: list.map((x) => Math.min(100, x[2])) }, { name: "over", color: "#f08a24", values: list.map((x) => Math.max(0, x[2] - 100)) }],
      lines: avg != null ? [{ name: "avg", color: css("--avg"), values: list.map(() => avg), dash: true }] : [],
      legend: [{ name: label, color: css("--fg") }, { name: "เกิน 100% / Over 100%", color: "#f08a24" }, { name: `เฉลี่ย / Average ${pctTxt(avg)}`, color: css("--avg"), kind: "dash" }],
      yFmt: (v, d) => `${fmt(v, d)}%`,
      valueLabel: (i) => (list.length <= 24 ? fmt(list[i][2], 0) : null),
      tip: (i) => effTip(list[i][0], "", list[i][1].s),
    });
    const trend = per.map((s) => m.f(s));
    $("h-eff-trend").textContent = `${label} ตามช่วง (รวมเครื่องที่เลือก) / by period (selected machines)`;
    chart($("c-eff-trend"), {
      title: `${label} trend`, cats,
      yMax: Math.max(100, ...trend.filter((v) => v != null)) > 100 ? niceMax(Math.max(...trend.filter((v) => v != null)) / 4) * 4 : 100,
      lines: [{ name: label, color: css("--s1"), values: trend, dots: true }, ...(avg != null ? [{ name: "avg", color: css("--avg"), values: per.map(() => avg), dash: true }] : [])],
      legend: [{ name: label, color: css("--s1"), kind: "line" }, { name: `เฉลี่ย / Average ${pctTxt(avg)}`, color: css("--avg"), kind: "dash" }],
      yFmt: (v, d) => `${fmt(v, d)}%`,
      tip: (i) => effTip(state.machine || "ทุกเครื่อง / All machines", cats[i], per[i]),
    });
    if (!trend.some((v) => v != null)) $("c-eff-trend").innerHTML = `<div class="pa-empty">ไม่มีข้อมูลในช่วงที่เลือก / No data in this range</div>`;

    // Heatmap: machine × period.
    const machines = [...byM.keys()].sort(natural);
    const unit = { day: "วัน / Day", week: "สัปดาห์ / Week", month: "เดือน / Month", quarter: "ไตรมาส / Quarter", year: "ปี / Year" }[state.period];
    $("h-eff-heat").textContent = `${label} รายเครื่อง × ราย${unit.split(" / ")[0]} / by machine × ${unit.split(" / ")[1].toLowerCase()}`;
    const heat = $("c-eff-heat");
    heat._eff = { machines, byM, cats };
    heat.innerHTML = machines.length ? `<table><thead><tr><th>เครื่อง / Machine</th>${cats.map((c) => `<th>${esc(c)}</th>`).join("")}<th>รวม / All</th></tr></thead><tbody>${machines.map((name, r) => {
      const v = byM.get(name);
      const cell = (s, c) => { const x = m.f(s); return x == null ? `<td class="c none" data-r="${r}" data-c="${c}">—</td>` : `<td class="c${x > 100 ? " over" : ""}" data-r="${r}" data-c="${c}" style="background:${heatColor(x)};color:${x > 58 ? "#fff" : "#16324f"}">${fmt(x, 0)}</td>`; };
      return `<tr><td>${esc(name)}</td>${v.per.map((s, c) => cell(s, c)).join("")}${cell(v.s, -1)}</tr>`;
    }).join("")}</tbody></table>` : `<div class="pa-empty" style="height:80px">ไม่มีข้อมูลในช่วงที่เลือก / No data in this range</div>`;
    if (machines.length) heat.insertAdjacentHTML("beforeend", `<div class="pa-heat-legend" style="padding:0 8px 8px"><span>0%</span><span class="ramp"></span><span>100%</span><span class="ov"></span><span>เกิน 100% / Over 100%</span><span>— ไม่มีการผลิต / No production</span></div>`);

    $("t-eff").innerHTML = `<table><thead><tr><th>เครื่อง / Machine</th><th>ชม. ตามแผน / Planned h</th><th>ชม. เดินเครื่อง / Running h</th><th>เดินเครื่อง / A %</th><th>ความเร็ว / P %</th><th>คุณภาพ / Q %</th><th>OEE %</th><th>ผลิตจริง / Actual</th><th>เป้า / Target</th></tr></thead><tbody>${machines.map((name) => { const s = byM.get(name).s; return `<tr><td>${esc(name)}</td><td>${fmt(s.work / 60, 1)}</td><td>${fmt(s.run / 60, 1)}</td><td>${fmt(EFF.a.f(s), 1)}</td><td>${fmt(EFF.p.f(s), 1)}</td><td>${fmt(EFF.q.f(s), 2)}</td><td>${fmt(EFF.oee.f(s), 1)}</td><td>${fmt(s.act)}</td><td>${fmt(s.tgt)}</td></tr>`; }).join("")}</tbody></table>`;
    return { all, list, machines, byM, label };
  }

  // ---------- render ----------
  let last = null;
  function render() {
    if (!data) return;
    const [from, to] = resolveRange();
    if (state.range !== "custom") { $("a-from").value = from; $("a-to").value = to; }
    const rows = filtered(from, to);
    const P = PERIODS[state.period];
    const keys = periodKeys(from, to, state.period);
    const idx = new Map(keys.map((k, i) => [k, i]));
    const per = keys.map(() => ({ fg: 0, ng: 0, work: 0 }));
    const byMachine = new Map();
    let fg = 0, ng = 0, work = 0;
    rows.forEach((r) => {
      const i = idx.get(P.key(r[0]));
      if (i == null) return;
      per[i].fg += r[4]; per[i].ng += r[5]; per[i].work += r[7];
      fg += r[4]; ng += r[5]; work += r[7];
      const name = data.machines[r[2]];
      if (!byMachine.has(name)) byMachine.set(name, { fg: 0, ng: 0, work: 0, per: keys.map(() => ({ fg: 0, ng: 0 })) });
      const mm = byMachine.get(name);
      mm.fg += r[4]; mm.ng += r[5]; mm.work += r[7]; mm.per[i].fg += r[4]; mm.per[i].ng += r[5];
    });
    const cats = keys.map(P.label);
    const withData = per.filter((p) => p.fg + p.ng > 0).length;
    const avgOut = withData ? (fg + ng) / withData : null;
    const ngAvg = pct(ng, fg + ng);
    const unit = { day: "วัน / day", week: "สัปดาห์ / week", month: "เดือน / month", quarter: "ไตรมาส / quarter", year: "ปี / year" }[state.period];
    const filterText = [state.machine || "ทุกเครื่อง / All machines", state.part || "ทุกรุ่น / All parts", state.shift === "d" ? "กลางวัน / Day" : state.shift === "n" ? "กลางคืน / Night" : "ทุกกะ / All shifts"].join(" · ");
    last = { yieldMin: 0, from, to, cats, per, byMachine, fg, ng, work, avgOut, ngAvg, unit, filterText };
    last.eff = renderEff(rows, keys, P, cats);

    $("a-kpis").innerHTML = [
      ["ยอดดี FG / Good", fmt(fg), "ชิ้น / pcs", css("--fg")],
      ["NG", fmt(ng), "ชิ้น / pcs", css("--ng")],
      ["% Yield", fg + ng ? fmt(pct(fg, fg + ng), 2) + "%" : "—", "FG ÷ (FG + NG)"],
      ["% NG", fg + ng ? fmt(ngAvg, 2) + "%" : "—", "NG ÷ (FG + NG)"],
      ["ชั่วโมงเครื่อง / Machine hours", fmt(work / 60, 1), "ชม. / h", css("--hours")],
      [`เฉลี่ยต่อ${unit.split(" / ")[0]} / Avg per ${unit.split(" / ")[1]}`, fmt(avgOut), `ชิ้น (FG + NG) · ${withData} ${unit}`],
    ].map(([a, b, c, color]) => `<div class="pa-kpi"><span>${color ? `<i style="background:${color}"></i>` : ""}${a}</span><strong>${b}</strong><small>${c}</small></div>`).join("");

    // 1. yield by machine
    const machines = [...byMachine.entries()].filter(([, v]) => v.fg + v.ng > 0).sort((a, b) => natural(a[0], b[0]));
    const yields = machines.map(([, v]) => pct(v.fg, v.fg + v.ng));
    const minYield = Math.min(...yields);
    const yieldMin = [96, 92, 90, 80, 60, 0].find((v) => v <= minYield - 0.5) ?? 0;
    last.yieldMin = yieldMin;
    $("n-yield").textContent = yieldMin ? `แกนเริ่มที่ ${yieldMin}% เพื่อให้เห็นความต่าง / Axis starts at ${yieldMin}% to show the differences · ` : "";
    chart($("c-yield"), {
      title: "% Yield by machine", yMin: yieldMin,
      cats: machines.map(([k]) => k),
      stacks: [{ name: "% Yield", color: css("--fg"), values: machines.map(([, v]) => pct(v.fg, v.fg + v.ng)) }],
      yMax: 100, yFmt: (v, d) => `${fmt(v, d)}%`,
      valueLabel: (i) => (machines.length <= 24 ? fmt(pct(machines[i][1].fg, machines[i][1].fg + machines[i][1].ng), 1) : null),
      tip: (i) => { const [k, v] = machines[i]; return `<b>${esc(k)}</b>FG ${fmt(v.fg)} · NG ${fmt(v.ng)} ชิ้น / pcs<br>% Yield <b style="display:inline">${fmt(pct(v.fg, v.fg + v.ng), 2)}%</b><br>ชั่วโมงเครื่อง / Machine hours ${fmt(v.work / 60, 1)}<div class="f">${fmt(v.fg)} ÷ ${fmt(v.fg + v.ng)} × 100</div>`; },
    });

    // 2. output by period + machine hours
    const outTip = (i) => { const p = per[i]; return `<b>${esc(cats[i])}</b><i style="background:${css("--fg")}"></i>FG ${fmt(p.fg)} ชิ้น / pcs<br><i style="background:${css("--ng")}"></i>NG ${fmt(p.ng)} ชิ้น / pcs<br>รวม / Total ${fmt(p.fg + p.ng)} · % NG ${fmt(pct(p.ng, p.fg + p.ng), 2)}%<br>ชั่วโมงเครื่อง / Machine hours ${fmt(p.work / 60, 1)}<div class="f">เฉลี่ย / Average ${fmt(avgOut)} ชิ้น / pcs ต่อ${unit.split(" / ")[0]}</div>`; };
    chart($("c-output"), {
      title: "Output by period",
      cats,
      stacks: [{ name: "FG", color: css("--fg"), values: per.map((p) => p.fg) }, { name: "NG", color: css("--ng"), values: per.map((p) => p.ng) }],
      lines: avgOut ? [{ name: "avg", color: css("--avg"), values: per.map(() => avgOut), dash: true }] : [],
      legend: [{ name: "FG (ยอดดี / good)", color: css("--fg") }, { name: "NG", color: css("--ng") }, { name: `เฉลี่ย / Average ${fmt(avgOut)}`, color: css("--avg"), kind: "dash" }],
      tip: outTip,
    });
    chart($("c-hours"), {
      title: "Machine hours", cats,
      stacks: [{ name: "h", color: css("--hours"), values: per.map((p) => p.work / 60) }],
      yFmt: (v) => fmt(v), tip: outTip,
    });
    $("t-output").innerHTML = `<table><thead><tr><th>ช่วง / Period</th><th>FG</th><th>NG</th><th>รวม / Total</th><th>% NG</th><th>% Yield</th><th>ชม. เครื่อง / Machine h</th></tr></thead><tbody>${per.map((p, i) => `<tr><td>${esc(cats[i])}</td><td>${fmt(p.fg)}</td><td>${fmt(p.ng)}</td><td>${fmt(p.fg + p.ng)}</td><td>${fmt(pct(p.ng, p.fg + p.ng), 2)}</td><td>${fmt(pct(p.fg, p.fg + p.ng), 2)}</td><td>${fmt(p.work / 60, 1)}</td></tr>`).join("")}</tbody></table>`;

    // 3. NG rate trend
    const rate = per.map((p) => pct(p.ng, p.fg + p.ng));
    chart($("c-ngrate"), {
      title: "NG rate trend", cats,
      lines: [{ name: "% NG", color: css("--s2"), values: rate, dots: true }, ...(ngAvg != null ? [{ name: "avg", color: css("--avg"), values: per.map(() => ngAvg), dash: true }] : [])],
      legend: [{ name: "% NG", color: css("--s2"), kind: "line" }, { name: `เฉลี่ย / Average ${fmt(ngAvg, 2)}%`, color: css("--avg"), kind: "dash" }],
      yFmt: (v, d) => `${fmt(v, d)}%`,
      tip: (i) => `<b>${esc(cats[i])}</b>% NG <b style="display:inline">${fmt(rate[i], 2)}%</b><br>NG ${fmt(per[i].ng)} · FG ${fmt(per[i].fg)} ชิ้น / pcs<div class="f">${fmt(per[i].ng)} ÷ ${fmt(per[i].fg + per[i].ng)} × 100</div>`,
    });

    // 4. NG trend by machine (top 5 by NG pieces)
    const top = [...byMachine.entries()].filter(([, v]) => v.ng > 0).sort((a, b) => b[1].ng - a[1].ng).slice(0, 5);
    const colors = top.map((_, i) => css(SERIES[i]));
    chart($("c-ngmachine"), {
      title: "NG trend by machine", cats,
      lines: top.map(([k, v], j) => ({ name: k, color: colors[j], values: v.per.map((p, i) => (per[i].fg + per[i].ng ? pct(p.ng, per[i].fg + per[i].ng) : null)), dots: true })),
      legend: top.map(([k, v], j) => ({ name: `${k} · NG ${fmt(v.ng)}`, color: colors[j], kind: "line" })),
      yFmt: (v, d) => `${fmt(v, d)}%`,
      tip: (i) => { const tot = per[i].fg + per[i].ng; return `<b>${esc(cats[i])}</b>${top.map(([k, v], j) => { const p = v.per[i]; return `<i style="background:${colors[j]}"></i>${esc(k)}: ${tot ? `${fmt(pct(p.ng, tot), 3)}% · ${fmt(p.ng)} ชิ้น / pcs` : "ไม่ผลิต / no output"}`; }).join("<br>")}<div class="f">ยอดผลิตรวมช่วงนี้ / Total output ${fmt(tot)} ชิ้น / pcs<br>% = NG ของเครื่อง ÷ ยอดผลิตรวม × 100 / machine NG ÷ total output × 100${top[0] && tot ? `<br>เช่น / e.g. ${esc(top[0][0])}: ${fmt(top[0][1].per[i].ng)} ÷ ${fmt(tot)} × 100 = ${fmt(pct(top[0][1].per[i].ng, tot), 3)}%` : ""}</div>`; },
    });
    if (!top.length) $("c-ngmachine").innerHTML = `<div class="pa-empty">ไม่มี NG ในช่วงที่เลือก / No NG in this range</div>`;
  }

  // ---------- PowerPoint ----------
  async function exportPptx() {
    if (!last || !window.PptxGenJS) return;
    const b = $("a-pptx"); b.disabled = true;
    try {
      const L = last, F = "Tahoma", NAVY = "0F2A44", INK = "16324F", MUTED = "5D758C";
      const hex = (v) => v.replace("#", "").toUpperCase();
      const pres = new window.PptxGenJS();
      pres.layout = "LAYOUT_WIDE";
      pres.title = "JRTL-PS Production analytics";
      const rangeText = `${L.from} – ${L.to} · ${L.filterText}`;
      const slideTitle = (s, th, en) => {
        s.addText([{ text: th, options: { bold: true, fontSize: 26, color: INK } }, { text: `  /  ${en}`, options: { fontSize: 18, color: MUTED } }], { x: 0.5, y: 0.3, w: 12.3, h: 0.7, fontFace: F, isTextBox: true, margin: 0 });
        s.addText(rangeText, { x: 0.5, y: 0.95, w: 12.3, h: 0.35, fontFace: F, fontSize: 12, color: MUTED, isTextBox: true, margin: 0 });
      };
      const base = { fontFace: F, catAxisLabelFontFace: F, valAxisLabelFontFace: F, legendFontFace: F, dataLabelFontFace: F, catAxisLabelColor: MUTED, valAxisLabelColor: MUTED, catAxisLabelFontSize: 10, valAxisLabelFontSize: 10, valGridLine: { color: "E6EEF6", size: 1 }, catGridLine: { style: "none" }, x: 0.5, y: 1.45, w: 12.3, h: 5.6 };

      let s = pres.addSlide(); s.background = { color: NAVY };
      s.addText("JRTL PRODUCTION SYSTEM", { x: 0.7, y: 2.0, w: 11.9, h: 0.4, fontFace: F, fontSize: 14, color: "A9C6E4", bold: true, isTextBox: true, margin: 0 });
      s.addText("วิเคราะห์การผลิต / Production analytics", { x: 0.7, y: 2.5, w: 11.9, h: 1.0, fontFace: F, fontSize: 38, color: "FFFFFF", bold: true, isTextBox: true, margin: 0 });
      s.addText(rangeText, { x: 0.7, y: 3.6, w: 11.9, h: 0.5, fontFace: F, fontSize: 16, color: "CFE0F1", isTextBox: true, margin: 0 });

      s = pres.addSlide(); slideTitle(s, "สรุปภาพรวม", "Summary");
      const kpis = [["ยอดดี FG / Good", fmt(L.fg), "ชิ้น / pcs"], ["NG", fmt(L.ng), "ชิ้น / pcs"], ["% Yield", fmt(pct(L.fg, L.fg + L.ng), 2) + "%", "FG ÷ (FG + NG)"], ["% NG", fmt(L.ngAvg, 2) + "%", "NG ÷ (FG + NG)"], ["ชั่วโมงเครื่อง / Machine hours", fmt(L.work / 60, 1), "ชม. / h"], ["เฉลี่ยต่อช่วง / Avg per period", fmt(L.avgOut), `ชิ้น / pcs ต่อ ${L.unit}`]];
      kpis.forEach(([a, v, u], i) => {
        const x = 0.5 + (i % 3) * 4.15, y = 1.7 + Math.floor(i / 3) * 2.6;
        s.addShape(pres.ShapeType.roundRect, { x, y, w: 3.9, h: 2.3, fill: { color: "F2F6FA" }, line: { color: "D6E3F0" }, rectRadius: 0.12 });
        s.addText(a, { x: x + 0.25, y: y + 0.2, w: 3.4, h: 0.4, fontFace: F, fontSize: 14, color: MUTED, bold: true, isTextBox: true, margin: 0 });
        s.addText(v, { x: x + 0.25, y: y + 0.7, w: 3.4, h: 0.9, fontFace: F, fontSize: 36, color: INK, bold: true, isTextBox: true, margin: 0 });
        s.addText(u, { x: x + 0.25, y: y + 1.65, w: 3.4, h: 0.4, fontFace: F, fontSize: 12, color: MUTED, isTextBox: true, margin: 0 });
      });

      const ms = [...L.byMachine.entries()].filter(([, v]) => v.fg + v.ng > 0).sort((a, b) => natural(a[0], b[0]));
      if (ms.length) {
        s = pres.addSlide(); slideTitle(s, "% Yield แยกเครื่อง", "% Yield by machine");
        s.addChart(pres.ChartType.bar, [{ name: "% Yield", labels: ms.map(([k]) => k), values: ms.map(([, v]) => +pct(v.fg, v.fg + v.ng).toFixed(2)) }],
          { ...base, barDir: "col", chartColors: [hex(css("--fg"))], showValue: ms.length <= 20, dataLabelPosition: "outEnd", dataLabelFormatCode: "0.0", dataLabelFontSize: 10, valAxisMaxVal: 100, valAxisMinVal: L.yieldMin, showLegend: false });
      }
      s = pres.addSlide(); slideTitle(s, "ยอดผลิตตามช่วง", "Output by period");
      s.addChart(pres.ChartType.bar, [{ name: "FG", labels: L.cats, values: L.per.map((p) => p.fg) }, { name: "NG", labels: L.cats, values: L.per.map((p) => p.ng) }],
        { ...base, h: 5.2, barDir: "col", barGrouping: "stacked", chartColors: [hex(css("--fg")), hex(css("--ng"))], showLegend: true, legendPos: "t", legendFontSize: 11, valAxisLabelFormatCode: "#,##0" });
      s.addText(`เฉลี่ย / Average ${fmt(L.avgOut)} ชิ้น / pcs ต่อ ${L.unit}`, { x: 0.5, y: 6.75, w: 12.3, h: 0.4, fontFace: F, fontSize: 13, color: INK, bold: true, isTextBox: true, margin: 0 });

      s = pres.addSlide(); slideTitle(s, "% NG ตามช่วง", "NG rate trend");
      s.addChart(pres.ChartType.line, [{ name: "% NG", labels: L.cats, values: L.per.map((p) => +(pct(p.ng, p.fg + p.ng) || 0).toFixed(2)) }, { name: `เฉลี่ย / Average ${fmt(L.ngAvg, 2)}%`, labels: L.cats, values: L.cats.map(() => +(L.ngAvg || 0).toFixed(2)) }],
        { ...base, chartColors: [hex(css("--s2")), hex(css("--avg"))], lineSize: 2, lineDataSymbolSize: 6, showLegend: true, legendPos: "t", legendFontSize: 11, valAxisLabelFormatCode: "0.0" });

      const top = [...L.byMachine.entries()].filter(([, v]) => v.ng > 0).sort((a, b) => b[1].ng - a[1].ng).slice(0, 5);
      if (top.length) {
        s = pres.addSlide(); slideTitle(s, "Trend NG แยกเครื่อง (5 อันดับ)", "NG trend by machine (top 5)");
        s.addChart(pres.ChartType.line, top.map(([k, v]) => ({ name: k, labels: L.cats, values: v.per.map((p, i) => +(pct(p.ng, L.per[i].fg + L.per[i].ng) || 0).toFixed(3)) })),
          { ...base, chartColors: SERIES.slice(0, top.length).map((v) => hex(css(v))), lineSize: 2, lineDataSymbolSize: 6, showLegend: true, legendPos: "t", legendFontSize: 11, valAxisLabelFormatCode: "0.0" });
      }
      const E = L.eff;
      if (E?.list.length) {
        s = pres.addSlide(); slideTitle(s, `${E.label.split(" / ")[0]} แยกเครื่อง`, `${E.label.split(" / ")[1]} by machine`);
        s.addChart(pres.ChartType.bar, [{ name: E.label, labels: E.list.map((x) => x[0]), values: E.list.map((x) => +x[2].toFixed(1)) }],
          { ...base, barDir: "col", chartColors: [hex(css("--fg"))], showValue: E.list.length <= 20, dataLabelPosition: "outEnd", dataLabelFormatCode: "0", dataLabelFontSize: 10, valAxisMinVal: 0, showLegend: false, valAxisLabelFormatCode: "0" });
        const eh = ["เครื่อง / Machine", "เดินเครื่อง / A %", "ความเร็ว / P %", "คุณภาพ / Q %", "OEE %", "ชม. ตามแผน / Planned h"].map((t) => ({ text: t, options: { bold: true, color: "FFFFFF", fill: { color: NAVY } } }));
        const eb = E.machines.map((k, i) => { const v = E.byM.get(k).s; return [k, fmt(EFF.a.f(v), 1), fmt(EFF.p.f(v), 1), fmt(EFF.q.f(v), 2), fmt(EFF.oee.f(v), 1), fmt(v.work / 60, 1)].map((t, j) => ({ text: t, options: { align: j ? "right" : "left", fill: { color: i % 2 ? "F5F9FD" : "FFFFFF" } } })); });
        for (let i = 0; i < eb.length; i += 14) {
          s = pres.addSlide(); slideTitle(s, "ประสิทธิภาพเครื่องแยกเครื่อง", "Machine efficiency by machine");
          s.addTable([eh, ...eb.slice(i, i + 14)], { x: 0.5, y: 1.45, w: 12.3, fontFace: F, fontSize: 12, color: INK, border: { type: "solid", color: "D6E3F0", pt: 0.75 }, rowH: 0.36 });
        }
      }
      if (ms.length) {
        const head = ["เครื่อง / Machine", "FG", "NG", "% Yield", "% NG", "ชม. เครื่อง / Machine h"].map((t) => ({ text: t, options: { bold: true, color: "FFFFFF", fill: { color: NAVY } } }));
        const body = ms.map(([k, v], i) => [k, fmt(v.fg), fmt(v.ng), fmt(pct(v.fg, v.fg + v.ng), 2), fmt(pct(v.ng, v.fg + v.ng), 2), fmt(v.work / 60, 1)].map((t, j) => ({ text: t, options: { align: j ? "right" : "left", fill: { color: i % 2 ? "F5F9FD" : "FFFFFF" } } })));
        for (let i = 0; i < body.length; i += 14) {
          s = pres.addSlide(); slideTitle(s, "สรุปแยกเครื่อง", "By machine");
          s.addTable([head, ...body.slice(i, i + 14)], { x: 0.5, y: 1.45, w: 12.3, fontFace: F, fontSize: 12, color: INK, border: { type: "solid", color: "D6E3F0", pt: 0.75 }, rowH: 0.36 });
        }
      }
      await pres.writeFile({ fileName: `JRTL-production-${L.from}_${L.to}.pptx` });
    } catch (e) {
      alert(`สร้าง PowerPoint ไม่สำเร็จ / Could not create PowerPoint\n${e.message}`);
    } finally { b.disabled = false; }
  }

  // ---------- load ----------
  function fillFilters() {
    const sel = $("a-machine");
    sel.innerHTML = `<option value="">ทุกเครื่อง / All machines</option>` + [...data.machines].sort(natural).map((m) => `<option>${esc(m)}</option>`).join("");
    sel.value = data.machines.includes(state.machine) ? state.machine : "";
    state.machine = sel.value;
    $("a-parts").innerHTML = data.parts.map(([no, name]) => `<option value="${esc(no)}">${esc(name)}</option>`).join("");
  }
  function setData(d, note) {
    data = d;
    const t = new Date(d.generatedAt || Date.now());
    $("a-updated").textContent = `${note || "อัปเดต / Updated"} ${t.toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" })}`;
    fillFilters();
    render();
  }
  async function load(refresh) {
    $("a-refresh").disabled = true;
    $("a-updated").textContent = data ? "กำลังอัปเดต… อาจใช้เวลาถึง 1 นาที / Updating… may take up to a minute" : "กำลังโหลด… อาจใช้เวลาถึง 1 นาที / Loading… may take up to a minute";
    try {
      const res = await fetch(`${API}?action=productionDaily${refresh ? "&refresh=1" : ""}&t=${Date.now()}`, { cache: "no-store" });
      const body = await res.json();
      if (!body.ok || !Array.isArray(body.rows)) throw new Error(body.error || "bad response");
      try { localStorage.setItem(CACHE, JSON.stringify(body)); } catch {}
      setData(body);
    } catch (e) {
      $("a-updated").textContent = data ? "อัปเดตไม่สำเร็จ แสดงข้อมูลล่าสุดที่มี / Update failed — showing the last data" : "โหลดไม่สำเร็จ กดรีเฟรช / Failed to load — press Refresh";
      if (!data) $("a-kpis").innerHTML = `<div class="pa-kpi"><span>${esc(e.message)}</span></div>`;
    } finally { $("a-refresh").disabled = false; }
  }

  function init() {
    $("a-range").value = state.range;
    $("a-shift").value = state.shift;
    $("a-part").value = state.part;
    if (state.range === "custom") { $("a-from").value = state.from; $("a-to").value = state.to; }
    const seg = () => document.querySelectorAll("#a-period button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.p === state.period)));
    seg();
    document.querySelectorAll("#a-period button").forEach((b) => b.addEventListener("click", () => { state.period = b.dataset.p; seg(); save(); render(); }));
    $("a-range").addEventListener("change", (e) => { state.range = e.target.value; if (state.range === "custom") { state.from = $("a-from").value; state.to = $("a-to").value; } save(); render(); });
    ["a-from", "a-to"].forEach((id) => $(id).addEventListener("change", () => { state.range = "custom"; $("a-range").value = "custom"; state.from = $("a-from").value; state.to = $("a-to").value; save(); render(); }));
    $("a-machine").addEventListener("change", (e) => { state.machine = e.target.value; save(); render(); });
    $("a-shift").addEventListener("change", (e) => { state.shift = e.target.value; save(); render(); });
    let timer = 0;
    $("a-part").addEventListener("input", (e) => { clearTimeout(timer); timer = setTimeout(() => { state.part = e.target.value; save(); render(); }, 250); });
    $("a-refresh").addEventListener("click", () => load(true));
    const pickEff = (e) => { const b = e.target.closest("button[data-m]"); if (!b) return; state.eff = b.dataset.m; save(); render(); };
    $("a-eff").addEventListener("click", pickEff);
    $("a-eff-kpis").addEventListener("click", pickEff);
    const heat = $("c-eff-heat");
    heat.addEventListener("pointermove", (e) => {
      const td = e.target.closest("td.c"), h = heat._eff;
      if (!td || !h) { hideTip(); return; }
      const v = h.byM.get(h.machines[+td.dataset.r]), c = +td.dataset.c;
      showTip(e, effTip(h.machines[+td.dataset.r], c < 0 ? "รวมทั้งช่วง / Whole range" : h.cats[c], c < 0 ? v.s : v.per[c]));
    });
    heat.addEventListener("pointerleave", hideTip);
    $("a-pptx").addEventListener("click", exportPptx);
    document.querySelectorAll(".pa-card").forEach((card) => window.ChartDrawTool?.attach(card, card.querySelector(".pa-card-tools")));
    // Redraw on width changes only: inside the dashboard the frame's height follows the page.
    let rt = 0, lastW = innerWidth;
    addEventListener("resize", () => { if (innerWidth === lastW) return; lastW = innerWidth; clearTimeout(rt); rt = setTimeout(render, 150); });
    // embed=1: shown inside the dashboard (dashboard-2h-monitor.js) and reports its height.
    if (new URLSearchParams(location.search).get("embed") === "1" && parent !== window) {
      document.documentElement.classList.add("pa-embed");
      document.querySelectorAll(".pa-top a").forEach((a) => { a.target = "_blank"; a.rel = "noopener"; });
      const tell = () => { try { parent.postMessage({ type: "jrtl-analytics", height: Math.ceil(document.querySelector(".pa").getBoundingClientRect().height) + 2 }, location.origin); } catch {} };
      new ResizeObserver(tell).observe(document.querySelector(".pa")); tell();
    }
    try { const cached = JSON.parse(localStorage.getItem(CACHE) || "null"); if (cached?.rows) setData(cached, "ข้อมูลล่าสุด / Last data"); } catch {}
    load(false);
  }
  init();
})();
