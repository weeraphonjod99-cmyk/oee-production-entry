(() => {
  "use strict";

  // Two dashboard panels under "การเปลี่ยนรุ่นและการบำรุงรักษา / Changeovers & maintenance":
  //  - #mr-daily-model-changeover: changeovers per machine on one date (ranked bars).
  //  - #mr-changeover-trends: changeover counts by month, week and day for a chosen month.
  // A changeover is a production record with changeoverMinutes > 0. Both panels follow the
  // shift selected in the all-machine daily report above them. All text is Thai / English.
  const reportSelector = ".mr-all-machine-daily-report";
  const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const EN_MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const COLOR = "#2f7fc8";

  const today = () => {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
    const value = kind => parts.find(part => part.type === kind)?.value || "";
    return value("year") + "-" + value("month") + "-" + value("day");
  };
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const num = (value, digits = 0) => (Number(value) || 0).toLocaleString("en-US", { maximumFractionDigits: digits });
  const nameOf = row => String(row.machineName || row.machine || row.machineId || row.machineCode || "ไม่ระบุเครื่อง / Unknown").trim();
  const shiftOf = row => {
    const value = String(row.shift || row.shiftName || row.shiftCode || "").toLowerCase();
    return /白|เช้า|day|morning/.test(value) ? "day" : /夜|ดึก|night/.test(value) ? "night" : "other";
  };
  const shiftLabel = shift => shift === "day" ? "กะเช้า / Day shift" : shift === "night" ? "กะดึก / Night shift" : "ทุกกะ / All shifts";
  const monthName = (year, index) => TH_MONTH[index] + " " + String(year + 543).slice(-2) + " / " + EN_MONTH[index] + " " + year;
  const dateName = iso => {
    const [y, m, d] = iso.split("-").map(Number);
    return d + " " + TH_MONTH[m - 1] + " " + String(y + 543).slice(-2) + " / " + d + " " + EN_MONTH[m - 1] + " " + y;
  };
  const minutesText = minutes => minutes >= 120 ? num(minutes / 60, 1) + " ชม. / h" : num(minutes) + " นาที / min";
  const logsSource = () => Array.isArray(globalThis.__JRTL_WEEKLY_REPORT_SOURCE__) && globalThis.__JRTL_WEEKLY_REPORT_SOURCE__.length
    ? globalThis.__JRTL_WEEKLY_REPORT_SOURCE__
    : Array.isArray(globalThis.__JRTL_REPORT_LOGS__) ? globalThis.__JRTL_REPORT_LOGS__ : [];

  function ensureStyles() {
    if (document.getElementById("mco-style")) return;
    const style = document.createElement("style");
    style.id = "mco-style";
    style.textContent = `
.mr-changeover-report,.mr-changeover-trends{grid-column:1/-1;width:100%;box-sizing:border-box;margin-top:14px;padding:16px 18px;background:#fff;border:1px solid #d5e3ef;border-radius:12px;color:#173f66}
.mco-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:10px 16px;margin-bottom:12px}
.mco-head h3{margin:0;color:#143e67;font-size:17px}
.mco-head p{margin:4px 0 0;color:#58738e;font-size:12px}
.mco-head label{display:grid;gap:4px;flex:none;color:#315879;font-size:11.5px;font-weight:700}
.mco-head input{min-height:36px;padding:6px 10px;border:1px solid #b9d1e9;border-radius:8px;color:#17466f;background:#fff;font:inherit;font-size:13.5px}
.mco-chips{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin:0 0 12px}
.mco-chips>div{padding:8px 11px;border:1px solid #dde8f2;border-radius:10px;background:#f7fafd;color:#58738e;font-size:11.5px}
.mco-chips b{display:block;margin-top:2px;color:#123f69;font-size:18px;font-variant-numeric:tabular-nums}
.mco-rows{display:grid;gap:2px}
.mco-row{display:grid;grid-template-columns:minmax(120px,190px) minmax(80px,1fr) 64px 56px minmax(150px,210px);align-items:center;gap:10px;padding:5px 6px;border-radius:8px;font-size:12.5px}
.mco-row:nth-child(odd){background:#f8fbfe}
.mco-row strong{overflow:hidden;color:#123f69;text-overflow:ellipsis;white-space:nowrap}
.mco-row em{position:relative;height:14px;border-radius:4px;background:#edf3f9}
.mco-row em i{position:absolute;inset:0 auto 0 0;border-radius:4px;background:${COLOR}}
.mco-row b{color:#123f69;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.mco-row span{color:#6a8196;text-align:right;font-variant-numeric:tabular-nums}
.mco-row small{overflow:hidden;color:#58738e;text-overflow:ellipsis;white-space:nowrap;font-variant-numeric:tabular-nums}
.mco-row.head{background:none!important;color:#6a8196;font-size:11px;font-weight:700}
.mco-row.head b,.mco-row.head span{color:#6a8196;font-weight:700}
.mco-empty{margin:6px 0;padding:14px;border:1px dashed #cbdcec;border-radius:10px;color:#58738e;text-align:center;font-size:13px}
.mco-note{margin:10px 0 0;color:#6a8196;font-size:11px}
.mco-grid{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr) minmax(0,1.6fr);gap:12px}
.mco-card{min-width:0;padding:12px;border:1px solid #dde8f2;border-radius:10px;background:#fbfdff}
.mco-card header{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:2px}
.mco-card h4{margin:0;color:#143e67;font-size:14px}
.mco-card header span{color:#58738e;font-size:11.5px;white-space:nowrap}
.mco-card header span b{color:#123f69;font-size:13px}
.mco-card>p{margin:0 0 8px;color:#6a8196;font-size:11px}
.mco-cols{display:flex;align-items:stretch;gap:2px;height:180px;padding-top:4px;background:repeating-linear-gradient(to bottom,transparent 0,transparent 39px,#e9f0f7 40px)}
.mco-col{flex:1 1 0;min-width:0;display:grid;grid-template-rows:16px minmax(0,1fr) 18px;text-align:center}
.mco-col>span{color:#123f69;font-size:10px;font-weight:700;line-height:16px;font-variant-numeric:tabular-nums}
.mco-plot{display:flex;align-items:flex-end;justify-content:center}
.mco-plot i{display:block;width:min(70%,26px);border-radius:4px 4px 0 0;background:${COLOR}}
.mco-col.max .mco-plot i{background:#1d5f9c}
.mco-col.future{opacity:.35}
.mco-col small{overflow:hidden;color:#496580;font-size:10px;line-height:18px;white-space:nowrap}
.mco-col:hover .mco-plot i{filter:brightness(1.12)}
@media(max-width:1100px){.mco-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.mco-card.day{grid-column:1/-1}}
@media(max-width:700px){.mco-row{grid-template-columns:minmax(90px,1.2fr) minmax(50px,1fr) 50px 46px;gap:6px}.mco-row small{grid-column:1/-1;padding-left:2px}.mco-grid{grid-template-columns:1fr}.mco-card.day{grid-column:auto}.mco-card.day .mco-cols{overflow-x:auto}.mco-card.day .mco-col{min-width:16px}.mco-col>span{font-size:9px}}
`;
    document.head.append(style);
  }

  let timer = 0;

  function renderTrends(logs, selectedDate, shift) {
    let panel = document.getElementById("mr-changeover-trends");
    const pie = document.getElementById("mr-daily-model-changeover");
    if (!panel) {
      panel = document.createElement("section");
      panel.id = "mr-changeover-trends";
      panel.className = "mr-changeover-trends";
      panel.innerHTML = '<div class="mco-head"><div><h3>สรุปการเปลี่ยนรุ่นแม่พิมพ์ / Mold Changeover Summary</h3><p>จำนวนครั้งที่เปลี่ยนรุ่น รายเดือน รายสัปดาห์ และรายวัน / Changeover counts by month, week and day</p></div><label>เลือกเดือน / Select month <input type="month"></label></div><div class="mco-chips"></div><div class="mco-grid"><article class="mco-card" data-period="month"></article><article class="mco-card" data-period="week"></article><article class="mco-card day" data-period="day"></article></div><p class="mco-note"></p>';
      const picker = panel.querySelector('input[type="month"]');
      picker.value = String(selectedDate || today()).slice(0, 7);
      picker.addEventListener("change", () => { panel.dataset.signature = ""; update(); });
    }
    if (pie && panel.previousElementSibling !== pie) pie.after(panel);
    const picker = panel.querySelector('input[type="month"]');
    if (!picker.value) picker.value = String(selectedDate || today()).slice(0, 7);
    const match = /^(\d{4})-(\d{2})$/.exec(picker.value);
    if (!match) return;
    const year = Number(match[1]), monthIndex = Number(match[2]) - 1, mm = String(monthIndex + 1).padStart(2, "0");
    const monthDays = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
    const todayIso = today();

    const counts = new Map(), minutesByDay = new Map();
    for (const row of logs) {
      const date = String(row?.date || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number(date.slice(0, 4)) !== year) continue;
      if (shift !== "all" && shiftOf(row) !== shift) continue;
      const minutes = Number(row.changeoverMinutes) || 0;
      if (minutes <= 0) continue;
      counts.set(date, (counts.get(date) || 0) + 1);
      minutesByDay.set(date, (minutesByDay.get(date) || 0) + minutes);
    }
    const signature = JSON.stringify([picker.value, shift, todayIso, [...counts]]);
    if (panel.dataset.signature === signature) return;
    panel.dataset.signature = signature;

    const sumWhere = (map, test) => { let total = 0; for (const [date, value] of map) if (test(date)) total += value; return total; };
    const monthly = TH_MONTH.map((th, index) => {
      const key = year + "-" + String(index + 1).padStart(2, "0") + "-";
      return { label: th, count: sumWhere(counts, d => d.startsWith(key)), title: monthName(year, index), future: key > todayIso.slice(0, 8) };
    });
    const weeks = [];
    for (let start = 1; start <= monthDays;) {
      const weekday = (new Date(Date.UTC(year, monthIndex, start)).getUTCDay() + 6) % 7;
      const end = Math.min(monthDays, start + 6 - weekday);
      const from = year + "-" + mm + "-" + String(start).padStart(2, "0"), to = year + "-" + mm + "-" + String(end).padStart(2, "0");
      weeks.push({ label: "ส" + (weeks.length + 1) + "/W" + (weeks.length + 1), count: sumWhere(counts, d => d >= from && d <= to), title: start + "–" + end + " " + TH_MONTH[monthIndex] + " / " + start + "–" + end + " " + EN_MONTH[monthIndex], future: from > todayIso });
      start = end + 1;
    }
    const days = Array.from({ length: monthDays }, (_, index) => {
      const key = year + "-" + mm + "-" + String(index + 1).padStart(2, "0");
      return { label: String(index + 1), count: counts.get(key) || 0, title: dateName(key) + " · " + minutesText(minutesByDay.get(key) || 0), future: key > todayIso };
    });

    const monthKey = year + "-" + mm + "-";
    const monthTotal = sumWhere(counts, d => d.startsWith(monthKey));
    const monthMinutes = sumWhere(minutesByDay, d => d.startsWith(monthKey));
    const activeDays = days.filter(day => day.count > 0);
    const busiest = activeDays.reduce((best, day) => !best || day.count > best.count ? day : best, null);
    const prevKey = monthIndex ? year + "-" + String(monthIndex).padStart(2, "0") + "-" : null;
    const prevTotal = prevKey ? sumWhere(counts, d => d.startsWith(prevKey)) : null;
    const change = prevTotal ? (monthTotal - prevTotal) / prevTotal : null;
    panel.querySelector(".mco-chips").innerHTML = [
      ["เปลี่ยนรุ่นทั้งเดือน / Month total", num(monthTotal) + " ครั้ง / times" + (change === null ? "" : ` <small style="color:${change > 0 ? "#a93a2c" : "#1c7a4b"}">${change > 0 ? "▲" : "▼"} ${num(Math.abs(change) * 100, 0)}%</small>`)],
      ["เวลาเปลี่ยนรุ่นรวม / Total time", minutesText(monthMinutes)],
      ["เฉลี่ยต่อวันที่มีเปลี่ยนรุ่น / Per active day", activeDays.length ? num(monthTotal / activeDays.length, 1) + " ครั้ง / times" : "—"],
      ["วันที่เปลี่ยนรุ่นมากสุด / Busiest day", busiest ? busiest.label + " " + TH_MONTH[monthIndex] + " · " + num(busiest.count) + " ครั้ง" : "—"]
    ].map(([label, value]) => `<div>${label}<b>${value}</b></div>`).join("");

    const card = (key, title, sub, data) => {
      const max = Math.max(1, ...data.map(item => item.count));
      const total = data.reduce((sum, item) => sum + item.count, 0);
      const dense = data.length > 12;
      return `<header><h4>${title}</h4><span>รวม / Total <b>${num(total)}</b></span></header><p>${sub}</p><div class="mco-cols">${data.map(item => {
        const height = item.count ? Math.max(3, item.count / max * 100) : 0;
        return `<div class="mco-col${item.count === max && item.count ? " max" : ""}${item.future ? " future" : ""}" title="${esc(item.title + ": " + item.count + " ครั้ง / times")}"><span>${item.count && (!dense || item.count === max) ? num(item.count) : ""}</span><div class="mco-plot"><i style="height:${height}%"></i></div><small>${dense && (Number(item.label) % 2 === 0 || Number(item.label) === data.length - 1) && Number(item.label) !== data.length ? "" : esc(item.label)}</small></div>`;
      }).join("")}</div>`;
    };
    panel.querySelector('[data-period="month"]').innerHTML = card("month", "รายเดือน / Monthly", "ปี / Year " + (year + 543) + " (" + year + ")", monthly);
    panel.querySelector('[data-period="week"]').innerHTML = card("week", "รายสัปดาห์ / Weekly", monthName(year, monthIndex) + " · สัปดาห์เริ่มวันจันทร์ / weeks start Monday", weeks);
    panel.querySelector('[data-period="day"]').innerHTML = card("day", "รายวัน / Daily", monthName(year, monthIndex) + " · ชี้แท่งเพื่อดูจำนวน / point at a bar for its count", days);
    panel.querySelector(".mco-note").textContent = "นับรายการผลิตที่มีเวลาเปลี่ยนรุ่นมากกว่า 0 นาที · " + shiftLabel(shift) + " · แท่งสีจางคือวันที่ยังไม่ถึง / Counts records with changeover time over 0 min · faded bars are future dates";
  }

  function update() {
    const report = document.querySelector(reportSelector);
    if (!report) return;
    ensureStyles();
    let section = document.getElementById("mr-daily-model-changeover");
    if (!section) {
      section = document.createElement("section");
      section.id = "mr-daily-model-changeover";
      section.className = "mr-changeover-report";
      section.innerHTML = '<div class="mco-head"><div><h3>สถิติการเปลี่ยนรุ่นการผลิตรายวัน / Daily Model Changeovers</h3><p>เครื่องที่เปลี่ยนรุ่นในวันที่เลือก เรียงจากจำนวนครั้งมากไปน้อย / Machines with changeovers on the selected date, most first</p></div><label>เลือกวันที่ / Select date <input type="date"></label></div><div class="mco-chips"></div><div class="mco-body"></div><p class="mco-note"></p>';
      section.querySelector("input").value = report.querySelector('input[type="date"]')?.value || today();
      section.querySelector("input").addEventListener("change", () => { section.dataset.signature = ""; update(); });
    }
    if (section.previousElementSibling !== report) report.after(section);
    const selected = section.querySelector("input").value;
    const logs = logsSource();
    const shift = report.querySelector(".mr-all-machine-shift-select")?.value || "all";
    const rows = logs.filter(row => String(row?.date || "").slice(0, 10) === selected && (shift === "all" || shiftOf(row) === shift));
    const signature = JSON.stringify([selected, shift, rows.map(row => [nameOf(row), row.changeoverMinutes, row.productName, row.partNo])]);
    if (section.dataset.signature !== signature) {
      section.dataset.signature = signature;
      const machines = new Map();
      for (const row of rows) {
        const machine = nameOf(row);
        let item = machines.get(machine);
        if (!item) { item = { machine, events: 0, minutes: 0, models: new Set() }; machines.set(machine, item); }
        const minutes = Number(row.changeoverMinutes);
        if (Number.isFinite(minutes) && minutes > 0) { item.events++; item.minutes += minutes; }
        const model = String(row.productName || row.partNo || "").trim();
        if (model) item.models.add(model);
      }
      const ranked = [...machines.values()].sort((a, b) => b.events - a.events || b.minutes - a.minutes || a.machine.localeCompare(b.machine, undefined, { numeric: true }));
      const active = ranked.filter(item => item.events > 0);
      const total = active.reduce((sum, item) => sum + item.events, 0);
      const minutes = active.reduce((sum, item) => sum + item.minutes, 0);
      section.querySelector(".mco-chips").innerHTML = rows.length ? [
        ["เปลี่ยนรุ่น / Changeovers", num(total) + " ครั้ง / times"],
        ["เวลาเปลี่ยนรุ่นรวม / Total time", minutesText(minutes)],
        ["เฉลี่ยต่อครั้ง / Avg per changeover", total ? num(minutes / total) + " นาที / min" : "—"],
        ["เครื่องที่เปลี่ยนรุ่น / Machines", num(active.length) + " / " + num(ranked.length) + " เครื่อง"]
      ].map(([label, value]) => `<div>${label}<b>${value}</b></div>`).join("") : "";
      const body = section.querySelector(".mco-body");
      if (!active.length) {
        body.innerHTML = `<p class="mco-empty">${rows.length ? "วันที่เลือกไม่มีรายการที่บันทึกเวลาเปลี่ยนรุ่น / No changeovers recorded on this date" : "ไม่มีรายการผลิตในวันที่เลือก / No production on this date"}</p>`;
      } else {
        const max = Math.max(...active.map(item => item.events));
        body.innerHTML = `<div class="mco-rows"><div class="mco-row head"><span style="text-align:left">เครื่อง / Machine</span><span></span><b>ครั้ง / Times</b><span>สัดส่วน / Share</span><small>เวลา · รุ่นที่ผลิต / Time · models</small></div>${active.map(item => `<div class="mco-row" title="${esc(item.machine + ": " + [...item.models].join(", "))}"><strong>${esc(item.machine)}</strong><em><i style="width:${(item.events / max) * 100}%"></i></em><b>${num(item.events)}</b><span>${num(item.events / total * 100, 1)}%</span><small>${minutesText(item.minutes)} · ${num(item.models.size)} รุ่น / models</small></div>`).join("")}</div>`;
      }
      section.querySelector(".mco-note").textContent = dateName(selected) + " · " + shiftLabel(shift) + " · นับรายการที่มีเวลาเปลี่ยนรุ่นมากกว่า 0 นาที / Counts records with changeover time over 0 min";
    }
    renderTrends(logs, selected, shift);
  }

  function schedule() { if (timer) return; timer = setTimeout(() => { timer = 0; update(); }, 150); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", schedule, { once: true }); else schedule();
  new MutationObserver(records => {
    if (records.some(record => [...record.addedNodes].some(node => node.nodeType === 1 && (node.matches?.(reportSelector) || node.querySelector?.(reportSelector))))) schedule();
  }).observe(document.documentElement, { childList: true, subtree: true });
  setInterval(() => { if (document.querySelector(reportSelector)) update(); }, 3000);
})();
