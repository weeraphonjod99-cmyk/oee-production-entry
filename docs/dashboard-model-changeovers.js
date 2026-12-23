(() => {
  "use strict";

  // Two dashboard panels under "การเปลี่ยนรุ่นและการบำรุงรักษา / Changeovers & maintenance":
  //  - #mr-daily-model-changeover: changeovers per machine on one date (ranked bars).
  //  - #mr-changeover-trends: changeover counts by month, week and day for a chosen month.
  // A changeover (mold change) is a change of Part No. on a machine: the machine's records are put in order
  // (date, day shift before night shift, then the time they were entered) and every switch to another Part No.
  // counts once, also from the last part of the previous production day. Time is the changeover minutes recorded on those records.
  // Both panels follow the shift selected in the all-machine daily report above them. All text is Thai / English.
  const reportSelector = ".mr-all-machine-daily-report";
  const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const EN_MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const COLOR = "#2f7fc8";

  const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" });
  const today = () => {
    const parts = dayFormat.formatToParts(new Date());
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
  const partKey = row => String(row?.partNo || "").toUpperCase().replace(/[^0-9A-Z\u0E00-\u0E7F]/g, "");
  const orderKey = row => String(row?.submittedAt || row?.recordDate && (row.recordDate + " " + (row.recordTime || "")) || row?.id || "");
  // One entry per machine and production day: Part No. switches, recorded changeover minutes and the run of parts.
  let mdCache = { src: null, shift: null, list: [] };
  function machineDays(logs, shift) {
    if (mdCache.src === logs && mdCache.shift === shift && mdCache.len === logs.length) return mdCache.list;
    // Every machine's records in production order (date, day shift before night shift, entry time); a switch
    // to another Part No. is counted on the day and shift the new part starts, also when the last part of the
    // previous production day was different (a mold change between days).
    const byMachine = new Map();
    for (const row of logs) {
      const date = String(row?.date || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
      const m = nameOf(row);
      if (!byMachine.has(m)) byMachine.set(m, []);
      byMachine.get(m).push({ row, date, sh: shiftOf(row) });
    }
    const rank = { day: 0, other: 1, night: 2 };
    const days = new Map();
    const dayOf = (machine, date) => { const k = machine + "\u0000" + date; if (!days.has(k)) days.set(k, { machine, date, changes: 0, minutes: 0, parts: [], from: "" }); return days.get(k); };
    for (const [machine, list] of byMachine) {
      list.sort((a, b) => a.date.localeCompare(b.date) || rank[a.sh] - rank[b.sh] || orderKey(a.row).localeCompare(orderKey(b.row)));
      let last = null;
      for (const x of list) {
        const inShift = shift === "all" || x.sh === shift;
        const k = partKey(x.row), part = String(x.row.partNo || "").trim();
        if (inShift) {
          const d = dayOf(machine, x.date);
          const min = Number(x.row.changeoverMinutes);
          if (min > 0) d.minutes += min;
          if (k && (!d.parts.length || d.parts[d.parts.length - 1] !== part)) {
            if (!d.parts.length && last && last.k !== k) d.from = last.part + " (" + last.date.slice(8, 10) + "/" + last.date.slice(5, 7) + ")";
            if (!(d.parts.length && partKey({ partNo: d.parts[d.parts.length - 1] }) === k)) d.parts.push(part);
          }
          if (k && last && last.k !== k) d.changes++;
        }
        if (k) last = { k, part, date: x.date };
      }
    }
    const list = [...days.values()].map(d => ({ ...d, parts: d.from ? [d.from, ...d.parts] : d.parts }));
    mdCache = { src: logs, shift, len: logs.length, list };
    return list;
  }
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
.mco-tools{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px}
.mco-head label{display:grid;gap:4px;flex:none;color:#315879;font-size:11.5px;font-weight:700}
.mco-head select{min-height:36px;max-width:220px;padding:6px 10px;border:1px solid #b9d1e9;border-radius:8px;color:#17466f;background:#fff;font:inherit;font-size:13.5px}
.mco-all{margin:2px 0 6px;padding:0;border:0;background:none;color:#1f6fbf;font:inherit;font-size:12px;font-weight:700;cursor:pointer}
.mco-top div[data-machine]{cursor:pointer;border-radius:5px}.mco-top div[data-machine]:hover{background:#eef6ff}
.mco-head input{min-height:36px;padding:6px 10px;border:1px solid #b9d1e9;border-radius:8px;color:#17466f;background:#fff;font:inherit;font-size:13.5px}
.mco-seg{display:inline-flex;padding:3px;border:1px solid #b9d1e9;border-radius:9px;background:#f3f8fd}
.mco-seg button{min-height:30px;padding:4px 12px;border:0;border-radius:7px;background:transparent;color:#315879;font-family:inherit;font-size:12.5px;font-weight:700;cursor:pointer}
.mco-seg button[aria-pressed="true"]{background:#1d5f9c;color:#fff}
.mco-chips{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;margin:0 0 12px}
.mco-chips>div{padding:8px 11px;border:1px solid #dde8f2;border-radius:10px;background:#f7fafd;color:#58738e;font-size:11.5px}
.mco-chips b{display:block;margin-top:2px;color:#123f69;font-size:18px;font-variant-numeric:tabular-nums}
.mco-chips small{font-size:11.5px;font-weight:700}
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
.mco-grid{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr) minmax(0,1fr);gap:12px}
.mco-card{min-width:0;padding:12px 12px 10px;border:1px solid #dde8f2;border-radius:10px;background:#fbfdff}
.mco-card.day{grid-column:1/-1}
.mco-card header{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:2px}
.mco-card h4{margin:0;color:#143e67;font-size:14px}
.mco-card header span{color:#58738e;font-size:11.5px;white-space:nowrap}
.mco-card header span b{color:#123f69;font-size:13px}
.mco-card>p{margin:0 0 8px;color:#6a8196;font-size:11px}
.mco-chart{display:grid;grid-template-columns:34px minmax(0,1fr);height:200px}
.mco-card.day .mco-chart{height:210px}
.mco-yaxis{position:relative;margin-bottom:34px}
.mco-yaxis span{position:absolute;right:6px;transform:translateY(50%);color:#7890a6;font-size:10px;font-variant-numeric:tabular-nums}
.mco-area{position:relative;display:flex;flex-direction:column;min-width:0}
.mco-plotwrap{position:relative;flex:1;border-bottom:1px solid #b9cde0}
.mco-grid-line{position:absolute;left:0;right:0;border-top:1px solid #e6eef6}
.mco-ref{position:absolute;left:0;right:0;border-top:2px dashed #e3892b;z-index:2;pointer-events:none}
.mco-bars{position:absolute;inset:0;display:flex;align-items:flex-end;gap:3px}
.mco-bar{position:relative;flex:1 1 0;min-width:0;height:100%;display:flex;align-items:flex-end;justify-content:center;border-radius:4px 4px 0 0;cursor:default}
.mco-bar.weekend{background:#f3f6fa}
.mco-bar.today{background:#fff3d6}
.mco-bar i{display:block;width:min(72%,30px);border-radius:4px 4px 0 0;background:#8db6df}
.mco-bar.sel i{background:#1d5f9c}
.mco-bar.future i{background:repeating-linear-gradient(135deg,#dfe8f1 0 4px,#f4f8fb 4px 8px)}
.mco-bar b{position:absolute;left:0;right:0;color:#123f69;font-size:10px;font-weight:700;text-align:center;font-variant-numeric:tabular-nums;white-space:nowrap}
.mco-bar:hover i,.mco-bar:focus-visible i{filter:brightness(1.1);outline:2px solid #1d5f9c;outline-offset:1px}
.mco-bar.click{cursor:pointer}
.mco-x{display:flex;gap:3px;height:34px;padding-top:3px}
.mco-x span{flex:1 1 0;min-width:0;overflow:hidden;color:#496580;font-size:10px;line-height:1.25;text-align:center;white-space:nowrap}
.mco-x span.sel{color:#123f69;font-weight:800}
.mco-x span.weekend{color:#a35d12}
.mco-top{display:grid;gap:5px;margin-top:2px}
.mco-top div{display:grid;grid-template-columns:minmax(70px,104px) minmax(40px,1fr) 54px;align-items:center;gap:8px;font-size:12px}
.mco-top strong{overflow:hidden;color:#123f69;text-overflow:ellipsis;white-space:nowrap}
.mco-top em{height:12px;border-radius:3px;background:#edf3f9;overflow:hidden}
.mco-top em i{display:block;height:100%;border-radius:3px;background:#1d5f9c}
.mco-top b{color:#123f69;text-align:right;font-variant-numeric:tabular-nums}
.mco-tip{position:fixed;z-index:9999;max-width:260px;padding:7px 9px;border-radius:8px;background:#123f69;color:#fff;font-size:12px;line-height:1.45;box-shadow:0 6px 18px #0b25402e;pointer-events:none}
.mco-tip b{display:block;font-size:12.5px}
.mco-legend{display:flex;flex-wrap:wrap;gap:4px 14px;margin:6px 0 0;color:#58738e;font-size:11px}
.mco-legend i{display:inline-block;width:12px;height:10px;margin-right:5px;border-radius:2px;vertical-align:-1px}
@media(max-width:1100px){.mco-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.mco-card.top{grid-column:1/-1}}
@media(max-width:700px){.mco-row{grid-template-columns:minmax(90px,1.2fr) minmax(50px,1fr) 50px 46px;gap:6px}.mco-row small{grid-column:1/-1;padding-left:2px}.mco-grid{grid-template-columns:1fr}.mco-card.day .mco-scroll{overflow-x:auto}.mco-card.day .mco-chart{min-width:640px}}
`;
    document.head.append(style);
  }

  let timer = 0;
  let metric = sessionStorage.getItem("mco-metric") === "hours" ? "hours" : "count";
  // One machine or all of them; remembered for the browser session like the count/hours choice.
  let machinePick = sessionStorage.getItem("mco-machine") || "";

  // Round an axis maximum up to 1, 2, 2.5 or 5 × 10^n and return evenly spaced ticks.
  function ticks(max) {
    if (max <= 0) return [0, 1];
    const raw = max / 4, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(f => f * mag).find(s => s >= raw);
    const out = []; for (let v = 0; v <= max + step * 0.001; v += step) out.push(+v.toFixed(6));
    if (out[out.length - 1] < max) out.push(+(out[out.length - 1] + step).toFixed(6));
    return out;
  }

  // One bar chart: y axis with gridlines, value labels, optional dashed average line.
  // item: { label, sub, value, title, lines[], future, sel, weekend, today, month }
  function chart(items, opts) {
    const values = items.map(item => item.value);
    const axis = ticks(Math.max(0, ...values, opts.ref || 0) * 1.12);
    const top = axis[axis.length - 1] || 1;
    const fmt = v => metric === "hours" ? num(v, v < 10 ? 1 : 0) : num(v);
    const pctOf = v => v / top * 100;
    const yaxis = axis.map(v => `<span style="bottom:${pctOf(v)}%">${fmt(v)}</span>`).join("");
    const lines = axis.slice(1).map(v => `<div class="mco-grid-line" style="bottom:${pctOf(v)}%"></div>`).join("");
    const ref = opts.ref ? `<div class="mco-ref" style="bottom:${pctOf(opts.ref)}%"></div>` : "";
    const bars = items.map((item, index) => {
      const h = item.value ? Math.max(1.5, pctOf(item.value)) : 0;
      const cls = ["mco-bar", item.sel && "sel", item.future && "future", item.weekend && "weekend", item.today && "today", opts.click && "click"].filter(Boolean).join(" ");
      const label = item.value && !item.future ? `<b style="bottom:calc(${h}% + 2px)">${fmt(item.value)}</b>` : "";
      return `<div class="${cls}" tabindex="0" data-i="${index}"${item.month ? ` data-month="${item.month}"` : ""}><i style="height:${item.future && !item.value ? 0 : h}%"></i>${label}</div>`;
    }).join("");
    const xs = items.map(item => `<span class="${[item.sel && "sel", item.weekend && "weekend"].filter(Boolean).join(" ")}">${esc(item.label)}${item.sub ? "<br>" + esc(item.sub) : ""}</span>`).join("");
    return `<div class="mco-scroll"><div class="mco-chart"><div class="mco-yaxis">${yaxis}</div><div class="mco-area"><div class="mco-plotwrap">${lines}${ref}<div class="mco-bars">${bars}</div></div><div class="mco-x">${xs}</div></div></div></div>`;
  }

  function tooltip(panel, getItems) {
    if (panel.dataset.tip) return;
    panel.dataset.tip = "1";
    const tip = document.createElement("div"); tip.className = "mco-tip"; tip.hidden = true; document.body.append(tip);
    const show = (bar, x, y) => {
      const item = getItems(bar.closest("[data-period]")?.dataset.period)?.[+bar.dataset.i]; if (!item) return;
      tip.innerHTML = `<b>${esc(item.title)}</b>${item.lines.map(esc).join("<br>")}`; tip.hidden = false;
      const r = tip.getBoundingClientRect();
      tip.style.left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x - r.width / 2)) + "px";
      tip.style.top = Math.max(8, y - r.height - 12) + "px";
    };
    panel.addEventListener("mouseover", e => { const bar = e.target.closest(".mco-bar"); if (bar) show(bar, e.clientX, e.clientY); });
    panel.addEventListener("mousemove", e => { const bar = e.target.closest(".mco-bar"); if (bar) show(bar, e.clientX, e.clientY); else tip.hidden = true; });
    panel.addEventListener("mouseleave", () => { tip.hidden = true; });
    panel.addEventListener("focusin", e => { const bar = e.target.closest(".mco-bar"); if (!bar) return; const r = bar.getBoundingClientRect(); show(bar, r.left + r.width / 2, r.top); });
    panel.addEventListener("focusout", () => { tip.hidden = true; });
  }

  function renderTrends(logs, selectedDate, shift) {
    let panel = document.getElementById("mr-changeover-trends");
    const pie = document.getElementById("mr-daily-model-changeover");
    if (!panel) {
      panel = document.createElement("section");
      panel.id = "mr-changeover-trends";
      panel.className = "mr-changeover-trends";
      panel.innerHTML = '<div class="mco-head"><div><h3>สรุปการเปลี่ยนรุ่นแม่พิมพ์ / Mold Changeover Summary</h3><p>จำนวนครั้งและเวลาที่เปลี่ยนรุ่น รายเดือน รายสัปดาห์ และรายวัน / Changeover count and time by month, week and day</p></div><div class="mco-tools"><div class="mco-seg" role="group" aria-label="แสดงเป็น / Show as"><button type="button" data-metric="count">ครั้ง / Count</button><button type="button" data-metric="hours">ชั่วโมง / Hours</button></div><label>เครื่องจักร / Machine <select class="mco-machine"><option value="">ทุกเครื่อง / All machines</option></select></label><label>เลือกเดือน / Select month <input type="month"></label></div></div><div class="mco-chips"></div><div class="mco-grid"><article class="mco-card" data-period="month"></article><article class="mco-card" data-period="week"></article><article class="mco-card top" data-period="top"></article><article class="mco-card day" data-period="day"></article></div><p class="mco-note"></p>';
      const picker = panel.querySelector('input[type="month"]');
      picker.value = String(selectedDate || today()).slice(0, 7);
      picker.addEventListener("change", () => { panel.dataset.signature = ""; update(); });
      const pickMachine = (name) => { machinePick = name; sessionStorage.setItem("mco-machine", name); panel.dataset.signature = ""; update(); };
      panel.querySelector(".mco-machine").addEventListener("change", e => pickMachine(e.target.value));
      // Click a machine in "Top machines" to show only that machine.
      panel.addEventListener("click", e => { const row = e.target.closest(".mco-top [data-machine]"); if (row) pickMachine(row.dataset.machine); if (e.target.closest(".mco-all")) pickMachine(""); });
      panel.querySelector(".mco-seg").addEventListener("click", e => {
        const b = e.target.closest("[data-metric]"); if (!b) return;
        metric = b.dataset.metric; sessionStorage.setItem("mco-metric", metric); panel.dataset.signature = ""; update();
      });
      // Click a month bar to open that month.
      panel.addEventListener("click", e => {
        const bar = e.target.closest(".mco-bar[data-month]"); if (!bar) return;
        picker.value = bar.dataset.month; panel.dataset.signature = ""; update();
      });
      panel.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches?.(".mco-bar[data-month]")) { e.preventDefault(); e.target.click(); } });
      tooltip(panel, period => panel._items?.[period]);
    }
    void pie;
    const report = document.querySelector(reportSelector);
    if (report && panel.parentElement !== report.parentElement) report.after(panel);
    panel.querySelectorAll("[data-metric]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.metric === metric)));
    const picker = panel.querySelector('input[type="month"]');
    if (!picker.value) picker.value = String(selectedDate || today()).slice(0, 7);
    const match = /^(\d{4})-(\d{2})$/.exec(picker.value);
    if (!match) return;
    const year = Number(match[1]), monthIndex = Number(match[2]) - 1, mm = String(monthIndex + 1).padStart(2, "0");
    const monthDays = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
    const todayIso = today();
    const monthKey = year + "-" + mm + "-";

    // Machine choice: every machine that has records, in machine order.
    const allDays = machineDays(logs, shift);
    const names = [...new Set(allDays.map(md => md.machine))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const select = panel.querySelector(".mco-machine");
    if (machinePick && !names.includes(machinePick)) names.push(machinePick);
    const optSig = names.join("\u0000");
    if (select.dataset.sig !== optSig) { select.dataset.sig = optSig; select.innerHTML = '<option value="">ทุกเครื่อง / All machines</option>' + names.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join(""); }
    select.value = machinePick;
    const counts = new Map(), minutesByDay = new Map(), byMachine = new Map(), runsByDay = new Map();
    for (const md of allDays) {
      if (machinePick && md.machine !== machinePick) continue;
      const date = md.date;
      if (Number(date.slice(0, 4)) !== year || (!md.changes && !md.minutes)) continue;
      counts.set(date, (counts.get(date) || 0) + md.changes);
      minutesByDay.set(date, (minutesByDay.get(date) || 0) + md.minutes);
      if (md.changes) { if (!runsByDay.has(date)) runsByDay.set(date, []); runsByDay.get(date).push(md); }
      if (date.startsWith(monthKey) && md.changes) { const it = byMachine.get(md.machine) || { count: 0, minutes: 0 }; it.count += md.changes; it.minutes += md.minutes; byMachine.set(md.machine, it); }
    }
    const signature = JSON.stringify([picker.value, shift, todayIso, metric, machinePick, optSig.length, [...counts]]);
    if (panel.dataset.signature === signature) return;
    panel.dataset.signature = signature;

    const sumWhere = (map, test) => { let total = 0; for (const [date, value] of map) if (test(date)) total += value; return total; };
    const valueOf = (count, minutes) => metric === "hours" ? minutes / 60 : count;
    const lines = (count, minutes) => [num(count) + " ครั้ง / times", minutesText(minutes), count ? "เฉลี่ย / avg " + num(minutes / count) + " นาที/ครั้ง · min each" : ""].filter(Boolean);

    const monthly = TH_MONTH.map((th, index) => {
      const key = year + "-" + String(index + 1).padStart(2, "0") + "-";
      const c = sumWhere(counts, d => d.startsWith(key)), m = sumWhere(minutesByDay, d => d.startsWith(key));
      return { label: th, sub: EN_MONTH[index], value: valueOf(c, m), title: monthName(year, index), lines: lines(c, m).concat("คลิกเพื่อดูเดือนนี้ / click to open"), future: key > todayIso.slice(0, 8), sel: index === monthIndex, month: year + "-" + String(index + 1).padStart(2, "0") };
    });
    const weeks = [];
    for (let start = 1; start <= monthDays;) {
      const weekday = (new Date(Date.UTC(year, monthIndex, start)).getUTCDay() + 6) % 7;
      const end = Math.min(monthDays, start + 6 - weekday);
      const from = monthKey + String(start).padStart(2, "0"), to = monthKey + String(end).padStart(2, "0");
      const c = sumWhere(counts, d => d >= from && d <= to), m = sumWhere(minutesByDay, d => d >= from && d <= to);
      weeks.push({ label: "ส" + (weeks.length + 1) + "/W" + (weeks.length + 1), sub: start + "–" + end, value: valueOf(c, m), title: "สัปดาห์ / Week " + (weeks.length + 1) + " · " + start + "–" + end + " " + TH_MONTH[monthIndex] + " / " + EN_MONTH[monthIndex], lines: lines(c, m), future: from > todayIso, sel: todayIso >= from && todayIso <= to });
      start = end + 1;
    }
    const days = Array.from({ length: monthDays }, (_, index) => {
      const key = monthKey + String(index + 1).padStart(2, "0");
      const c = counts.get(key) || 0, m = minutesByDay.get(key) || 0;
      const dow = new Date(Date.UTC(year, monthIndex, index + 1)).getUTCDay();
      const runs = (runsByDay.get(key) || []).sort((a, b) => b.changes - a.changes || a.machine.localeCompare(b.machine, undefined, { numeric: true }));
      const detail = runs.slice(0, 8).map(r => r.machine + ": " + r.parts.join(" → ")).concat(runs.length > 8 ? ["+" + (runs.length - 8) + " เครื่อง / machines"] : []);
      return { label: String(index + 1), value: valueOf(c, m), count: c, title: dateName(key) + (dow === 0 ? " · อาทิตย์ / Sun" : ""), lines: lines(c, m).concat(detail), future: key > todayIso, weekend: dow === 0, today: key === todayIso, sel: key === selectedDate };
    });

    const monthTotal = sumWhere(counts, d => d.startsWith(monthKey));
    const monthMinutes = sumWhere(minutesByDay, d => d.startsWith(monthKey));
    const activeDays = days.filter(day => day.count > 0);
    const busiest = activeDays.reduce((best, day) => !best || day.value > best.value ? day : best, null);
    const prevKey = monthIndex ? year + "-" + String(monthIndex).padStart(2, "0") + "-" : null;
    // While the month is still running, compare with the same days of the previous month.
    const running = todayIso.startsWith(monthKey), upToDay = running ? Number(todayIso.slice(8, 10)) : 31;
    const inPrev = d => d.startsWith(prevKey) && Number(d.slice(8, 10)) <= upToDay;
    const prevTotal = prevKey ? sumWhere(counts, inPrev) : null;
    const prevMinutes = prevKey ? sumWhere(minutesByDay, inPrev) : null;
    const delta = (now, before) => {
      if (!before) return "";
      const ch = (now - before) / before, up = ch > 0;
      return ` <small style="color:${up ? "#a93a2c" : "#1c7a4b"}">${up ? "▲" : "▼"} ${num(Math.abs(ch) * 100, 0)}% vs ${EN_MONTH[monthIndex - 1]}${running ? " 1–" + upToDay : ""}</small>`;
    };
    const top = [...byMachine.entries()].sort((a, b) => valueOf(b[1].count, b[1].minutes) - valueOf(a[1].count, a[1].minutes)).slice(0, 8);
    panel.querySelector(".mco-chips").innerHTML = [
      ["เปลี่ยนรุ่นทั้งเดือน / Month total", num(monthTotal) + " ครั้ง / times" + delta(monthTotal, prevTotal)],
      ["เวลาเปลี่ยนรุ่นรวม / Total time", minutesText(monthMinutes) + delta(monthMinutes, prevMinutes)],
      ["เฉลี่ยต่อครั้ง / Avg per changeover", monthTotal ? num(monthMinutes / monthTotal) + " นาที / min" : "—"],
      ["วันที่มากสุด / Busiest day", busiest ? busiest.label + " " + TH_MONTH[monthIndex] + " · " + (metric === "hours" ? num(busiest.value, 1) + " ชม. / h" : num(busiest.value) + " ครั้ง / times") : "—"],
      ["เครื่องที่เปลี่ยนบ่อยสุด / Top machine", top.length ? esc(top[0][0]) + " · " + num(top[0][1].count) + " ครั้ง / times" : "—"]
    ].map(([label, value]) => `<div>${label}<b>${value}</b></div>`).join("");

    const unit = metric === "hours" ? "ชั่วโมง / hours" : "ครั้ง / times";
    const total = list => list.reduce((sum, item) => sum + item.value, 0);
    const tv = v => metric === "hours" ? num(v, 1) : num(v);
    const pastDays = days.filter(d => !d.future);
    const avgDay = pastDays.length ? total(pastDays) / pastDays.length : 0;
    const head = (title, list) => `<header><h4>${title}</h4><span>รวม / Total <b>${tv(total(list))}</b> ${metric === "hours" ? "ชม. / h" : "ครั้ง / times"}</span></header>`;
    panel._items = { month: monthly, week: weeks, day: days };
    panel.querySelector('[data-period="month"]').innerHTML = head("รายเดือน / Monthly", monthly) + `<p>ปี / Year ${year + 543} (${year}) · ${unit} · คลิกแท่งเพื่อเปิดเดือนนั้น / click a bar to open that month</p>` + chart(monthly, { click: true });
    panel.querySelector('[data-period="week"]').innerHTML = head("รายสัปดาห์ / Weekly", weeks) + `<p>${monthName(year, monthIndex)} · จันทร์–อาทิตย์ / Mon–Sun · ${unit}</p>` + chart(weeks, {});
    panel.querySelector('[data-period="day"]').innerHTML = head("รายวัน / Daily", days) + `<p>${monthName(year, monthIndex)} · ${unit} · ชี้แท่งเพื่อดูรายละเอียด / point at a bar for details</p>` + chart(days, { ref: avgDay }) +
      '<div class="mco-legend"><span><i style="background:#8db6df"></i>วันที่มีข้อมูล / Recorded day</span><span><i style="background:#f3f6fa;border:1px solid #dfe7ef"></i>วันอาทิตย์ / Sunday</span><span><i style="background:#fff3d6"></i>วันนี้ / Today</span><span><i style="background:repeating-linear-gradient(135deg,#dfe8f1 0 3px,#f4f8fb 3px 6px)"></i>ยังไม่ถึง / Future</span><span><i style="background:none;border-top:2px dashed #e3892b;height:0;vertical-align:3px"></i>เฉลี่ยต่อวัน / Daily average <b>' + (metric === "hours" ? num(avgDay, 1) + " ชม. / h" : num(avgDay, 1) + " ครั้ง / times") + '</b></span></div>';
    const topMax = Math.max(1, ...top.map(([, v]) => valueOf(v.count, v.minutes)));
    panel.querySelector('[data-period="top"]').innerHTML = `<header><h4>เครื่องที่เปลี่ยนรุ่นมากสุด / Top machines</h4><span>${monthName(year, monthIndex)}</span></header>${machinePick ? `<button type="button" class="mco-all">← ดูทุกเครื่อง / All machines</button>` : ""}<p>8 อันดับแรก · ${unit} / Top 8</p>` +
      (top.length ? `<div class="mco-top">${top.map(([name, v]) => { const val = valueOf(v.count, v.minutes); return `<div data-machine="${esc(name)}" title="${esc(name + ": " + num(v.count) + " ครั้ง / times · " + minutesText(v.minutes) + " · คลิกเพื่อดูเฉพาะเครื่องนี้ / click to show this machine only")}"><strong>${esc(name)}</strong><em><i style="width:${val / topMax * 100}%"></i></em><b>${tv(val)}</b></div>`; }).join("")}</div>` : '<p class="mco-empty">ไม่มีการเปลี่ยนรุ่นในเดือนนี้ / No changeovers this month</p>');
    panel.querySelector(".mco-note").textContent = "นับ 1 ครั้งทุกครั้งที่เครื่องเปลี่ยน Part No. รวมถึงเปลี่ยนจาก Part สุดท้ายของวันผลิตก่อนหน้า (เรียงวัน → กะเช้า → กะดึก ตามเวลาที่บันทึก) · เวลา = นาทีเปลี่ยนรุ่นที่บันทึก · " + shiftLabel(shift) + " · เส้นประ = ค่าเฉลี่ยต่อวันถึงวันนี้ / Counts 1 each time a machine switches Part No., also from the last part of its previous production day (date → day shift → night shift, in entry order); time = recorded changeover minutes · dashed line = daily average to date";
  }

  let dailySection = null; // the per-day card, kept detached (see below)
  function update() {
    const report = document.querySelector(reportSelector);
    if (!report) return;
    ensureStyles();
    let section = dailySection;
    if (!section) {
      section = document.createElement("section");
      section.id = "mr-daily-model-changeover";
      section.className = "mr-changeover-report";
      section.innerHTML = '<div class="mco-head"><div><h3>สถิติการเปลี่ยนรุ่นการผลิตรายวัน / Daily Model Changeovers</h3><p>เครื่องที่เปลี่ยนรุ่นในวันที่เลือก เรียงจากจำนวนครั้งมากไปน้อย / Machines with changeovers on the selected date, most first</p></div><label>เลือกวันที่ / Select date <input type="date"></label></div><div class="mco-chips"></div><div class="mco-body"></div><p class="mco-note"></p>';
      section.querySelector("input").value = report.querySelector('input[type="date"]')?.value || today();
      section.querySelector("input").addEventListener("change", () => { section.dataset.picked = "1"; section.dataset.signature = ""; update(); });
    }
    // The per-day card is no longer shown (the Mold Changeover Summary below has daily, weekly and monthly
    // changeovers and the top machines); it stays detached and only keeps the selected date.
    dailySection = section;
    if (section.isConnected) section.remove();
    const selected = section.querySelector("input").value;
    const logs = logsSource();
    const shift = report.querySelector(".mr-all-machine-shift-select")?.value || "all";
    // Until someone picks a date, open on the latest day that has a changeover (today is often still empty).
    const hasChange = row => (Number(row?.changeoverMinutes) || 0) > 0 && (shift === "all" || shiftOf(row) === shift);
    if (!section.dataset.picked && logs.length && !logs.some(row => String(row?.date || "").slice(0, 10) === selected && hasChange(row))) {
      const latest = logs.reduce((best, row) => { const d = String(row?.date || "").slice(0, 10); return hasChange(row) && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today() && d > best ? d : best; }, "");
      if (latest) { section.querySelector("input").value = latest; return update(); }
    }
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
        ["เครื่องที่เปลี่ยนรุ่น / Machines", num(active.length) + " / " + num(ranked.length) + " เครื่อง / machines"]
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
