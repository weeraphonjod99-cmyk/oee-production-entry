(() => {
  // Downtime analysis on the dashboard (follows the dashboard filter via __JRTL_REPORT_LOGS__).
  // One record is one shift, so production + downtime cannot exceed about 13 h. Rows above that are
  // data errors (the old Excel import, source "excel-seed", carries mold-repair values of up to
  // 17,000 minutes per shift) and are listed, not counted.
  const CAUSES = [
    { key: "changeoverMinutes", code: "B", th: "เปลี่ยนรุ่น", en: "Changeover" },
    { key: "inspectionMinutes", code: "C", th: "ตรวจงาน", en: "Inspection" },
    { key: "equipmentRepairMinutes", code: "D", th: "ซ่อมเครื่อง", en: "Machine repair" },
    { key: "moldRepairMinutes", code: "E", th: "ซ่อมแม่พิมพ์", en: "Mold repair" },
    { key: "materialChangeMinutes", code: "F", th: "เปลี่ยนวัตถุดิบ", en: "Material change" },
    { key: "emergencyStopMinutes", code: "G", th: "หยุดไม่ทราบสาเหตุ", en: "Unknown stop" },
    { key: "meetingMinutes", code: "H", th: "ประชุม/5S/เปลี่ยนกะ", en: "Meeting / 5S" },
    { key: "plannedStopMinutes", code: "X", th: "หยุดตามแผน", en: "Planned stop" },
    { key: "newModelMinutes", code: "N", th: "ทดลองงานใหม่", en: "New model" },
  ];
  const MAX_SHIFT_MINUTES = 780; // production + downtime per record (13 h)
  const MEETING_ALLOWANCE = 130;
  let causeFilter = "";

  const num = (value, digits = 0) => (Number(value) || 0).toLocaleString("th-TH", { maximumFractionDigits: digits });
  const hrs = minutes => num((Number(minutes) || 0) / 60, 1);
  const pct = value => num((Number(value) || 0) * 100, 1) + "%";
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const causeMinutes = (log, key) => {
    let value = Math.max(0, Number(log?.[key]) || 0);
    if (key === "meetingMinutes" && !/H\s|ประชุม\/5S|Meeting/i.test(String(log?.buttonDetails || ""))) value = Math.max(0, value - MEETING_ALLOWANCE);
    return value;
  };
  const signatureOf = logs => `${logs.length}|${logs.slice(0, 1).map(log => log.id).join("")}|${logs.slice(-1).map(log => `${log.id}:${log.goodQty}:${log.moldRepairMinutes}:${log.meetingMinutes}`).join("")}`;

  function ensureStyles() {
    if (document.getElementById("dtx-style")) return;
    const style = document.createElement("style");
    style.id = "dtx-style";
    style.textContent = `
.dashboard-downtime-intelligence.dtx{display:grid;gap:12px}
.dtx-head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:10px}
.dtx-head span{color:#4180b8;font-size:10px;font-weight:800;letter-spacing:.12em}
.dtx-head h2{margin:3px 0 2px;color:#143e67;font-size:19px}
.dtx-head p{margin:0;color:#58738e;font-size:12px}
.dtx-chip{padding:5px 10px;border-radius:999px;background:#e8f1fb;color:#1f5f99;font-size:12px;font-weight:700;white-space:nowrap}
.dtx-warn{padding:9px 12px;border:1px solid #f2c98a;border-radius:10px;background:#fff8eb;color:#7a4b00;font-size:12px}
.dtx-warn summary{cursor:pointer;font-weight:700}
.dtx-warn table{width:100%;margin-top:8px;border-collapse:collapse;font-size:11.5px}
.dtx-warn th,.dtx-warn td{padding:4px 6px;border-bottom:1px solid #f4e1bf;text-align:left;white-space:nowrap}
.dtx-warn td.n{text-align:right;font-variant-numeric:tabular-nums}
.dtx-kpis{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px}
.dtx-kpi{padding:10px 12px;border:1px solid #d5e3ef;border-radius:10px;background:#fff}
.dtx-kpi span{display:block;color:#58738e;font-size:11.5px;font-weight:700}
.dtx-kpi b{display:block;margin-top:3px;color:#123f69;font-size:23px;line-height:1.15;font-variant-numeric:tabular-nums}
.dtx-kpi small{display:block;margin-top:2px;color:#6a8196;font-size:11px}
.dtx-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:12px;align-items:start}
.dtx-card{min-width:0;padding:12px 14px;border:1px solid #d5e3ef;border-radius:10px;background:#fff}
.dtx-card.wide{grid-column:1/-1}.dtx-grid.dtx-grid-one{grid-template-columns:1fr}
.dtx-card h3{margin:0;color:#143e67;font-size:14px}
.dtx-card>p{margin:2px 0 8px;color:#6a8196;font-size:11px}
.dtx-cause{display:grid;grid-template-columns:minmax(120px,170px) minmax(60px,1fr) 64px 48px;align-items:center;gap:8px;width:100%;margin:0;padding:5px 6px;border:0!important;border-radius:6px;background:transparent!important;box-shadow:none!important;color:inherit;font:inherit;text-align:left;cursor:pointer;min-height:0}
.dtx-cause:hover,.dtx-cause:focus-visible{background:#f0f6fc!important;outline:none}
.dtx-cause.on{background:#e3effb!important}
.dtx-cause.off{opacity:.45}
.dtx-cause-name{overflow:hidden;color:#173f66;font-size:12px;font-weight:700;text-overflow:ellipsis;white-space:nowrap}
.dtx-cause-name i{display:inline-block;min-width:16px;margin-right:5px;padding:0 4px;border-radius:4px;background:#e8f1fb;color:#1f5f99;font-style:normal;font-size:11px;text-align:center}
.dtx-track{position:relative;height:14px;border-radius:4px;background:#eef3f8}
.dtx-track b{position:absolute;top:0;bottom:0;left:0;border-radius:4px;background:#d9822b}
.dtx-val{color:#123f69;font-size:12.5px;font-weight:800;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.dtx-share{color:#6a8196;font-size:11px;text-align:right;font-variant-numeric:tabular-nums}
.dtx-filter{display:flex;align-items:center;gap:8px;margin:0 0 6px;color:#58738e;font-size:11.5px}
.dtx-filter button{padding:2px 8px;border:1px solid #c7dced;border-radius:999px;background:#fff;color:#22639a;font:inherit;font-size:11px;cursor:pointer}
.dtx-table-wrap{max-height:380px;overflow:auto}
.dashboard-downtime-intelligence .dtx-table{min-width:0;width:100%;border-collapse:collapse;font-size:12px;font-variant-numeric:tabular-nums}
.dtx-table th{position:sticky;top:0;z-index:1;padding:6px 7px;background:#f1f6fb;color:#58738e;font-size:11px;text-align:right;white-space:nowrap}
.dtx-table th .dtx-en{display:block;font-size:10px;font-weight:600;opacity:.8}
.dtx-table td{padding:6px 7px;border-bottom:1px solid #edf2f7;text-align:right;white-space:nowrap}
.dtx-table th:first-child,.dtx-table td:first-child{text-align:left}
.dtx-table td.l,.dtx-table th.l{text-align:left}
.dashboard-downtime-intelligence .dtx-table.dtx-wide{min-width:760px}
.dtx-table.dtx-fixed{table-layout:fixed}.dtx-table.dtx-fixed td{overflow:hidden;text-overflow:ellipsis}
.dtx-table td.name{max-width:150px;overflow:hidden;color:#173f66;font-weight:700;text-overflow:ellipsis}
.dtx-table td.sub{max-width:220px;overflow:hidden;color:#6a8196;font-size:11px;text-overflow:ellipsis}
.dtx-mini{display:inline-block;width:52px;height:8px;margin-right:6px;border-radius:3px;background:#eef3f8;vertical-align:middle;overflow:hidden}
.dtx-mini b{display:block;height:100%;background:#d9822b}
.dtx-pill{display:inline-block;min-width:42px;padding:1px 6px;border-radius:999px;font-size:11px;font-weight:700;text-align:center}
.dtx-pill.ok{background:#e3f4ea;color:#1c7a4b}.dtx-pill.mid{background:#fbf0d6;color:#8a5d00}.dtx-pill.bad{background:#fbe5e1;color:#a93a2c}
.dtx-cause-tag{color:#173f66;font-size:11px}
.dtx-cause-tag i{display:inline-block;min-width:14px;margin-right:4px;padding:0 4px;border-radius:4px;background:#fbeedd;color:#8a4b0f;font-style:normal;text-align:center}
.dtx-days{display:flex;align-items:flex-end;gap:3px;height:150px;padding-top:16px}
.dtx-day{position:relative;display:flex;flex:1 1 0;flex-direction:column;justify-content:flex-end;align-items:center;min-width:0;height:100%}
.dtx-day i{display:block;width:72%;max-width:22px;border-radius:3px 3px 0 0;background:#e6a35f}
.dtx-day:hover i{background:#d9822b}
.dtx-day span{position:absolute;top:-2px;left:50%;transform:translateX(-50%);color:#123f69;font-size:9.5px;font-weight:700;white-space:nowrap}
.dtx-day small{margin-top:3px;color:#6a8196;font-size:9.5px;white-space:nowrap}
.dtx-empty{margin:0;padding:12px;border-radius:8px;background:#f7fafd;color:#6a8196;font-size:12px}
@media(max-width:1100px){.dtx-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}.dtx-grid{grid-template-columns:1fr}}
@media(max-width:640px){.dtx-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.dtx-kpi b{font-size:19px}.dtx-cause{grid-template-columns:minmax(96px,130px) minmax(40px,1fr) 52px 40px;gap:6px}.dtx-days{overflow-x:auto}.dtx-day{min-width:22px}}
`;
    document.head.append(style);
  }

  function analyse(logs) {
    const totals = Object.fromEntries(CAUSES.map(cause => [cause.key, 0]));
    const machines = new Map(), parts = new Map(), days = new Map();
    const outliers = [];
    let records = 0, stoppedRecords = 0, run = 0, down = 0;
    const machineNames = new Map((Array.isArray(globalThis.__JRTL_MACHINES__) ? globalThis.__JRTL_MACHINES__ : []).map(machine => [String(machine.id || machine.machineId), machine.name || machine.machineName || machine.label]));
    const dates = [];
    for (const log of logs) {
      const perCause = CAUSES.map(cause => causeMinutes(log, cause.key));
      const recordDown = perCause.reduce((sum, value) => sum + value, 0);
      const machineId = String(log.machineId || log.machineName || "unknown");
      const machineLabel = machineNames.get(machineId) || log.machineName || machineId;
      const date = String(log.date || log.recordDate || "").slice(0, 10);
      const runMinutes = Math.max(0, Number(log.normalMinutes) || 0);
      if (runMinutes + recordDown > MAX_SHIFT_MINUTES) {
        const worst = CAUSES[perCause.indexOf(Math.max(...perCause))];
        outliers.push({ date, machine: machineLabel, part: log.partNo || log.productName || "-", run: runMinutes, minutes: recordDown, cause: worst, source: String(log.source || "") });
        continue;
      }
      records += 1;
      if (/^\d{4}-\d{2}-\d{2}$/.test(date)) dates.push(date);
      run += runMinutes;
      const selected = causeFilter ? perCause[CAUSES.findIndex(cause => cause.key === causeFilter)] : recordDown;
      down += recordDown;
      if (recordDown > 0) stoppedRecords += 1;
      CAUSES.forEach((cause, index) => { totals[cause.key] += perCause[index]; });

      const machine = machines.get(machineId) || { label: machineLabel, run: 0, down: 0, selected: 0, records: 0, causes: CAUSES.map(() => 0) };
      machine.run += runMinutes; machine.down += recordDown; machine.selected += selected; machine.records += 1;
      perCause.forEach((value, index) => { machine.causes[index] += value; });
      machines.set(machineId, machine);

      const partKey = String(log.partNo || log.productName || "ไม่ระบุรุ่น").trim();
      const part = parts.get(partKey) || { label: partKey, name: log.productName && log.productName !== partKey ? log.productName : "", machines: new Set(), records: 0, stops: 0, selected: 0, causes: CAUSES.map(() => 0) };
      part.machines.add(machineLabel); part.records += 1; part.stops += selected > 0 ? 1 : 0; part.selected += selected;
      perCause.forEach((value, index) => { part.causes[index] += value; });
      parts.set(partKey, part);

      if (date) days.set(date, (days.get(date) || 0) + selected);
    }
    dates.sort();
    return { totals, machines, parts, days, outliers, records, stoppedRecords, run, down, firstDate: dates[0] || "", lastDate: dates.at(-1) || "" };
  }

  const topCauseShort = causes => {
    const total = causes.reduce((sum, value) => sum + value, 0);
    if (!total) return "—";
    const index = causes.indexOf(Math.max(...causes));
    return `<span class="dtx-cause-tag" title="${esc(CAUSES[index].code + " " + CAUSES[index].th + " / " + CAUSES[index].en)}"><i>${CAUSES[index].code}</i>${pct(causes[index] / total)}</span>`;
  };
  const topCause = causes => {
    const total = causes.reduce((sum, value) => sum + value, 0);
    if (!total) return "—";
    const index = causes.indexOf(Math.max(...causes));
    return `<span class="dtx-cause-tag"><i>${CAUSES[index].code}</i>${esc(CAUSES[index].th)} ${pct(causes[index] / total)}</span>`;
  };

  function render() {
    const dashboard = document.querySelector(".dashboard-layout");
    const filters = dashboard?.querySelector(".dashboard-filter-panel");
    if (!dashboard || !filters || !dashboard.getClientRects().length) return;
    const logs = Array.isArray(globalThis.__JRTL_REPORT_LOGS__) ? globalThis.__JRTL_REPORT_LOGS__ : null;
    if (!logs) return;
    ensureStyles();
    const signature = signatureOf(logs) + "|" + causeFilter;
    let panel = dashboard.querySelector(".dashboard-downtime-intelligence");
    const machinesSource = Array.isArray(globalThis.__JRTL_MACHINES__) ? globalThis.__JRTL_MACHINES__ : [];
    if (panel?.__sourceLogs === logs && panel?.__sourceMachines === machinesSource && panel?.dataset.signature === signature) return;

    const data = analyse(logs);
    const cause = CAUSES.find(item => item.key === causeFilter);
    const causeTotal = Object.values(data.totals).reduce((sum, value) => sum + value, 0);
    const rankedCauses = CAUSES.map(item => ({ ...item, minutes: data.totals[item.key] })).filter(item => item.minutes > 0).sort((a, b) => b.minutes - a.minutes);
    const availability = data.run + data.down > 0 ? data.run / (data.run + data.down) : 0;
    const lead = rankedCauses[0];
    const outlierMinutes = data.outliers.reduce((sum, row) => sum + row.minutes, 0);
    const scopeLabel = cause ? `เฉพาะ ${cause.code} ${cause.th}` : "ทุกสาเหตุ";

    const header = `<header class="dtx-head"><div><span>ประสิทธิภาพการผลิต / PERFORMANCE</span><h2>วิเคราะห์เวลาหยุดเครื่องจักร / Downtime analysis</h2><p>ตามตัวกรอง Dashboard${data.firstDate ? ` · ${esc(data.firstDate)} ถึง ${esc(data.lastDate)}` : ""} · ประชุม/5S หักเวลามาตรฐาน ${MEETING_ALLOWANCE} นาที/กะ</p></div><div class="dtx-chip">${num(data.records)} รายการบันทึก</div></header>`;

    const seedOutliers = data.outliers.filter(row => /excel/i.test(row.source)).length;
    const outlierShare = logs.length ? data.outliers.length / logs.length : 0;
    const warn = data.outliers.length ? `<details class="dtx-warn"><summary>⚠ ไม่นำ ${num(data.outliers.length)} รายการ (${pct(outlierShare)} ของทั้งหมด) มาคิด เพราะเวลาผลิต + หยุดเกิน ${MAX_SHIFT_MINUTES / 60} ชม. ต่อรายการ ซึ่งเกินหนึ่งกะ (เวลาหยุดในรายการเหล่านี้รวม ${hrs(outlierMinutes)} ชม.)${seedOutliers ? ` · ${num(seedOutliers)} รายการมาจากข้อมูลนำเข้า Excel เดิม (excel-seed)` : ""} · กดเพื่อดูรายการ</summary><table><thead><tr><th>วันที่</th><th>เครื่อง</th><th>Part No.</th><th>สาเหตุหลัก</th><th class="n">ผลิต (นาที)</th><th class="n">หยุด (นาที)</th></tr></thead><tbody>${data.outliers.sort((a, b) => b.minutes - a.minutes).slice(0, 30).map(row => `<tr><td>${esc(row.date)}</td><td>${esc(row.machine)}</td><td>${esc(row.part)}</td><td>${esc(row.cause.code + " " + row.cause.th)}</td><td class="n">${num(row.run)}</td><td class="n">${num(row.minutes)}</td></tr>`).join("")}</tbody></table>${data.outliers.length > 30 ? `<p>…และอีก ${num(data.outliers.length - 30)} รายการ (แสดง 30 รายการที่หยุดนานที่สุด)</p>` : ""}</details>` : "";

    const kpis = `<div class="dtx-kpis">
<div class="dtx-kpi"><span>เวลาหยุดรวม</span><b>${hrs(data.down)} ชม.</b><small>เฉลี่ย ${num(data.records ? data.down / data.records : 0)} นาที/รายการ</small></div>
<div class="dtx-kpi"><span>เวลาผลิตจริง</span><b>${hrs(data.run)} ชม.</b><small>${num(data.stoppedRecords)} จาก ${num(data.records)} รายการมีเวลาหยุด</small></div>
<div class="dtx-kpi"><span>ความพร้อมเดินเครื่อง</span><b>${pct(availability)}</b><small>ผลิต ÷ (ผลิต + หยุด)</small></div>
<div class="dtx-kpi"><span>สาเหตุอันดับ 1</span><b>${lead ? esc(lead.code + " " + lead.th) : "—"}</b><small>${lead ? `${hrs(lead.minutes)} ชม. · ${pct(lead.minutes / causeTotal)} ของเวลาหยุด` : ""}</small></div>
<div class="dtx-kpi"><span>รายการที่ไม่นำมาคิด</span><b>${num(data.outliers.length)}</b><small>${data.outliers.length ? `ผลิต + หยุดเกิน ${MAX_SHIFT_MINUTES / 60} ชม./รายการ` : "ข้อมูลอยู่ในเกณฑ์"}</small></div>
</div>`;

    const maxCause = Math.max(1, ...rankedCauses.map(item => item.minutes));
    const causeCard = `<article class="dtx-card"><h3>สาเหตุการหยุด</h3><p>ชั่วโมงหยุดแยกตามปุ่มสาเหตุ · กดสาเหตุเพื่อกรองตารางเครื่อง ชิ้นงาน และแนวโน้ม</p>${rankedCauses.length ? rankedCauses.map(item => `<button type="button" class="dtx-cause${causeFilter === item.key ? " on" : causeFilter ? " off" : ""}" data-cause="${item.key}" title="${esc(`${item.code} ${item.th} / ${item.en} · ${hrs(item.minutes)} ชม. (${num(item.minutes)} นาที) · ${pct(item.minutes / causeTotal)}`)}"><span class="dtx-cause-name"><i>${item.code}</i>${esc(item.th)}</span><span class="dtx-track"><b style="width:${(item.minutes / maxCause) * 100}%"></b></span><span class="dtx-val">${hrs(item.minutes)} ชม.</span><span class="dtx-share">${pct(item.minutes / causeTotal)}</span></button>`).join("") : `<p class="dtx-empty">ไม่มีเวลาหยุดในช่วงที่เลือก</p>`}</article>`;

    const filterNote = cause ? `<div class="dtx-filter">แสดง${esc(scopeLabel)} <button type="button" data-cause="">ล้างตัวกรอง</button></div>` : "";
    const machineRows = [...data.machines.values()].filter(row => row.selected > 0).sort((a, b) => b.selected - a.selected).slice(0, 15);
    const maxMachine = Math.max(1, ...machineRows.map(row => row.selected));
    const machineCard = `<article class="dtx-card"><h3>เครื่องที่หยุดมากที่สุด</h3><p>${esc(scopeLabel)} · % หยุด = หยุดทั้งหมด ÷ (ผลิต + หยุด) ของเครื่องนั้น</p>${filterNote}${machineRows.length ? `<div class="dtx-table-wrap"><table class="dtx-table dtx-fixed"><colgroup><col style="width:34%"><col style="width:30%"><col style="width:17%"><col style="width:19%"></colgroup><thead><tr><th>เครื่อง<span class="dtx-en">Machine</span></th><th>หยุด (ชม.)<span class="dtx-en">Stop (h)</span></th><th>% หยุด<span class="dtx-en">% stop</span></th><th class="l">สาเหตุหลัก<span class="dtx-en">Top cause</span></th></tr></thead><tbody>${machineRows.map(row => {
      const share = row.run + row.down > 0 ? row.down / (row.run + row.down) : 0;
      const tone = share >= 0.3 ? "bad" : share >= 0.15 ? "mid" : "ok";
      return `<tr><td class="name" title="${esc(row.label)}">${esc(row.label)}</td><td><span class="dtx-mini"><b style="width:${(row.selected / maxMachine) * 100}%"></b></span>${hrs(row.selected)}</td><td><span class="dtx-pill ${tone}">${pct(share)}</span></td><td class="l">${topCauseShort(row.causes)}</td></tr>`;
    }).join("")}</tbody></table></div>` : `<p class="dtx-empty">ไม่มีเวลาหยุดในช่วงที่เลือก</p>`}</article>`;

    const partRows = [...data.parts.values()].filter(row => row.selected > 0).sort((a, b) => b.selected - a.selected).slice(0, 20);
    const maxPart = Math.max(1, ...partRows.map(row => row.selected));
    const partCard = `<article class="dtx-card wide"><h3>ชิ้นงานที่ทำให้หยุดมากที่สุด</h3><p>${esc(scopeLabel)} · รวมทุกเครื่องที่ผลิตชิ้นงานนั้น · 20 อันดับแรก</p>${filterNote}${partRows.length ? `<div class="dtx-table-wrap"><table class="dtx-table dtx-wide"><thead><tr><th>ชิ้นงาน<span class="dtx-en">Part No.</span></th><th class="l">เครื่องที่ผลิต<span class="dtx-en">Machines</span></th><th>รายการ<span class="dtx-en">Records</span></th><th>รายการที่หยุด<span class="dtx-en">Stopped</span></th><th>หยุด (ชม.)<span class="dtx-en">Stop (h)</span></th><th>เฉลี่ย/รายการ (นาที)<span class="dtx-en">Avg/record (min)</span></th><th class="l">สาเหตุหลัก<span class="dtx-en">Top cause</span></th></tr></thead><tbody>${partRows.map(row => {
      const machineList = [...row.machines];
      return `<tr><td class="name" title="${esc(row.label + (row.name ? " · " + row.name : ""))}">${esc(row.label)}</td><td class="sub l" title="${esc(machineList.join(", "))}">${esc(machineList.slice(0, 3).join(", ") + (machineList.length > 3 ? ` +${machineList.length - 3}` : ""))}</td><td>${num(row.records)}</td><td>${num(row.stops)}</td><td><span class="dtx-mini"><b style="width:${(row.selected / maxPart) * 100}%"></b></span>${hrs(row.selected)}</td><td>${num(row.selected / row.records)}</td><td class="l">${topCause(row.causes)}</td></tr>`;
    }).join("")}</tbody></table></div>` : `<p class="dtx-empty">ไม่มีเวลาหยุดในช่วงที่เลือก</p>`}</article>`;

    // Daily columns for up to 31 days of data; longer ranges are summed by month (last 12).
    const allDays = [...data.days].sort(([a], [b]) => a.localeCompare(b));
    const monthly = allDays.length > 31;
    const buckets = monthly
      ? [...allDays.reduce((map, [date, value]) => map.set(date.slice(0, 7), (map.get(date.slice(0, 7)) || 0) + value), new Map())].slice(-12)
      : allDays;
    const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
    const bucketLabel = key => monthly ? `${TH_MONTHS[Number(key.slice(5, 7)) - 1]} ${String(Number(key.slice(0, 4)) + 543).slice(-2)}` : `${key.slice(8)}/${key.slice(5, 7)}`;
    const maxBucket = Math.max(1, ...buckets.map(([, value]) => value));
    const trendCard = `<article class="dtx-card wide"><h3>${monthly ? "เวลาหยุดรายเดือน (12 เดือนล่าสุดในช่วงที่เลือก)" : "เวลาหยุดรายวัน"}</h3><p>${esc(scopeLabel)} · ชั่วโมงหยุดรวมทุกเครื่อง${monthly ? "ต่อเดือน · เลือกช่วงวันที่ไม่เกิน 31 วันในตัวกรองเพื่อดูรายวัน" : "ต่อวัน"}</p>${buckets.length ? `<div class="dtx-days">${buckets.map(([key, value]) => `<div class="dtx-day" title="${esc(`${bucketLabel(key)} · ${hrs(value)} ชม. (${num(value)} นาที)`)}"><span>${value >= 60 ? num(value / 60) : ""}</span><i style="height:${Math.max(value > 0 ? 2 : 0, (value / maxBucket) * 100 - 14)}%"></i><small>${esc(bucketLabel(key))}</small></div>`).join("")}</div>` : `<p class="dtx-empty">ไม่มีข้อมูล</p>`}</article>`;

    const html = header + warn + kpis + `<div class="dtx-grid dtx-grid-one">${causeCard}${partCard}${trendCard}</div>`;
    if (!panel) { panel = document.createElement("section"); filters.insertAdjacentElement("afterend", panel); }
    panel.className = "dashboard-downtime-intelligence dtx";
    panel.innerHTML = html;
    panel.dataset.signature = signature;
    panel.__sourceLogs = logs;
    panel.__sourceMachines = machinesSource;
    panel.querySelectorAll("[data-cause]").forEach(button => button.addEventListener("click", () => {
      causeFilter = causeFilter === button.dataset.cause ? "" : button.dataset.cause;
      render();
    }));
  }

  let queued = false;
  const schedule = () => { if (document.hidden || queued) return; queued = true; requestAnimationFrame(() => { queued = false; if (!document.hidden) render(); }); };
  const observer = new MutationObserver(schedule);
  document.addEventListener("visibilitychange", schedule);
  const start = () => { observer.observe(document.body, { childList: true, subtree: true }); schedule(); setInterval(schedule, 4000); };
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
  let datesFor = null, datesCache = [];
  function render() {
    const dashboard = document.querySelector(".dashboard-layout");
    const filters = dashboard?.querySelector(".dashboard-filter-panel");
    if (!dashboard || !filters || !dashboard.getClientRects().length) {
      panel?.remove(); panel = null; sourceSignature = ""; return;
    }
    // Hidden by the simplified dashboard view: skip the work until it is shown ("แสดงกราฟทั้งหมด / Show all charts").
    if (panel && dashboard.contains(panel) && !panel.getClientRects().length) return;
    const logs = Array.isArray(globalThis.__JRTL_REPORT_LOGS__) ? globalThis.__JRTL_REPORT_LOGS__ : [];
    if (datesFor !== logs) { datesFor = logs; datesCache = logs.map(row => String(row?.date || row?.recordDate || "").slice(0, 10)).filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort(); }
    const dates = datesCache;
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
  const start = () => { new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true }); schedule(); setInterval(schedule, 4000); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true }); else start();
})();