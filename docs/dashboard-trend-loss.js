(() => {
  "use strict";

  // Replacement charts for two dashboard panels drawn by the compiled bundle:
  //  - "วิเคราะห์ปัญหาการผลิต / Production Loss Analysis" (monthly downtime by cause)
  //  - "แนวโน้มกำลังผลิตรายวัน / Daily Production Trend" (daily output vs target)
  // Each new panel carries the original's class, so the dashboard's ordering and the
  // "show all charts" switch still apply; the original is hidden with .jx-replaced.
  // Also restyles the filter panel and shows the KPI downtime in hours.
  const CAUSES = [
    { key: "inspectionMinutes", code: "C", th: "ตรวจงาน", color: "#3a86c8" },
    { key: "moldRepairMinutes", code: "E", th: "ซ่อมแม่พิมพ์", color: "#e3892b" },
    { key: "changeoverMinutes", code: "B", th: "เปลี่ยนรุ่น", color: "#8b6fd6" },
    { key: "equipmentRepairMinutes", code: "D", th: "ซ่อมเครื่อง", color: "#2a9d8f" },
    { key: "plannedStopMinutes", code: "X", th: "หยุดตามแผน", color: "#7f8c9b" },
    { key: "materialChangeMinutes", code: "F", th: "เปลี่ยนวัตถุดิบ", color: "#d65a4a" },
    { key: "meetingMinutes", code: "H", th: "ประชุม/5S/เปลี่ยนกะ", color: "#b8c4d0" },
    { key: "emergencyStopMinutes", code: "G", th: "หยุดไม่ทราบสาเหตุ", color: "#e3b21a" },
    { key: "newModelMinutes", code: "N", th: "ทดลองงานใหม่", color: "#5fb37a" },
  ];
  const MAX_SHIFT_MINUTES = 780; // same rule as the downtime analysis panel
  const MEETING_ALLOWANCE = 130;
  const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const TREND_DAYS = 30;

  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fmt = (value, digits = 0) => (Number(value) || 0).toLocaleString("th-TH", { maximumFractionDigits: digits });
  const pct = value => fmt((Number(value) || 0) * 100, 1) + "%";
  const hours = minutes => fmt(minutes / 60, minutes >= 600 ? 0 : 1);
  const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const monthLabel = key => `${TH_MONTHS[Number(key.slice(5, 7)) - 1]} ${String(Number(key.slice(0, 4)) + 543).slice(-2)}`;
  const causeMinutes = (log, key) => {
    let value = Math.max(0, Number(log?.[key]) || 0);
    if (key === "meetingMinutes" && !/H\s|ประชุม\/5S|Meeting/i.test(String(log?.buttonDetails || ""))) value = Math.max(0, value - MEETING_ALLOWANCE);
    return value;
  };
  const output = log => (Number(log?.goodQty) || 0) + (Number(log?.ngQty) || 0) + (Number(log?.testQty) || 0);
  const targetFor = log => {
    try {
      const match = globalThis.__JRTL_TARGET_FOR_LOG__?.(log);
      const value = Number(match?.targetQty);
      return match?.matched && Number.isFinite(value) && value > 0 ? value : null;
    } catch { return null; }
  };
  // target-status-alerts.js turns "ไม่มีเป้า" text into red pills; these panels style it themselves.
  const optOut = root => root.querySelectorAll("strong,span,small,b,td,th,button,p").forEach(node => { node.dataset.jrtlTargetAlertDone = "1"; });
  const niceStep = max => {
    const raw = Math.max(1, max / 4);
    const magnitude = Math.pow(10, Math.floor(Math.log10(raw)));
    const n = raw / magnitude;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * magnitude;
  };

  function ensureStyles() {
    if (document.getElementById("jx-style")) return;
    const style = document.createElement("style");
    style.id = "jx-style";
    style.textContent = `
.jx-replaced{display:none!important}
.jx-card{box-sizing:border-box;padding:16px 18px;border:1px solid #d5e3ef;border-radius:12px;background:#fff;color:#173f66}
.jx-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:8px 16px;margin-bottom:10px}
.jx-head h2,.jx-head h3{margin:0;color:#143e67;font-size:17px}
.jx-head p{margin:3px 0 0;color:#58738e;font-size:12px}
.jx-chips{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}
.jx-chip{padding:7px 11px;border:1px solid #dde8f2;border-radius:9px;background:#f7fafd;font-size:11.5px;color:#58738e}
.jx-chip b{display:block;margin-top:1px;color:#123f69;font-size:16px;font-variant-numeric:tabular-nums}
.jx-chip b.good{color:#1c7a4b}.jx-chip b.warn{color:#8a5d00}.jx-chip b.bad{color:#a93a2c}
.jx-legend{display:flex;flex-wrap:wrap;gap:5px 14px;margin:0 0 8px;color:#58738e;font-size:11.5px}
.jx-legend span{display:inline-flex;align-items:center;gap:5px}
.jx-legend i{display:inline-block;width:12px;height:10px;border-radius:2px}
.jx-legend i.tick{width:3px;height:13px;background:#173b5e}
.jx-svg{display:block;width:100%;height:auto;overflow:visible}
.jx-svg text{font-family:inherit}
.jx-svg .grid{stroke:#e3ecf5;stroke-width:1}
.jx-svg .axis{fill:#6a8196;font-size:11px}
.jx-svg .lbl{fill:#315879;font-size:11px;font-weight:700}
.jx-svg .val{fill:#123f69;font-size:11.5px;font-weight:800}
.jx-svg .col{cursor:pointer;outline:none}
.jx-svg .col:hover .hit,.jx-svg .col:focus .hit{fill:#eef5fc}
.jx-svg .col.sel .hit{fill:#e3effb}
.jx-loss-grid{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(260px,1fr);gap:14px;align-items:start}
.jx-pareto h4{margin:0 0 2px;color:#143e67;font-size:13.5px}
.jx-pareto>p{margin:0 0 8px;color:#6a8196;font-size:11.5px}
.jx-prow{display:grid;grid-template-columns:minmax(110px,150px) minmax(40px,1fr) 58px 44px 50px;align-items:center;gap:7px;padding:4px 0;font-size:12px}
.jx-prow span{overflow:hidden;color:#173f66;font-weight:700;text-overflow:ellipsis;white-space:nowrap}
.jx-prow span i{display:inline-block;width:10px;height:10px;margin-right:5px;border-radius:2px;vertical-align:-1px}
.jx-prow em{position:relative;height:12px;border-radius:3px;background:#eef3f8}
.jx-prow em b{position:absolute;top:0;bottom:0;left:0;border-radius:3px}
.jx-prow strong{color:#123f69;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.jx-prow small{color:#6a8196;text-align:right;font-variant-numeric:tabular-nums}
.jx-prow .d{font-size:11px;font-weight:700;text-align:right;font-variant-numeric:tabular-nums}
.jx-prow .d.up{color:#a93a2c}.jx-prow .d.down{color:#1c7a4b}.jx-prow .d.flat{color:#8a9bab}
.jx-note{margin:8px 0 0;color:#6a8196;font-size:11px}
.jx-tip{position:fixed;z-index:9999;pointer-events:none;min-width:190px;padding:9px 11px;border-radius:9px;background:#10263f;color:#fff;font-size:12px;box-shadow:0 8px 24px #0a1e3340}
.jx-tip b{display:block;margin-bottom:4px;font-size:12.5px}
.jx-tip p{display:flex;justify-content:space-between;gap:14px;margin:2px 0}
.jx-tip p span{color:#b8c8d8}
@media(max-width:1100px){.jx-loss-grid{grid-template-columns:1fr}}
@media(max-width:640px){.jx-card{padding:12px}.jx-scroll{overflow-x:auto}.jx-scroll .jx-svg{min-width:620px}.jx-prow{grid-template-columns:minmax(90px,120px) minmax(30px,1fr) 52px 40px 44px;gap:5px}}
/* Filter panel and KPI cards */
.dashboard-filter-panel .filter-panel-heading{align-items:center}
.dashboard-filter-panel .filter-quick-actions{gap:6px}
.dashboard-filter-panel .filter-quick-actions button{padding:6px 12px!important;border-radius:999px!important;font-size:12.5px!important;min-height:0!important;box-shadow:none!important}
.dashboard-filter-panel .filter-control-grid{gap:10px!important}
.dashboard-filter-panel .filter-control,.dashboard-filter-panel .filter-one-day-picker{padding:8px 10px!important;border-radius:10px!important}
.dashboard-filter-panel .filter-control>span,.dashboard-filter-panel .filter-one-day-picker>span{font-size:11.5px!important}
.dashboard-filter-panel input,.dashboard-filter-panel select,.dashboard-filter-panel .machine-multi-select summary{min-height:36px!important;height:auto;padding-top:6px!important;padding-bottom:6px!important;font-size:13.5px!important;font-weight:600!important}
@media(min-width:1000px){.dashboard-filter-panel .filter-control-grid{grid-template-columns:minmax(150px,1fr) minmax(150px,1fr) minmax(170px,1fr) minmax(240px,1.6fr) minmax(190px,1.1fr)!important}}
.dashboard-filter-panel .filter-one-day-picker>span{white-space:nowrap}
.dashboard-filter-panel .filter-control-grid input[type=date]{width:100%!important;min-width:0!important;box-sizing:border-box}
.kpi-grid .kpi{padding:11px 14px!important}
.kpi-grid .kpi strong{font-size:24px!important;font-variant-numeric:tabular-nums}
.kpi-grid .kpi small.jx-kpi-sub{display:block;margin-top:2px;color:#6a8196;font-size:11px;font-weight:500}
`;
    document.head.append(style);
  }

  // ---------- tooltip ----------
  let tip = null;
  const showTip = (event, html) => {
    if (!tip) { tip = document.createElement("div"); tip.className = "jx-tip"; document.body.append(tip); }
    tip.innerHTML = html; optOut(tip); tip.style.display = "block";
    const { innerWidth: w, innerHeight: h } = window;
    const box = tip.getBoundingClientRect();
    tip.style.left = Math.min(w - box.width - 8, event.clientX + 14) + "px";
    tip.style.top = Math.min(h - box.height - 8, event.clientY + 14) + "px";
  };
  const hideTip = () => { if (tip) tip.style.display = "none"; };
  const bindTips = (root, tipFor) => root.querySelectorAll("[data-tip]").forEach(node => {
    node.addEventListener("mousemove", event => showTip(event, tipFor(node.dataset.tip)));
    node.addEventListener("mouseleave", hideTip);
  });

  // ---------- Production Loss Analysis ----------
  let lossMonth = "";
  function lossData(logs) {
    const today = todayIso();
    const months = new Map();
    let skipped = 0, future = 0;
    for (const log of logs) {
      const date = String(log?.date || log?.recordDate || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      if (date > today) { future += 1; continue; }
      const per = CAUSES.map(cause => causeMinutes(log, cause.key));
      const down = per.reduce((sum, value) => sum + value, 0);
      if ((Math.max(0, Number(log.normalMinutes) || 0) + down) > MAX_SHIFT_MINUTES) { skipped += 1; continue; }
      const key = date.slice(0, 7);
      const month = months.get(key) || { key, causes: CAUSES.map(() => 0), total: 0, records: 0 };
      per.forEach((value, index) => { month.causes[index] += value; });
      month.total += down; month.records += 1;
      months.set(key, month);
    }
    const now = new Date();
    const keys = Array.from({ length: 12 }, (_, index) => { const d = new Date(now.getFullYear(), now.getMonth() - (11 - index), 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; });
    return { list: keys.map(key => months.get(key) || { key, causes: CAUSES.map(() => 0), total: 0, records: 0 }), skipped, future };
  }

  function renderLoss() {
    const original = document.querySelector(".mr-charts > section.mr-loss-monthly:not(.jx-loss)");
    if (!original) return;
    const logs = globalThis.__JRTL_WEEKLY_REPORT_SOURCE__?.length ? globalThis.__JRTL_WEEKLY_REPORT_SOURCE__ : globalThis.__JRTL_REPORT_LOGS__;
    if (!Array.isArray(logs)) return;
    let panel = original.parentElement.querySelector(":scope > .jx-loss");
    const signature = `${logs.length}|${globalThis.__JRTL_LOGS_REV__ || 0}|${logs[0]?.id}|${logs.at(-1)?.id}|${lossMonth}|${todayIso()}`;
    if (panel && panel.dataset.signature === signature && original.classList.contains("jx-replaced")) return;
    ensureStyles();
    const data = lossData(logs);
    const list = data.list;
    let index = list.findIndex(month => month.key === lossMonth);
    if (index < 0) { index = list.length - 1; while (index > 0 && !list[index].total) index -= 1; }
    const selected = list[index];
    const previous = index > 0 ? list[index - 1] : null;

    const W = 760, H = 300, L = 46, R = 10, T = 22, B = 34;
    const PW = W - L - R, PH = H - T - B;
    const maxValue = Math.max(1, ...list.map(month => month.total)) / 60;
    const step = niceStep(maxValue);
    const top = Math.ceil(maxValue / step) * step;
    const slot = PW / list.length;
    const barW = Math.min(40, slot * 0.6);
    let svg = `<svg class="jx-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="เวลาหยุดรายเดือนแยกตามสาเหตุ (ชั่วโมง)">`;
    for (let value = 0; value <= top + 1e-9; value += step) {
      const y = T + PH - (value / top) * PH;
      svg += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text class="axis" x="${L - 6}" y="${y + 4}" text-anchor="end">${fmt(value)}</text>`;
    }
    svg += `<text class="axis" x="${L - 6}" y="${T - 9}" text-anchor="end">ชม.</text>`;
    list.forEach((month, i) => {
      const cx = L + slot * (i + 0.5);
      svg += `<g class="col${i === index ? " sel" : ""}" data-month="${month.key}" data-tip="${month.key}" tabindex="0" role="button" aria-label="${esc(monthLabel(month.key))} เวลาหยุด ${hours(month.total)} ชม."><rect class="hit" x="${cx - slot / 2 + 2}" y="${T - 14}" width="${slot - 4}" height="${PH + 14}" rx="6" fill="transparent"/>`;
      let y = T + PH;
      CAUSES.forEach((cause, c) => {
        const value = month.causes[c] / 60;
        if (value <= 0) return;
        const h = (value / top) * PH;
        y -= h;
        svg += `<rect x="${cx - barW / 2}" y="${y}" width="${barW}" height="${Math.max(0, h - (h > 2 ? 1 : 0))}" fill="${cause.color}"/>`;
      });
      if (month.total > 0) svg += `<text class="val" x="${cx}" y="${y - 5}" text-anchor="middle">${hours(month.total)}</text>`;
      svg += `<text class="lbl" x="${cx}" y="${T + PH + 16}" text-anchor="middle">${monthLabel(month.key)}</text></g>`;
    });
    svg += `</svg>`;

    const ranked = CAUSES.map((cause, c) => ({ ...cause, minutes: selected.causes[c], before: previous ? previous.causes[c] : null })).filter(row => row.minutes > 0 || (row.before || 0) > 0).sort((a, b) => b.minutes - a.minutes);
    const maxCause = Math.max(1, ...ranked.map(row => row.minutes));
    const change = previous && previous.total ? (selected.total - previous.total) / previous.total : null;
    const pareto = `<div class="jx-pareto"><h4>${esc(monthLabel(selected.key))} · ${hours(selected.total)} ชม.</h4><p>${change === null ? "ไม่มีข้อมูลเดือนก่อนให้เทียบ" : `${change >= 0 ? "เพิ่มขึ้น" : "ลดลง"} ${pct(Math.abs(change))} จาก ${esc(monthLabel(previous.key))} (${hours(previous.total)} ชม.)`} · คอลัมน์ขวาสุด = เปลี่ยนจากเดือนก่อน (ชม.)</p>${ranked.length ? ranked.map(row => {
      const delta = row.before === null ? null : (row.minutes - row.before) / 60;
      const cls = delta === null || Math.abs(delta) < 0.5 ? "flat" : delta > 0 ? "up" : "down";
      return `<div class="jx-prow" title="${esc(`${row.code} ${row.th}: ${fmt(row.minutes)} นาที`)}"><span><i style="background:${row.color}"></i>${esc(row.code + " " + row.th)}</span><em><b style="width:${(row.minutes / maxCause) * 100}%;background:${row.color}"></b></em><strong>${hours(row.minutes)}</strong><small>${selected.total ? pct(row.minutes / selected.total) : "—"}</small><span class="d ${cls}">${delta === null ? "—" : (delta > 0 ? "+" : delta < 0 ? "−" : "±") + fmt(Math.abs(delta), Math.abs(delta) < 10 ? 1 : 0)}</span></div>`;
    }).join("") : `<p class="jx-note">ไม่มีเวลาหยุดในเดือนนี้</p>`}</div>`;

    const legend = `<div class="jx-legend">${CAUSES.filter((cause, c) => list.some(month => month.causes[c] > 0)).map(cause => `<span><i style="background:${cause.color}"></i>${esc(cause.code + " " + cause.th)}</span>`).join("")}</div>`;
    const notes = [];
    if (data.skipped) notes.push(`ไม่นับ ${fmt(data.skipped)} รายการที่เวลาผลิต + หยุดเกิน ${MAX_SHIFT_MINUTES / 60} ชม. ต่อรายการ (บันทึกผิดปกติ)`);
    if (data.future) notes.push(`ไม่นับ ${fmt(data.future)} รายการที่ลงวันที่ในอนาคต`);

    if (!panel) {
      panel = document.createElement("section");
      original.insertAdjacentElement("afterend", panel);
    }
    panel.className = "mr-loss-monthly jx-loss jx-card";
    panel.dataset.signature = signature;
    panel.innerHTML = `<div class="jx-head"><div><h3>วิเคราะห์ปัญหาการผลิต / Production Loss Analysis</h3><p>ชั่วโมงหยุดเครื่องรายเดือนแยกตามสาเหตุ · 12 เดือนล่าสุด · กดเดือนเพื่อดูรายละเอียด</p></div></div>${legend}<div class="jx-loss-grid"><div class="jx-scroll">${svg}</div>${pareto}</div>${notes.length ? `<p class="jx-note">${esc(notes.join(" · "))}</p>` : ""}`;
    optOut(panel);
    original.classList.add("jx-replaced");
    panel.querySelectorAll(".col").forEach(col => {
      const pick = () => { lossMonth = col.dataset.month; hideTip(); renderLoss(); };
      col.addEventListener("click", pick);
      col.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); pick(); } });
    });
    bindTips(panel, key => {
      const month = list.find(item => item.key === key);
      const rows = CAUSES.map((cause, c) => ({ cause, value: month.causes[c] })).filter(row => row.value > 0).sort((a, b) => b.value - a.value).slice(0, 5);
      return `<b>${esc(monthLabel(key))} · ${hours(month.total)} ชม.</b>${rows.map(row => `<p><span>${esc(row.cause.code + " " + row.cause.th)}</span>${hours(row.value)} ชม.</p>`).join("") || "<p>ไม่มีเวลาหยุด</p>"}<p><span>รายการบันทึก</span>${fmt(month.records)}</p>`;
    });
  }

  // ---------- Daily Production Trend ----------
  function trendData(logs) {
    const today = todayIso();
    const days = new Map();
    let future = 0;
    for (const log of logs) {
      const date = String(log?.date || log?.recordDate || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      if (date > today) { future += 1; continue; }
      const day = days.get(date) || { date, output: 0, matchedOutput: 0, target: 0, records: 0, unmatched: 0, machines: new Set(), run: 0 };
      const out = output(log);
      const target = targetFor(log);
      day.output += out; day.records += 1; day.run += Math.max(0, Number(log.normalMinutes) || 0);
      day.machines.add(log.machineName || log.machineId);
      if (target) { day.target += target; day.matchedOutput += out; } else day.unmatched += 1;
      days.set(date, day);
    }
    const list = [...days.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-TREND_DAYS);
    return { list, future };
  }

  function renderTrend() {
    const original = document.querySelector(".dashboard-layout > .daily-pro-trend-panel:not(.jx-trend)");
    if (!original) return;
    const logs = globalThis.__JRTL_REPORT_LOGS__;
    if (!Array.isArray(logs)) return;
    let panel = original.parentElement.querySelector(":scope > .jx-trend");
    const hasTargets = typeof globalThis.__JRTL_TARGET_FOR_LOG__ === "function";
    const signature = `${logs.length}|${globalThis.__JRTL_LOGS_REV__ || 0}|${logs[0]?.id}|${logs.at(-1)?.id}|${hasTargets}|${todayIso()}`;
    if (panel && panel.dataset.signature === signature && original.classList.contains("jx-replaced")) return;
    ensureStyles();
    const { list, future } = trendData(logs);
    const totals = list.reduce((acc, day) => ({ output: acc.output + day.output, matched: acc.matched + day.matchedOutput, target: acc.target + day.target }), { output: 0, matched: 0, target: 0 });
    const attainment = totals.target ? totals.matched / totals.target : null;
    const daysWithTarget = list.filter(day => day.target > 0);
    const daysMet = daysWithTarget.filter(day => day.matchedOutput >= day.target).length;
    const half = Math.floor(list.length / 2);
    const avg = rows => rows.length ? rows.reduce((sum, day) => sum + day.output, 0) / rows.length : 0;
    const trendChange = list.length >= 4 && avg(list.slice(0, half)) ? (avg(list.slice(half)) - avg(list.slice(0, half))) / avg(list.slice(0, half)) : null;
    const tone = value => value === null ? "" : value >= 1 ? "good" : value >= 0.8 ? "warn" : "bad";
    const toneColor = { good: "#2f9e68", warn: "#e3a21a", bad: "#d65a4a", "": "#9cb4cc" };

    const W = 900, H = 290, L = 54, R = 10, T = 18, B = 34;
    const PW = W - L - R, PH = H - T - B;
    const maxValue = Math.max(1, ...list.flatMap(day => [day.output, day.target]));
    const step = niceStep(maxValue);
    const top = Math.ceil(maxValue / step) * step;
    const slot = list.length ? PW / list.length : PW;
    const barW = Math.min(26, slot * 0.62);
    const labelEvery = list.length > 20 ? 2 : 1;
    let svg = `<svg class="jx-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="ผลผลิตรายวันเทียบเป้าหมาย">`;
    for (let value = 0; value <= top + 1e-9; value += step) {
      const y = T + PH - (value / top) * PH;
      svg += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text class="axis" x="${L - 6}" y="${y + 4}" text-anchor="end">${fmt(value)}</text>`;
    }
    list.forEach((day, i) => {
      const cx = L + slot * (i + 0.5);
      const ratio = day.target ? day.matchedOutput / day.target : null;
      const h = (day.output / top) * PH;
      const y = T + PH - h;
      svg += `<g class="col" data-tip="${day.date}"><rect class="hit" x="${cx - slot / 2 + 1}" y="${T}" width="${Math.max(1, slot - 2)}" height="${PH}" rx="4" fill="transparent"/>`;
      if (h > 0) svg += `<path d="M${cx - barW / 2},${T + PH} V${y + 3} a3,3 0 0 1 3,-3 H${cx + barW / 2 - 3} a3,3 0 0 1 3,3 V${T + PH} Z" fill="${toneColor[tone(ratio)]}"/>`;
      if (day.target) { const ty = T + PH - (day.target / top) * PH; svg += `<rect x="${cx - barW / 2 - 3}" y="${ty - 1.5}" width="${barW + 6}" height="3" rx="1.5" fill="#173b5e"/>`; }
      if ((i % labelEvery === 0 && !(i === list.length - 2 && labelEvery > 1)) || i === list.length - 1) svg += `<text class="lbl" x="${cx}" y="${T + PH + 15}" text-anchor="middle">${day.date.slice(8)}/${day.date.slice(5, 7)}</text>`;
      svg += `</g>`;
    });
    svg += `</svg>`;

    const chips = `<div class="jx-chips">
<div class="jx-chip">ช่วงที่แสดง<b>${list.length ? `${esc(list[0].date)} – ${esc(list.at(-1).date)}` : "—"}</b></div>
<div class="jx-chip">ผลผลิตรวม<b>${fmt(totals.output)} ชิ้น</b></div>
<div class="jx-chip">เป้าหมายรวม<b>${totals.target ? fmt(totals.target) + " ชิ้น" : "—"}</b></div>
<div class="jx-chip">ผลผลิตเทียบเป้า<b class="${tone(attainment)}">${attainment === null ? "—" : pct(attainment)}</b></div>
<div class="jx-chip">วันที่ทำได้ตามเป้า<b>${daysWithTarget.length ? `${fmt(daysMet)} / ${fmt(daysWithTarget.length)} วัน` : "—"}</b></div>
<div class="jx-chip">แนวโน้ม (ครึ่งหลังเทียบครึ่งแรก)<b class="${trendChange === null ? "" : trendChange >= 0 ? "good" : "bad"}">${trendChange === null ? "—" : (trendChange >= 0 ? "▲ " : "▼ ") + pct(Math.abs(trendChange))}</b></div>
</div>`;
    const legend = `<div class="jx-legend"><span><i style="background:#2f9e68"></i>ถึงเป้า</span><span><i style="background:#e3a21a"></i>80–99% ของเป้า</span><span><i style="background:#d65a4a"></i>ต่ำกว่า 80%</span><span><i style="background:#9cb4cc"></i>ไม่มีเป้า</span><span><i class="tick"></i>เป้าหมายของวัน</span></div>`;
    const notes = ["% เทียบเป้าคิดเฉพาะรายการที่จับคู่เป้าได้"];
    if (future) notes.push(`ไม่นับ ${fmt(future)} รายการที่ลงวันที่ในอนาคต`);
    if (!hasTargets) notes.push("ยังโหลดข้อมูลเป้าหมายไม่เสร็จ");

    if (!panel) {
      panel = document.createElement("div");
      original.insertAdjacentElement("afterend", panel);
    }
    panel.className = "analysis-panel daily-pro-trend-panel jx-trend jx-card";
    panel.dataset.signature = signature;
    panel.innerHTML = `<div class="jx-head"><div><h2>แนวโน้มกำลังผลิตรายวัน / Daily Production Trend</h2><p>ผลผลิตรวมทุกเครื่องต่อวันเทียบเป้าหมาย · ${TREND_DAYS} วันล่าสุดที่มีข้อมูลตามตัวกรอง</p></div></div>${chips}${legend}${list.length ? `<div class="jx-scroll">${svg}</div>` : `<p class="jx-note">ไม่มีข้อมูลในช่วงที่เลือก</p>`}<p class="jx-note">${esc(notes.join(" · "))}</p>`;
    optOut(panel);
    original.classList.add("jx-replaced");
    bindTips(panel, date => {
      const day = list.find(item => item.date === date);
      const ratio = day.target ? day.matchedOutput / day.target : null;
      return `<b>${esc(date)}</b><p><span>ผลผลิต</span>${fmt(day.output)} ชิ้น</p><p><span>เป้าหมาย</span>${day.target ? fmt(day.target) + " ชิ้น" : "—"}</p><p><span>เทียบเป้า</span>${ratio === null ? "—" : pct(ratio)}</p><p><span>เวลาผลิต</span>${hours(day.run)} ชม.</p><p><span>เครื่อง / รายการ</span>${fmt(day.machines.size)} / ${fmt(day.records)}</p>${day.unmatched ? `<p><span>ไม่มีเป้า</span>${fmt(day.unmatched)} รายการ</p>` : ""}`;
    });
  }

  // ---------- KPI downtime in hours ----------
  function tweakKpis() {
    document.querySelectorAll(".kpi-grid .kpi").forEach(card => {
      const label = card.querySelector("span")?.textContent || "";
      const value = card.querySelector("strong");
      if (!value || !/downtime|เวลาหยุด/i.test(label)) return;
      const match = value.textContent.match(/^([\d,]+(?:\.\d+)?)\s*นาที$/);
      if (!match) return;
      const minutes = Number(match[1].replace(/,/g, ""));
      value.textContent = `${fmt(minutes / 60)} ชม.`;
      let sub = card.querySelector("small.jx-kpi-sub");
      if (!sub) { sub = document.createElement("small"); sub.className = "jx-kpi-sub"; card.append(sub); }
      sub.textContent = `${fmt(minutes)} นาที`;
    });
  }

  let queued = false;
  const run = () => { queued = false; renderLoss(); renderTrend(); tweakKpis(); };
  const schedule = () => { if (queued || document.hidden) return; queued = true; requestAnimationFrame(run); };
  const start = () => {
    ensureStyles();
    new MutationObserver(mutations => {
      if (mutations.every(mutation => (mutation.target.nodeType === 1 ? mutation.target : mutation.target.parentElement)?.closest?.(".jx-card,.jx-tip"))) return;
      schedule();
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    document.addEventListener("visibilitychange", schedule);
    setInterval(schedule, 2000);
    schedule();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
