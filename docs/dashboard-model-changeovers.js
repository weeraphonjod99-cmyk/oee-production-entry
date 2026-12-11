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
  function renderTrends(logs, selectedDate) {
    let panel = document.getElementById("mr-changeover-trends");
    if (!panel) {
      panel = document.createElement("section");
      panel.id = "mr-changeover-trends";
      panel.className = "mr-changeover-trends";
      panel.innerHTML = '<div class="mr-changeover-trends-head"><div><h3>สรุปการเปลี่ยนรุ่นแม่พิมพ์ / Mold Changeover Summary</h3><p>เปรียบเทียบจำนวนครั้งที่เปลี่ยนรุ่น รายเดือน รายสัปดาห์ และรายวัน</p></div><label>เลือกเดือน <input type="month" aria-label="เลือกเดือนสำหรับกราฟสรุปการเปลี่ยนรุ่น"></label></div><div class="mr-changeover-trends-grid"><article class="mr-changeover-trend-card" data-period="month"><h4>รายเดือน</h4><p>จำนวนครั้งแยกตามเดือนในปีที่เลือก</p><div class="mr-changeover-trend-chart"></div></article><article class="mr-changeover-trend-card" data-period="week"><h4>รายสัปดาห์</h4><p>จำนวนครั้งแยกตามสัปดาห์ในเดือนที่เลือก</p><div class="mr-changeover-trend-chart"></div></article><article class="mr-changeover-trend-card" data-period="day"><h4>รายวัน</h4><p>จำนวนครั้งแยกตามวันในเดือนที่เลือก</p><div class="mr-changeover-trend-chart"></div></article></div><p class="mr-changeover-trends-note">นับรายการผลิตที่มีเวลาเปลี่ยนรุ่นมากกว่า 0 นาที</p>';
      const picker = panel.querySelector('input[type="month"]');
      picker.value = String(selectedDate || today()).slice(0,7);
      picker.addEventListener("change", () => { panel.dataset.signature = ""; renderTrends(logs, selectedDate); });
      const pie = document.getElementById("mr-daily-model-changeover");
      if (pie) pie.after(panel);
    } else {
      const pie = document.getElementById("mr-daily-model-changeover");
      if (pie && panel.previousElementSibling !== pie) pie.after(panel);
    }
    const picker = panel.querySelector('input[type="month"]');
    if (!picker.value) picker.value = String(selectedDate || today()).slice(0,7);
    const monthValue = picker.value;
    const match = /^(\\d{4})-(\\d{2})$/.exec(monthValue);
    if (!match) return;
    const year = Number(match[1]), monthIndex = Number(match[2]) - 1;
    const monthStart = new Date(Date.UTC(year,monthIndex,1));
    const monthEnd = new Date(Date.UTC(year,monthIndex+1,0));
    const monthDays = monthEnd.getUTCDate();
    const source = logs.filter(row => {
      const date = String(row?.date || "").slice(0,10);
      return /^\\d{4}-\\d{2}-\\d{2}$/.test(date) && Number(date.slice(0,4)) === year && Number(date.slice(5,7)) === monthIndex+1;
    });
    const shift = document.querySelector(reportSelector+" .mr-all-machine-shift-select")?.value || "all";
    const selectedRows = source.filter(row => shift === "all" || shiftOf(row) === shift);
    const events = selectedRows.map(row => ({date:String(row.date).slice(0,10),minutes:Number(row.changeoverMinutes)||0})).filter(item => item.minutes > 0);
    const signature = JSON.stringify([monthValue,shift,events]);
    if (panel.dataset.signature === signature) return;
    panel.dataset.signature = signature;
    const counts = new Map();
    for (const event of events) counts.set(event.date,(counts.get(event.date)||0)+1);
    const monthly = Array.from({length:12},(_,index) => {
      const key = year+"-"+String(index+1).padStart(2,"0")+"-";
      let count = 0; for (const [date,value] of counts) if (date.startsWith(key)) count += value;
      return {label:new Intl.DateTimeFormat("th-TH",{month:"short",timeZone:"UTC"}).format(new Date(Date.UTC(year,index,1))),count,title:new Intl.DateTimeFormat("th-TH",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(Date.UTC(year,index,1)))};
    });
    const weeks = [];
    let cursor = new Date(monthStart);
    while (cursor <= monthEnd) {
      const weekday = (cursor.getUTCDay()+6)%7;
      const monday = new Date(cursor); monday.setUTCDate(cursor.getUTCDate()-weekday);
      const sunday = new Date(monday); sunday.setUTCDate(monday.getUTCDate()+6);
      const startDay = monday.getUTCMonth() === monthIndex ? monday.getUTCDate() : 1, endDay = sunday.getUTCMonth() === monthIndex ? sunday.getUTCDate() : monthDays;
      let count = 0;
      for (let day = startDay; day <= endDay; day++) count += counts.get(year+"-"+String(monthIndex+1).padStart(2,"0")+"-"+String(day).padStart(2,"0"))||0;
      weeks.push({label:"ส"+(weeks.length+1),count,title:"วันที่ "+startDay+"–"+endDay+" "+new Intl.DateTimeFormat("th-TH",{month:"short",timeZone:"UTC"}).format(monthStart)});
      cursor = new Date(Date.UTC(year,monthIndex,endDay+1));
    }
    const days = Array.from({length:monthDays},(_,index) => {
      const day=index+1, key=year+"-"+String(monthIndex+1).padStart(2,"0")+"-"+String(day).padStart(2,"0");
      return {label:String(day),count:counts.get(key)||0,title:new Intl.DateTimeFormat("th-TH",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(Date.UTC(year,monthIndex,day)))};
    });
    const monthTitle = new Intl.DateTimeFormat("th-TH",{month:"long",year:"numeric",timeZone:"UTC"}).format(monthStart);
    const series = [
      {key:"month",data:monthly},
      {key:"week",data:weeks},
      {key:"day",data:days}
    ];
    for (const set of series) {
      const card = panel.querySelector('[data-period="'+set.key+'"]');
      const chart = card.querySelector(".mr-changeover-trend-chart");
      chart.replaceChildren();
      const max = Math.max(1,...set.data.map(item=>item.count));
      const inner = document.createElement("div"); inner.className = "mr-changeover-trend-columns";
      for (const item of set.data) {
        const column = document.createElement("div"); column.className = "mr-changeover-trend-column"; column.title=item.title+": "+item.count+" ครั้ง";
        const value = document.createElement("span"); value.className="mr-changeover-trend-value"; value.textContent=String(item.count);
        const plot = document.createElement("div"); plot.className="mr-changeover-trend-plot";
        const bar = document.createElement("i"); bar.className="mr-changeover-trend-bar"; bar.style.height=(item.count?Math.max(4,item.count/max*100):0)+"%"; plot.append(bar);
        const label = document.createElement("small"); label.textContent=item.label;
        column.append(value,plot,label); inner.append(column);
      }
      chart.append(inner);
      card.querySelector("p").textContent = set.key==="month" ? "จำนวนครั้งแยกตามเดือนในปี "+year : set.key==="week" ? "จำนวนครั้งแยกตามสัปดาห์ · "+monthTitle : "จำนวนครั้งแยกตามวัน · "+monthTitle;
    }
    panel.querySelector(".mr-changeover-trends-note").textContent="นับรายการที่มีเวลาเปลี่ยนรุ่นมากกว่า 0 นาที · เดือนที่เลือก: "+monthTitle+(shift==="all"?"":" · "+(shift==="day"?"กะเช้า":"กะดึก"));
  }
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
    renderTrends(logs, selected);
  }
  function schedule() { if (timer) return; timer = setTimeout(() => { timer = 0; update(); },150); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded",schedule,{once:true}); else schedule();
  new MutationObserver(records => {
    if (records.some(record => [...record.addedNodes].some(node => node.nodeType === 1 && (node.matches?.(reportSelector) || node.querySelector?.(reportSelector))))) schedule();
  }).observe(document.documentElement,{childList:true,subtree:true});
  setInterval(() => { if (document.querySelector(reportSelector)) update(); },3000);
})();