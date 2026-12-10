(() => {
  "use strict";
  const reportSelector = ".mr-all-machine-daily-report";
  const today = () => {
    const parts = new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Bangkok",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
    const value = kind => parts.find(part => part.type === kind)?.value || "";
    return value("year")+"-"+value("month")+"-"+value("day");
  };
  const nameOf = row => String(row.machineName || row.machine || row.machineId || row.machineCode || "ไม่ระบุเครื่อง").trim();
  const shiftOf = row => {
    const value = String(row.shift || row.shiftName || row.shiftCode || "").toLowerCase();
    return /白|เช้า|day|morning/.test(value) ? "day" : /夜|ดึก|night/.test(value) ? "night" : "other";
  };
  let timer = 0;
  function update() {
    const report = document.querySelector(reportSelector);
    if (!report) return;
    let section = document.getElementById("mr-daily-model-changeover");
    if (!section) {
      section = document.createElement("section");
      section.id = "mr-daily-model-changeover";
      section.className = "mr-changeover-report";
      section.innerHTML = '<div class="mr-changeover-heading"><div><h3>สถิติการเปลี่ยนรุ่นการผลิตรายวัน / Daily Model Changeovers</h3><p>นับรายการผลิตที่บันทึกเวลาเปลี่ยนรุ่นมากกว่า 0 นาที เรียงจากเครื่องที่เปลี่ยนรุ่นบ่อยที่สุด</p></div><label>เลือกวันที่ <input type="date" aria-label="เลือกวันที่สถิติการเปลี่ยนรุ่น"></label></div><div class="mr-changeover-summary"></div><div class="mr-changeover-chart" role="img" aria-label="จำนวนครั้งที่เปลี่ยนรุ่นแยกตามเครื่อง"></div><p class="mr-changeover-note"></p>';
      section.querySelector("input").value = report.querySelector('input[type="date"]')?.value || today();
      section.querySelector("input").addEventListener("change", () => { section.dataset.signature = ""; update(); });
      report.after(section);
    } else if (section.previousElementSibling !== report) {
      report.after(section);
    }
    const selected = section.querySelector("input").value;
    const logs = Array.isArray(globalThis.__JRTL_WEEKLY_REPORT_SOURCE__) ? globalThis.__JRTL_WEEKLY_REPORT_SOURCE__ : Array.isArray(globalThis.__JRTL_REPORT_LOGS__) ? globalThis.__JRTL_REPORT_LOGS__ : [];
    const shift = report.querySelector(".mr-all-machine-shift-select")?.value || "all";
    const rows = logs.filter(row => String(row?.date || "").slice(0,10) === selected && (shift === "all" || shiftOf(row) === shift));
    const signature = JSON.stringify([selected,shift,rows.map(row => [nameOf(row),row.changeoverMinutes,row.productName,row.partNo])]);
    if (section.dataset.signature === signature) return;
    section.dataset.signature = signature;
    const machines = new Map();
    for (const row of rows) {
      const machine = nameOf(row);
      let item = machines.get(machine);
      if (!item) { item = {machine,events:0,minutes:0,models:new Set()}; machines.set(machine,item); }
      const minutes = Number(row.changeoverMinutes);
      if (Number.isFinite(minutes) && minutes > 0) { item.events++; item.minutes += minutes; }
      const model = String(row.productName || row.partNo || "").trim();
      if (model) item.models.add(model);
    }
    const ranked = [...machines.values()].sort((a,b) => b.events-a.events || b.minutes-a.minutes || a.machine.localeCompare(b.machine,undefined,{numeric:true}));
    const total = ranked.reduce((sum,item) => sum+item.events,0);
    const summary = section.querySelector(".mr-changeover-summary");
    summary.textContent = rows.length ? "เปลี่ยนรุ่น "+total.toLocaleString("th-TH")+" ครั้ง · "+ranked.length+" เครื่องที่มีรายการผลิต · "+rows.length+" รายการผลิต" : "ไม่มีรายการผลิตในวันที่เลือก";
    const chart = section.querySelector(".mr-changeover-chart");
    chart.replaceChildren();
    if (!ranked.length) {
      const empty = document.createElement("p"); empty.className = "mr-changeover-empty"; empty.textContent = "ไม่พบข้อมูลสำหรับวันที่เลือก"; chart.append(empty);
    } else {
      const maximum = Math.max(1,...ranked.map(item => item.events));
      for (const item of ranked) {
        const line = document.createElement("div"); line.className = "mr-changeover-row";
        const label = document.createElement("strong"); label.textContent = item.machine;
        const track = document.createElement("div"); track.className = "mr-changeover-track";
        const bar = document.createElement("span"); bar.className = "mr-changeover-bar"; bar.style.width = (item.events ? Math.max(4,item.events/maximum*100) : 0)+"%";
        track.append(bar);
        const value = document.createElement("span"); value.className = "mr-changeover-value"; value.textContent = item.events.toLocaleString("th-TH")+" ครั้ง";
        const detail = document.createElement("small"); detail.textContent = item.minutes.toLocaleString("th-TH")+" นาที · "+item.models.size+" รุ่น";
        line.append(label,track,value,detail); chart.append(line);
      }
    }
    section.querySelector(".mr-changeover-note").textContent = "นับเฉพาะรายการที่มีเวลาเปลี่ยนรุ่นมากกว่า 0 นาที"+(shift === "all" ? "" : shift === "day" ? " · กะเช้า" : " · กะดึก");
  }
  function schedule() { if (timer) return; timer = setTimeout(() => { timer = 0; update(); },150); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded",schedule,{once:true}); else schedule();
  new MutationObserver(records => {
    if (records.some(record => [...record.addedNodes].some(node => node.nodeType === 1 && (node.matches?.(reportSelector) || node.querySelector?.(reportSelector))))) schedule();
  }).observe(document.documentElement,{childList:true,subtree:true});
  setInterval(() => { if (document.querySelector(reportSelector)) update(); },3000);
})();