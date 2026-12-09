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

  const jobSignature = logs => JSON.stringify(logs.map(log => [log.id, log.machineId, log.partNo, log.step, log.productionOrderNo, log.productionOrderRowNumber, log.goodQty, log.ngQty, log.testQty, log.normalMinutes]));
  const jobNumber = value => Number(value) || 0;
  const normalizeKey = value => String(value ?? "").trim().toLocaleLowerCase("en").replace(/[^a-z0-9ก-๙]/g, "");
  const jobTargetResult = (log, context) => {
    try { return globalThis.__JRTL_TARGET_FOR_LOG__?.(log) || null; } catch { return null; }
  };

  function renderMachineJobs() {
    const dashboard = document.querySelector(".dashboard-layout");
    const filters = dashboard?.querySelector(".dashboard-filter-panel");
    const logs = Array.isArray(globalThis.__JRTL_REPORT_LOGS__) ? globalThis.__JRTL_REPORT_LOGS__ : null;
    if (!dashboard || !filters || !logs) return;
    const context = globalThis.__JRTL_CAPACITY_CONTEXT__ || globalThis.__JRTL_CAPACITY__ || null;
    const records = Array.isArray(context?.records) ? context.records : [];
    const machines = Array.isArray(globalThis.__JRTL_MACHINES__) ? globalThis.__JRTL_MACHINES__ : [];
    const signature = `${jobSignature(logs)}|${globalThis.__JRTL_TARGET_REVISION__ || 0}|${machines.map(machine => `${machine.id}:${machine.name}`).join("|")}`;
    let panel = dashboard.querySelector(".dashboard-machine-jobs");
    if (panel?.dataset.signature === signature) return;

    const machineNames = new Map(machines.map(machine => [String(machine.id || machine.machineId), machine.name || machine.machineName || machine.label || machine.id]));
    const grouped = new Map();
    const findCapacityRecord = log => {
      const machine = normalizeKey(log.machineName || machineNames.get(String(log.machineId)) || log.machineId);
      const part = normalizeKey(log.partNo);
      const step = normalizeKey(log.step);
      const candidates = records.filter(record => normalizeKey(record.machineName || record.sheetName || record.machineNo) === machine && normalizeKey(record.partNo) === part);
      return candidates.find(record => normalizeKey(record.step) === step) || (candidates.length === 1 ? candidates[0] : null);
    };

    for (const log of logs) {
      const machineId = String(log.machineId || log.machineName || "unknown");
      const machineName = machineNames.get(machineId) || log.machineName || machineId;
      const productName = String(log.productName || "ไม่ระบุรุ่น").trim();
      const partNo = String(log.partNo || "ไม่ระบุ Part No.").trim();
      const step = String(log.step || "-").trim();
      const orderNo = String(log.productionOrderNo || "").trim();
      const rowNo = String(log.productionOrderRowNumber || "").trim();
      const capacityRecord = findCapacityRecord(log);
      const pairedRows = capacityRecord?.itemNumber ? records.filter(record =>
        normalizeKey(record.machineName || record.sheetName) === normalizeKey(capacityRecord.machineName || capacityRecord.sheetName) &&
        String(record.itemNumber) === String(capacityRecord.itemNumber) &&
        normalizeKey(record.partNo) !== normalizeKey(capacityRecord.partNo) &&
        Number(record.qty || 0) === Number(capacityRecord.qty || 0) &&
        Number(record.target8h || 0) === Number(capacityRecord.target8h || 0) &&
        Number(record.kpi85PerMinute || 0) === Number(capacityRecord.kpi85PerMinute || 0)
      ) : [];
      const paired = pairedRows.length > 0;
      const pairedPart = paired ? [capacityRecord.partNo, pairedRows[0].partNo].filter(Boolean).sort().join(" / ") : "";
      const pairedName = paired ? [capacityRecord.productName, pairedRows[0].productName].filter(Boolean).sort().join(" + ") : "";
      const jobKey = paired
        ? JSON.stringify([machineId, "shared-die", capacityRecord.machineName, capacityRecord.itemNumber, step, orderNo, rowNo])
        : JSON.stringify([machineId, partNo, productName, step, orderNo, rowNo]);
      let job = grouped.get(jobKey);
      if (!job) {
        job = { machineId, machineName, partNo: paired ? pairedPart : partNo, productName: paired ? pairedName : productName, step, orderNo, rowNo, count: 0, sides: new Map(), paired };
        grouped.set(jobKey, job);
      }
      const side = job.sides.get(partNo) || { output: 0, target: 0, targetKnown: true, good: 0, ng: 0, test: 0, run: 0 };
      side.output += jobNumber(log.goodQty) + jobNumber(log.ngQty) + jobNumber(log.testQty);
      side.good += jobNumber(log.goodQty); side.ng += jobNumber(log.ngQty); side.test += jobNumber(log.testQty);
      side.run += jobNumber(log.normalMinutes);
      const target = jobTargetResult(log, context);
      if (Number.isFinite(Number(target?.targetQty)) && Number(target.targetQty) > 0) side.target += Number(target.targetQty);
      else side.targetKnown = false;
      job.sides.set(partNo, side);
      job.count++;
    }

    const jobsByMachine = new Map();
    for (const job of grouped.values()) {
      const sideValues = [...job.sides.values()];
      job.output = job.paired ? Math.max(0, ...sideValues.map(side => side.output)) : sideValues.reduce((sum, side) => sum + side.output, 0);
      job.target = job.paired ? Math.max(0, ...sideValues.filter(side => side.targetKnown).map(side => side.target)) : sideValues.reduce((sum, side) => sum + (side.targetKnown ? side.target : 0), 0);
      job.hasTarget = job.paired ? sideValues.some(side => side.targetKnown) : sideValues.every(side => side.targetKnown) && job.target > 0;
      job.good = job.paired ? Math.max(0, ...sideValues.map(side => side.good)) : sideValues.reduce((sum, side) => sum + side.good, 0);
      job.ng = job.paired ? Math.max(0, ...sideValues.map(side => side.ng)) : sideValues.reduce((sum, side) => sum + side.ng, 0);
      job.test = job.paired ? Math.max(0, ...sideValues.map(side => side.test)) : sideValues.reduce((sum, side) => sum + side.test, 0);
      job.run = job.paired ? Math.max(0, ...sideValues.map(side => side.run)) : sideValues.reduce((sum, side) => sum + side.run, 0);
      const rows = jobsByMachine.get(job.machineId) || { name: job.machineName, jobs: [] };
      rows.jobs.push(job); jobsByMachine.set(job.machineId, rows);
    }

    const fmt = value => new Intl.NumberFormat("th-TH", { maximumFractionDigits: 0 }).format(value || 0);
    const compact = value => value >= 1_000_000 ? `${(value / 1_000_000).toLocaleString("th-TH", { maximumFractionDigits: 1 })}M` : value >= 10_000 ? `${(value / 1_000).toLocaleString("th-TH", { maximumFractionDigits: 1 })}K` : fmt(value);
    const machinePanels = [...jobsByMachine.values()].sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })).map(machine => {
      machine.jobs.sort((a, b) => b.run - a.run || a.productName.localeCompare(b.productName));
      const tiles = machine.jobs.map(job => {
        const scale = Math.max(1, job.output, job.hasTarget ? job.target : 0);
        const actualHeight = Math.max(job.output > 0 ? 4 : 0, Math.min(100, job.output / scale * 100));
        const targetBottom = job.hasTarget ? Math.min(100, job.target / scale * 100) : 0;
        const gap = job.output - job.target;
        const percent = job.hasTarget && job.target > 0 ? job.output / job.target * 100 : null;
        const status = percent === null ? "ไม่มีเป้าหมาย" : Math.abs(gap) < 0.5 ? "ถึงเป้าพอดี" : `${gap > 0 ? "เกินเป้า" : "ต่ำกว่าเป้า"} ${Math.abs(gap).toLocaleString("th-TH", { maximumFractionDigits: 0 })} ชิ้น · ${Math.abs(gap / job.target * 100).toLocaleString("th-TH", { maximumFractionDigits: 1 })}%`;
        const statusClass = percent === null ? "missing" : gap >= 0 ? "met" : "below";
        const title = `${job.productName} · Part No. ${job.partNo} · Step ${job.step} · ผลิต ${fmt(job.output)} ชิ้น · เป้า ${job.hasTarget ? fmt(job.target) : "ไม่มีข้อมูล"} ชิ้น · Good ${fmt(job.good)} · NG ${fmt(job.ng)} · ทดลอง ${fmt(job.test)} · เวลาเดินเครื่อง ${job.run.toLocaleString("th-TH", { maximumFractionDigits: 1 })} นาที`;
        return `<article class="dmj-job" title="${escapeHtml(title)}"><strong class="dmj-product">${escapeHtml(job.productName)}</strong><span class="dmj-part">${escapeHtml(job.partNo)}${job.orderNo ? ` · ใบสั่ง ${escapeHtml(job.orderNo)}` : ""}${job.rowNo ? ` · งาน #${escapeHtml(job.rowNo)}` : ""}</span><small class="dmj-step">Step ${escapeHtml(job.step || "-")} · ${fmt(job.count)} รายการ</small><div class="dmj-chart" aria-label="${escapeHtml(title)}"><i class="dmj-grid dmj-grid-1"></i><i class="dmj-grid dmj-grid-2"></i><i class="dmj-grid dmj-grid-3"></i>${job.hasTarget ? `<i class="dmj-target" style="bottom:${targetBottom}%"></i>` : ""}<b class="dmj-bar" style="height:${actualHeight}%"></b></div><div class="dmj-values"><b>${compact(job.output)}</b><span> / ${job.hasTarget ? compact(job.target) : "ไม่มีเป้า"}</span></div><div class="dmj-breakdown"><span><i class="good"></i>Good ${fmt(job.good)}</span><span><i class="ng"></i>NG ${fmt(job.ng)}</span><span><i class="test"></i>ทดลอง ${fmt(job.test)}</span></div><div class="dmj-legend"><span><i class="actual"></i>ผลิตจริง</span>${job.hasTarget ? '<span><i class="target-key"></i>เป้าหมาย</span>' : ""}</div><b class="dmj-status ${statusClass}">${escapeHtml(status)}${percent !== null ? ` · ทำได้ ${percent.toLocaleString("th-TH", { maximumFractionDigits: 1 })}%` : ""}</b></article>`;
      }).join("");
      return `<section class="dmj-machine"><header><strong>${escapeHtml(machine.name)}</strong><span>${machine.jobs.length} งาน</span></header><div class="dmj-jobs">${tiles}</div></section>`;
    }).join("");

    if (!panel) { panel = document.createElement("section"); panel.className = "dashboard-machine-jobs"; filters.insertAdjacentElement("afterend", panel); }
    panel.innerHTML = `<header class="dmj-heading"><div><span>DAILY OUTPUT BY JOB</span><h2>ผลผลิตแยกแท่งตามงาน ภายในเครื่องเดียวกัน</h2><p>แต่ละแท่งแสดงยอดผลิตและเป้าหมายของงานนั้น · เครื่องเดียวกันอยู่ในการ์ดเดียว</p></div><b>${fmt(grouped.size)} งาน</b></header><div class="dmj-machines">${machinePanels || '<p class="dmj-empty">ไม่มีรายการผลิตตามตัวกรองนี้</p>'}</div>`;
    panel.dataset.signature = signature;
  }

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
  const schedule = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; render(); renderMachineJobs(); }); };
  const observer = new MutationObserver(schedule);
  const start = () => { observer.observe(document.body, { childList: true, subtree: true }); schedule(); setInterval(schedule, 1200); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true }); else start();
})();

