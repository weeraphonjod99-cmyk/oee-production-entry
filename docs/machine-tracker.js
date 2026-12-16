// Machine performance tracker: per machine (or all machines) by year, quarter, month, week or day —
// output vs target, OEE (A × P × Q), actual run time vs downtime, downtime reasons, and a machine comparison table.
// Relies on the shared helpers published by dashboard-overview.js (globalThis.__PD__).
(() => {
  const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const PERIODS = { year: { n: 5, label: "รายปี / Yearly", unit: "ย้อนหลังสูงสุด 5 ปี / up to 5 years", one: "ปี" }, quarter: { n: 8, label: "รายไตรมาส / Quarterly", unit: "8 ไตรมาส / quarters", one: "ไตรมาส" }, month: { n: 12, label: "รายเดือน", unit: "12 เดือน", one: "เดือน" }, week: { n: 12, label: "รายสัปดาห์", unit: "12 สัปดาห์", one: "สัปดาห์" }, day: { n: 31, label: "รายวัน", unit: "31 วัน", one: "วัน" } };
  const OEE_REF = 0.85; // Common world-class OEE reference.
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
  const quarterOf = (date) => `${date.slice(0, 4)}-Q${Math.ceil(+date.slice(5, 7) / 3)}`;
  const keyStart = (key, period) => period === "year" ? `${key}-01-01` : period === "quarter" ? `${key.slice(0, 4)}-${pad((+key.slice(6) - 1) * 3 + 1)}-01` : period === "month" ? key + "-01" : key;
  const keyOf = (date, period) => period === "year" ? date.slice(0, 4) : period === "quarter" ? quarterOf(date) : period === "month" ? date.slice(0, 7) : period === "week" ? mondayOf(date) : date;
  const windowKeys = (end, period) => {
    const keys = [];
    if (period === "year") { for (let i = 0; i < 5; i++) keys.unshift(String(+end.slice(0, 4) - i)); }
    else if (period === "quarter") { let y = +end.slice(0, 4), q = Math.ceil(+end.slice(5, 7) / 3); for (let i = 0; i < 8; i++) { keys.unshift(`${y}-Q${q}`); if (--q < 1) { q = 4; y--; } } }
    else if (period === "month") { const d = parse(end.slice(0, 7) + "-01"); for (let i = 0; i < 12; i++) { keys.unshift(iso(d).slice(0, 7)); d.setUTCMonth(d.getUTCMonth() - 1); } }
    else if (period === "week") { const d = parse(mondayOf(end)); for (let i = 0; i < 12; i++) { keys.unshift(iso(d)); d.setUTCDate(d.getUTCDate() - 7); } }
    else { const d = parse(end); for (let i = 0; i < 31; i++) { keys.unshift(iso(d)); d.setUTCDate(d.getUTCDate() - 1); } }
    return keys;
  };
  const labelOf = (key, period) => {
    if (period === "year") return [key, String(+key + 543)];
    if (period === "quarter") return [key.slice(5), key.slice(0, 4)];
    if (period === "month") return [TH_MONTHS[+key.slice(5, 7) - 1], key.slice(2, 4)];
    if (period === "week") { const e = parse(key); e.setUTCDate(e.getUTCDate() + 6); return ["W" + isoWeek(key), `${+key.slice(8)}/${+key.slice(5, 7)}–${e.getUTCDate()}/${e.getUTCMonth() + 1}`]; }
    return [`${+key.slice(8)}/${+key.slice(5, 7)}`, ""];
  };
  const thaiDate = (s) => `${+s.slice(8, 10)} ${TH_MONTHS[+s.slice(5, 7) - 1]} ${+s.slice(0, 4) + 543}`;
  const longLabel = (key, period) => {
    if (period === "year") return `ปี ${+key + 543} / ${key}`;
    if (period === "quarter") return `ไตรมาส ${key.slice(6)}/${+key.slice(0, 4) + 543} / ${key.slice(5)} ${key.slice(0, 4)}`;
    if (period === "month") return `${TH_MONTHS[+key.slice(5, 7) - 1]} ${+key.slice(0, 4) + 543}`;
    if (period === "week") { const [w, r] = labelOf(key, period); return `สัปดาห์ ${w.slice(1)} (${r})`; }
    return thaiDate(key);
  };
  const groupOf = (name) => (GROUPS.find(([, t]) => t(name)) || ["เครื่องอื่น ๆ"])[0];
  const naturalSort = (a, b) => a.localeCompare(b, "th", { numeric: true, sensitivity: "base" });
  const tick = (v) => { const h = H(); const t = (x) => h.fmt(x, Number.isInteger(Math.round(x * 10) / 10) ? 0 : 1); return v >= 1e6 ? t(v / 1e6) + "M" : v >= 1e4 ? t(v / 1e3) + "K" : h.fmt(v); };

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
      const t = h.targetOf(l), o = h.outputOf(l), loss = h.DOWNTIME.map(([k]) => h.lossOf(l, k));
      out.push({ date, machine: String(l.machineName || l.machineId || "ไม่ระบุเครื่อง").trim(), shift: h.shiftOf(l.shift), out: o, good: h.num(l.goodQty), ng: h.num(l.ngQty), run: h.num(l.normalMinutes), down: loss.reduce((a, b) => a + b, 0), loss, part: String(l.partNo || "").trim(), product: String(l.productName || "").trim(), ...(() => { const q = h.idealRateOf ? h.idealRateOf(l) : 0, r = h.num(l.normalMinutes); return q > 0 ? { ideal: o / q, gIdeal: h.num(l.goodQty) / q, runP: r, pptP: r + (h.planLossOf ? h.planLossOf(l) : loss.reduce((a, b) => a + b, 0)) } : { ideal: 0, gIdeal: 0, runP: 0, pptP: 0 }; })(), planLoss: h.planLossOf ? h.planLossOf(l) : loss.reduce((a, b) => a + b, 0), target: t ?? 0, tOut: t === null ? 0 : o, matched: t === null ? 0 : 1 });
    }
    prepared = { src, rev, rows: out };
    return out;
  };
  const SUMS = ["out", "good", "ng", "run", "down", "target", "tOut", "count", "matched", "ideal", "gIdeal", "runP", "pptP", "planLoss"];
  const empty = () => ({ out: 0, good: 0, ng: 0, run: 0, down: 0, target: 0, tOut: 0, count: 0, matched: 0, ideal: 0, gIdeal: 0, runP: 0, pptP: 0, planLoss: 0 });
  const add = (a, r) => { a.out += r.out; a.good += r.good; a.ng += r.ng; a.run += r.run; a.down += r.down; a.target += r.target; a.tOut += r.tOut; a.count++; a.matched += r.matched; a.ideal += r.ideal; a.gIdeal += r.gIdeal; a.runP += r.runP; a.pptP += r.pptP; a.planLoss += r.planLoss; };
  // What each machine produced in a bucket: one entry per machine + Part No.
  const addJob = (a, r) => {
    const jobs = a.jobs || (a.jobs = new Map()), key = r.machine + "\u0000" + (r.part || r.product).toLowerCase();
    let j = jobs.get(key);
    if (!j) { j = { machine: r.machine, part: r.part, product: r.product, out: 0, target: 0, tOut: 0, run: 0, count: 0, last: "" }; jobs.set(key, j); }
    j.out += r.out; j.target += r.target; j.tOut += r.tOut; j.run += r.run; j.count++;
    if (r.date >= j.last) { j.last = r.date; if (r.product) j.product = r.product; }
  };
  const jobList = (a) => [...(a.jobs?.values() || [])].map((j) => ({ ...j, attain: j.target > 0 ? j.tOut / j.target : null })).sort((x, y) => y.out - x.out || naturalSort(x.machine, y.machine));
  const finish = (a) => {
    a.attain = a.target > 0 ? a.tOut / a.target : null;
    a.gap = a.target > 0 ? a.tOut - a.target : null;
    a.quality = a.good + a.ng > 0 ? a.good / (a.good + a.ng) : null;
    a.ngRate = a.good + a.ng > 0 ? a.ng / (a.good + a.ng) : null;
    // Planned stop (X) is outside planned production time, so it is not an availability loss.
    a.avail = a.run + a.planLoss > 0 ? a.run / (a.run + a.planLoss) : null;
    a.perf = a.runP > 0 ? a.ideal / a.runP : null;
    // OEE = A × P × Q (JRTL-PRD-PRO-OEE-001)
    // Mixed Part No.: Σ(ICT × Good) ÷ Σ PPT (procedure section 8) = A × P × Q for one part.
    a.oee = a.pptP > 0 ? a.gIdeal / a.pptP : null;
    a.rate = a.run > 0 ? a.out / (a.run / 60) : null;
    return a;
  };
  const niceMax = (v) => { if (!(v > 0)) return 1; const p = 10 ** Math.floor(Math.log10(v)); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; };
  const signed = (v) => { const h = H(); return v === null ? "—" : (v >= 0 ? "+" : "−") + h.compact(Math.abs(v)); };

  // ---------- charts (SVG, one y-axis each) ----------
  const geometry = (width, n) => { const left = 48, right = 14, w = Math.max(300, width); const band = (w - left - right) / n; return { w, left, right, band, x: (i) => left + band * i + band / 2 }; };
  const yAxis = (g, top, h, max, fmtTick) => [0, .25, .5, .75, 1].map((f) => { const y = top + h - f * h; return `<line x1="${g.left}" x2="${g.w - g.right}" y1="${y}" y2="${y}" class="mt-grid${f === 0 ? " mt-base" : ""}"/><text x="${g.left - 8}" y="${y + 4}" class="mt-tick" text-anchor="end">${fmtTick(max * f)}</text>`; }).join("");
  const showLabel = (i, n, step) => i === n - 1 || (i % step === 0 && n - 1 - i >= step);
  const xLabels = (g, keys, period, y, step, cur) => keys.map((k, i) => { if (!showLabel(i, keys.length, step) && i !== cur) return ""; const [a, b] = labelOf(k, period); const c = i === cur ? " is-current" : ""; return `<text x="${g.x(i)}" y="${y}" class="mt-xlabel${c}" text-anchor="middle">${a}</text>${b ? `<text x="${g.x(i)}" y="${y + 13}" class="mt-xsub${c}" text-anchor="middle">${b}</text>` : ""}`; }).join("");
  const band = (g, i, top, h) => i >= 0 ? `<rect class="mt-band" x="${g.left + g.band * i + 1}" y="${top - 4}" width="${g.band - 2}" height="${h + 4}" rx="6"/>` : "";
  const hitRects = (g, keys, top, h) => keys.map((k, i) => `<rect class="mt-hit" data-i="${i}" x="${g.left + g.band * i}" y="${top}" width="${g.band}" height="${h}"/>`).join("");
  const labelStep = (g, period) => Math.max(1, Math.ceil((period === "week" ? 60 : period === "day" ? 34 : 40) / g.band));
  const roundTop = (x, yTop, w, base, r) => { const hh = base - yTop; r = Math.min(r, hh, w / 2); return `M${x},${base} v${-(hh - r)} q0,-${r} ${r},-${r} h${w - 2 * r} q${r},0 ${r},${r} v${hh - r} z`; };

  // Bullet-style columns: the grey column is the target, the blue bar inside is the actual output.
  const outputChart = (width, keys, series, period, cur) => {
    const h = H(), g = geometry(width, keys.length), top = 20, ph = 190, max = niceMax(Math.max(...series.map((s) => Math.max(s.out, s.target))) * 1.08);
    const tw = Math.min(46, g.band * .78), bw = Math.max(3, tw * .5), y = (v) => top + ph - v / max * ph, step = labelStep(g, period), base = top + ph;
    const chipW = Math.min(46, g.band - 4), chips = chipW >= 28;
    let svg = band(g, cur, top, ph + 64) + yAxis(g, top, ph, max, tick);
    series.forEach((s, i) => {
      const x = g.x(i);
      if (s.target > 0) svg += `<path class="mt-tcol" d="${roundTop(x - tw / 2, y(s.target), tw, base, 3)}"/><line class="mt-target" x1="${x - tw / 2}" x2="${x + tw / 2}" y1="${y(s.target)}" y2="${y(s.target)}"/>`;
      if (s.out > 0) svg += `<path class="mt-col mt-bar" data-i="${i}" d="${roundTop(x - bw / 2, y(s.out), bw, base, 3)}"/>`;
      if (s.out > 0 && g.band >= 52) svg += `<text x="${x}" y="${Math.min(y(s.out), s.target > 0 ? y(s.target) : base) - 6}" text-anchor="middle" class="mt-val">${h.compact(s.out)}</text>`;
      if (!s.count || (!chips && !showLabel(i, series.length, step) && i !== cur)) return;
      const st = h.status(s.attain), cy = base + 8;
      svg += chips ? `<rect class="mt-chip pd-${st.cls}-chip" x="${x - chipW / 2}" y="${cy}" width="${chipW}" height="18" rx="9"/><text x="${x}" y="${cy + 13}" text-anchor="middle" class="mt-pct pd-${st.cls}-text">${s.attain === null ? "–" : h.apct(s.attain)}</text>` : `<text x="${x}" y="${cy + 12}" text-anchor="middle" class="mt-pct pd-${st.cls}-text">${h.apct(s.attain)}</text>`;
    });
    svg += `<text x="${g.left - 8}" y="${base + 21}" text-anchor="end" class="mt-rowlabel">ถึงเป้า</text>`;
    svg += xLabels(g, keys, period, base + 44, step, cur) + hitRects(g, keys, top, ph + 64);
    const H2 = base + 66;
    return `<svg class="mt-svg" viewBox="0 0 ${g.w} ${H2}" width="${g.w}" height="${H2}" role="img" aria-label="ผลผลิตเทียบเป้าหมาย">${svg}</svg>`;
  };
  const oeeChart = (width, keys, series, period, cur) => {
    const g = geometry(width, keys.length), top = 14, ph = 160, y = (v) => top + ph - v * ph, step = labelStep(g, period);
    let svg = band(g, cur, top, ph + 34) + yAxis(g, top, ph, 1, (v) => Math.round(v * 100) + "%");
    svg += `<line class="mt-ref" x1="${g.left}" x2="${g.w - g.right}" y1="${y(OEE_REF)}" y2="${y(OEE_REF)}"/><text x="${g.left + 6}" y="${y(OEE_REF) + 13}" class="mt-reflabel">มาตรฐานสากล ${OEE_REF * 100}%</text>`;
    const lines = [["avail", "mt-s1"], ["perf", "mt-s4"], ["quality", "mt-s3"], ["oee", "mt-s2"]];
    for (const [key, cls] of lines) {
      let d = "", pen = false;
      series.forEach((s, i) => { const v = s[key]; if (v === null || !s.count) { pen = false; return; } d += `${pen ? "L" : "M"}${g.x(i)},${y(Math.min(v, 1.05))}`; pen = true; });
      svg += `<path class="mt-line ${cls}" d="${d}"/>`;
      series.forEach((s, i) => { const v = s[key]; if (v !== null && s.count) svg += `<circle class="mt-dot ${cls}" data-i="${i}" cx="${g.x(i)}" cy="${y(Math.min(v, 1.05))}" r="${key === "oee" ? 4 : 3}"/>`; });
    }
    const pick = cur >= 0 && series[cur]?.count && series[cur].oee !== null ? cur : [...series.keys()].reverse().find((i) => series[i].count && series[i].oee !== null);
    if (pick !== undefined) { const v = series[pick].oee; svg += `<text x="${g.x(pick)}" y="${y(v) + (v > .9 ? 18 : -10)}" text-anchor="middle" class="mt-value">${Math.round(v * 100)}%</text>`; }
    svg += xLabels(g, keys, period, top + ph + 18, step, cur) + hitRects(g, keys, top, ph + 34);
    return `<svg class="mt-svg" viewBox="0 0 ${g.w} ${top + ph + 40}" width="${g.w}" height="${top + ph + 40}" role="img" aria-label="OEE เดินเครื่อง และคุณภาพ">${svg}</svg>`;
  };
  const timeChart = (width, keys, series, period, cur) => {
    const g = geometry(width, keys.length), top = 14, ph = 160, max = niceMax(Math.max(...series.map((s) => (s.run + s.down) / 60)) * 1.05);
    const bw = Math.min(30, g.band * .56), sc = (v) => v / max * ph, step = labelStep(g, period);
    let svg = band(g, cur, top, ph + 34) + yAxis(g, top, ph, max, tick);
    series.forEach((s, i) => {
      const run = sc(s.run / 60), down = sc(s.down / 60), base = top + ph;
      if (run > 0) svg += `<rect class="mt-col mt-run" data-i="${i}" x="${g.x(i) - bw / 2}" y="${base - run}" width="${bw}" height="${run}" rx="${down > 0 ? 0 : Math.min(3, run)}"/>`;
      if (down > 0) { const gap = run > 0 ? 2 : 0; svg += `<rect class="mt-col mt-down" data-i="${i}" x="${g.x(i) - bw / 2}" y="${base - run - gap - down}" width="${bw}" height="${down}" rx="${Math.min(3, down)}"/>`; }
    });
    svg += xLabels(g, keys, period, top + ph + 18, step, cur) + hitRects(g, keys, top, ph + 34);
    return `<svg class="mt-svg" viewBox="0 0 ${g.w} ${top + ph + 40}" width="${g.w}" height="${top + ph + 40}" role="img" aria-label="เวลาผลิตจริงและเวลาหยุด">${svg}</svg>`;
  };

  // ---------- render ----------
  const meter = (v, cls) => `<span class="mt-meter"><span class="${cls}" style="width:${v === null ? 0 : Math.max(0, Math.min(100, v * 100))}%"></span></span>`;
  const render = (root) => {
    const h = H(); if (!h) return;
    const all = rows();
    const body = root.querySelector(".mt-body");
    if (!all.length) { body.innerHTML = `<p class="pd-empty">กำลังโหลดข้อมูลการผลิต…</p>`; return; }
    const lastDate = all.reduce((m, r) => (r.date > m ? r.date : m), "");
    const end = state.end && state.end <= h.today() ? state.end : lastDate;
    let keys = windowKeys(end, state.period);
    const first = keyStart(keys[0], state.period);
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

    // Aggregate: per bucket for the selected machine, per machine for the selected bucket, downtime by reason.
    const index = new Map(keys.map((k, i) => [k, i]));
    let series = keys.map(empty);
    const bucketKey = keys.includes(state.bucket) ? state.bucket : keys[keys.length - 1];
    const perMachine = new Map();
    const reasons = h.DOWNTIME.map(() => 0);
    let lastRecord = "";
    for (const r of all) {
      if (r.date < first || r.date > end || !shiftOk(r)) continue;
      const k = keyOf(r.date, state.period), i = index.get(k); if (i === undefined) continue;
      if (!state.machine || r.machine === state.machine) { add(series[i], r); addJob(series[i], r); r.loss.forEach((v, j) => { reasons[j] += v; }); if (r.date > lastRecord) lastRecord = r.date; }
      if (k === bucketKey) { if (!perMachine.has(r.machine)) perMachine.set(r.machine, empty()); add(perMachine.get(r.machine), r); }
    }
    // Skip leading periods with no production (e.g. a machine that started recently).
    const firstUsed = series.findIndex((s) => s.count);
    if (firstUsed > 0 && keys.length - firstUsed >= (state.period === "year" ? 1 : 2)) { keys = keys.slice(firstUsed); series = series.slice(firstUsed); }
    series.forEach(finish);
    const cur = keys.indexOf(bucketKey);
    const total = finish(series.reduce((a, s) => { for (const k of SUMS) a[k] += s[k]; return a; }, empty()));
    const st = h.status(total.attain);
    const width = Math.max(300, (body.clientWidth || root.clientWidth || 900) - 30);
    const name = state.machine || "ทุกเครื่อง / All machines";
    const periodText = `${longLabel(keys[0], state.period)} – ${longLabel(keys[keys.length - 1], state.period)}`;
    const shiftText = state.shift === "all" ? "ทุกกะ" : state.shift === "day" ? "กะกลางวัน" : "กะกลางคืน";

    // Selected period detail.
    const sel = cur >= 0 ? series[cur] : finish(empty());
    const selSt = h.status(sel.attain);
    const selLabel = longLabel(bucketKey, state.period);

    // Downtime reasons (Pareto) for the whole window.
    const downTotal = reasons.reduce((a, b) => a + b, 0);
    const reasonRows = h.DOWNTIME.map(([, label], j) => ({ label, min: reasons[j] })).filter((r) => r.min > 0).sort((a, b) => b.min - a.min);
    let cum = 0;

    // Comparison table for the selected bucket.
    const machineRows = [...perMachine.entries()].map(([m, a]) => ({ name: m, ...finish(a) }));
    const sorters = { name: (a, b) => naturalSort(a.name, b.name), out: (a, b) => a.out - b.out, target: (a, b) => a.target - b.target, gap: (a, b) => (a.gap ?? 1e15) - (b.gap ?? 1e15), attain: (a, b) => (a.attain ?? 9) - (b.attain ?? 9), oee: (a, b) => (a.oee ?? 9) - (b.oee ?? 9), run: (a, b) => a.run - b.run, down: (a, b) => a.down - b.down };
    machineRows.sort((a, b) => sorters[state.sort](a, b) * state.sortDir || naturalSort(a.name, b.name));
    const below = machineRows.filter((m) => m.attain !== null && m.attain < 1).length;
    const th = (key, label, num) => `<th class="${num ? "num " : ""}mt-sort${state.sort === key ? " is-sorted" : ""}" data-sort="${key}" aria-sort="${state.sort === key ? (state.sortDir > 0 ? "ascending" : "descending") : "none"}" tabindex="0">${label}${state.sort === key ? (state.sortDir > 0 ? " ▲" : " ▼") : ""}</th>`;

    const tableOpen = !!body.querySelector(".mt-table-view[open]");
    body.innerHTML = `
      <div class="mt-strip">
        <div class="mt-ident">
          <span class="mt-ident-label">เครื่องจักร / Machine</span>
          <strong class="mt-ident-name">${h.esc(name)}</strong>
          <span class="mt-ident-meta">${state.machine ? `${h.esc(groupOf(state.machine))} · ` : ""}${PERIODS[state.period].label} ${PERIODS[state.period].unit} · ${h.esc(periodText)} · ${shiftText}</span>
        </div>
        <div class="mt-lamp pd-${st.cls}-lamp" role="status"><b>${st.icon}</b><span><small>สถานะช่วงนี้</small>${st.label}</span></div>
        <div class="mt-ident-side"><span>บันทึกล่าสุด</span><strong>${lastRecord ? thaiDate(lastRecord) : "—"}</strong><span>${h.fmt(total.count)} รายการ</span></div>
      </div>
      <div class="mt-kpis">
        <div class="mt-kpi mt-kpi-main pd-${st.cls}-border">
          <div class="mt-kpi-label">ถึงเป้า <span>ATTAINMENT</span></div>
          <strong>${h.apct(total.attain)}</strong>
          ${meter(total.attain, "pd-" + st.cls)}
          <small>${total.gap === null ? "ไม่มีเป้าในช่วงนี้" : total.gap < 0 ? `ขาดเป้า <b class="pd-bad-ink">${h.compact(-total.gap)}</b> ชิ้น` : `เกินเป้า <b class="pd-good-ink">${h.compact(total.gap)}</b> ชิ้น`}</small>
        </div>
        <div class="mt-kpi">
          <div class="mt-kpi-label">ผลผลิต / เป้า <span>OUTPUT</span></div>
          <strong>${h.compact(total.out)} <em>/ ${total.target ? h.compact(total.target) : "—"} ชิ้น</em></strong>
          <small>งานดี ${h.compact(total.good)} · เสีย ${h.compact(total.ng)} (${h.pct(total.ngRate, 2)})</small>
          <small>${total.count ? `เป้าครอบคลุม ${h.pct(total.matched / total.count, 0)} ของรายการ` : "ไม่มีรายการ"}</small>
        </div>
        <div class="mt-kpi">
          <div class="mt-kpi-label">OEE <span>A × P × Q</span></div>
          <strong>${h.pct(total.oee)}</strong>
          <div class="mt-sub-meter"><span>เดินเครื่อง</span>${meter(total.avail, "mt-fill-a")}<b>${h.pct(total.avail)}</b></div>
          <div class="mt-sub-meter"><span>ความเร็ว</span>${meter(total.perf === null ? null : Math.min(1, total.perf), "mt-fill-p")}<b>${h.pct(total.perf)}</b></div>
          <div class="mt-sub-meter"><span>คุณภาพ</span>${meter(total.quality, "mt-fill-q")}<b>${h.pct(total.quality)}</b></div>
        </div>
        <div class="mt-kpi">
          <div class="mt-kpi-label">เวลาผลิตจริง <span>RUN TIME</span></div>
          <strong>${h.fmt(total.run / 60)} <em>ชม.</em></strong>
          <span class="mt-split"><span class="mt-fill-a" style="flex:${total.run || 0}"></span><span class="mt-fill-d" style="flex:${total.down || 0}"></span></span>
          <small>เดิน ${h.fmt(total.run / 60)} · หยุด ${h.fmt(total.down / 60)} ชม.</small>
        </div>
        <div class="mt-kpi">
          <div class="mt-kpi-label">อัตราผลิต <span>RATE</span></div>
          <strong>${total.rate === null ? "—" : h.fmt(total.rate)} <em>ชิ้น/ชม.</em></strong>
          <small>คิดจากเวลาเดินเครื่องจริง</small>
          <small>เฉลี่ย ${h.compact(total.out / Math.max(1, series.filter((s) => s.count).length))} ชิ้น/${PERIODS[state.period].one}</small>
        </div>
      </div>
      <div class="mt-charts">
        <section class="mt-chart">
          <header><h4>ผลผลิตเทียบเป้าหมาย <span>Output vs target</span></h4><span class="mt-legend"><i class="mt-key-bar"></i>ผลผลิตจริง <i class="mt-key-tcol"></i>เป้าหมาย <i class="mt-key-chip"></i>% ถึงเป้า</span></header>
          ${outputChart(width, keys, series, state.period, cur)}
        </section>
        <div class="mt-chart-row">
          <section class="mt-chart"><header><h4>OEE <span>ประสิทธิภาพ</span></h4><span class="mt-legend"><i class="mt-key-line mt-s2"></i>OEE <i class="mt-key-line mt-s1"></i>เดินเครื่อง / A <i class="mt-key-line mt-s4"></i>ความเร็ว / P <i class="mt-key-line mt-s3"></i>คุณภาพ / Q <i class="mt-key-ref"></i>85%</span></header>${oeeChart(width / 2 - 8, keys, series, state.period, cur)}</section>
          <section class="mt-chart"><header><h4>เวลาผลิตจริงเทียบเวลาหยุด <span>ชั่วโมง</span></h4><span class="mt-legend"><i class="mt-key-bar mt-run"></i>เดินเครื่อง <i class="mt-key-bar mt-down"></i>หยุด</span></header>${timeChart(width / 2 - 8, keys, series, state.period, cur)}</section>
        </div>
        <div class="mt-chart-row mt-row-detail">
          <section class="mt-chart mt-detail">
            <header><h4>รายละเอียด${PERIODS[state.period].one}ที่เลือก <span>${h.esc(selLabel)}</span></h4><span class="pd-status pd-${selSt.cls}"><b>${selSt.icon}</b> ${selSt.label}</span></header>
            ${sel.count ? `<dl class="mt-dl">
              <div><dt>ผลผลิต</dt><dd>${h.fmt(sel.out)} <small>ชิ้น</small></dd></div>
              <div><dt>เป้าหมาย</dt><dd>${sel.target ? h.fmt(sel.target) : "—"} <small>ชิ้น</small></dd></div>
              <div><dt>ส่วนต่างจากเป้า</dt><dd class="${sel.gap === null ? "" : sel.gap < 0 ? "pd-bad-ink" : "pd-good-ink"}">${sel.gap === null ? "—" : (sel.gap < 0 ? "−" : "+") + h.fmt(Math.abs(sel.gap))} <small>ชิ้น</small></dd></div>
              <div><dt>ถึงเป้า</dt><dd>${h.apct(sel.attain)}</dd></div>
              <div><dt>OEE</dt><dd>${h.pct(sel.oee)}</dd></div>
              <div><dt>A × P × Q</dt><dd>${h.pct(sel.avail)} × ${h.pct(sel.perf)} × ${h.pct(sel.quality)}</dd></div>
              <div><dt>เวลาผลิตจริง</dt><dd>${h.fmt(sel.run / 60, 1)} <small>ชม.</small></dd></div>
              <div><dt>เวลาหยุด</dt><dd>${h.fmt(sel.down / 60, 1)} <small>ชม.</small></dd></div>
              <div><dt>อัตราผลิต</dt><dd>${sel.rate === null ? "—" : h.fmt(sel.rate)} <small>ชิ้น/ชม.</small></dd></div>
              <div><dt>จำนวนรายการ</dt><dd>${h.fmt(sel.count)}</dd></div>
            </dl>` : `<p class="pd-empty">ไม่มีบันทึกการผลิตใน${PERIODS[state.period].one}นี้</p>`}
            <p class="mt-hint">กดที่กราฟเพื่อเลือก${PERIODS[state.period].one}อื่น</p>
          </section>
          <section class="mt-chart">
            <header><h4>สาเหตุการหยุดเครื่อง <span>Downtime Pareto · ทั้งช่วง</span></h4><span class="mt-legend">รวม ${h.fmt(downTotal / 60, 1)} ชม.</span></header>
            ${reasonRows.length ? `<ol class="mt-pareto">${reasonRows.map((r) => { cum += r.min; return `<li><span class="mt-p-name">${h.esc(r.label)}</span><span class="mt-p-bar"><span style="width:${r.min / reasonRows[0].min * 100}%"></span></span><span class="mt-p-val">${h.fmt(r.min / 60, 1)} ชม.</span><span class="mt-p-pct">${h.pct(r.min / downTotal, 0)}<small> · สะสม ${h.pct(cum / downTotal, 0)}</small></span></li>`; }).join("")}</ol>` : `<p class="pd-empty">ไม่มีเวลาหยุดในช่วงนี้</p>`}
          </section>
        </div>
      </div>
      ${jobsSection(sel, selLabel, PERIODS[state.period].one)}
      <details class="mt-table-view"${tableOpen ? " open" : ""}><summary>ดูข้อมูลกราฟเป็นตาราง</summary><table class="pd-table"><thead><tr><th>ช่วงเวลา</th><th class="num">ผลผลิต</th><th class="num">เป้า</th><th class="num">ส่วนต่าง</th><th class="num">ถึงเป้า</th><th class="num">OEE</th><th class="num">เดินเครื่อง</th><th class="num">คุณภาพ</th><th class="num">ผลิตจริง (ชม.)</th><th class="num">หยุด (ชม.)</th></tr></thead><tbody>${series.map((s, i) => `<tr><th scope="row">${h.esc(longLabel(keys[i], state.period))}</th><td class="num">${h.fmt(s.out)}</td><td class="num">${s.target ? h.fmt(s.target) : "—"}</td><td class="num">${s.gap === null ? "—" : (s.gap < 0 ? "−" : "+") + h.fmt(Math.abs(s.gap))}</td><td class="num">${h.apct(s.attain)}</td><td class="num">${h.pct(s.oee)}</td><td class="num">${h.pct(s.avail)}</td><td class="num">${h.pct(s.quality)}</td><td class="num">${h.fmt(s.run / 60, 1)}</td><td class="num">${h.fmt(s.down / 60, 1)}</td></tr>`).reverse().join("")}</tbody></table></details>
      <section class="mt-compare">
        <header><h4>เปรียบเทียบทุกเครื่อง <span>${h.esc(selLabel)} · ${shiftText}</span></h4><span>${machineRows.length} เครื่อง · <b class="pd-bad-ink">${below}</b> เครื่องต่ำกว่าเป้า · กดชื่อเครื่องเพื่อดูกราฟของเครื่องนั้น</span></header>
        ${machineRows.length ? `<div class="mt-table-wrap"><table class="pd-table mt-compare-table"><thead><tr><th class="mt-rank">#</th>${th("name", "เครื่อง")}${th("out", "ผลผลิต", 1)}${th("target", "เป้า", 1)}${th("gap", "ส่วนต่าง", 1)}${th("attain", "ถึงเป้า")}${th("oee", "OEE")}${th("run", "ผลิตจริง (ชม.)", 1)}${th("down", "หยุด (ชม.)", 1)}</tr></thead><tbody>
          ${machineRows.map((m, i) => { const ms = h.status(m.attain); return `<tr class="${m.name === state.machine ? "is-selected" : ""}"><td class="mt-rank">${i + 1}</td><th scope="row"><button type="button" class="mt-pick" data-machine="${h.esc(m.name)}">${h.esc(m.name)}</button></th><td class="num">${h.fmt(m.out)}</td><td class="num">${m.target ? h.fmt(m.target) : "—"}</td><td class="num ${m.gap === null ? "" : m.gap < 0 ? "pd-bad-ink" : "pd-good-ink"}">${signed(m.gap)}</td><td><div class="pd-mini"><span class="pd-mini-bar"><span class="pd-${ms.cls}" style="width:${m.attain === null ? 0 : Math.min(100, m.attain * 100)}%"></span></span><span class="pd-status pd-${ms.cls}"><b>${ms.icon}</b> ${m.attain === null ? "ไม่มีเป้า" : h.apct(m.attain)}</span></div></td><td><div class="pd-mini"><span class="pd-mini-bar"><span class="mt-fill-o" style="width:${m.oee === null ? 0 : Math.min(100, m.oee * 100)}%"></span></span><span class="mt-num">${h.pct(m.oee)}</span></div></td><td class="num">${h.fmt(m.run / 60, 1)}</td><td class="num">${h.fmt(m.down / 60, 1)}</td></tr>`; }).join("")}
        </tbody></table></div>` : `<p class="pd-empty">ไม่มีการผลิตในช่วงเวลานี้</p>`}
      </section>`;
    body.querySelectorAll(`.mt-col[data-i="${cur}"]`).forEach((el) => el.classList.add("is-current"));
    root._view = { keys, series, period: state.period, machine: state.machine };
    const endInput = root.querySelector(".mt-end");
    endInput.value = end; endInput.max = h.today();
  };

  const jobsSection = (sel, selLabel, one) => {
    const h = H(), jobs = jobList(sel), byMachine = !state.machine;
    const machines = new Set(jobs.map((j) => j.machine)).size;
    return `<section class="mt-chart mt-jobs">
      <header><h4>งานที่ผลิตใน${one}ที่เลือก <span>Jobs produced · ${h.esc(selLabel)}</span></h4><span class="mt-legend">${h.fmt(jobs.length)} งาน / jobs${byMachine ? ` · ${h.fmt(machines)} เครื่อง / machines` : ""}${jobs.some((j) => j.attain !== null) ? ` · ถึงเป้า / on target <b class="pd-good-ink">${jobs.filter((j) => j.attain !== null && j.attain >= 1).length}</b> · ต่ำกว่าเป้า / below <b class="pd-bad-ink">${jobs.filter((j) => j.attain !== null && j.attain < 1).length}</b>` : ""}</span></header>
      ${jobs.length ? `<div class="mt-table-wrap mt-jobs-wrap"><table class="pd-table mt-jobs-table"><thead><tr>${byMachine ? "<th>เครื่อง / Machine</th>" : ""}<th>Part No.</th><th>ชื่องาน / Product</th><th class="num">ผลผลิต / Output</th><th class="num">เป้า / Target</th><th>ถึงเป้า / Attainment</th><th class="num">ผลิตจริง / Run (ชม. / h)</th><th class="num">รายการ / Records</th></tr></thead><tbody>
        ${jobs.map((j) => { const js = h.status(j.attain); return `<tr>${byMachine ? `<th scope="row"><button type="button" class="mt-pick" data-machine="${h.esc(j.machine)}">${h.esc(j.machine)}</button></th>` : ""}<td class="mt-job-part">${h.esc(j.part || "—")}</td><td>${h.esc(j.product || "—")}</td><td class="num">${h.fmt(j.out)}</td><td class="num">${j.target ? h.fmt(j.target) : "—"}</td><td><span class="pd-status pd-${js.cls}"><b>${js.icon}</b> ${j.attain === null ? "ไม่มีเป้า / No target" : h.apct(j.attain)}</span></td><td class="num">${h.fmt(j.run / 60, 1)}</td><td class="num">${h.fmt(j.count)}</td></tr>`; }).join("")}
      </tbody></table></div>` : `<p class="pd-empty">ไม่มีงานที่ผลิตใน${one}นี้ / No jobs in this period</p>`}
    </section>`;
  };

  const tipJobs = (s, machine) => {
    const h = H(), jobs = jobList(s); if (!jobs.length) return "";
    const shown = jobs.slice(0, 5);
    const badge = (j) => { const st = h.status(j.attain); return `<span class="mt-tip-att mt-att-${st.cls}">${j.attain === null ? "ไม่มีเป้า / No target" : `${st.icon} ${h.apct(j.attain)}`}</span>`; };
    return `<div class="mt-tip-jobs"><em>งานที่ผลิต / Jobs</em><em class="mt-tip-h">ผลิต / เป้า · Output / Target</em><em class="mt-tip-h">ถึงเป้า / Att.</em>${shown.map((j) => `<span>${machine ? "" : `<i>${h.esc(j.machine)}</i> `}${h.esc(j.part || "—")}${j.product ? ` <small>${h.esc(j.product)}</small>` : ""}</span><span class="mt-tip-qty">${h.fmt(j.out)}<small> / ${j.target ? h.fmt(j.target) : "—"}</small></span>${badge(j)}`).join("")}${jobs.length > shown.length ? `<span class="mt-tip-more">+ อีก ${jobs.length - shown.length} งาน / more</span>` : ""}${jobs.some((j) => j.target) ? `<span class="mt-tip-more">ถึงเป้า ${jobs.filter((j) => j.attain !== null && j.attain >= 1).length} จาก ${jobs.filter((j) => j.attain !== null).length} งาน / jobs on target</span>` : ""}</div>`;
  };

  const tooltip = (root, i, ev) => {
    const v = root._view, h = H(); if (!v || !v.series[i]) return;
    const s = v.series[i], tip = root.querySelector(".mt-tip");
    tip.innerHTML = s.count
      ? `<b>${h.esc(longLabel(v.keys[i], v.period))}</b><div class="mt-tip-grid"><span>ผลผลิต</span><span>${h.fmt(s.out)} ชิ้น</span><span>เป้าหมาย</span><span>${s.target ? h.fmt(s.target) + " ชิ้น" : "—"}</span><span>ถึงเป้า</span><span>${h.apct(s.attain)}${s.gap === null ? "" : ` (${s.gap < 0 ? "−" : "+"}${h.fmt(Math.abs(s.gap))})`}</span><span>OEE</span><span>${h.pct(s.oee)} = ${h.pct(s.avail)} × ${h.pct(s.perf)} × ${h.pct(s.quality)}</span><span>ผลิตจริง</span><span>${h.fmt(s.run / 60, 1)} ชม.</span><span>หยุด</span><span>${h.fmt(s.down / 60, 1)} ชม.</span></div>${tipJobs(s, v.machine)}<small>${h.fmt(s.count)} รายการ / records · กดเพื่อดูงานที่ผลิตและเปรียบเทียบเครื่อง / Click for jobs and machine comparison</small>`
      : `<b>${h.esc(longLabel(v.keys[i], v.period))}</b>ไม่มีบันทึกการผลิต`;
    const box = root.getBoundingClientRect();
    tip.style.display = "block";
    const px = ev.clientX - box.left, w = tip.offsetWidth;
    const x = px + 14 + w <= box.width - 8 ? px + 14 : px - 14 - w;
    tip.style.left = Math.max(8, Math.min(x, box.width - w - 8)) + "px";
    tip.style.top = (ev.clientY - box.top + 14) + "px";
    root.querySelectorAll(".mt-col.is-hover, .mt-dot.is-hover").forEach((el) => el.classList.remove("is-hover"));
    root.querySelectorAll(`.mt-col[data-i="${i}"], .mt-dot[data-i="${i}"]`).forEach((el) => el.classList.add("is-hover"));
  };

  const build = () => {
    const root = document.createElement("section");
    root.id = "pd-machine-tracker";
    root.className = "pd-machine-tracker";
    root.innerHTML = `
      <header class="mt-banner">
        <div class="mt-title"><span class="mt-kicker">PRODUCTION MONITORING</span><h2>ติดตามกำลังผลิตรายเครื่อง <span>Machine Performance</span></h2><p>ผลผลิต · เป้าหมาย · OEE · เวลาผลิตจริง ของแต่ละเครื่อง</p></div>
        <div class="mt-controls">
          <label class="mt-field"><span>เครื่อง</span><select class="mt-machine" aria-label="เครื่องจักร"></select></label>
          <div class="mt-field"><span>ช่วงเวลา</span><div class="mt-seg" role="group" aria-label="ช่วงเวลา">${Object.entries(PERIODS).map(([k, p]) => `<button type="button" data-period="${k}" class="${k === state.period ? "is-on" : ""}">${p.label}</button>`).join("")}</div></div>
          <div class="mt-field"><span>กะ</span><div class="mt-seg" role="group" aria-label="กะ"><button type="button" data-mshift="all" class="is-on">ทุกกะ</button><button type="button" data-mshift="day">กลางวัน</button><button type="button" data-mshift="night">กลางคืน</button></div></div>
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
      if (hit) { state.bucket = root._view?.keys[Number(hit.dataset.i)] ?? null; return rerender(); }
      const pick = e.target.closest(".mt-pick");
      if (pick) { state.machine = state.machine === pick.dataset.machine ? "" : pick.dataset.machine; rerender(); root.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
      const sort = e.target.closest(".mt-sort");
      if (sort) { const k = sort.dataset.sort; state.sortDir = state.sort === k ? -state.sortDir : (k === "name" || k === "attain" || k === "oee" || k === "gap" ? 1 : -1); state.sort = k; rerender(); }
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
