// Dashboard section: machine shots (strokes) of every machine, by day, month or year.
// Shots of a record = (good + NG + test) ÷ cavity. Left: each machine in the chosen period;
// right: the trend of all machines (or the machine picked on the left) over recent periods.
(() => {
  "use strict";
  const ID = "pd-machine-shots";
  const MODES = {
    day: { th: "รายวัน", en: "Daily", key: (d) => d, back: 14 },
    month: { th: "รายเดือน", en: "Monthly", key: (d) => d.slice(0, 7), back: 12 },
    year: { th: "รายปี", en: "Yearly", key: (d) => d.slice(0, 4), back: 5 },
  };
  const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const state = { mode: "day", period: "", machine: "", sig: "" };
  let data = { src: null, byDay: new Map(), days: [] };

  const num = (v) => { const n = Number(String(v ?? "").replace(/,/g, "")); return Number.isFinite(n) ? n : 0; };
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (v) => Math.round(v).toLocaleString("en-US");
  const short = (v) => v >= 1e6 ? (v / 1e6).toFixed(v >= 1e7 ? 0 : 1) + "M" : v >= 1e4 ? Math.round(v / 1e3) + "k" : fmt(v);
  const sourceLogs = () => { const full = globalThis.__JRTL_WEEKLY_REPORT_SOURCE__; return Array.isArray(full) && full.length ? full : globalThis.__JRTL_REPORT_LOGS__; };
  const shotsOf = (l) => (num(l.goodQty) + num(l.ngQty) + num(l.testQty)) / Math.max(1, num(l.cavityQty) || 1);
  const label = (mode, key) => {
    if (mode === "day") { const [y, m, d] = key.split("-"); return `${+d} ${TH_MONTHS[+m - 1]} / ${EN_MONTHS[+m - 1]} ${y}`; }
    if (mode === "month") { const [y, m] = key.split("-"); return `${TH_MONTHS[+m - 1]} / ${EN_MONTHS[+m - 1]} ${y}`; }
    return `ปี / Year ${key}`;
  };
  const tick = (mode, key) => mode === "day" ? `${+key.slice(8)}/${+key.slice(5, 7)}` : mode === "month" ? EN_MONTHS[+key.slice(5) - 1] : key;
  const step = (mode, key, n) => {
    if (mode === "day") { const d = new Date(`${key}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
    if (mode === "month") { const [y, m] = key.split("-").map(Number); const t = y * 12 + (m - 1) + n; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, "0")}`; }
    return String(+key + n);
  };

  // Per day and machine, computed once for each logs array.
  function build(logs) {
    if (logs === data.src) return;
    let list = logs;
    if (typeof globalThis.__JRTL_UNIQUE_LOGS__ === "function") { try { list = globalThis.__JRTL_UNIQUE_LOGS__(logs); } catch {} }
    const byDay = new Map(), today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
    for (const l of list) {
      const d = String(l?.date || "").slice(0, 10), m = String(l?.machineName || l?.machineId || "").trim();
      // Dates after today are typing mistakes in the source records: leave them out.
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !m || d > today) continue;
      const s = shotsOf(l); if (!(s > 0)) continue;
      let day = byDay.get(d); if (!day) byDay.set(d, (day = new Map()));
      day.set(m, (day.get(m) || 0) + s);
    }
    data = { src: logs, byDay, days: [...byDay.keys()].sort() };
  }
  // Shots per machine in one period.
  function perMachine(mode, key) {
    const out = new Map();
    for (const [d, day] of data.byDay) if (MODES[mode].key(d) === key) for (const [m, s] of day) out.set(m, (out.get(m) || 0) + s);
    return out;
  }
  const totalOf = (map, machine) => machine ? map.get(machine) || 0 : [...map.values()].reduce((a, b) => a + b, 0);

  function shell() {
    const root = document.createElement("section");
    root.id = ID; root.className = "pd-machine-shots";
    root.innerHTML = `<header class="ms-head"><div><h2>Machine Shot รวมทุกเครื่อง / Machine shots, all machines</h2>
        <p>จำนวนครั้งที่เครื่องตอก/ผลิต = (งานดี + NG + Test) ÷ คาวิตี้ · แยกตามเครื่อง · กดที่เครื่องเพื่อดูแนวโน้ม / Shots = (good + NG + test) ÷ cavity · by machine · tap a machine for its trend</p></div>
        <div class="ms-controls"><div class="ms-seg" role="group" aria-label="ช่วงเวลา / Period">${Object.entries(MODES).map(([k, m]) => `<button type="button" data-mode="${k}">${m.th} / ${m.en}</button>`).join("")}</div>
        <button type="button" class="ms-step" data-step="-1" aria-label="ก่อนหน้า / Previous">‹</button><span class="ms-pick"></span><button type="button" class="ms-step" data-step="1" aria-label="ถัดไป / Next">›</button><button type="button" class="ms-latest">ล่าสุด / Latest</button></div></header>
      <div class="ms-tiles"></div>
      <div class="ms-grid"><div class="ms-card"><h3 class="ms-bars-title"></h3><div class="ms-bars"></div></div><div class="ms-card"><h3 class="ms-trend-title"></h3><div class="ms-trend"></div></div></div>
      <div class="ms-tip" role="tooltip"></div>`;
    root.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.mode) { state.mode = b.dataset.mode; state.period = ""; render(true); }
      else if (b.dataset.step) { state.period = step(state.mode, state.period, +b.dataset.step); render(true); }
      else if (b.classList.contains("ms-latest")) { state.period = ""; render(true); }
      else if (b.dataset.machine !== undefined) { state.machine = state.machine === b.dataset.machine ? "" : b.dataset.machine; render(true); }
      else if (b.dataset.period) { state.period = b.dataset.period; render(true); }
    });
    root.addEventListener("change", (e) => { if (e.target.matches(".ms-pick input, .ms-pick select") && e.target.value) { state.period = e.target.value; render(true); } });
    const tip = root.querySelector(".ms-tip");
    root.addEventListener("pointermove", (e) => {
      const t = e.target.closest("[data-tip]");
      if (!t) { tip.style.display = "none"; return; }
      tip.innerHTML = t.dataset.tip; tip.style.display = "block";
      const box = root.getBoundingClientRect();
      tip.style.left = `${Math.min(e.clientX - box.left + 12, box.width - tip.offsetWidth - 8)}px`; tip.style.top = `${e.clientY - box.top + 14}px`;
    });
    root.addEventListener("pointerleave", () => { tip.style.display = "none"; });
    return root;
  }

  function render(force) {
    const layout = document.querySelector(".dashboard-layout");
    if (!layout) return;
    let root = layout.querySelector(`:scope > #${ID}`);
    if (!root) { root = shell(); layout.append(root); force = true; }
    const logs = sourceLogs();
    if (!Array.isArray(logs)) return;
    const sig = `${logs.length}|${logs[0]?.id}|${state.mode}|${state.period}|${state.machine}`;
    if (!force && sig === state.sig) return;
    build(logs);
    const mode = state.mode, M = MODES[mode];
    const latest = data.days.length ? M.key(data.days.at(-1)) : "";
    if (!state.period) state.period = latest;
    state.sig = `${logs.length}|${logs[0]?.id}|${state.mode}|${state.period}|${state.machine}`;
    root.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === mode)));
    const years = [...new Set(data.days.map((d) => d.slice(0, 4)))];
    root.querySelector(".ms-pick").innerHTML = mode === "day" ? `<input type="date" value="${esc(state.period)}" aria-label="วันที่ / Date">`
      : mode === "month" ? `<input type="month" value="${esc(state.period)}" aria-label="เดือน / Month">`
      : `<select aria-label="ปี / Year">${(years.includes(state.period) ? years : years.concat(state.period)).sort().map((y) => `<option${y === state.period ? " selected" : ""}>${esc(y)}</option>`).join("")}</select>`;
    if (!state.period) { root.querySelector(".ms-bars").innerHTML = `<p class="ms-empty">กำลังโหลดข้อมูล… / Loading…</p>`; return; }

    const cur = perMachine(mode, state.period), prev = perMachine(mode, step(mode, state.period, -1));
    const total = totalOf(cur), prevTotal = totalOf(prev);
    const rows = [...cur.entries()].sort((a, b) => b[1] - a[1]);
    const change = prevTotal ? (total - prevTotal) / prevTotal * 100 : null;
    const top = rows[0];
    root.querySelector(".ms-tiles").innerHTML = [
      ["Shot รวม / Total shots", fmt(total), label(mode, state.period)],
      ["เทียบช่วงก่อน / vs previous", change === null ? "—" : `${change >= 0 ? "▲" : "▼"} ${Math.abs(change).toFixed(1)}%`, `ก่อนหน้า / Previous ${fmt(prevTotal)}`, change === null ? "" : change >= 0 ? "up" : "down"],
      ["เครื่องที่เดิน / Machines running", fmt(rows.length), `เฉลี่ย / Average ${rows.length ? fmt(total / rows.length) : "—"} ต่อเครื่อง / per machine`],
      ["มากที่สุด / Most shots", top ? esc(top[0]) : "—", top ? `${fmt(top[1])} shot · ${(top[1] / total * 100).toFixed(1)}%` : ""],
    ].map(([l, v, s, t]) => `<div class="ms-tile${t ? " ms-" + t : ""}"><span>${l}</span><strong>${v}</strong><small>${s}</small></div>`).join("");

    root.querySelector(".ms-bars-title").textContent = `แยกตามเครื่อง · ${label(mode, state.period)} / By machine`;
    const max = Math.max(1, ...rows.map((r) => r[1]));
    root.querySelector(".ms-bars").innerHTML = rows.length ? rows.map(([m, s]) => {
      const p = prev.get(m) || 0;
      return `<button type="button" class="ms-bar-row${state.machine === m ? " on" : ""}${state.machine && state.machine !== m ? " dim" : ""}" data-machine="${esc(m)}" data-tip="<b>${esc(m)}</b><br>${fmt(s)} shot · ${(s / total * 100).toFixed(1)}%<br>ก่อนหน้า / Previous ${fmt(p)}">
        <span class="ms-name">${esc(m)}</span><span class="ms-track"><i style="width:${(s / max * 100).toFixed(2)}%"></i></span><span class="ms-val">${fmt(s)}</span></button>`;
    }).join("") : `<p class="ms-empty">ไม่มีข้อมูลในช่วงนี้ / No records in this period</p>`;

    // Trend: the last N periods up to the chosen one, all machines or the one picked.
    const keys = Array.from({ length: M.back }, (_, i) => step(mode, state.period, i - M.back + 1));
    const series = keys.map((k) => ({ k, v: totalOf(perMachine(mode, k), state.machine) }));
    const tmax = Math.max(1, ...series.map((x) => x.v));
    root.querySelector(".ms-trend-title").textContent = `แนวโน้ม ${M.back} ${mode === "day" ? "วัน / days" : mode === "month" ? "เดือน / months" : "ปี / years"} · ${state.machine || "ทุกเครื่อง / All machines"}`;
    const peak = series.reduce((a, x) => (x.v > a.v ? x : a), series[0]);
    root.querySelector(".ms-trend").innerHTML = `<div class="ms-cols">${series.map((x) => `<button type="button" class="ms-col${x.k === state.period ? " on" : ""}" data-period="${esc(x.k)}" data-tip="<b>${esc(label(mode, x.k))}</b><br>${fmt(x.v)} shot">
        <span class="ms-col-val">${x.v && (x.k === state.period || x === peak) ? short(x.v) : ""}</span><span class="ms-col-area"><i style="height:${(x.v / tmax * 100).toFixed(2)}%"></i></span><span class="ms-col-tick">${esc(tick(mode, x.k))}</span></button>`).join("")}</div>
      <p class="ms-note">กดแท่งเพื่อเลือกช่วง · ${state.machine ? "กดชื่อเครื่องอีกครั้งเพื่อดูทุกเครื่อง / tap the machine again for all machines" : "กดชื่อเครื่องทางซ้ายเพื่อดูเครื่องเดียว / tap a machine on the left to see it alone"} / Tap a column to pick that period</p>`;
  }

  setInterval(() => { if (!document.hidden) render(false); }, 5000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) render(false); });
  const workspace = document.querySelector("main.workspace");
  if (workspace) new MutationObserver(() => { if (document.querySelector(".dashboard-layout") && !document.getElementById(ID)) render(true); }).observe(workspace, { childList: true });
  render(true);

  // Section menu link, after "Machine efficiency".
  setInterval(() => {
    const nav = document.getElementById("pd-nav");
    if (!nav || nav.querySelector(`a[href="#${ID}"]`)) return;
    const a = document.createElement("a"); a.href = `#${ID}`; a.textContent = "Machine Shot / Machine shots";
    const after = nav.querySelector('a[href="#pd-analytics"]') || nav.querySelector('a[href="#pd-g-machine"]');
    if (after) after.after(a); else nav.append(a);
  }, 3000);
})();
