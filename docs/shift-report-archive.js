// Past shift reports and repair history for one machine (shift-report-archive.html).
// The reports are rebuilt from the stored time records and repair records, so any past shift can be
// opened and printed again: "Open report" opens machine-time-sheet.html for that date and shift with report=1.
(() => {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const $ = (id) => document.getElementById(id);
  const clean = (v) => String(v == null ? "" : v).trim();
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v).toLocaleString("th-TH", { maximumFractionDigits: d, minimumFractionDigits: d }) : "—");
  const dateLabel = (d) => (d ? d.split("-").reverse().join("/") : "—");
  const shiftLabel = (s) => (s === "night" ? "กลางคืน / Night" : "กลางวัน / Day");
  const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const params = new URLSearchParams(location.search);
  let machineName = clean(params.get("name"));
  let tab = "shifts";

  const parseCsv = (csv) => {
    const out = []; let row = [], field = "", q = false;
    for (let i = 0; i < csv.length; i++) { const ch = csv[i];
      if (ch === '"') { if (q && csv[i + 1] === '"') { field += '"'; i++; } else q = !q; }
      else if (ch === "," && !q) { row.push(field); field = ""; }
      else if ((ch === "\n" || ch === "\r") && !q) { if (ch === "\r" && csv[i + 1] === "\n") i++; row.push(field); if (row.some(Boolean)) out.push(row); row = []; field = ""; }
      else field += ch; }
    row.push(field); if (row.some(Boolean)) out.push(row);
    const hd = (out.shift() || []).map((x) => x.replace(/^﻿/, "")); return out.map((v) => Object.fromEntries(hd.map((k, i) => [k, v[i] || ""])));
  };
  const get = async (q) => {
    const url = new URL(API); Object.entries(q).forEach(([k, v]) => url.searchParams.set(k, v));
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 60000);
    try { const ans = await (await fetch(url, { cache: "no-store", signal: ctl.signal })).json(); if (!ans || ans.ok === false) throw new Error(ans?.error || "error"); return ans; }
    finally { clearTimeout(t); }
  };
  const link = (page, extra) => { const u = new URL(page, location.href); u.searchParams.set("name", machineName); Object.entries(extra || {}).forEach(([k, v]) => u.searchParams.set(k, v)); return u.href; };
  const deployMsg = (e) => (/Unknown action|shiftReportIndex|repairRecords/i.test(e.message || "") ? "ต้องอัปเดต Apps Script ก่อน / Apps Script needs updating" : `โหลดไม่สำเร็จ / Could not load: ${esc(e.message)}`);

  async function loadShifts() {
    const box = $("a-shifts");
    box.innerHTML = `<p class="rp-hint">กำลังโหลด… / Loading…</p>`;
    try {
      const { shifts } = await get({ action: "shiftReportIndex", machine: machineName, from: $("a-from").value, to: $("a-to").value });
      if (!shifts.length) { box.innerHTML = `<p class="rp-hint">ไม่พบบันทึกในช่วงวันที่นี้ / No records in this date range</p>`; return; }
      const good = shifts.reduce((a, s) => a + s.good, 0), rep = shifts.reduce((a, s) => a + s.repairs, 0);
      box.innerHTML = `<p class="ar-sum">${fmt(shifts.length)} กะ / shifts · งานดี / Good ${fmt(good)} · ซ่อม / Repairs ${fmt(rep)} รายการ / items</p><div class="ar-wrap"><table class="ar-table"><thead><tr>
        <th>วันที่ / Date</th><th>กะ / Shift</th><th class="n">ผลิต (A) / Run</th><th class="n">งานดี / Good</th><th class="n">NG</th><th class="n">ซ่อม / Repairs</th><th>ผู้กรอก / Entered by · Part</th><th>ใบรายงาน / Report</th></tr></thead><tbody>${shifts.map((s) => `<tr>
          <td>${dateLabel(s.date)}</td><td>${shiftLabel(s.shift)}</td><td class="n">${fmt(s.runMinutes / 60, 1)} ชม. / h</td><td class="n">${fmt(s.good)}</td><td class="n">${fmt(s.ng)}</td>
          <td class="n">${s.repairs ? `${fmt(s.repairs)} · ${fmt(s.repairMinutes)} นาที / min${s.openRepairs ? ` <span class="rp-chip warn">⏳ ${s.openRepairs}</span>` : ""}` : "—"}</td>
          <td>${esc((s.users || []).join(", ")) || "—"}${s.source === "log" ? `<br><span class="rp-chip">📋 จากบันทึกการผลิต / From production log</span>` : ""}${(s.parts || []).length ? `<br><small>${esc(s.parts.join(", "))}</small>` : ""}</td>
          <td><div class="ar-act"><a class="rp-btn rp-btn-primary" target="_blank" rel="noopener" href="${link("./machine-time-sheet.html", { date: s.date, shift: s.shift, report: "1" })}">⤓ เปิดใบรายงาน / Open report</a><a class="rp-btn" target="_blank" rel="noopener" href="${link("./machine-time-sheet.html", { date: s.date, shift: s.shift })}">ดูใบลงเวลา / Time sheet</a></div></td></tr>`).join("")}</tbody></table></div>`;
    } catch (e) { box.innerHTML = `<p class="rp-hint">${deployMsg(e)}</p>`; }
  }

  async function loadRepairs() {
    const box = $("a-repairs");
    box.innerHTML = `<p class="rp-hint">กำลังโหลด… / Loading…</p>`;
    try {
      const { records } = await get({ action: "repairRecords", machine: machineName, from: $("a-from").value, to: $("a-to").value });
      if (!records.length) { box.innerHTML = `<p class="rp-hint">ไม่มีการซ่อมในช่วงวันที่นี้ / No repairs in this date range</p>`; return; }
      const list = records.slice().reverse();
      const mins = (t) => list.filter((r) => r.type === t).reduce((a, r) => a + (Number(r.minutes) || 0), 0);
      box.innerHTML = `<p class="ar-sum">${fmt(list.length)} รายการ / items · ซ่อมเครื่อง / Machine ${fmt(mins("machine"))} นาที / min · ซ่อมแม่พิมพ์ / Mold ${fmt(mins("mold"))} นาที / min</p><div class="ar-wrap"><table class="ar-table"><thead><tr>
        <th>วันที่ / Date</th><th>ประเภท / Type</th><th>เวลา / Time</th><th class="n">นาที / min</th><th>Part No.</th><th>อาการ / Problem</th><th>รายการซ่อม / Repair items</th><th>ผู้ซ่อม / Repaired by</th><th>รูป / Photos</th><th>สถานะ / Status</th><th></th></tr></thead><tbody>${list.map((r) => `<tr>
          <td>${dateLabel(r.productionDate)}<br><small>${shiftLabel(r.shift)}</small></td><td>${r.type === "mold" ? "🧰 แม่พิมพ์ / Mold" : "🔧 เครื่อง / Machine"}</td><td>${esc(r.startTime)}–${esc(r.endTime || "…")}${r.repairLocation ? `<br><small>📍 ${esc(r.repairLocation)}</small>` : ""}</td><td class="n">${r.minutes == null ? "—" : fmt(r.minutes)}</td>
          <td>${esc(r.partNo || "")}${r.toolingNo ? `<br><small>${esc(r.toolingNo)}</small>` : ""}</td><td>${esc(r.problem)}</td><td>${(r.repairItems || []).filter(Boolean).map(esc).join("<br>")}</td><td>${esc(r.repairer)}</td>
          <td>${(r.photoIds || []).map((id) => `<a href="https://drive.google.com/file/d/${encodeURIComponent(id)}/view" target="_blank" rel="noopener">📷</a>`).join(" ") || "—"}</td>
          <td>${r.status === "open" ? `<span class="rp-chip warn">⏳ ยังไม่เสร็จ / Open</span>` : `<span class="rp-chip good">✅ เสร็จ / Done</span>`}</td>
          <td><a class="rp-btn" target="_blank" rel="noopener" href="${link("./repair-entry.html", { type: r.type, edit: r.id, date: r.productionDate, shift: r.shift })}">✎ เปิด / Open</a></td></tr>`).join("")}</tbody></table></div>`;
    } catch (e) { box.innerHTML = `<p class="rp-hint">${deployMsg(e)}</p>`; }
  }

  const search = () => {
    machineName = $("a-machine").value;
    if (!machineName) return;
    $("a-machine-title").textContent = machineName;
    $("a-sheet").href = link("./machine-time-sheet.html");
    history.replaceState(null, "", link("./shift-report-archive.html"));
    if ($("a-from").value > $("a-to").value) [$("a-from").value, $("a-to").value] = [$("a-to").value, $("a-from").value];
    void (tab === "shifts" ? loadShifts() : loadRepairs());
  };

  async function init() {
    const today = new Date();
    $("a-to").value = iso(today);
    $("a-from").value = iso(new Date(today.getTime() - 30 * 864e5));
    let machines = [];
    try { machines = parseCsv(await (await fetch("./assets/machine-time-sheet-machines.csv", { cache: "no-store" })).text()).map((m) => clean(m.name)).filter(Boolean); } catch {}
    if (machineName && !machines.some((m) => m.toLowerCase() === machineName.toLowerCase())) machines.unshift(machineName);
    $("a-machine").innerHTML = `<option value="">— เลือกเครื่อง / Choose a machine —</option>` + machines.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join("");
    const pick = machines.find((m) => m.toLowerCase() === machineName.toLowerCase());
    if (pick) $("a-machine").value = pick;
    $("a-load").addEventListener("click", search);
    $("a-machine").addEventListener("change", search);
    document.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => {
      tab = b.dataset.tab;
      document.querySelectorAll("[data-tab]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
      $("a-shifts").hidden = tab !== "shifts"; $("a-repairs").hidden = tab !== "repairs";
      search();
    }));
    if (pick) search();
  }
  init();
})();
