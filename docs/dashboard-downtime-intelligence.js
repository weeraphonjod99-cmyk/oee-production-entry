(() => {
  const fields = ["changeoverMinutes", "inspectionMinutes", "equipmentRepairMinutes", "moldRepairMinutes", "materialChangeMinutes", "emergencyStopMinutes", "meetingMinutes", "plannedStopMinutes", "newModelMinutes"];
  const number = value => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 }).format(Number(value) || 0);
  const hours = minutes => `${((Number(minutes) || 0) / 60).toLocaleString("th-TH", { maximumFractionDigits: 1 })} ชม.`;
  const pct = value => `${((Number(value) || 0) * 100).toLocaleString("th-TH", { maximumFractionDigits: 1 })}%`;
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const downtime = log => fields.reduce((sum, key) => {
    let value = Number(log?.[key]) || 0;
    if (key === "meetingMinutes" && !/H\s|ประชุม\/5S|Meeting/i.test(String(log?.buttonDetails || ""))) value = Math.max(0, value - 130);
    return sum + value;
  }, 0);
  const signatureOf = logs => `${logs.length}|${logs.slice(0, 1).map(log => log.id).join("")}|${logs.slice(-1).map(log => `${log.id}:${log.goodQty}:${log.moldRepairMinutes}:${log.meetingMinutes}`).join("")}`;

  function render() {
    const dashboard = document.querySelector(".dashboard-layout");
    const filters = dashboard?.querySelector(".dashboard-filter-panel");
    if (!dashboard || !filters || !dashboard.getClientRects().length) return;
    const logs = Array.isArray(globalThis.__JRTL_REPORT_LOGS__) ? globalThis.__JRTL_REPORT_LOGS__ : null;
    if (!logs) return;
    const signature = signatureOf(logs);
    let panel = dashboard.querySelector(".dashboard-downtime-intelligence");
    const machines = Array.isArray(globalThis.__JRTL_MACHINES__) ? globalThis.__JRTL_MACHINES__ : [];
    if (panel?.__sourceLogs === logs && panel?.__sourceMachines === machines && panel?.dataset.signature === signature) return;

    const daily = new Map(), byMachine = new Map(), byProduct = new Map();
    let stopped = 0, majorCount = 0, minorCount = 0, majorMinutes = 0, minorMinutes = 0, run = 0, planned = 0;
    const machineNames = new Map(machines.map(machine => [machine.id || machine.machineId, machine.name || machine.machineName || machine.label || machine.id]));
    for (const log of logs) {
      const down = Math.max(0, downtime(log));
      const runMinutes = Math.max(0, Number(log.normalMinutes) || 0);
      run += runMinutes;
      planned += Math.max(0, Number(log.workMinutes) || runMinutes + down);
      const date = String(log.date || log.recordDate || "ไม่ระบุวันที่");
      daily.set(date, (daily.get(date) || 0) + down);
      if (down > 0) { stopped++; if (down >= 3) { majorCount++; majorMinutes += down; } else { minorCount++; minorMinutes += down; } }
      const machineId = String(log.machineId || log.machineName || "unknown");
      const machineLabel = machineNames.get(machineId) || log.machineName || machineId;
      const machine = byMachine.get(machineId) || { key: machineId, label: machineLabel, count: 0, minutes: 0 };
      machine.minutes += down; machine.count += down > 0 ? 1 : 0; byMachine.set(machineId, machine);
      const productKey = `${machineId}|${log.partNo || log.productName || "-"}`;
      const product = byProduct.get(productKey) || { key: productKey, label: log.partNo || log.productName || "ไม่ระบุรุ่น", count: 0, minutes: 0, major: 0, minor: 0 };
      product.minutes += down; product.count += down > 0 ? 1 : 0; product.major += down >= 3 ? down : 0; product.minor += down > 0 && down < 3 ? down : 0; byProduct.set(productKey, product);
    }
    const totalDown = majorMinutes + minorMinutes;
    const dailyRows = [...daily].sort(([a], [b]) => a.localeCompare(b)).slice(-31);
    const machineRows = [...byMachine.values()].sort((a, b) => b.minutes - a.minutes).slice(0, 10);
    const productRows = [...byProduct.values()].sort((a, b) => b.minutes - a.minutes).slice(0, 10);
    const maxDay = Math.max(1, ...dailyRows.map(([, value]) => value));
    const maxMachine = Math.max(1, ...machineRows.map(row => row.minutes));
    const majorShare = totalDown > 0 ? majorMinutes / totalDown : 0;
    const availability = run + totalDown > 0 ? run / (run + totalDown) : 0;
    const dailyChart = dailyRows.length ? dailyRows.map(([date, value]) => `<div class="dti-day" title="${escapeHtml(date)} · ${hours(value)} (${number(value)} นาที)"><span>${value > 0 ? hours(value) : ""}</span><i style="height:${Math.max(value > 0 ? 3 : 0, value / maxDay * 100)}%"></i><small>${escapeHtml(date.slice(5))}</small></div>`).join("") : `<p class="dti-empty">ไม่มีข้อมูลตามตัวกรองนี้</p>`;
    const machineChart = machineRows.length ? machineRows.map(row => `<div class="dti-rank" title="${escapeHtml(row.label)} · ${number(row.minutes)} นาที"><span>${escapeHtml(row.label)}</span><i><b style="width:${row.minutes / maxMachine * 100}%"></b></i><strong>${hours(row.minutes)}</strong></div>`).join("") : `<p class="dti-empty">ไม่มีเวลาหยุดที่บันทึก</p>`;
    const productTable = productRows.length ? `<div class="dti-table-wrap"><table><thead><tr><th>Part No.</th><th>รายการหยุด</th><th>หยุดใหญ่</th><th>หยุดเล็ก</th><th>เวลาหยุด</th><th>เฉลี่ย/รายการ</th></tr></thead><tbody>${productRows.map(row => `<tr><td title="${escapeHtml(row.label)}">${escapeHtml(row.label)}</td><td>${number(row.count)}</td><td>${hours(row.major)}</td><td>${hours(row.minor)}</td><td>${hours(row.minutes)}</td><td>${row.count ? hours(row.minutes / row.count) : "—"}</td></tr>`).join("")}</tbody></table></div>` : `<p class="dti-empty">ไม่มีข้อมูลตามตัวกรองนี้</p>`;
    const html = `<header class="dti-heading"><div><span>ประสิทธิภาพการผลิต / PERFORMANCE</span><h2>วิเคราะห์เวลาหยุดเครื่องจักร / Downtime analysis</h2><p>สรุปตามตัวกรอง Dashboard · หยุดใหญ่ ≥ 3 นาทีต่อรายการ, หยุดเล็ก &lt; 3 นาที</p></div><b>${number(logs.length)} รายการบันทึก</b></header>
      <div class="dti-kpis"><article><span>รายการที่มีเวลาหยุด</span><strong>${number(stopped)}</strong><small>รายการ</small></article><article><span>เวลาหยุดรวม</span><strong>${hours(totalDown)}</strong><small>${number(totalDown)} นาที</small></article><article><span>เวลาผลิตจริง</span><strong>${hours(run)}</strong><small>${number(run)} นาที</small></article><article><span>เวลาแผน/บันทึก</span><strong>${hours(planned)}</strong><small>จากเวลาทำงานในรายการ</small></article><article><span>ความพร้อมเดินเครื่อง</span><strong>${pct(availability)}</strong><small>ผลิต ÷ (ผลิต + หยุด)</small></article></div>
      <div class="dti-grid"><article class="dti-card dti-split"><h3>หยุดใหญ่ เทียบ หยุดเล็ก</h3><div class="dti-donut" style="--major-share:${majorShare * 100}%"><div><strong>${pct(majorShare)}</strong><span>หยุดใหญ่</span></div></div><div class="dti-legend"><p><i class="major"></i><span>หยุดใหญ่ ≥ 3 นาที</span><b>${number(majorCount)} รายการ · ${hours(majorMinutes)}</b></p><p><i class="minor"></i><span>หยุดเล็ก &lt; 3 นาที</span><b>${number(minorCount)} รายการ · ${hours(minorMinutes)}</b></p></div></article>
      <article class="dti-card dti-trend"><h3>แนวโน้มเวลาหยุดรายวัน</h3><div class="dti-daily-chart">${dailyChart}</div></article><article class="dti-card dti-machine"><h3>เวลาหยุดแยกตามเครื่อง (ชั่วโมง)</h3>${machineChart}</article><article class="dti-card dti-products"><h3>วิเคราะห์เวลาหยุดตามรุ่นงาน</h3>${productTable}</article></div>`;
    if (!panel) { panel = document.createElement("section"); panel.className = "dashboard-downtime-intelligence"; filters.insertAdjacentElement("afterend", panel); }
    panel.innerHTML = html;
    panel.dataset.signature = signature;
    panel.__sourceLogs = logs;
    panel.__sourceMachines = machines;
  }

  let queued = false;
  const schedule = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; render(); }); };
  const observer = new MutationObserver(schedule);
  const start = () => { observer.observe(document.body, { childList: true, subtree: true }); schedule(); setInterval(schedule, 1200); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true }); else start();
})();

