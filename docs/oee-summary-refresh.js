(() => {
  "use strict";

  // Cleaner layout for the dashboard "สรุป OEE / OEE Summary" panel. The panel itself is rendered by
  // the compiled app bundle; this reads the figures the app already computed from that markup (so the
  // numbers stay identical), hides the original blocks and draws one compact summary in their place.
  const PANEL = ".oee-summary-chart";
  const ISSUE_COLORS = ["#d65a4a", "#e3892b", "#e3b21a", "#7a9cc0"];

  const clean = value => String(value ?? "").replace(/\s+/g, " ").trim();
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const numberIn = value => {
    const match = clean(value).match(/-?[\d,]+(?:\.\d+)?/);
    return match ? Number(match[0].replace(/,/g, "")) : 0;
  };
  const percentIn = value => {
    const match = clean(value).match(/(-?[\d.]+)\s*%/);
    return match ? Number(match[1]) / 100 : 0;
  };
  const fmt = (value, digits = 0) => (Number(value) || 0).toLocaleString("th-TH", { maximumFractionDigits: digits });
  const hours = minutes => fmt(minutes / 60, minutes >= 6000 ? 0 : 1);
  const pct = value => fmt((Number(value) || 0) * 100, 1) + "%";

  function read(panel) {
    const hero = panel.querySelector(".oee-hero-score");
    const metrics = [...panel.querySelectorAll(".oee-hero-metrics p")];
    const factors = [...panel.querySelectorAll(".oee-factor-combo-legend p")];
    const issues = [...panel.querySelectorAll(".oee-issue-legend p")].map(row => ({
      label: clean(row.querySelector("span")?.textContent),
      minutes: numberIn(row.querySelector("b")?.textContent),
      share: percentIn(row.querySelector("b")?.textContent),
    })).filter(row => row.label && row.minutes > 0);
    const actions = [...panel.querySelectorAll(".oee-improvement-card li")].map(item => ({
      label: clean(item.querySelector("b")?.textContent).replace(/^\d+\.\s*/, ""),
      th: clean(item.querySelector('.oee-action-language[lang="th"]')?.textContent),
      en: clean(item.querySelector('.oee-action-language[lang="en"]')?.textContent),
      minutes: numberIn(item.querySelector(":scope > span")?.textContent),
    })).filter(item => item.label);
    const factor = index => percentIn(factors[index]?.querySelector("b")?.textContent);
    return {
      oee: percentIn(hero?.querySelector("strong")?.textContent),
      status: clean(hero?.querySelector("b")?.textContent),
      run: numberIn(metrics[0]?.querySelector("strong")?.textContent),
      down: numberIn(metrics[1]?.querySelector("strong")?.textContent),
      output: numberIn(metrics[2]?.querySelector("strong")?.textContent),
      availability: factor(0),
      performance: factor(1),
      quality: factor(2),
      issues,
      actions,
    };
  }

  function ensureStyles() {
    if (document.getElementById("oee-x-style")) return;
    const style = document.createElement("style");
    style.id = "oee-x-style";
    style.textContent = `
.oee-summary-chart.oee-x-ready > .oee-executive-summary,.oee-summary-chart.oee-x-ready > .oee-summary-layout{display:none!important}
.oee-x{display:grid;gap:12px;margin-top:10px;color:#173f66}
.oee-x-top{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1fr) minmax(0,1.15fr);gap:12px}
.oee-x-card{min-width:0;padding:14px 16px;border:1px solid #d5e3ef;border-radius:12px;background:#fff}
.oee-x-card h3{margin:0 0 8px;color:#58738e;font-size:12px;font-weight:800;letter-spacing:.02em}
.oee-x-score{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.oee-x-score b{color:#123f69;font-size:44px;line-height:1;font-variant-numeric:tabular-nums}
.oee-x-pill{padding:3px 10px;border-radius:999px;font-size:12px;font-weight:800}
.oee-x-pill.good{background:#e3f4ea;color:#1c7a4b}.oee-x-pill.warn{background:#fbf0d6;color:#8a5d00}.oee-x-pill.critical{background:#fbe5e1;color:#a93a2c}
.oee-x-formula{margin:6px 0 12px;color:#6a8196;font-size:11.5px}
.oee-x-meter{display:grid;grid-template-columns:118px minmax(0,1fr) 52px;align-items:center;gap:8px;margin-top:7px;font-size:12px}
.oee-x-meter span{color:#315879;font-weight:700}
.oee-x-meter i{position:relative;height:10px;border-radius:5px;background:#eef3f8;overflow:hidden}
.oee-x-meter i b{position:absolute;top:0;bottom:0;left:0;border-radius:5px}
.oee-x-meter em{color:#123f69;font-style:normal;font-weight:800;text-align:right;font-variant-numeric:tabular-nums}
.oee-x-split{display:flex;height:22px;margin:4px 0 10px;border-radius:6px;overflow:hidden;background:#eef3f8}
.oee-x-split i{display:block;height:100%}
.oee-x-split i+i{border-left:2px solid #fff}
.oee-x-rows{display:grid;gap:6px}
.oee-x-row{display:grid;grid-template-columns:12px minmax(0,1fr) auto 52px;align-items:center;gap:8px;font-size:12.5px}
.oee-x-row i{width:12px;height:12px;border-radius:3px}
.oee-x-row span{overflow:hidden;color:#315879;text-overflow:ellipsis;white-space:nowrap}
.oee-x-row b{color:#123f69;font-variant-numeric:tabular-nums;white-space:nowrap}
.oee-x-row em{color:#6a8196;font-style:normal;font-size:11.5px;text-align:right;font-variant-numeric:tabular-nums}
.oee-x-output{display:flex;justify-content:space-between;align-items:baseline;margin-top:12px;padding-top:10px;border-top:1px solid #edf2f7;font-size:12px;color:#58738e}
.oee-x-output b{color:#123f69;font-size:20px;font-variant-numeric:tabular-nums}
.oee-x-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.oee-x-action{display:grid;grid-template-columns:30px minmax(0,1fr);gap:10px;padding:12px 14px;border:1px solid #d5e3ef;border-radius:12px;background:#fff}
.oee-x-action>b{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;color:#fff;font-size:14px}
.oee-x-action h4{margin:0;color:#143e67;font-size:13.5px}
.oee-x-action small{display:block;margin:2px 0 6px;color:#a93a2c;font-size:11.5px;font-weight:700}
.oee-x-action p{margin:0;color:#315879;font-size:12px;line-height:1.45}
.oee-x-action p.en{margin-top:4px;color:#7a8ea2;font-size:11px}
.oee-x-head{display:flex;align-items:baseline;gap:10px;margin:2px 0 -4px;color:#143e67;font-size:13.5px;font-weight:800}
.oee-x-head span{color:#6a8196;font-size:11.5px;font-weight:500}
@media(max-width:1180px){.oee-x-top{grid-template-columns:1fr 1fr}.oee-x-top>.oee-x-card:last-child{grid-column:1/-1}.oee-x-actions{grid-template-columns:1fr}}
@media(max-width:640px){.oee-x-top{grid-template-columns:1fr}.oee-x-score b{font-size:38px}.oee-x-meter{grid-template-columns:96px minmax(0,1fr) 48px}}
`;
    document.head.append(style);
  }

  function render(panel) {
    const data = read(panel);
    const signature = JSON.stringify(data);
    let box = panel.querySelector(":scope > .oee-x");
    if (box && box.dataset.signature === signature) return;
    if (!panel.querySelector(".oee-hero-score")) return;
    ensureStyles();
    if (!box) {
      box = document.createElement("div");
      box.className = "oee-x";
      const title = panel.querySelector(":scope > .section-title");
      if (title) title.insertAdjacentElement("afterend", box); else panel.prepend(box);
    }
    box.dataset.signature = signature;
    panel.classList.add("oee-x-ready");

    const tone = data.oee >= 0.75 ? "good" : data.oee >= 0.5 ? "warn" : "critical";
    const total = data.run + data.down;
    const runShare = total ? data.run / total : 0;
    const downShare = total ? data.down / total : 0;
    const meter = (label, value, color) => `<div class="oee-x-meter" title="${esc(label)} ${pct(value)}"><span>${esc(label)}</span><i><b style="width:${Math.min(100, value * 100)}%;background:${color}"></b></i><em>${pct(value)}</em></div>`;

    const scoreCard = `<section class="oee-x-card"><h3>OEE รวม / Overall OEE</h3><div class="oee-x-score"><b>${pct(data.oee)}</b>${data.status ? `<span class="oee-x-pill ${tone}">${esc(data.status)}</span>` : ""}</div><p class="oee-x-formula">OEE = ความพร้อมเดินเครื่อง × ความเร็ว × คุณภาพ / Availability × Performance × Quality</p>${meter("ความพร้อมเดินเครื่อง / A", data.availability, "#2f9e68")}${meter("ความเร็ว / P", data.performance, "#8b5cf6")}${meter("คุณภาพ / Q", data.quality, "#3a86c8")}${meter("OEE", data.oee, tone === "good" ? "#1c7a4b" : tone === "warn" ? "#e3a21a" : "#d65a4a")}</section>`;

    const timeCard = `<section class="oee-x-card"><h3>เวลาทั้งหมด / Time · ${hours(total)} ชม.</h3><div class="oee-x-split" role="img" aria-label="เดินเครื่อง ${pct(runShare)} หยุด ${pct(downShare)}">${runShare ? `<i style="width:${runShare * 100}%;background:#2f9e68" title="เดินเครื่อง ${pct(runShare)}"></i>` : ""}${downShare ? `<i style="width:${downShare * 100}%;background:#d65a4a" title="หยุด ${pct(downShare)}"></i>` : ""}</div><div class="oee-x-rows"><div class="oee-x-row" title="${fmt(data.run)} นาที"><i style="background:#2f9e68"></i><span>เวลาเดินเครื่อง / Run</span><b>${hours(data.run)} ชม.</b><em>${pct(runShare)}</em></div><div class="oee-x-row" title="${fmt(data.down)} นาที"><i style="background:#d65a4a"></i><span>เวลาหยุด / Downtime</span><b>${hours(data.down)} ชม.</b><em>${pct(downShare)}</em></div></div><div class="oee-x-output"><span>ผลผลิตรวม / Total output</span><b>${fmt(data.output)} ชิ้น</b></div></section>`;

    const issueTotal = data.issues.reduce((sum, row) => sum + row.minutes, 0) || 1;
    const issueCard = `<section class="oee-x-card"><h3>เวลาหยุดแยกตามสาเหตุ / Downtime by cause</h3>${data.issues.length ? `<div class="oee-x-split" role="img" aria-label="สัดส่วนเวลาหยุดตามสาเหตุ">${data.issues.map((row, index) => `<i style="width:${(row.minutes / issueTotal) * 100}%;background:${ISSUE_COLORS[index % ISSUE_COLORS.length]}" title="${esc(row.label)} ${pct(row.share)}"></i>`).join("")}</div><div class="oee-x-rows">${data.issues.map((row, index) => `<div class="oee-x-row" title="${esc(row.label)} · ${fmt(row.minutes)} นาที"><i style="background:${ISSUE_COLORS[index % ISSUE_COLORS.length]}"></i><span>${esc(row.label)}</span><b>${hours(row.minutes)} ชม.</b><em>${pct(row.share)}</em></div>`).join("")}</div>` : `<p class="oee-x-formula">ไม่มีเวลาหยุดตามตัวกรองนี้ / No downtime for the selected filters</p>`}</section>`;

    const actions = data.actions.filter(item => item.minutes > 0);
    const actionBlock = actions.length ? `<div class="oee-x-head">แนวทางปรับปรุง / Improvement focus <span>เรียงจากสาเหตุที่เสียเวลามากที่สุด</span></div><div class="oee-x-actions">${actions.map((item, index) => `<section class="oee-x-action"><b style="background:${ISSUE_COLORS[index % ISSUE_COLORS.length]}">${index + 1}</b><div><h4>${esc(item.label)}</h4><small>${hours(item.minutes)} ชม. · ${pct(total && data.down ? item.minutes / data.down : 0)} ของเวลาหยุด</small>${item.th ? `<p>${esc(item.th)}</p>` : ""}${item.en ? `<p class="en">${esc(item.en)}</p>` : ""}</div></section>`).join("")}</div>` : "";

    box.innerHTML = `<div class="oee-x-top">${scoreCard}${timeCard}${issueCard}</div>${actionBlock}`;
  }

  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      document.querySelectorAll(PANEL).forEach(render);
    });
  };
  const start = () => {
    new MutationObserver(mutations => {
      // Ignore our own writes; react to the app re-rendering its panel.
      if (mutations.every(mutation => (mutation.target.nodeType === 1 ? mutation.target : mutation.target.parentElement)?.closest?.(".oee-x"))) return;
      schedule();
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    schedule();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
