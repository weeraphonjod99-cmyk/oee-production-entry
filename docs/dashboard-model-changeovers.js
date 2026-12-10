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
      section.innerHTML = '<div class="mr-changeover-heading"><div><h3>สถิติการเปลี่ยนรุ่นการผลิตรายวัน / Daily Model Changeovers</h3><p>นับรายการผลิตที่บันทึกเวลาเปลี่ยนรุ่นมากกว่า 0 นาที แสดงสัดส่วนจำนวนครั้งที่เปลี่ยนรุ่นของแต่ละเครื่องในวันที่เลือก</p></div><label>เลือกวันที่ <input type="date" aria-label="เลือกวันที่สถิติการเปลี่ยนรุ่น"></label></div><div class="mr-changeover-summary"></div><div class="mr-changeover-chart" role="img" aria-label="จำนวนครั้งที่เปลี่ยนรุ่นแยกตามเครื่อง"></div><p class="mr-changeover-note"></p>';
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
    const active = ranked.filter(item => item.events > 0);
    if (!active.length) {
      const empty = document.createElement("p"); empty.className = "mr-changeover-empty"; empty.textContent = rows.length ? "วันที่เลือกไม่มีรายการที่บันทึกเวลาเปลี่ยนรุ่น" : "ไม่พบข้อมูลสำหรับวันที่เลือก"; chart.append(empty);
    } else {
      const palette = ["#3189d4","#f58220","#2f9e62","#8b5cf6","#eab308","#ef4444","#14b8a6","#ec4899","#64748b","#84cc16","#06b6d4","#a855f7","#f97316","#0ea5e9"];
      let angle = 0;
      const slices = active.map((item,index) => {
        const start = angle, share = item.events / total * 360; angle += share;
        return {item,index,start,end:angle,share};
      });
      const layout = document.createElement("div"); layout.className = "mr-changeover-pie-layout";
      const pie = document.createElement("div"); pie.className = "mr-changeover-pie";
      pie.style.background = "conic-gradient("+slices.map(slice => palette[slice.index % palette.length]+" "+slice.start.toFixed(2)+"deg "+slice.end.toFixed(2)+"deg").join(",")+")";
      pie.setAttribute("role","img");
      pie.setAttribute("aria-label",active.map(slice => slice.machine+" "+slice.events+" ครั้ง").join(", "));
      const center = document.createElement("div"); center.className = "mr-changeover-pie-center";
      const totalNumber = document.createElement("strong"); totalNumber.textContent = total.toLocaleString("th-TH");
      const totalLabel = document.createElement("span"); totalLabel.textContent = "ครั้ง";
      center.append(totalNumber,totalLabel); pie.append(center);
      const legend = document.createElement("div"); legend.className = "mr-changeover-legend";
      for (const slice of slices) {
        const line = document.createElement("div"); line.className = "mr-changeover-legend-row";
        const swatch = document.createElement("i"); swatch.style.backgroundColor = palette[slice.index % palette.length];
        const label = document.createElement("strong"); label.textContent = slice.item.machine;
        const value = document.createElement("span"); value.textContent = slice.item.events.toLocaleString("th-TH")+" ครั้ง · "+(slice.item.events/total*100).toFixed(1)+"%";
        const detail = document.createElement("small"); detail.textContent = slice.item.minutes.toLocaleString("th-TH")+" นาที · "+slice.item.models.size+" รุ่น";
        line.append(swatch,label,value,detail); legend.append(line);
      }
      layout.append(pie,legend); chart.append(layout);
    }
    section.querySelector(".mr-changeover-note").textContent = "กราฟวงกลมแสดงเฉพาะเครื่องที่มีการเปลี่ยนรุ่นมากกว่า 0 ครั้ง"+(shift === "all" ? "" : shift === "day" ? " · กะเช้า" : " · กะดึก");
  }
  function schedule() { if (timer) return; timer = setTimeout(() => { timer = 0; update(); },150); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded",schedule,{once:true}); else schedule();
  new MutationObserver(records => {
    if (records.some(record => [...record.addedNodes].some(node => node.nodeType === 1 && (node.matches?.(reportSelector) || node.querySelector?.(reportSelector))))) schedule();
  }).observe(document.documentElement,{childList:true,subtree:true});
  setInterval(() => { if (document.querySelector(reportSelector)) update(); },3000);
})();