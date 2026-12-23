(() => {
  "use strict";

  // Manpower panel on the dashboard: current headcount, month-by-month headcount with hires and
  // resignations, and each department this month against last month.
  // Headcount at a month's end = employees who had started by then and had not yet resigned.
  // Sources (Production People Management System, Firebase): active employees, plus former
  // employees (formerEmployees / formerEmployeeHistory) with their resignation date. Read through people-source.js.
  // Departments left out of the manpower figures on request (Quality, aluminium melting, powder coating, die-casting mold maintenance, deburring/sand blasting/X-ray).
  const EXCLUDED_DEPARTMENTS = /^quality$|อลูมิเนียม|aluminium|aluminum|powder\s*coating|die-?casting\s*mold|คัดครีบ|พ่นทราย|x-?ray/i;
  const MONTHS = 12;
  const TABLE_MONTHS = 6;
  const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

  let state = "idle";
  let people = [];
  let error = "";
  let lastUpdated = "";
  let selectedMonth = "";

  const clean = value => String(value ?? "").trim();
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fmt = value => Number(value || 0).toLocaleString("th-TH");
  const signed = value => (value > 0 ? "+" : value < 0 ? "−" : "±") + fmt(Math.abs(value));
  const employeeId = employee => clean(employee?.id || employee?.employeeId || employee?.employeeCode || employee?.empId);
  const department = employee => clean(employee?.department || employee?.section || employee?.division || employee?.departmentName) || "ไม่ระบุแผนก";
  const shortDept = name => name.replace(/\s+Section$/i, "");
  const isoDay = value => {
    const day = clean(value).slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= "1990-01-01" ? day : "";
  };
  const monthKey = date => date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0");
  const monthLabel = key => {
    const [year, month] = key.split("-").map(Number);
    return TH_MONTHS[month - 1] + " " + String(year + 543).slice(-2);
  };
  const monthEnd = key => {
    const [year, month] = key.split("-").map(Number);
    const last = new Date(year, month, 0).getDate();
    const end = key + "-" + String(last).padStart(2, "0");
    const today = new Date();
    const todayIso = monthKey(today) + "-" + String(today.getDate()).padStart(2, "0");
    return end < todayIso ? end : todayIso;
  };
  const monthKeys = () => {
    const now = new Date();
    return Array.from({ length: MONTHS }, (_, index) => monthKey(new Date(now.getFullYear(), now.getMonth() - (MONTHS - 1 - index), 1)));
  };
  const toRows = raw => Array.isArray(raw)
    ? raw.filter(Boolean)
    : Object.entries(raw || {}).map(([key, value]) => value && typeof value === "object" ? { ...value, id: value.id ?? key } : null).filter(Boolean);

  function ensureStyles() {
    if (document.getElementById("jrtl-employee-count-style")) return;
    const style = document.createElement("style");
    style.id = "jrtl-employee-count-style";
    style.textContent = `
.jrtl-employee-count{grid-column:1/-1;width:100%;box-sizing:border-box;margin-top:12px;padding:16px;border:1px solid #c9dbee;border-radius:12px;background:#f8fbff;color:#17466f}
.jrtl-mp-head{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:12px}
.jrtl-mp-head h3{margin:0;font-size:17px;font-weight:800}
.jrtl-mp-head p{margin:3px 0 0;color:#58738e;font-size:12px}
.jrtl-mp-actions{display:flex;align-items:center;gap:8px}
.jrtl-employee-count .jrtl-mp-actions label{display:flex!important;align-items:center;gap:6px;color:#58738e;font-size:12px}
.jrtl-mp-actions select,.jrtl-mp-refresh{height:32px;padding:0 10px;border:1px solid #b9d1e9;border-radius:7px;background:#fff;color:#17466f;font:inherit;font-size:12.5px}
.jrtl-mp-refresh{cursor:pointer;font-weight:700}
.jrtl-mp-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:12px}
.jrtl-mp-kpi{padding:11px 13px;border:1px solid #d2e2f2;border-radius:10px;background:#fff}
.jrtl-mp-kpi span{display:block;color:#58738e;font-size:11.5px;font-weight:700}
.jrtl-mp-kpi b{display:block;margin-top:3px;color:#123f69;font-size:26px;line-height:1.15;font-variant-numeric:tabular-nums}
.jrtl-mp-kpi small{display:block;margin-top:2px;color:#6a8196;font-size:11px}
.jrtl-mp-kpi .up{color:#1c7a4b;font-weight:700}.jrtl-mp-kpi .down{color:#a93a2c;font-weight:700}
.jrtl-mp-grid{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);align-items:start;gap:12px}
.jrtl-mp-card{min-width:0;padding:12px 14px;border:1px solid #d2e2f2;border-radius:10px;background:#fff}
.jrtl-mp-card h4{margin:0;font-size:13.5px;font-weight:800}
.jrtl-mp-card>p{margin:2px 0 8px;color:#6a8196;font-size:11px}
.jrtl-mp-legend{display:flex;flex-wrap:wrap;gap:4px 14px;margin:0 0 6px;color:#58738e;font-size:11px}
.jrtl-mp-legend span{display:inline-flex;align-items:center;gap:5px}
.jrtl-mp-legend i{display:inline-block;width:12px;height:10px;border-radius:2px;background:#3a86c8}
.jrtl-mp-legend i.prev{width:3px;height:13px;background:#173b5e}
.jrtl-mp-legend i.sel{background:#1d5f99}
.jrtl-mp-trend{display:block;width:100%;height:auto;overflow:visible}
.jrtl-mp-trend text{font-family:inherit}
.jrtl-mp-trend .grid{stroke:#e3ecf5;stroke-width:1}
.jrtl-mp-trend .axis{fill:#6a8196;font-size:11px}
.jrtl-mp-trend .bar{fill:#9cc4e8}
.jrtl-mp-trend .col.selected .bar{fill:#1d5f99}
.jrtl-mp-trend .col:hover .bar,.jrtl-mp-trend .col:focus .bar{fill:#3a86c8}
.jrtl-mp-trend .col.selected:hover .bar{fill:#174f80}
.jrtl-mp-trend .col{cursor:pointer;outline:none}
.jrtl-mp-trend .val{fill:#123f69;font-size:12px;font-weight:800}
.jrtl-mp-trend .mon{fill:#315879;font-size:11.5px;font-weight:700}
.jrtl-mp-trend .flow{font-size:10.5px;font-weight:700}
.jrtl-mp-trend .in{fill:#1c7a4b}.jrtl-mp-trend .out{fill:#a93a2c}.jrtl-mp-trend .zero{fill:#a3b3c2}
.jrtl-mp-depts{display:grid;gap:1px}
.jrtl-employee-count .jrtl-mp-dept{display:grid;grid-template-columns:minmax(92px,150px) minmax(60px,1fr) 34px 46px;align-items:center;gap:8px;width:100%;min-height:0;margin:0;padding:5px 6px;border:0!important;border-radius:6px;background:transparent!important;box-shadow:none!important;color:inherit;font:inherit;text-align:left;cursor:pointer}
.jrtl-employee-count .jrtl-mp-dept:hover,.jrtl-employee-count .jrtl-mp-dept:focus-visible{background:#f0f6fc!important;outline:none}
.jrtl-mp-dept-name{overflow:hidden;color:#173f66;font-size:12px;font-weight:700;text-overflow:ellipsis;white-space:nowrap}
.jrtl-mp-dept-track{position:relative;height:14px;border-radius:4px;background:#eef3f8}
.jrtl-mp-dept-bar{position:absolute;top:0;bottom:0;left:0;border-radius:4px;background:#3a86c8}
.jrtl-mp-dept-prev{position:absolute;top:-3px;bottom:-3px;width:3px;margin-left:-1.5px;border-radius:1px;background:#173b5e}
.jrtl-mp-dept-count{color:#123f69;font-size:12.5px;font-weight:800;text-align:right;font-variant-numeric:tabular-nums}
.jrtl-mp-dept-delta{justify-self:end;min-width:40px;padding:1px 6px;border-radius:999px;background:#eef3f8;color:#6a8196;font-size:11px;font-weight:700;text-align:center;font-variant-numeric:tabular-nums;box-sizing:border-box}
.jrtl-mp-dept-delta.up{background:#e3f4ea;color:#1c7a4b}.jrtl-mp-dept-delta.down{background:#fbe5e1;color:#a93a2c}
.jrtl-mp-table-wrap{margin-top:12px;border:1px solid #d2e2f2;border-radius:10px;background:#fff}
.jrtl-mp-table-wrap>summary{padding:10px 14px;color:#17466f;font-size:13px;font-weight:800;cursor:pointer}
.jrtl-mp-table-scroll{overflow-x:auto;padding:0 10px 10px}
.jrtl-mp-table{width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums}
.jrtl-mp-table th,.jrtl-mp-table td{padding:6px 8px;border-bottom:1px solid #edf2f7;text-align:right;white-space:nowrap}
.jrtl-mp-table th:first-child,.jrtl-mp-table td:first-child{text-align:left}
.jrtl-mp-table thead th{color:#58738e;font-size:11px}
.jrtl-mp-table td small{margin-left:4px;font-size:10px}
.jrtl-mp-table td small.up{color:#1c7a4b}.jrtl-mp-table td small.down{color:#a93a2c}
.jrtl-mp-table tfoot td{border-top:2px solid #d2e2f2;font-weight:800}
.jrtl-mp-table .sel{background:#f1f7fd}
.jrtl-mp-note{margin-top:8px;color:#6a8196;font-size:11px}
.jrtl-mp-note.error{color:#a93333}
@media(max-width:1100px){.jrtl-mp-grid{grid-template-columns:1fr}}
@media(max-width:640px){.jrtl-employee-count{padding:10px}.jrtl-mp-trend-wrap{overflow-x:auto}.jrtl-mp-trend{min-width:600px}.jrtl-mp-kpis{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.jrtl-mp-kpi b{font-size:22px}.jrtl-employee-count .jrtl-mp-dept{grid-template-columns:minmax(80px,110px) minmax(40px,1fr) 30px 42px;gap:6px}}
`;
    document.head.append(style);
  }

  async function load(force = false, quiet = false) {
    if (document.documentElement.classList.contains("jrtl-employee")) return; // not shown to employee sign-ins
    if (state === "loading" && !force) return;
    state = "loading";
    error = "";
    if (!quiet) render();
    try {
      const source = await window.__JRTL_PEOPLE__(force);
      const rawEmployees = source.employees, rawDeleted = source.deleted, rawFormer = source.former, rawHistory = source.formerHistory;
      const deleted = new Set((Array.isArray(rawDeleted) ? rawDeleted : Object.values(rawDeleted || {})).map(String));
      const formerById = new Set(toRows(rawFormer).filter(row => row?.archived === true || String(row?.archived) === "true" || /resign/i.test(String(row?.employmentStatus || row?.archiveReason || ""))).map(employeeId));
      const seen = new Set();
      const next = [];
      toRows(rawEmployees).forEach(employee => {
        const id = employeeId(employee);
        if (!id || deleted.has(id) || seen.has(id)) return;
        // Resigned in the main app (formerEmployees) but the employee row was written back: count as former.
        if (formerById.has(id)) return;
        seen.add(id);
        if (EXCLUDED_DEPARTMENTS.test(department(employee))) return;
        next.push({ id, department: department(employee), start: isoDay(employee.startDate), end: "" });
      });
      // Former employees: the most recent resignation record per id; skip anyone who is active again.
      const former = new Map();
      [...toRows(rawHistory), ...toRows(rawFormer)].forEach(employee => {
        const id = employeeId(employee);
        if (!id || seen.has(id)) return;
        const end = isoDay(employee.resignationDate) || isoDay(employee.resignedAt);
        if (!end || EXCLUDED_DEPARTMENTS.test(department(employee))) return;
        const previous = former.get(id);
        if (!previous || end > previous.end) former.set(id, { id, department: department(employee), start: isoDay(employee.startDate), end });
      });
      people = [...next, ...former.values()];
      state = "ready";
      lastUpdated = new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
    } catch (cause) {
      state = "error";
      error = "โหลดข้อมูลพนักงานไม่สำเร็จ (" + (cause?.message || "เชื่อมต่อไม่ได้") + ")";
    }
    render();
  }

  function compute(endKey) {
    const keys = endKey ? Array.from({ length: MONTHS }, (_, index) => {
      const [year, month] = endKey.split("-").map(Number);
      return monthKey(new Date(year, month - 1 - (MONTHS - 1 - index), 1));
    }) : monthKeys();
    const activeAt = (person, day) => (!person.start || person.start <= day) && (!person.end || person.end > day);
    const months = keys.map((key, index) => {
      const end = monthEnd(key);
      const prevEnd = index ? monthEnd(keys[index - 1]) : null;
      const byDept = new Map();
      let headcount = 0;
      people.forEach(person => {
        if (!activeAt(person, end)) return;
        headcount += 1;
        byDept.set(person.department, (byDept.get(person.department) || 0) + 1);
      });
      const hires = people.filter(person => person.start && person.start.slice(0, 7) === key).length;
      const leaves = people.filter(person => person.end && person.end.slice(0, 7) === key).length;
      return { key, end, prevEnd, headcount, hires, leaves, byDept };
    });
    return months;
  }

  function trendSvg(months, selectedIndex) {
    const W = 640, H = 330, L = 36, R = 8, T = 20, B = 50;
    const PW = W - L - R, PH = H - T - B;
    const max = Math.max(1, ...months.map(month => month.headcount));
    const rawStep = Math.max(1, max / 4);
    const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const normalized = rawStep / magnitude;
    const step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 2.5 ? 2.5 : normalized <= 5 ? 5 : 10) * magnitude;
    const top = Math.ceil(max / step) * step;
    const slot = PW / months.length;
    const barW = Math.min(30, slot * 0.58);
    let out = `<svg class="jrtl-mp-trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="กำลังพล ณ สิ้นเดือน ${months.length} เดือนล่าสุด">`;
    for (let value = 0; value <= top; value += step) {
      const y = T + PH - (value / top) * PH;
      out += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/><text class="axis" x="${L - 6}" y="${y + 4}" text-anchor="end">${fmt(value)}</text>`;
    }
    months.forEach((month, index) => {
      const cx = L + slot * (index + 0.5);
      const h = (month.headcount / top) * PH;
      const y = T + PH - h;
      const change = index ? month.headcount - months[index - 1].headcount : null;
      const tip = `${monthLabel(month.key)}: กำลังพล ${fmt(month.headcount)} คน` + (change === null ? "" : ` (${signed(change)} จากเดือนก่อน)`) + ` · รับเข้า ${fmt(month.hires)} · ลาออก ${fmt(month.leaves)}`;
      out += `<g class="col${index === selectedIndex ? " selected" : ""}" data-month="${month.key}" tabindex="0" role="button" aria-label="${esc(tip)}"><title>${esc(tip)}</title>`;
      out += `<rect x="${cx - slot / 2}" y="${T}" width="${slot}" height="${PH + B}" fill="transparent"/>`;
      if (h > 0) out += `<path class="bar" d="M${cx - barW / 2},${T + PH} V${y + 4} a4,4 0 0 1 4,-4 H${cx + barW / 2 - 4} a4,4 0 0 1 4,4 V${T + PH} Z"/>`;
      out += `<text class="val" x="${cx}" y="${y - 5}" text-anchor="middle">${fmt(month.headcount)}</text>`;
      out += `<text class="mon" x="${cx}" y="${T + PH + 16}" text-anchor="middle">${monthLabel(month.key)}</text>`;
      out += `<text class="flow ${month.hires ? "in" : "zero"}" x="${cx}" y="${T + PH + 31}" text-anchor="middle">+${fmt(month.hires)}</text>`;
      out += `<text class="flow ${month.leaves ? "out" : "zero"}" x="${cx}" y="${T + PH + 45}" text-anchor="middle">−${fmt(month.leaves)}</text>`;
      out += `</g>`;
    });
    return out + `</svg>`;
  }

  function render() {
    const target = document.querySelector(".mr-all-machine-daily-report");
    if (!target?.parentElement) return;
    ensureStyles();
    let panel = target.parentElement.querySelector(":scope > .jrtl-employee-count");
    if (!panel) {
      panel = document.createElement("section");
      panel.className = "jrtl-employee-count";
      panel.setAttribute("aria-label", "กำลังพลรายเดือนและรายแผนก");
      target.insertAdjacentElement("afterend", panel);
    }
    const signature = JSON.stringify([state, error, lastUpdated, selectedMonth, people.length]);
    if (panel.dataset.signature === signature) return;
    panel.dataset.signature = signature;

    const head = `<div class="jrtl-mp-head"><div><h3>กำลังพล / Manpower</h3><p>จำนวนพนักงาน ณ สิ้นเดือน · รับเข้า–ลาออก · เทียบรายแผนกกับเดือนก่อน · ไม่รวมแผนก Quality, หลอมอลูมิเนียม, Powder Coating, Die-Casting Mold Maintenance และคัดครีบ-พ่นทราย-X-Ray</p></div>`;
    if (state !== "ready") {
      panel.innerHTML = head + `<div class="jrtl-mp-actions"><button class="jrtl-mp-refresh" type="button" ${state === "loading" ? "disabled" : ""}>รีเฟรช</button></div></div><div class="jrtl-mp-note${state === "error" ? " error" : ""}" role="status">${esc(state === "error" ? error : "กำลังโหลดข้อมูลกำลังพล…")}</div>`;
      panel.querySelector(".jrtl-mp-refresh")?.addEventListener("click", () => load(true));
      return;
    }

    const months = compute();
    const firstLeave = people.reduce((min, person) => person.end && (!min || person.end < min) ? person.end : min, "").slice(0, 7);
    let index = months.findIndex(month => month.key === selectedMonth);
    if (index < 0) index = months.length - 1;
    const month = months[index];
    const prev = index ? months[index - 1] : null;
    const change = prev ? month.headcount - prev.headcount : 0;
    const avg = prev ? (month.headcount + prev.headcount) / 2 : month.headcount;
    const turnover = avg ? (month.leaves / avg) * 100 : 0;
    const isCurrent = index === months.length - 1;
    const cls = value => (value > 0 ? "up" : value < 0 ? "down" : "");

    const options = months.slice().reverse().map(item => `<option value="${item.key}" ${item.key === month.key ? "selected" : ""}>${monthLabel(item.key)}</option>`).join("");
    const kpis = `<div class="jrtl-mp-kpis">
<div class="jrtl-mp-kpi"><span>กำลังพล ${isCurrent ? "ปัจจุบัน" : "สิ้น " + monthLabel(month.key)}</span><b>${fmt(month.headcount)} คน</b><small>${prev ? `<span class="${cls(change)}">${signed(change)} คน (${prev.headcount ? signed(Math.round((change / prev.headcount) * 1000) / 10) + "%" : "—"})</span> จาก ${monthLabel(prev.key)}` : "—"}</small></div>
<div class="jrtl-mp-kpi"><span>รับเข้า ${monthLabel(month.key)}</span><b>${fmt(month.hires)} คน</b><small>${prev ? `เดือนก่อน ${fmt(prev.hires)} คน` : ""}</small></div>
<div class="jrtl-mp-kpi"><span>ลาออก ${monthLabel(month.key)}</span><b>${fmt(month.leaves)} คน</b><small>${prev ? `เดือนก่อน ${fmt(prev.leaves)} คน` : ""}</small></div>
<div class="jrtl-mp-kpi"><span>อัตราลาออก ${monthLabel(month.key)}</span><b>${turnover.toFixed(1)}%</b><small>ลาออก ÷ กำลังพลเฉลี่ยต้น–ปลายเดือน</small></div>
</div>`;

    const depts = [...new Set([...month.byDept.keys(), ...(prev ? prev.byDept.keys() : [])])]
      .map(name => ({ name, now: month.byDept.get(name) || 0, before: prev ? prev.byDept.get(name) || 0 : 0 }))
      .sort((a, b) => b.now - a.now || b.before - a.before || a.name.localeCompare(b.name, "th"));
    const deptMax = Math.max(1, ...depts.flatMap(dept => [dept.now, dept.before]));
    const deptRows = depts.map(dept => {
      const delta = dept.now - dept.before;
      const tip = `${dept.name}: ${monthLabel(month.key)} ${dept.now} คน` + (prev ? ` · ${monthLabel(prev.key)} ${dept.before} คน (${signed(delta)})` : "") + " · คลิกเพื่อดูรายชื่อ";
      return `<button class="jrtl-mp-dept" type="button" data-dept="${esc(dept.name)}" title="${esc(tip)}" aria-label="${esc(tip)}"><span class="jrtl-mp-dept-name">${esc(shortDept(dept.name))}</span><span class="jrtl-mp-dept-track"><span class="jrtl-mp-dept-bar" style="width:${(dept.now / deptMax) * 100}%"></span>${prev ? `<span class="jrtl-mp-dept-prev" style="left:${(dept.before / deptMax) * 100}%"></span>` : ""}</span><span class="jrtl-mp-dept-count">${fmt(dept.now)}</span><span class="jrtl-mp-dept-delta ${cls(delta)}">${prev ? signed(delta) : "—"}</span></button>`;
    }).join("");

    const tableMonths = months.slice(-TABLE_MONTHS);
    const tableDepts = [...new Set(tableMonths.flatMap(item => [...item.byDept.keys()]))]
      .sort((a, b) => (months[months.length - 1].byDept.get(b) || 0) - (months[months.length - 1].byDept.get(a) || 0) || a.localeCompare(b, "th"));
    const cell = (value, before, selected) => {
      const delta = before === null ? 0 : value - before;
      return `<td${selected ? ' class="sel"' : ""}>${fmt(value)}${before !== null && delta ? `<small class="${cls(delta)}">${signed(delta)}</small>` : ""}</td>`;
    };
    const firstTableIndex = months.length - TABLE_MONTHS;
    const table = `<details class="jrtl-mp-table-wrap"><summary>ตารางเปรียบเทียบกำลังพลรายแผนก ${TABLE_MONTHS} เดือนล่าสุด</summary><div class="jrtl-mp-table-scroll"><table class="jrtl-mp-table"><thead><tr><th>แผนก</th>${tableMonths.map(item => `<th${item.key === month.key ? ' class="sel"' : ""}>${monthLabel(item.key)}</th>`).join("")}</tr></thead><tbody>${tableDepts.map(name => `<tr><td>${esc(shortDept(name))}</td>${tableMonths.map((item, i) => {
      const before = months[firstTableIndex + i - 1];
      return cell(item.byDept.get(name) || 0, before ? before.byDept.get(name) || 0 : null, item.key === month.key);
    }).join("")}</tr>`).join("")}</tbody><tfoot><tr><td>รวม</td>${tableMonths.map((item, i) => {
      const before = months[firstTableIndex + i - 1];
      return cell(item.headcount, before ? before.headcount : null, item.key === month.key);
    }).join("")}</tr><tr><td>รับเข้า / ลาออก</td>${tableMonths.map(item => `<td${item.key === month.key ? ' class="sel"' : ""}><small class="up">+${fmt(item.hires)}</small> <small class="down">−${fmt(item.leaves)}</small></td>`).join("")}</tr></tfoot></table></div></details>`;

    panel.innerHTML = head + `<div class="jrtl-mp-actions"><label>เดือน <select class="jrtl-mp-month">${options}</select></label><button class="jrtl-mp-refresh" type="button">รีเฟรช</button></div></div>`
      + kpis
      + `<div class="jrtl-mp-grid"><div class="jrtl-mp-card"><h4>กำลังพลรายเดือน (${MONTHS} เดือน)</h4><p>แท่ง = จำนวนพนักงาน ณ สิ้นเดือน · ใต้แท่ง: <b style="color:#1c7a4b">+รับเข้า</b> / <b style="color:#a93a2c">−ลาออก</b> · คลิกแท่งเพื่อเลือกเดือน</p><div class="jrtl-mp-trend-wrap">${trendSvg(months, index)}</div></div>`
      + `<div class="jrtl-mp-card"><h4>รายแผนก ${monthLabel(month.key)}${prev ? " เทียบ " + monthLabel(prev.key) : ""}</h4><p>คลิกแผนกเพื่อดูรายชื่อพนักงาน</p><div class="jrtl-mp-legend"><span><i></i>${monthLabel(month.key)}</span>${prev ? `<span><i class="prev"></i>${monthLabel(prev.key)}</span>` : ""}</div><div class="jrtl-mp-depts">${deptRows}</div></div></div>`
      + table
      + `<div class="jrtl-mp-note" role="status">อัปเดต ${esc(lastUpdated)} · ข้อมูลจากระบบ Production People Management System · แผนกใช้แผนกล่าสุดของพนักงาน (ไม่ติดตามการย้ายแผนก) ${firstLeave ? ` · ระบบมีบันทึกการลาออกตั้งแต่ ${esc(monthLabel(firstLeave))} ตัวเลขเดือนก่อนหน้านั้นอาจต่ำกว่าจริง เพราะไม่มีรายชื่อคนที่ออกไปก่อนเริ่มบันทึก` : ""}</div>`;

    panel.querySelector(".jrtl-mp-refresh")?.addEventListener("click", () => load(true));
    const trendWrap = panel.querySelector(".jrtl-mp-trend-wrap");
    if (trendWrap) trendWrap.scrollLeft = trendWrap.scrollWidth; // narrow screens: start at the latest months
    panel.querySelector(".jrtl-mp-month")?.addEventListener("change", event => { selectedMonth = event.target.value; render(); });
    panel.querySelectorAll(".jrtl-mp-trend .col").forEach(col => {
      const pick = () => { selectedMonth = col.dataset.month; render(); };
      col.addEventListener("click", pick);
      col.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); pick(); } });
    });
    panel.querySelectorAll(".jrtl-mp-dept").forEach(button => button.addEventListener("click", () => window.__JRTL_OPEN_EMPLOYEE_DEPARTMENT__?.(button.dataset.dept)));
  }

  function mount() {
    if (document.querySelector(".mr-all-machine-daily-report")) {
      render();
      if (state === "idle" && !window.__JRTL_EMPLOYEE_COUNT_LOADING__) {
        window.__JRTL_EMPLOYEE_COUNT_LOADING__ = true;
        load().finally(() => { window.__JRTL_EMPLOYEE_COUNT_LOADING__ = false; });
      }
    }
  }

  // A dashboard left open re-reads the people system every 30 minutes, so the headcount follows it day by day.
  // Also after an administrator deletes or restores a person on the Employees page.
  const REFRESH_MS = 30 * 60 * 1000;
  let loadedAt = 0;
  async function refresh() {
    if (state !== "ready" && state !== "error") return;
    const before = { state, people, lastUpdated, error };
    loadedAt = Date.now();
    await load(false, true);
    if (state === "error" && before.state === "ready") { ({ state, people, lastUpdated, error } = before); render(); }
  }
  const keepFresh = () => {
    if (state === "ready" && !loadedAt) loadedAt = Date.now();
    if (!document.hidden && loadedAt && Date.now() - loadedAt >= REFRESH_MS && document.querySelector(".jrtl-employee-count")) void refresh();
  };
  setInterval(keepFresh, 60 * 1000);
  document.addEventListener("visibilitychange", keepFresh);
  window.addEventListener("jrtl-people-changed", () => void refresh());

  let mountQueued = false;
  const scheduleMount = () => {
    if (document.hidden || mountQueued) return;
    mountQueued = true;
    requestAnimationFrame(() => { mountQueued = false; if (!document.hidden) mount(); });
  };
  document.addEventListener("visibilitychange", scheduleMount);
  const observer = new MutationObserver(scheduleMount);
  if (document.documentElement) observer.observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();

  // Used by the monthly PowerPoint export: 12 months of headcount ending at endKey ("YYYY-MM").
  // Loads the employee data first if the dashboard has not loaded it yet. Resolves to null when
  // the data cannot be loaded.
  window.__JRTL_MANPOWER_SUMMARY__ = async endKey => {
    if (state !== "ready") {
      if (state === "loading") {
        for (let i = 0; i < 60 && state === "loading"; i += 1) await new Promise(resolve => setTimeout(resolve, 250));
      } else {
        await load(true);
      }
    }
    if (state !== "ready") return null;
    return compute(endKey).map(month => ({
      month: month.key,
      end: month.end,
      headcount: month.headcount,
      hires: month.hires,
      leaves: month.leaves,
      byDept: Object.fromEntries(month.byDept),
    }));
  };
})();
