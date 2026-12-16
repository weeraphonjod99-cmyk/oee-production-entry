// Dashboard production overview: a daily cockpit at the top of the dashboard,
// a sticky section menu, and section group titles (ordering is done in CSS).
// Uses the same logs, target matcher and downtime rules as the React app.
(() => {
  const DOWNTIME = [
    ["changeoverMinutes", "เปลี่ยนรุ่น"],
    ["inspectionMinutes", "ตรวจสอบ"],
    ["equipmentRepairMinutes", "ซ่อมเครื่อง"],
    ["moldRepairMinutes", "ซ่อมแม่พิมพ์"],
    ["materialChangeMinutes", "เปลี่ยนวัตถุดิบ"],
    ["emergencyStopMinutes", "หยุดไม่ทราบสาเหตุ"],
    ["meetingMinutes", "ประชุม / 5S / เปลี่ยนกะ"],
    ["plannedStopMinutes", "หยุดตามแผน"],
    ["newModelMinutes", "ทดลองงานใหม่"],
  ];
  const GROUPS = [
    { id: "pd-g-daily", order: 1, title: "รายวัน", en: "Daily", long: true },
    { id: "pd-g-machine", order: 10, title: "ติดตามกำลังผลิตรายเครื่อง", en: "Machine performance tracker" },
    { id: "pd-g-loss", order: 30, title: "การสูญเสียและ OEE", en: "Losses & OEE" },
    { id: "pd-g-month", order: 50, title: "สรุปรายเดือน", en: "Monthly summary" },
    { id: "pd-g-maint", order: 70, title: "การเปลี่ยนรุ่นและการบำรุงรักษา", en: "Changeovers & maintenance" },
    { id: "pd-g-other", order: 80, title: "กำลังคน", en: "Manpower" },
  ];
  const state = { date: "", shift: "all", signature: "" };
  const FULL_KEY = "pd-dashboard-show-all";

  const num = (v) => Number(v) || 0;
  const fmt = (v, d = 0) => Number.isFinite(v) ? v.toLocaleString("th-TH", { maximumFractionDigits: d, minimumFractionDigits: d }) : "—";
  const compact = (v) => !Number.isFinite(v) ? "—" : Math.abs(v) >= 1e6 ? fmt(v / 1e6, 2) + "M" : Math.abs(v) >= 1e4 ? fmt(v / 1e3, 1) + "K" : fmt(v);
  const pct = (v, d = 1) => Number.isFinite(v) ? fmt(v * 100, d) + "%" : "—";
  // Attainment: never round a shortfall up to 100% (99.7% stays 99.7%, not "100%").
  const apct = (v) => !Number.isFinite(v) ? "—" : v < 1 && Math.round(v * 100) >= 100 ? fmt(Math.floor(v * 1000) / 10, 1) + "%" : fmt(v * 100, 0) + "%";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const shiftOf = (v) => {
    const t = String(v ?? "").trim().toLowerCase();
    return ["day", "a", "d", "白", "เช้า", "กลางวัน"].includes(t) ? "day" : ["night", "b", "n", "夜", "ดึก", "กลางคืน"].includes(t) ? "night" : t;
  };
  const manualMeeting = (log) => { const t = String(log.buttonDetails || ""); return t.includes("H ") || t.includes("ประชุม/5S") || t.includes("Meeting"); };
  const lossOf = (log, key) => { const v = num(log[key]); return key !== "meetingMinutes" || manualMeeting(log) ? v : Math.max(v - 130, 0); };
  const downtimeOf = (log) => DOWNTIME.reduce((sum, [key]) => sum + lossOf(log, key), 0);
  // Loss inside planned production time: every stop except planned stop (X), which is outside the plan (not in target, PPT or A).
  // Planned time comes from the app (all recorded minutes − X, capped at 630 − X per machine-shift).
  const planLossOf = (log) => typeof globalThis.__JRTL_PPT_OF__ === "function"
    ? Math.max(globalThis.__JRTL_PPT_OF__(log) - num(log.normalMinutes), 0)
    : Math.max(downtimeOf(log) - lossOf(log, "plannedStopMinutes"), 0);
  const outputOf = (log) => num(log.goodQty) + num(log.ngQty) + num(log.testQty);
  // Ideal rate (pcs/min) for Performance: the 100% speed from the capacity master, else the entered speed × cavity (set by the bundle patch).
  const idealRateOf = (log) => { const f = globalThis.__JRTL_IDEAL_RATE__; const v = f ? Number(f(log)) : 0; return Number.isFinite(v) && v > 0 ? v : 0; };
  let targetCache = new WeakMap(), targetRev = null;
  const targetOf = (log) => {
    const rev = [globalThis.__JRTL_TARGET_REVISION__ || 0, globalThis.__JRTL_CAPACITY__?.fetchedAt || ""].join("|");
    if (rev !== targetRev) { targetRev = rev; targetCache = new WeakMap(); }
    if (targetCache.has(log)) return targetCache.get(log);
    const value = rawTargetOf(log);
    targetCache.set(log, value);
    return value;
  };
  const rawTargetOf = (log) => {
    try {
      const m = globalThis.__JRTL_TARGET_FOR_LOG__?.(log);
      const t = Number(m?.targetQty);
      return m?.matched && Number.isFinite(t) && t > 0 ? t : null;
    } catch { return null; }
  };
  // Full history used by the monthly charts; the dashboard's own list follows the "Select data" filter.
  const sourceLogs = () => {
    const full = globalThis.__JRTL_WEEKLY_REPORT_SOURCE__;
    return Array.isArray(full) && full.length ? full : globalThis.__JRTL_REPORT_LOGS__;
  };
  let uniqueCache = { src: null, out: [] };
  const allLogs = () => {
    let logs = sourceLogs();
    if (logs === uniqueCache.src) return uniqueCache.out;
    const src = logs;
    if (!Array.isArray(logs)) return [];
    if (typeof globalThis.__JRTL_UNIQUE_LOGS__ === "function") { try { logs = globalThis.__JRTL_UNIQUE_LOGS__(logs); } catch {} }
    const out = logs.filter((l) => l && typeof l.date === "string" && l.date.length >= 10);
    uniqueCache = { src, out };
    return out;
  };
  const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const addDays = (date, n) => { const d = new Date(date + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

  const summarize = (logs) => {
    const s = { output: 0, good: 0, ng: 0, run: 0, down: 0, target: 0, matchedOutput: 0, count: logs.length, matched: 0, ideal: 0, gIdeal: 0, runP: 0, pptP: 0, planLoss: 0 };
    for (const l of logs) {
      const out = outputOf(l), t = targetOf(l);
      s.output += out; s.good += num(l.goodQty); s.ng += num(l.ngQty); s.run += num(l.normalMinutes); s.down += downtimeOf(l); s.planLoss += planLossOf(l);
      if (t !== null) { s.target += t; s.matchedOutput += out; s.matched++; }
      const rate = idealRateOf(l), r = num(l.normalMinutes);
      if (rate > 0) { s.ideal += out / rate; s.gIdeal += num(l.goodQty) / rate; s.runP += r; s.pptP += r + planLossOf(l); }
    }
    s.attain = s.target > 0 ? s.matchedOutput / s.target : null;
    s.quality = s.good + s.ng > 0 ? s.good / (s.good + s.ng) : null;
    s.avail = s.run + s.planLoss > 0 ? s.run / (s.run + s.planLoss) : null;
    s.perf = s.runP > 0 ? s.ideal / s.runP : null;
    // OEE = A × P × Q (JRTL-PRD-PRO-OEE-001)
    // Mixed Part No.: Σ(ICT × Good) ÷ Σ PPT (procedure section 8) = A × P × Q for one part.
    s.oee = s.pptP > 0 ? s.gIdeal / s.pptP : null;
    s.ngRate = s.good + s.ng > 0 ? s.ng / (s.good + s.ng) : null;
    return s;
  };
  const status = (attain) => attain === null ? { cls: "none", icon: "–", label: "ไม่มีเป้า" }
    : attain >= 1 ? { cls: "good", icon: "✓", label: "ถึงเป้า" }
    : attain >= 0.85 ? { cls: "warn", icon: "!", label: "ใกล้เป้า" }
    : { cls: "bad", icon: "✕", label: "ต่ำกว่าเป้า" };

  const tile = (label, value, sub, delta) => `<div class="pd-tile"><span class="pd-tile-label">${label}</span><strong class="pd-tile-value">${value}</strong>${delta || ""}${sub ? `<span class="pd-tile-sub">${sub}</span>` : ""}</div>`;
  const deltaHtml = (cur, prev, upIsGood, asPoints) => {
    if (cur === null || prev === null || !Number.isFinite(cur) || !Number.isFinite(prev)) return "";
    const diff = asPoints ? (cur - prev) * 100 : prev ? (cur - prev) / Math.abs(prev) * 100 : null;
    if (diff === null || Math.abs(diff) < 0.05) return `<span class="pd-delta flat">± 0 จากวันก่อน</span>`;
    const good = diff > 0 === upIsGood;
    return `<span class="pd-delta ${good ? "up" : "down"}">${diff > 0 ? "▲" : "▼"} ${fmt(Math.abs(diff), 1)}${asPoints ? " pt" : "%"} จากวันก่อน</span>`;
  };

  const render = (root) => {
    const logs = allLogs();
    const dates = [...new Set(logs.map((l) => l.date.slice(0, 10)))].filter((d) => d <= today()).sort();
    if (!dates.length) { root.querySelector(".pd-body").innerHTML = `<p class="pd-empty">กำลังโหลดข้อมูลการผลิต… / Loading production data…</p>`; return; }
    if (!state.date || !dates.includes(state.date)) state.date = dates[dates.length - 1];
    const shiftOk = (l) => state.shift === "all" || shiftOf(l.shift) === state.shift;
    const dayLogs = logs.filter((l) => l.date.slice(0, 10) === state.date && shiftOk(l));
    const prevDate = dates[dates.indexOf(state.date) - 1] || null;
    const prev = prevDate ? summarize(logs.filter((l) => l.date.slice(0, 10) === prevDate && shiftOk(l))) : null;
    const s = summarize(dayLogs);
    const st = status(s.attain);

    // Machines.
    const recentFrom = addDays(state.date, -30);
    const activeMachines = new Set(logs.filter((l) => l.date >= recentFrom && l.date <= state.date).map((l) => l.machineName || l.machineId));
    const byMachine = new Map();
    for (const l of dayLogs) {
      const key = l.machineName || l.machineId || "ไม่ระบุเครื่อง";
      const m = byMachine.get(key) || { name: key, logs: [] };
      m.logs.push(l); byMachine.set(key, m);
    }
    const machines = [...byMachine.values()].map((m) => {
      const sum = summarize(m.logs);
      const reasons = DOWNTIME.map(([k, label]) => [label, m.logs.reduce((a, l) => a + lossOf(l, k), 0)]).sort((a, b) => b[1] - a[1]);
      return { ...sum, name: m.name, topReason: reasons[0][1] > 0 ? reasons[0] : null };
    });
    const below = machines.filter((m) => m.attain !== null && m.attain < 1).sort((a, b) => (b.target - b.matchedOutput) - (a.target - a.matchedOutput));
    const noTarget = machines.filter((m) => m.attain === null).length;

    // Downtime reasons for the day.
    const reasons = DOWNTIME.map(([k, label]) => ({ label, min: dayLogs.reduce((a, l) => a + lossOf(l, k), 0) })).filter((r) => r.min > 0).sort((a, b) => b.min - a.min);
    const maxReason = Math.max(1, ...reasons.map((r) => r.min));

    // 14 production days ending on the selected date.
    const idx = dates.indexOf(state.date);
    const trendDates = dates.slice(Math.max(0, idx - 13), idx + 1);
    const trend = trendDates.map((d) => ({ date: d, ...summarize(logs.filter((l) => l.date.slice(0, 10) === d && shiftOk(l))) }));
    const maxBar = Math.max(1, ...trend.map((t) => Math.max(t.output, t.target)));

    const meterWidth = s.attain === null ? 0 : Math.min(100, s.attain * 100);
    const coverage = s.count ? s.matched / s.count : null;
    const body = root.querySelector(".pd-body");
    const tableOpen = !!body.querySelector(".pd-table-view[open]");
    body.innerHTML = `
      <div class="pd-kpis">
        <div class="pd-hero pd-${st.cls}">
          <span class="pd-tile-label">ยอดผลิตเทียบเป้า / Target attainment</span>
          <strong class="pd-hero-value">${apct(s.attain)}</strong>
          <div class="pd-meter" role="img" aria-label="ถึงเป้า ${apct(s.attain)}"><span style="width:${meterWidth}%"></span><i style="left:100%"></i></div>
          <span class="pd-status pd-${st.cls}"><b>${st.icon}</b> ${st.label}</span>
          <span class="pd-tile-sub">${compact(s.matchedOutput)} / ${compact(s.target)} ชิ้น${coverage !== null && coverage < 1 ? ` · เป้าครอบคลุม ${pct(coverage, 0)} ของรายการ` : ""}</span>
        </div>
        ${tile("ผลผลิตรวม / Output", compact(s.output) + " <small>ชิ้น</small>", `งานดี ${compact(s.good)} · เสีย ${compact(s.ng)}`, deltaHtml(s.output, prev?.output ?? null, true, false))}
        ${tile("OEE (A × P × Q)", pct(s.oee), `เดินเครื่อง / A ${pct(s.avail)} × ความเร็ว / P ${pct(s.perf)} × คุณภาพ / Q ${pct(s.quality)}`, deltaHtml(s.oee, prev?.oee ?? null, true, true))}
        ${tile("เดินเครื่อง / Availability", pct(s.avail), `${fmt(s.run / 60, 1)} ชม. เดิน`, deltaHtml(s.avail, prev?.avail ?? null, true, true))}
        ${tile("งานเสีย / NG rate", pct(s.ngRate, 2), `${compact(s.ng)} ชิ้น`, deltaHtml(s.ngRate, prev?.ngRate ?? null, false, true))}
        ${tile("เวลาหยุด / Downtime", fmt(s.down / 60, 1) + " <small>ชม.</small>", reasons[0] ? `มากสุด: ${esc(reasons[0].label)}` : "ไม่มีเวลาหยุด", deltaHtml(s.down, prev?.down ?? null, false, false))}
        ${tile("เครื่องที่ผลิต / Machines", `${byMachine.size} <small>/ ${activeMachines.size}</small>`, `${below.length} เครื่องต่ำกว่าเป้า${noTarget ? ` · ${noTarget} ไม่มีเป้า` : ""}`)}
      </div>
      <div class="pd-grid">
        <section class="pd-card">
          <header><h4>เครื่องที่ต้องติดตาม / Machines below target</h4><span>เรียงตามยอดที่ขาดจากเป้า</span></header>
          ${below.length ? `<table class="pd-table"><thead><tr><th>เครื่อง</th><th class="num">ผลผลิต</th><th class="num">เป้า</th><th class="num">ขาด</th><th>ถึงเป้า</th><th class="num">หยุด (นาที)</th><th>สาเหตุหยุดหลัก</th></tr></thead><tbody>
            ${below.slice(0, 8).map((m) => { const ms = status(m.attain); return `<tr><th scope="row">${esc(m.name)}</th><td class="num">${fmt(m.matchedOutput)}</td><td class="num">${fmt(m.target)}</td><td class="num">${fmt(m.target - m.matchedOutput)}</td><td><div class="pd-mini"><span class="pd-mini-bar"><span class="pd-${ms.cls}" style="width:${Math.min(100, m.attain * 100)}%"></span></span><span class="pd-status pd-${ms.cls}"><b>${ms.icon}</b> ${apct(m.attain)}</span></div></td><td class="num">${fmt(m.down)}</td><td>${m.topReason ? esc(m.topReason[0]) : "—"}</td></tr>`; }).join("")}
          </tbody></table>${below.length > 8 ? `<p class="pd-note">และอีก / plus ${below.length - 8} เครื่อง / machines · ดูทั้งหมดในกราฟ “ยอดผลิตรายวันทุกเครื่อง” ด้านล่าง / see all in the All Machines Daily chart below</p>` : ""}`
          : `<p class="pd-ok"><b>✓</b> ${machines.length ? "ทุกเครื่องที่มีเป้าถึงเป้าแล้ว" : "ยังไม่มีการบันทึกยอดในวันที่เลือก"}</p>`}
        </section>
        <section class="pd-card">
          <header><h4>สาเหตุเวลาหยุด / Downtime by reason</h4><span>นาที · ${esc(state.date)}</span></header>
          ${reasons.length ? `<ul class="pd-reasons">${reasons.map((r) => `<li title="${esc(r.label)}: ${fmt(r.min)} นาที (${pct(r.min / Math.max(1, s.down), 0)})"><span class="pd-reason-name">${esc(r.label)}</span><span class="pd-reason-bar"><span style="width:${r.min / maxReason * 100}%"></span></span><span class="pd-reason-val">${fmt(r.min)}</span></li>`).join("")}</ul>`
          : `<p class="pd-ok"><b>✓</b> ไม่มีเวลาหยุดที่บันทึกไว้</p>`}
        </section>
      </div>
      <section class="pd-card pd-trend">
        <header><h4>ยอดผลิตเทียบเป้า ${trend.length} วันผลิตล่าสุด / Daily output vs target</h4>
          <span class="pd-legend"><i class="pd-key-bar"></i>ผลผลิต <i class="pd-key-target"></i>เป้าหมาย</span></header>
        <div class="pd-bars">${trend.map((t) => { const ts = status(t.attain); return `<button type="button" class="pd-bar-col${t.date === state.date ? " is-current" : ""}" data-date="${t.date}" aria-label="${t.date}: ผลผลิต ${fmt(t.output)} ชิ้น, เป้า ${fmt(t.target)} ชิ้น, ถึงเป้า ${apct(t.attain)}">
            <span class="pd-tip"><b>${t.date}</b>ผลผลิต ${fmt(t.output)} ชิ้น<br>เป้า ${t.target ? fmt(t.target) + " ชิ้น" : "—"}<br>ถึงเป้า ${apct(t.attain)} · OEE ${pct(t.oee)}</span>
            <span class="pd-bar-area"><span class="pd-bar" style="height:${t.output / maxBar * 100}%"></span>${t.target ? `<span class="pd-target" style="bottom:${t.target / maxBar * 100}%"></span>` : ""}</span>
            <span class="pd-bar-pct pd-${ts.cls}">${apct(t.attain)}</span>
            <span class="pd-bar-date">${t.date.slice(8, 10)}/${t.date.slice(5, 7)}</span></button>`; }).join("")}</div>
        <details class="pd-table-view"><summary>ดูเป็นตาราง</summary><table class="pd-table"><thead><tr><th>วันที่</th><th class="num">ผลผลิต</th><th class="num">เป้า</th><th class="num">ถึงเป้า</th><th class="num">OEE</th><th class="num">หยุด (ชม.)</th></tr></thead><tbody>${trend.slice().reverse().map((t) => `<tr><th scope="row">${t.date}</th><td class="num">${fmt(t.output)}</td><td class="num">${fmt(t.target)}</td><td class="num">${apct(t.attain)}</td><td class="num">${pct(t.oee)}</td><td class="num">${fmt(t.down / 60, 1)}</td></tr>`).join("")}</tbody></table></details>
      </section>`;
    if (tableOpen) body.querySelector(".pd-table-view")?.setAttribute("open", "");
    const dateInput = root.querySelector(".pd-date");
    dateInput.value = state.date; dateInput.min = dates[0]; dateInput.max = dates[dates.length - 1];
    root.querySelector(".pd-updated").textContent = `ข้อมูลวันที่ / Date ${state.date}${state.shift === "all" ? "" : state.shift === "day" ? " · กะกลางวัน / Day" : " · กะกลางคืน / Night"} · ${s.count} รายการ / records · อัปเดต / Updated ${new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}`;
    root.dataset.dates = JSON.stringify([dates[0], dates[dates.length - 1]]);
    root._dates = dates;
  };

  globalThis.__PD__ = { DOWNTIME, num, fmt, compact, pct, apct, esc, shiftOf, lossOf, downtimeOf, planLossOf, outputOf, targetOf, idealRateOf, allLogs, sourceLogs, today, addDays, status };

  const build = () => {
    const root = document.createElement("section");
    root.id = "pd-overview";
    root.className = "pd-overview";
    root.innerHTML = `
      <header class="pd-head">
        <div><h2>ภาพรวมการผลิต / Production Overview</h2><p class="pd-updated">กำลังโหลด… / Loading…</p></div>
        <div class="pd-controls">
          <div class="pd-seg" role="group" aria-label="กะ">
            <button type="button" data-shift="all" class="is-on">ทุกกะ</button><button type="button" data-shift="day">กลางวัน</button><button type="button" data-shift="night">กลางคืน</button>
          </div>
          <div class="pd-datebox"><button type="button" class="pd-step" data-step="-1" aria-label="วันผลิตก่อนหน้า">‹</button><input type="date" class="pd-date" aria-label="วันที่"><button type="button" class="pd-step" data-step="1" aria-label="วันผลิตถัดไป">›</button><button type="button" class="pd-latest">ล่าสุด</button></div>
        </div>
      </header>
      <div class="pd-body"></div>`;
    root.addEventListener("click", (e) => {
      const shiftBtn = e.target.closest("[data-shift]");
      if (shiftBtn) { state.shift = shiftBtn.dataset.shift; root.querySelectorAll("[data-shift]").forEach((b) => b.classList.toggle("is-on", b === shiftBtn)); return refresh(true); }
      const step = e.target.closest(".pd-step");
      if (step && root._dates) { const i = root._dates.indexOf(state.date) + Number(step.dataset.step); if (root._dates[i]) { state.date = root._dates[i]; refresh(true); } return; }
      if (e.target.closest(".pd-latest")) { state.date = ""; return refresh(true); }
      const bar = e.target.closest(".pd-bar-col");
      if (bar) { state.date = bar.dataset.date; refresh(true); }
    });
    root.querySelector(".pd-date").addEventListener("change", (e) => {
      const want = e.target.value, dates = root._dates || [];
      state.date = dates.includes(want) ? want : dates.filter((d) => d <= want).pop() || dates[0] || "";
      refresh(true);
    });
    return root;
  };

  const buildNav = () => {
    const nav = document.createElement("nav");
    nav.id = "pd-nav";
    nav.className = "pd-nav";
    nav.setAttribute("aria-label", "หัวข้อใน Dashboard / Dashboard sections");
    nav.innerHTML = `<button type="button" class="pd-nav-toggle" aria-pressed="false"></button><a href="#pd-overview">ภาพรวม / Overview</a>` + GROUPS.filter((g) => g.id !== "pd-g-daily").map((g) => `<a href="#${g.id}">${g.title} / ${g.en}</a>`).join("");
    const toggle = nav.querySelector(".pd-nav-toggle");
    const setFull = (on) => {
      document.body.classList.toggle("pd-full", on);
      toggle.setAttribute("aria-pressed", String(on));
      toggle.textContent = on ? "ซ่อนกราฟที่ซ้ำ / Hide extra charts" : "แสดงกราฟทั้งหมด / Show all charts";
      toggle.title = on ? "กลับไปมุมมองแบบย่อ / Back to the simple view" : "แสดงกราฟเดิมที่ซ่อนไว้ / Show the hidden charts (OEE donut, daily trends, group charts…)";
      try { localStorage.setItem(FULL_KEY, on ? "1" : "0"); } catch {}
    };
    let saved = false; try { saved = localStorage.getItem(FULL_KEY) === "1"; } catch {}
    setFull(saved);
    toggle.addEventListener("click", () => setFull(!document.body.classList.contains("pd-full")));
    nav.addEventListener("click", (e) => {
      // Only in-page section links scroll here; page links (↗) open normally.
      const a = e.target.closest('a[href^="#"]'); if (!a) return;
      e.preventDefault();
      document.querySelector(a.getAttribute("href"))?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return nav;
  };
  const buildGroupTitle = (g, n) => {
    const el = document.createElement("div");
    el.id = g.id;
    el.className = "pd-group-title";
    el.style.order = String(g.order);
    el.innerHTML = `<span class="pd-group-no">${n}</span><h3>${g.title} / ${g.en}</h3>` +
      (g.long ? `<button type="button" class="pd-expand">แสดงตารางเต็ม / Full table</button>` : "");
    el.querySelector(".pd-expand")?.addEventListener("click", (e) => {
      const on = document.body.classList.toggle("pd-expand-long");
      e.currentTarget.textContent = on ? "ย่อตาราง / Collapse" : "แสดงตารางเต็ม / Full table";
    });
    return el;
  };

  let busy = false;
  const refresh = (force) => {
    const layout = document.querySelector(".dashboard-layout");
    if (!layout || busy) return;
    busy = true;
    try {
      let root = layout.querySelector(":scope > #pd-overview");
      if (!document.getElementById("pd-nav")) layout.prepend(buildNav());
      if (!root) { root = build(); layout.prepend(root); force = true; }
      layout.querySelector(":scope > #pd-g-target")?.remove();
      GROUPS.forEach((g, i) => { if (!layout.querySelector(`:scope > #${g.id}`)) layout.append(buildGroupTitle(g, i + 1)); });
      const logs = sourceLogs();
      const sig = [Array.isArray(logs) ? logs.length : -1, logs?.[0]?.id, logs?.[0]?.updatedAt, globalThis.__JRTL_CAPACITY__?.fetchedAt, globalThis.__JRTL_TARGET_REVISION__ || 0, state.date, state.shift].join("|");
      if (force || sig !== state.signature) { state.signature = sig; render(root); }
    } catch (error) {
      console.warn("Production overview could not render", error);
    } finally { busy = false; }
  };

  setInterval(() => { if (!document.hidden) refresh(false); }, 2000);
  // Insert the titles quickly when the dashboard opens (watch only the workspace's direct children, which is cheap).
  const workspace = document.querySelector('main.workspace');
  if (workspace) new MutationObserver(() => { if (!document.getElementById('pd-nav')) refresh(false); }).observe(workspace, { childList: true, subtree: false });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(false); });
  refresh(false);
})();
