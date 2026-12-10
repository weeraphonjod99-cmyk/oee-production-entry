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
  const schedule = () => { if (document.hidden || queued) return; queued = true; requestAnimationFrame(() => { queued = false; if (!document.hidden) render(); }); };
  const observer = new MutationObserver(schedule);
  document.addEventListener("visibilitychange", schedule);
  const start = () => { observer.observe(document.body, { childList: true, subtree: true }); schedule(); setInterval(schedule, 1200); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true }); else start();
})();


(() => {
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  const fmt = value => (Number(value) || 0).toLocaleString("th-TH", { maximumFractionDigits: 1 });
  const normalize = value => String(value || "").trim().toLocaleLowerCase().replace(/\s+/g, " ");
  const shiftOf = row => {
    const value = String(row?.shift || row?.shiftName || row?.shiftCode || "").trim().toLocaleLowerCase();
    if (/白|เช้า|day|morning/.test(value)) return "day";
    if (/夜|ดึก|night/.test(value)) return "night";
    return "other";
  };
  const shiftLabel = key => key === "day" ? "กะเช้า / Day" : key === "night" ? "กะดึก / Night" : "ไม่ระบุกะ";
  const getOutput = row => (Number(row?.goodQty) || 0) + (Number(row?.ngQty) || 0) + (Number(row?.testQty) || 0);
  const getTarget = row => {
    try {
      const match = globalThis.__JRTL_TARGET_FOR_LOG__?.(row);
      const matched = Number(match?.targetQty);
      if (match?.matched && Number.isFinite(matched) && matched > 0) return matched;
    } catch {}
    const raw = [row?.targetQty, row?.target, row?.plannedTarget, row?.planQty, row?.capacityTarget, row?.targetOutput].map(Number).find(value => Number.isFinite(value) && value > 0);
    return raw ?? null;
  };
  let panel = null;
  let selectedDate = "";
  let selectedShift = "all";
  let sourceSignature = "";
  function render() {
    const dashboard = document.querySelector(".dashboard-layout");
    const filters = dashboard?.querySelector(".dashboard-filter-panel");
    if (!dashboard || !filters || !dashboard.getClientRects().length) {
      panel?.remove(); panel = null; sourceSignature = ""; return;
    }
    const logs = Array.isArray(globalThis.__JRTL_REPORT_LOGS__) ? globalThis.__JRTL_REPORT_LOGS__ : [];
    const dates = logs.map(row => String(row?.date || row?.recordDate || "").slice(0, 10)).filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort();
    if (!selectedDate && dates.length) selectedDate = dates.at(-1);
    if (!panel || !dashboard.contains(panel)) {
      panel = document.createElement("section");
      panel.className = "dashboard-machine-production";
      panel.innerHTML = '<header class="dmp-heading"><div><span>DAILY OUTPUT BY MACHINE & JOB</span><h2>งานที่ผลิตแยกตามเครื่องและกะ / Daily Production by Machine, Job & Shift</h2><p>เลือกวันที่เพื่อดูงานที่แต่ละเครื่องผลิต · แยกกะเช้าและกะดึก · แท่งสีน้ำเงินคือยอดจริง เส้นสีส้มคือเป้าหมาย</p></div><div class="dmp-controls"><label>วันที่ผลิต<input type="date" aria-label="วันที่ผลิตใน Dashboard"></label><label>กะ<select aria-label="กะใน Dashboard"><option value="all">ทุกกะ</option><option value="day">กะเช้า / Day</option><option value="night">กะดึก / Night</option></select></label></div></header><div class="dmp-summary"></div><div class="dmp-legend"><span><i class="dmp-actual-key"></i>ผลผลิตจริง</span><span><i class="dmp-target-key"></i>เป้าหมาย</span></div><div class="dmp-machine-track" role="list"></div><p class="dmp-note"></p>';
      filters.insertAdjacentElement("afterend", panel);
      panel.querySelector('input[type="date"]').addEventListener("change", event => { selectedDate = event.target.value; sourceSignature = ""; render(); });
      panel.querySelector("select").addEventListener("change", event => { selectedShift = event.target.value; sourceSignature = ""; render(); });
    }
    if (!selectedDate && dates.length) selectedDate = dates.at(-1);
    const dateInput = panel.querySelector('input[type="date"]');
    if (dateInput.value !== selectedDate) dateInput.value = selectedDate;
    const shiftSelect = panel.querySelector("select");
    if (shiftSelect.value !== selectedShift) shiftSelect.value = selectedShift;
    const dayLogs = logs.filter(row => String(row?.date || row?.recordDate || "").slice(0, 10) === selectedDate && (selectedShift === "all" || shiftOf(row) === selectedShift));
    const signature = JSON.stringify([selectedDate, selectedShift, globalThis.__JRTL_TARGET_REVISION__, dayLogs.map(row => [row?.id, row?.machineId, row?.machineName, row?.partNo, row?.productName, row?.shift, row?.goodQty, row?.ngQty, row?.testQty, getTarget(row)])]);
    if (panel.dataset.signature === signature) return;
    const machineMap = new Map();
    for (const row of dayLogs) {
      const id = String(row?.machineId || row?.machineCode || row?.machineName || row?.machine || "unknown");
      const name = String(row?.machineName || row?.machine || globalThis.__JRTL_MACHINES__?.find?.(machine => String(machine?.id || machine?.machineId || machine?.code || "") === id)?.name || id).trim();
      const partNo = String(row?.partNo || row?.partNumber || "").trim();
      const product = String(row?.productName || row?.partName || "").trim();
      const part = [partNo, product].filter(Boolean).join(" · ") || "ไม่ระบุชิ้นงาน";
      const step = String(row?.step || row?.stepName || "").trim();
      const shift = shiftOf(row);
      const key = [normalize(id), shift, normalize(part), normalize(step)].join("|");
      let machine = machineMap.get(normalize(id));
      if (!machine) { machine = { name, jobs: new Map() }; machineMap.set(normalize(id), machine); }
      let job = machine.jobs.get(key);
      if (!job) { job = { part, step, shift, output: 0, target: 0, targetRows: 0, records: 0 }; machine.jobs.set(key, job); }
      job.output += getOutput(row);
      job.records++;
      const target = getTarget(row);
      if (target !== null) { job.target += target; job.targetRows++; }
    }
    const machines = [...machineMap.values()].sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
    const outputTotal = dayLogs.reduce((sum, row) => sum + getOutput(row), 0);
    const targets = [...machineMap.values()].flatMap(machine => [...machine.jobs.values()]);
    const targetTotal = targets.reduce((sum, job) => sum + job.target, 0);
    panel.querySelector(".dmp-summary").innerHTML = '<div><span>เครื่องที่มีรายการผลิต</span><b>' + fmt(machines.length) + ' เครื่อง</b></div><div><span>รุ่นงานตามกะ</span><b>' + fmt(targets.length) + ' รายการ</b></div><div><span>ผลผลิตจริงรวม</span><b>' + fmt(outputTotal) + ' ชิ้น</b></div><div><span>เป้าหมายที่จับคู่ได้</span><b>' + (targetTotal ? fmt(targetTotal) + ' ชิ้น' : 'ไม่มีข้อมูล') + '</b></div>';
    const track = panel.querySelector(".dmp-machine-track");
    track.innerHTML = machines.map(machine => {
      const jobs = [...machine.jobs.values()].sort((a, b) => (a.shift === "day" ? 0 : a.shift === "night" ? 1 : 2) - (b.shift === "day" ? 0 : b.shift === "night" ? 1 : 2) || a.part.localeCompare(b.part, "th"));
      return '<article class="dmp-machine" role="listitem"><header><h3>' + escapeHtml(machine.name) + '</h3><span>' + fmt(jobs.length) + ' งาน</span></header><div class="dmp-jobs">' + jobs.map(job => {
        const hasTarget = job.targetRows > 0;
        const validTarget = hasTarget && job.targetRows === job.records && Number.isFinite(job.target) && job.target > 0;
        const scale = Math.max(1, job.output, job.target);
        const actualWidth = Math.min(100, job.output / scale * 100);
        const targetLeft = validTarget ? Math.min(100, job.target / scale * 100) : 0;
        const attainment = validTarget ? job.output / job.target * 100 : null;
        const tone = validTarget ? (attainment >= 100 ? "met" : "below") : "unknown";
        const targetAlert = validTarget ? "" : " target-alert";
        const targetState = validTarget ? "ครบ" : (hasTarget ? "ไม่ครบหรือไม่ถูกต้อง" : "ไม่มีเป้าหมาย");
        return '<section class="dmp-job' + targetAlert + '" data-target-status="' + (validTarget ? "valid" : "invalid") + '"><div class="dmp-job-shift ' + escapeHtml(job.shift) + '">' + escapeHtml(shiftLabel(job.shift)) + '</div><b class="dmp-job-part">' + escapeHtml(job.part) + '</b><small>' + escapeHtml(job.step ? "Step " + job.step : "ไม่ระบุขั้นตอน") + ' · ' + fmt(job.records) + ' รายการ</small><div class="dmp-plot" role="img" aria-label="' + escapeHtml(job.part + " ผลิต " + fmt(job.output) + " เป้าหมาย " + (validTarget ? fmt(job.target) : targetState)) + '"><i class="dmp-fill ' + tone + '" style="width:' + actualWidth + '%"></i>' + (validTarget ? '<i class="dmp-marker" style="left:' + targetLeft + '%"></i>' : '') + '</div><div class="dmp-values"><strong>' + fmt(job.output) + ' / ' + (validTarget ? fmt(job.target) : '—') + ' ชิ้น</strong><span class="' + tone + '">' + (validTarget ? 'ทำได้ ' + attainment.toLocaleString("th-TH", { maximumFractionDigits: 1 }) + '%' : targetState) + '</span></div></section>';
      }).join("") + '</div></article>';
    }).join("") || '<p class="dmp-empty">' + (selectedDate ? "ไม่พบรายการผลิตในวันที่ " + escapeHtml(selectedDate) : "ไม่มีข้อมูลวันที่ผลิต") + '</p>';
    panel.querySelector(".dmp-note").textContent = dayLogs.length ? "ข้อมูล " + selectedDate + " · รวมแยกตามเครื่อง รุ่นงาน ขั้นตอน และกะ · เป้าหมายคำนวณตามข้อมูล Capacity ที่จับคู่ได้" : "ไม่พบข้อมูลการผลิตสำหรับวันที่และกะที่เลือก";
    panel.dataset.signature = signature;
  }
  let queued = false;
  const schedule = () => { if (document.hidden || queued) return; queued = true; requestAnimationFrame(() => { queued = false; if (!document.hidden) render(); }); };
  document.addEventListener("visibilitychange", schedule);
  const start = () => { new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true }); schedule(); setInterval(schedule, 1000); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true }); else start();
})();