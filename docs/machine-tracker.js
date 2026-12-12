// Machine performance tracker: per machine (or all machines) by month, week or day —
// output vs target, OEE (A × Q), and actual run time vs downtime, plus a machine comparison table.
// Relies on the shared helpers published by dashboard-overview.js (globalThis.__PD__).
(() => {
  const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const PERIODS = { month: { n: 12, label: "รายเดือน", unit: "12 เดือน" }, week: { n: 12, label: "รายสัปดาห์", unit: "12 สัปดาห์" }, day: { n: 31, label: "รายวัน", unit: "31 วัน" } };
  const GROUPS = [
    ["เครื่องปั๊ม", (n) => /^(?:[1-9]|1[0-3])\s*#/.test(n)],
    ["Bending / SW7 / SW8 / Tapping / Riveting", (n) => /^(?:Bending|SW\s*7|SW\s*8|Tapping|Riveting|BD\d|TP\d)/i.test(n)],
    ["Welding RW / SW / RV", (n) => /^(?:#?\s*\d\s*RW|RW\s*\d|SW\s*#?\s*[1-6]\b|RV\s*\d)/i.test(n)],
    ["CNC", (n) => /CNC/i.test(n)],
  ];
  const state = { machine: "", period: "month", shift: "all", end: "", bucket: null, sort: "attain", sortDir: 1, sig: "" };
  let prepared = { src: null, rev: null, rows: [] };

  const H = () => globalThis.__PD__;
  const pad = (v) => String(v).padStart(2, "0");
  const iso = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const parse = (s) => new Date(s + "T00:00:00Z");
  const mondayOf = (s) => { const d = parse(s); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return iso(d); };
  const isoWeek = (s) => { const d = parse(s); d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7)); const y = new Date(Date.UTC(d.getUTCFullYear(), 0, 4)); return 1 + Math.round(((d - y) / 864e5 - 3 + ((y.getUTCDay() + 6) % 7)) / 7); };
  const keyOf = (date, period) => period === "month" ? date.slice(0, 7) : period === "week" ? mondayOf(date) : date;
  const windowKeys = (end, period) => {
    const keys = [];
    if (period === "month") { const d = parse(end.slice(0, 7) + "-01"); for (let i = 0; i < 12; i++) { keys.unshift(iso(d).slice(0, 7)); d.setUTCMonth(d.getUTCMonth() - 1); } }
    else if (period === "week") { const d = parse(mondayOf(end)); for (let i = 0; i < 12; i++) { keys.unshift(iso(d)); d.setUTCDate(d.getUTCDate() - 7); } }
    else { const d = parse(end); for (let i = 0; i < 31; i++) { keys.unshift(iso(d)); d.setUTCDate(d.getUTCDate() - 1); } }
    return keys;
  };
  const labelOf = (key, period) => {
    if (period === "month") return [TH_MONTHS[+key.slice(5, 7) - 1], key.slice(2, 4)];
    if (period === "week") { const e = parse(key); e.setUTCDate(e.getUTCDate() + 6); return ["W" + isoWeek(key), `${+key.slice(8)}/${+key.slice(5, 7)}–${e.getUTCDate()}/${e.getUTCMonth() + 1}`]; }
    return [`${+key.slice(8)}/${+key.slice(5, 7)}`, ""];
  };
  const longLabel = (key, period) => {
    if (period === "month") return `${TH_MONTHS[+key.slice(5, 7) - 1]} ${+key.slice(0, 4) + 543}`;
    if (period === "week") { const [w, r] = labelOf(key, period); return `สัปดาห์ ${w.slice(1)} (${r})`; }
    return key;
  };
  const groupOf = (name) => (GROUPS.find(([, t]) => t(name)) || ["เครื่องอื่น ๆ"])[0];
  const naturalSort = (a, b) => a.localeCompare(b, "th", { numeric: true, sensitivity: "base" });

  // One pass over the logs per data/target revision: keep only the numbers the tracker needs.
  const rows = () => {
    const h = H(); const src = h.allLogs();
    const rev = [globalThis.__JRTL_TARGET_REVISION__ || 0, globalThis.__JRTL_CAPACITY__?.fetchedAt || ""].join("|");
    if (src === prepared.src && rev === prepared.rev) return prepared.rows;
    const limit = h.today();
    const out = [];
    for (const l of src) {
      const date = l.date.slice(0, 10);
      if (date > limit) continue;
      const t = h.targetOf(l), o = h.outputOf(l);
      out.push({ date, machine: String(l.machineName || l.machineId || "ไม่ระบุเครื่อง").trim(), shift: h.shiftOf(l.shift), out: o, good: h.num(l.goodQty), ng: h.num(l.ngQty), run: h.num(l.normalMinutes), down: h.downtimeOf(l), target: t ?? 0, tOut: t === null ? 0 : o, matched: t === null ? 0 : 1 });
    }
    prepared = { src, rev, rows: out };
    return out;
  };
  const empty = () => ({ out: 0, good: 0, ng: 0, run: 0, down: 0, target: 0, tOut: 0, count: 0, matched: 0 });
  const add = (a, r) => { a.out += r.out; a.good += r.good; a.ng += r.ng; a.run += r.run; a.down += r.down; a.target += r.target; a.tOut += r.tOut; a.count++; a.matched += r.matched; };
  const finish = (a) => {
    a.attain = a.target > 0 ? a.tOut / a.target : null;
    a.quality = a.good + a.ng > 0 ? a.good / (a.good + a.ng) : null;
    a.avail = a.run + a.down > 0 ? a.run / (a.run + a.down) : null;
    a.oee = a.quality !== null && a.avail !== null ? a.quality * a.avail : null;
    return a;
  };
  const niceMax = (v) => { if (!(v > 0)) return 1; const p = 10 ** Math.floor(Math.log10(v)); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; };

  // ---------- charts (SVG, one y-axis each) ----------
  const geometry = (width, n) => { const left = 52, right = 16, w = Math.max(320, width); const band = (w - left - right) / n; return { w, left, right, band, x: (i) => left + band * i + band / 2 }; };
  const yAxis = (g, top, h, max, fmtTick) => [0, .25, .5, .75, 1].map((f) => { const y = top + h - f * h; return `<line x1="${g.left}" x2="${g.w - g.right}" y1="${y}" y2="${y}" class="mt-grid${f === 0 ? " mt-base" : ""}"/><text x="${g.left - 8}" y="${y + 4}" class="mt-tick" text-anchor="end">${fmtTick(max * f)}</text>`; }).join("");
  const showLabel = (i, n, step) => i === n - 1 || (i % step === 0 && n - 1 - i >= step);
  const xLabels = (g, keys, period, y, step) => keys.map((k, i) => { if (!showLabel(i, keys.length, step)) return ""; const [a, b] = labelOf(k, period); return `<text x="${g.x(i)}" y="${y}" class="mt-xlabel" text-anchor="middle">${a}</text>${b ? `<text x="${g.x(i)}" y="${y + 13}" class="mt-xsub" text-anchor="middle">${b}</text>` : ""}`; }).join("");
  const hitRects = (g, keys, top, h) => keys.map((k, i) => `<rect class="mt-hit" data-i="${i}" x="${g.left + g.band * i}" y="${top}" width="${g.band}" height="${h}"/>`).join("");
  const labelStep = (g, period) => period === "day" ? Math.max(1, Math.ceil(34 / g.band)) : Math.max(1, Math.ceil((period === "week" ? 58 : 40) / g.band));

  const outputChart = (width, keys, series, period) => {
    const h = H(), g = geometry(width, keys.length), top = 14, ph = 170, max = niceMax(Math.max(...series.map((s) => Math.max(s.out, s.target))) * 1.05);
    const bw = Math.min(30, g.band * .56), y = (v) => top + ph - v / max * ph, step = labelStep(g, period);
    let svg = yAxis(g, top, ph, max, (v) => h.compact(v));
    series.forEach((s, i) => {
      if (s.out > 0) { const y0 = y(s.out), hh = top + ph - y0; svg += `<path class="mt-col mt-bar" data-i="${i}" d="M${g.x(i) - bw / 2},${top + ph} v${-(hh - Math.min(4, hh))} q0,-${Math.min(4, hh)} ${Math.min(4, hh)},-${Math.min(4, hh)} h${bw - 2 * Math.min(4, hh)} q${Math.min(4, hh)},0 ${Math.min(4, hh)},${Math.min(4, hh)} v${hh - Math.min(4, hh)} z"/>`; }
      const ext = Math.max(0, Math.min(5, (g.band - bw) / 2 - 2));
      if (s.target > 0) svg += `<line class="mt-target" x1="${g.x(i) - bw / 2 - ext}" x2="${g.x(i) + bw / 2 + ext}" y1="${y(s.target)}" y2="${y(s.target)}"/>`;
      const st = h.status(s.attain);
      if (s.count && showLabel(i, series.length, step)) svg += `<text x="${g.x(i)}" y="${top + ph + 15}" text-anchor="middle" class="mt-pct pd-${st.cls}-text">${h.apct(s.attain)}</text>`;
    });
    svg += xLabels(g, keys, period, top + ph + 32, step) + hitRects(g, keys, top, ph + 48);
    return `<svg class="mt-svg" viewBox="0 0 ${g.w} ${top + ph + 52}" width="${g.w}" height="${top + ph + 52}" role="img" aria-label="ผลผลิตเทียบเป้าหมาย">${svg}</svg>`;
  };
  const oeeChart = (width, keys, series, period) => {
    const g = geometry(width, keys.length), top = 12, ph = 150, y = (v) => top + ph - v * ph, step = labelStep(g, period);
    let svg = yAxis(g, top, ph, 1, (v) => Math.round(v * 100) + "%");
    const lines = [["avail", "mt-s1", "เดินเครื่อง"], ["quality", "mt-s3", "คุณภาพ"], ["oee", "mt-s2", "OEE"]];
    for (const [key, cls] of lines) {
      let d = "", pen = false;
      series.forEach((s, i) => { const v = s[key]; if (v === null || !s.count) { pen = false; return; } d += `${pen ? "L" : "M"}${g.x(i)},${y(v)}`; pen = true; });
      svg += `<path class="mt-line ${cls}" d="${d}"/>`;
      series.forEach((s, i) => { const v = s[key]; if (v !== null && s.count) svg += `<circle class="mt-dot ${cls}" data-i="${i}" cx="${g.x(i)}" cy="${y(v)}" r="${key === "oee" ? 4 : 3}"/>`; });
    }
    const last = [...series.keys()].reverse().find((i) => series[i].count && series[i].oee !== null);
    if (last !== undefined) svg += `<text x="${g.x(last)}" y="${y(series[last].oee) - 10}" text-anchor="middle" class="mt-value">${Math.round(series[last].oee * 100)}%</text>`;
    svg += xLabels(g, keys, period, top + ph + 18, step) + hitRects(g, keys, top, ph + 32);
    return `<svg class="mt-svg" viewBox="0 0 ${g.w} ${top + ph + 38}" width="${g.w}" height="${top + ph + 38}" role="img" aria-label="OEE เดินเครื่อง และคุณภาพ">${svg}</svg>`;
  };
  const timeChart = (width, keys, series, period) => {
    const h = H(), g = geometry(width, keys.length), top = 12, ph = 150, max = niceMax(Math.max(...series.map((s) => (s.run + s.down) / 60)) * 1.05);
    const bw = Math.min(30, g.band * .56), sc = (v) => v / max * ph, step = labelStep(g, period);
    let svg = yAxis(g, top, ph, max, (v) => h.compact(v));
    series.forEach((s, i) => {
      const run = sc(s.run / 60), down = sc(s.down / 60), base = top + ph;
      if (run > 0) svg += `<rect class="mt-col mt-run" data-i="${i}" x="${g.x(i) - bw / 2}" y="${base - run}" width="${bw}" height="${run}" rx="${down > 0 ? 0 : Math.min(4, run)}"/>`;
      if (down > 0) { const gap = run > 0 ? 2 : 0; svg += `<rect class="mt-col mt-down" data-i="${i}" x="${g.x(i) - bw / 2}" y="${base - run - gap - down}" width="${bw}" height="${down}" rx="${Math.min(4, down)}"/>`; }
    });
    svg += xLabels(g, keys, period, top + ph + 18, step) + hitRects(g, keys, top, ph + 32);
    return `<svg class="mt-svg" viewBox="0 0 ${g.w} ${top + ph + 38}" width="${g.w}" height="${top + ph + 38}" role="img" aria-label="เวลาผลิตจริงและเวลาหยุด">${svg}</svg>`;
  };

  // ---------- render ----------
  const render = (root) => {
    const h = H(); if (!h) return;
    const all = rows();
    const body = root.querySelector(".mt-body");
    if (!all.length) { body.innerHTML = `<p class="pd-empty">กำลังโหลดข้อมูลการผลิต…</p>`; return; }
    const lastDate = all.reduce((m, r) => (r.date > m ? r.date : m), "");
    const end = state.end && state.end <= h.today() ? state.end : lastDate;
    const keys = windowKeys(end, state.period);
    const first = state.period === "month" ? keys[0] + "-01" : keys[0];
    const shiftOk = (r) => state.shift === "all" || r.shift === state.shift;

    // Machine list from the last 13 months.
    const since = h.addDays(lastDate, -400);
    const machineNames = [...new Set(all.filter((r) => r.date >= since).map((r) => r.machine))].sort(naturalSort);
    if (state.machine && !machineNames.includes(state.machine)) state.machine = "";
    const select = root.querySelector(".mt-machine");
    const optionSig = machineNames.join("|");
    if (select.dataset.sig !== optionSig) {
      const grouped = new Map();
      machineNames.forEach((m) => { const g = groupOf(m); if (!grouped.has(g)) grouped.set(g, []); grouped.get(g).push(m); });
      const order = [...GROUPS.map(([n]) => n), "เครื่องอื่น ๆ"];
      select.innerHTML = `<option value="">ทุกเครื่อง / All machines</option>` + order.filter((g) => grouped.has(g)).map((g) => `<optgroup label="${h.esc(g)}">${grouped.get(g).map((m) => `<option value="${h.esc(m)}">${h.esc(m)}</option>`).join("")}</optgroup>`).join("");
      select.dataset.sig = optionSig;
    }
    select.value = state.machine;

    // Aggregate: per bucket for the selected machine, and per machine for the selected bucket.
    const index = new Map(keys.map((k, i) => [k, i]));
    const series = keys.map(empty);
    const bucket = state.bucket !== null && state.bucket < keys.length ? state.bucket : keys.length - 1;
    const perMachine = new Map();
    for (const r of all) {
      if (r.date < first || r.date > end || !shiftOk(r)) continue;
      const i = index.get(keyOf(r.date, state.period)); if (i === undefined) continue;
      if (!state.machine || r.machine === state.machine) add(series[i], r);
      if (i === bucket) { if (!perMachine.has(r.machine)) perMachine.set(r.machine, empty()); add(perMachine.get(r.machine), r); }
    }
    series.forEach(finish);
    const total = finish(series.reduce((a, s) => { for (const k of ["out", "good", "ng", "run", "down", "target", "tOut", "count", "matched"]) a[k] += s[k]; return a; }, empty()));
    const st = h.status(total.attain);
    const width = Math.max(320, (body.clientWidth || root.clientWidth || 900) - 30);
    const name = state.machine || "ทุกเครื่อง";
    const periodText = `${longLabel(keys[0], state.period)} – ${longLabel(keys[keys.length - 1], state.period)}`;

    // Comparison table for the selected bucket.
    const machineRows = [...perMachine.entries()].map(([m, a]) => ({ name: m, ...finish(a) }));
    const sorters = { name: (a, b) => naturalSort(a.name, b.name), out: (a, b) => a.out - b.out, target: (a, b) => a.target - b.target, attain: (a, b) => (a.attain ?? 9) - (b.attain ?? 9), oee: (a, b) => (a.oee ?? 9) - (b.oee ?? 9), run: (a, b) => a.run - b.run, down: (a, b) => a.down - b.down };
    machineRows.sort((a, b) => sorters[state.sort](a, b) * state.sortDir || naturalSort(a.name, b.name));
    const th = (key, label, num) => `<th class="${num ? "num " : ""}mt-sort${state.sort === key ? " is-sorted" : ""}" data-sort="${key}" aria-sort="${state.sort === key ? (state.sortDir > 0 ? "ascending" : "descending") : "none"}" tabindex="0">${label}${state.sort === key ? (state.sortDir > 0 ? " ▲" : " ▼") : ""}</th>`;

    const tableOpen = !!body.querySelector(".mt-table-view[open]");
    body.innerHTML = `
      <div class="mt-kpis">
        <div class="mt-kpi mt-kpi-main pd-${st.cls}-border"><span>ถึงเป้า / Attainment</span><strong>${h.apct(total.attain)}</strong><span class="pd-status pd-${st.cls}"><b>${st.icon}</b> ${st.label}</span></div>
        <div class="mt-kpi"><span>ผลผลิต / Output</span><strong>${h.compact(total.out)}</strong><small>งานดี ${h.compact(total.good)} · เสีย ${h.compact(total.ng)}</small></div>
        <div class="mt-kpi"><span>เป้าหมาย / Target</span><strong>${total.target ? h.compact(total.target) : "—"}</strong><small>${total.count ? `เป้าครอบคลุม ${h.pct(total.matched / total.count, 0)} ของรายการ` : "ไม่มีรายการ"}</small></div>
        <div class="mt-kpi"><span>OEE (A × Q)</span><strong>${h.pct(total.oee)}</strong><small>เดินเครื่อง ${h.pct(total.avail)} · คุณภาพ ${h.pct(total.quality)}</small></div>
        <div class="mt-kpi"><span>เวลาผลิตจริง / Run time</span><strong>${h.fmt(total.run / 60)} <em>ชม.</em></strong><small>หยุด ${h.fmt(total.down / 60)} ชม.</small></div>
      </div>
      <p class="mt-scope"><b>${h.esc(name)}</b> · ${PERIODS[state.period].label} ${PERIODS[state.period].unit} · ${h.esc(periodText)}${state.shift === "all" ? "" : state.shift === "day" ? " · กะกลางวัน" : " · กะกลางคืน"}</p>
      <div class="mt-charts">
        <section class="mt-chart"><header><h4>ผลผลิตเทียบเป้าหมาย / Output vs target</h4><span class="mt-legend"><i class="mt-key-bar"></i>ผลผลิต <i class="mt-key-target"></i>เป้าหมาย · % = ถึงเป้า</span></header>${outputChart(width, keys, series, state.period)}</section>
        <div class="mt-chart-row">
          <section class="mt-chart"><header><h4>OEE / ประสิทธิภาพ</h4><span class="mt-legend"><i class="mt-key-line mt-s2"></i>OEE <i class="mt-key-line mt-s1"></i>เดินเครื่อง <i class="mt-key-line mt-s3"></i>คุณภาพ</span></header>${oeeChart(width / 2 - 8, keys, series, state.period)}</section>
          <section class="mt-chart"><header><h4>เวลาผลิตจริง / Run time vs downtime <small>(ชม.)</small></h4><span class="mt-legend"><i class="mt-key-bar mt-run"></i>เดินเครื่อง <i class="mt-key-bar mt-down"></i>หยุด</span></header>${timeChart(width / 2 - 8, keys, series, state.period)}</section>
        </div>
      </div>
      <details class="mt-table-view"${tableOpen ? " open" : ""}><summary>ดูข้อมูลกราฟเป็นตาราง</summary><table class="pd-table"><thead><tr><th>ช่วงเวลา</th><th class="num">ผลผลิต</th><th class="num">เป้า</th><th class="num">ถึงเป้า</th><th class="num">OEE</th><th class="num">เดินเครื่อง</th><th class="num">คุณภาพ</th><th class="num">ผลิตจริง (ชม.)</th><th class="num">หยุด (ชม.)</th></tr></thead><tbody>${series.map((s, i) => `<tr><th scope="row">${h.esc(longLabel(keys[i], state.period))}</th><td class="num">${h.fmt(s.out)}</td><td class="num">${s.target ? h.fmt(s.target) : "—"}</td><td class="num">${h.apct(s.attain)}</td><td class="num">${h.pct(s.oee)}</td><td class="num">${h.pct(s.avail)}</td><td class="num">${h.pct(s.quality)}</td><td class="num">${h.fmt(s.run / 60, 1)}</td><td class="num">${h.fmt(s.down / 60, 1)}</td></tr>`).reverse().join("")}</tbody></table></details>
      <section class="mt-compare">
        <header><h4>เปรียบเทียบทุกเครื่อง · ${h.esc(longLabel(keys[bucket], state.period))}</h4><span>กดแท่งกราฟเพื่อเปลี่ยนช่วงเวลา · กดชื่อเครื่องเพื่อดูกราฟของเครื่องนั้น</span></header>
        ${machineRows.length ? `<div class="mt-table-wrap"><table class="pd-table mt-compare-table"><thead><tr>${th("name", "เครื่อง")}${th("out", "ผลผลิต", 1)}${th("target", "เป้า", 1)}${th("attain", "ถึงเป้า")}${th("oee", "OEE", 1)}${th("run", "ผลิตจริง (ชม.)", 1)}${th("down", "หยุด (ชม.)", 1)}</tr></thead><tbody>
          ${machineRows.map((m) => { const ms = h.status(m.attain); return `<tr class="${m.name === state.machine ? "is-selected" : ""}"><th scope="row"><button type="button" class="mt-pick" data-machine="${h.esc(m.name)}">${h.esc(m.name)}</button></th><td class="num">${h.fmt(m.out)}</td><td class="num">${m.target ? h.fmt(m.target) : "—"}</td><td><div class="pd-mini"><span class="pd-mini-bar"><span class="pd-${ms.cls}" style="width:${m.attain === null ? 0 : Math.min(100, m.attain * 100)}%"></span></span><span class="pd-status pd-${ms.cls}"><b>${ms.icon}</b> ${m.attain === null ? "ไม่มีเป้า" : h.apct(m.attain)}</span></div></td><td class="num">${h.pct(m.oee)}</td><td class="num">${h.fmt(m.run / 60, 1)}</td><td class="num">${h.fmt(m.down / 60, 1)}</td></tr>`; }).join("")}
        </tbody></table></div>` : `<p class="pd-empty">ไม่มีการผลิตในช่วงเวลานี้</p>`}
      </section>`;
    // Selected bucket highlight.
    body.querySelectorAll(`.mt-col[data-i="${bucket}"]`).forEach((el) => el.classList.add("is-current"));
    root._view = { keys, series, period: state.period };
    const endInput = root.querySelector(".mt-end");
    endInput.value = end; endInput.max = h.today();
  };

  const tooltip = (root, i, ev) => {
    const v = root._view, h = H(); if (!v || !v.series[i]) return;
    const s = v.series[i], tip = root.querySelector(".mt-tip");
    tip.innerHTML = `<b>${h.esc(longLabel(v.keys[i], v.period))}</b>ผลผลิต ${h.fmt(s.out)} ชิ้น<br>เป้า ${s.target ? h.fmt(s.target) + " ชิ้น" : "—"} · ถึงเป้า ${h.apct(s.attain)}<br>OEE ${h.pct(s.oee)} (เดินเครื่อง ${h.pct(s.avail)} × คุณภาพ ${h.pct(s.quality)})<br>ผลิตจริง ${h.fmt(s.run / 60, 1)} ชม. · หยุด ${h.fmt(s.down / 60, 1)} ชม.<br><small>${s.count} รายการ · กดเพื่อดูเปรียบเทียบทุกเครื่อง</small>`;
    const box = root.getBoundingClientRect();
    tip.style.display = "block";
    const x = Math.min(ev.clientX - box.left + 14, box.width - tip.offsetWidth - 8);
    tip.style.left = Math.max(8, x) + "px";
    tip.style.top = (ev.clientY - box.top + 14) + "px";
    root.querySelectorAll(".mt-col.is-hover, .mt-dot.is-hover").forEach((el) => el.classList.remove("is-hover"));
    root.querySelectorAll(`.mt-col[data-i="${i}"], .mt-dot[data-i="${i}"]`).forEach((el) => el.classList.add("is-hover"));
  };

  const build = () => {
    const root = document.createElement("section");
    root.id = "pd-machine-tracker";
    root.className = "pd-machine-tracker";
    root.innerHTML = `
      <header class="pd-head">
        <div><h2>ติดตามกำลังผลิตรายเครื่อง / Machine Performance</h2><p class="pd-updated">ผลผลิต เป้าหมาย OEE และเวลาผลิตจริง ของแต่ละเครื่อง · รายเดือน รายสัปดาห์ รายวัน</p></div>
        <div class="pd-controls">
          <label class="mt-field"><span>เครื่อง</span><select class="mt-machine" aria-label="เครื่องจักร"></select></label>
          <div class="pd-seg" role="group" aria-label="ช่วงเวลา">${Object.entries(PERIODS).map(([k, p]) => `<button type="button" data-period="${k}" class="${k === state.period ? "is-on" : ""}">${p.label}</button>`).join("")}</div>
          <div class="pd-seg" role="group" aria-label="กะ"><button type="button" data-mshift="all" class="is-on">ทุกกะ</button><button type="button" data-mshift="day">กลางวัน</button><button type="button" data-mshift="night">กลางคืน</button></div>
          <label class="mt-field"><span>ถึงวันที่</span><input type="date" class="mt-end" aria-label="ข้อมูลถึงวันที่"></label>
        </div>
      </header>
      <div class="mt-body"></div>
      <div class="mt-tip" role="tooltip"></div>`;
    const rerender = () => { state.sig = ""; refresh(); };
    root.querySelector(".mt-machine").addEventListener("change", (e) => { state.machine = e.target.value; rerender(); });
    root.querySelector(".mt-end").addEventListener("change", (e) => { state.end = e.target.value; state.bucket = null; rerender(); });
    root.addEventListener("click", (e) => {
      const p = e.target.closest("[data-period]");
      if (p) { state.period = p.dataset.period; state.bucket = null; root.querySelectorAll("[data-period]").forEach((b) => b.classList.toggle("is-on", b === p)); return rerender(); }
      const sh = e.target.closest("[data-mshift]");
      if (sh) { state.shift = sh.dataset.mshift; root.querySelectorAll("[data-mshift]").forEach((b) => b.classList.toggle("is-on", b === sh)); return rerender(); }
      const hit = e.target.closest(".mt-hit");
      if (hit) { state.bucket = Number(hit.dataset.i); return rerender(); }
      const pick = e.target.closest(".mt-pick");
      if (pick) { state.machine = state.machine === pick.dataset.machine ? "" : pick.dataset.machine; rerender(); root.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
      const sort = e.target.closest(".mt-sort");
      if (sort) { const k = sort.dataset.sort; state.sortDir = state.sort === k ? -state.sortDir : (k === "name" || k === "attain" || k === "oee" ? 1 : -1); state.sort = k; rerender(); }
    });
    root.addEventListener("keydown", (e) => { const sort = e.target.closest(".mt-sort"); if (sort && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); sort.click(); } });
    root.addEventListener("mousemove", (e) => { const hit = e.target.closest(".mt-hit"); if (hit) tooltip(root, Number(hit.dataset.i), e); else hide(); });
    const hide = () => { root.querySelector(".mt-tip").style.display = "none"; root.querySelectorAll(".is-hover").forEach((el) => el.classList.remove("is-hover")); };
    root.addEventListener("mouseleave", hide);
    let lastWidth = 0, timer = 0;
    new ResizeObserver(() => { const w = root.clientWidth; if (Math.abs(w - lastWidth) < 24) return; lastWidth = w; clearTimeout(timer); timer = setTimeout(rerender, 150); }).observe(root);
    return root;
  };

  let busy = false;
  const refresh = () => {
    const layout = document.querySelector(".dashboard-layout");
    if (!layout || busy || !H()) return;
    busy = true;
    try {
      let root = layout.querySelector(":scope > #pd-machine-tracker");
      let force = false;
      if (!root) { root = build(); layout.append(root); force = true; }
      const src = H().sourceLogs();
      const sig = [Array.isArray(src) ? src.length : -1, src?.[0]?.id, src?.[0]?.updatedAt, globalThis.__JRTL_TARGET_REVISION__ || 0, globalThis.__JRTL_CAPACITY__?.fetchedAt].join("|");
      if (force || sig !== state.sig) { state.sig = sig; render(root); }
    } catch (error) {
      console.warn("Machine tracker could not render", error);
    } finally { busy = false; }
  };
  setInterval(() => { if (!document.hidden) refresh(); }, 2000);
  refresh();
})();
