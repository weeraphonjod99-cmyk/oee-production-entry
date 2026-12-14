// Production capacity page (capacity.html). Read-only view of the "Production Capacity" Google Sheet,
// loaded through the Apps Script API (action=productionCapacity) — the same data the OEE targets use.
// Nothing here writes to the sheet, so the targets in use are never changed by this page.
(() => {
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const norm = (v) => String(v ?? "").toLowerCase().replace(/[^a-z0-9ก-๙]/g, "");
  const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Number(v) : null);
  const fmt = (v, d = 0) => (v == null ? "—" : Number(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }));
  const HOURS = { "8": { min: 480, k85: "target8h", k100: "target8h100" }, "10.5": { min: 630, k85: "target10_5h", k100: "target10_5h100" }, "12.5": { min: 750, k85: "target12_5h", k100: "target12_5h100" } };
  const PREF = "jrtl-capacity-view-v1";

  let data = null;
  const state = Object.assign({ q: "", group: "", machine: "", hours: "8", pct: "85", issues: false }, (() => { try { return JSON.parse(localStorage.getItem(PREF) || "{}"); } catch { return {}; } })());
  state.q = new URLSearchParams(location.search).get("q") || "";

  // Checks that point at data worth a second look in the source file. They only inform; nothing is changed.
  const issuesOf = (r) => {
    const out = [];
    const s85 = num(r.kpi85PerMinute), s100 = num(r.kpi100PerMinute);
    if (!(s85 > 0)) out.push("ไม่มีความเร็ว 85% — ไม่มีเป้า / No 85% speed — no target");
    if (s85 > 0 && s100 > 0 && Math.abs(s85 / s100 - 0.85) > 0.03) out.push(`ความเร็ว 85% เป็น ${fmt((s85 / s100) * 100, 0)}% ของ 100% / 85% speed is ${fmt((s85 / s100) * 100, 0)}% of 100%`);
    const step = String(r.step || "").replace(/\s+/g, "");
    if (step && !/^\d+\/\d+$/.test(step) && !/^\d+$/.test(step)) out.push(`Step "${r.step}" ไม่อยู่ในรูป n/m — อาจจับคู่กับ Step ที่กรอกไม่ได้ / Step is not in n/m form — may not match the step entered`);
    const t8 = num(r.target8h);
    if (s85 > 0 && t8 > 0 && Math.abs(t8 - s85 * 480) / (s85 * 480) > 0.05) out.push(`เป้า 8 ชม. ในไฟล์ (${fmt(t8)}) ไม่ตรงกับความเร็ว × 480 (${fmt(s85 * 480)}) / 8 h target in file does not match speed × 480`);
    return out;
  };

  const load = async () => {
    $("c-updated").textContent = "กำลังโหลด… / Loading…";
    try {
      const res = await fetch(`${API}?action=productionCapacity&t=${Date.now()}`, { cache: "no-store" });
      const body = await res.json();
      const cap = body.capacity || body;
      if (!cap || !Array.isArray(cap.machines)) throw new Error(body.error || "bad response");
      cap.machines.forEach((m) => {
        m.name = String(m.machineName || m.sheetName || "").trim();
        m.records.forEach((r) => { r.issues = issuesOf(r); r.key = norm([r.partNo, r.productName, r.step].join(" ")); });
      });
      data = cap;
      const t = new Date(cap.fetchedAt || Date.now());
      $("c-updated").textContent = `อัปเดต / Updated ${t.toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" })}`;
      fillSelects();
      render();
    } catch (e) {
      $("c-updated").textContent = "โหลดไม่สำเร็จ / Failed to load";
      $("c-list").innerHTML = `<p class="cap-empty">โหลดข้อมูลกำลังการผลิตไม่สำเร็จ ลองกดรีเฟรช / Could not load capacity data — try Refresh<br><small>${esc(e.message)}</small></p>`;
    }
  };

  const fillSelects = () => {
    const groups = [...new Set(data.machines.map((m) => m.group || "อื่น ๆ / Other"))];
    $("c-group").innerHTML = `<option value="">ทุกกลุ่ม / All groups</option>` + groups.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join("");
    if (!groups.includes(state.group)) state.group = "";
    fillMachines();
    $("c-q").value = state.q; $("c-group").value = state.group; $("c-hours").value = state.hours; $("c-pct").value = state.pct; $("c-issues").checked = state.issues;
  };
  const fillMachines = () => {
    const list = data.machines.filter((m) => !state.group || (m.group || "อื่น ๆ / Other") === state.group);
    $("c-machine").innerHTML = `<option value="">ทุกเครื่อง / All machines (${list.length})</option>` + list.map((m) => `<option value="${esc(m.name)}">${esc(m.name)} (${m.records.length})</option>`).join("");
    if (!list.some((m) => m.name === state.machine)) state.machine = "";
    $("c-machine").value = state.machine;
  };

  const targetOf = (r) => {
    const h = HOURS[state.hours];
    const speed = num(state.pct === "85" ? r.kpi85PerMinute : r.kpi100PerMinute);
    const inFile = num(r[state.pct === "85" ? h.k85 : h.k100]);
    return { speed, perHour: speed > 0 ? speed * 60 : null, target: inFile > 0 ? inFile : speed > 0 ? speed * h.min : null };
  };

  const render = () => {
    if (!data) return;
    localStorage.setItem(PREF, JSON.stringify({ group: state.group, machine: state.machine, hours: state.hours, pct: state.pct, issues: state.issues }));
    const q = norm(state.q);
    const machines = data.machines.filter((m) => (!state.group || (m.group || "อื่น ๆ / Other") === state.group) && (!state.machine || m.name === state.machine));
    const shown = machines.map((m) => ({ m, rows: m.records.filter((r) => (!q || r.key.includes(q)) && (!state.issues || r.issues.length)) })).filter((x) => x.rows.length);

    const all = data.machines.flatMap((m) => m.records);
    const withIssues = all.filter((r) => r.issues.length).length;
    const parts = new Set(all.map((r) => norm(r.partNo))).size;
    $("c-kpis").innerHTML = [
      ["เครื่อง / Machines", fmt(data.machines.length), "แท็บในไฟล์ / tabs in the file"],
      ["รายการเป้า / Target rows", fmt(all.length), "Part No. + Step ที่ระบบใช้ / used by the system"],
      ["Part No.", fmt(parts), "ไม่ซ้ำกัน / unique"],
      ["ต้องตรวจ / To check", fmt(withIssues + (data.warnings || []).length), `${fmt(withIssues)} แถว + ${fmt((data.warnings || []).length)} คำเตือน / rows + warnings`, withIssues + (data.warnings || []).length ? "warn" : "good"],
    ].map(([l, v, s, tone]) => `<div class="cap-kpi ${tone || ""}"><span>${l}</span><strong>${v}</strong><small>${s}</small></div>`).join("");

    const warn = (data.warnings || []).filter((w) => !state.machine || w.startsWith(state.machine.trim()));
    $("c-warn").hidden = !warn.length;
    $("c-warn").innerHTML = warn.length ? `<details${state.issues ? " open" : ""}><summary>⚠ คำเตือนจากไฟล์ ${warn.length} รายการ — แถวซ้ำ/เป้าขัดกันที่ระบบไม่ได้ใช้ / ${warn.length} warnings from the file — duplicate or conflicting rows the system skips</summary><ul>${warn.map((w) => `<li>${esc(w)}</li>`).join("")}</ul></details>` : "";

    const rowCount = shown.reduce((n, x) => n + x.rows.length, 0);
    $("c-count").textContent = `แสดง ${fmt(rowCount)} รายการ จาก ${fmt(shown.length)} เครื่อง / Showing ${fmt(rowCount)} rows from ${fmt(shown.length)} machines`;
    const open = !!(q || state.machine || state.issues || shown.length === 1);
    const hLabel = `${state.hours} ชม. / h`;
    $("c-list").innerHTML = shown.length ? shown.map(({ m, rows }) => {
      const bad = rows.filter((r) => r.issues.length).length;
      return `<details class="cap-machine"${open ? " open" : ""}><summary><strong>${esc(m.name)}</strong><span class="cap-chip">${esc(m.group || "—")}</span><span class="cap-meta">${fmt(rows.length)} รายการ / rows · ${fmt(new Set(rows.map((r) => norm(r.partNo))).size)} Part No.</span>${bad ? `<span class="cap-chip warn">⚠ ต้องตรวจ / Check ${bad}</span>` : ""}</summary>
        <div class="cap-table-wrap"><table><thead><tr>
          <th>ชื่องาน / Part name</th><th>Part No.</th><th>Step</th>
          <th class="n">ความเร็ว ${state.pct}%<br><small>ชิ้น/นาที / pcs/min</small></th>
          <th class="n">CT 100%<br><small>วินาที/ชิ้น / sec/pc</small></th>
          <th class="n">ต่อชั่วโมง ${state.pct}%<br><small>ชิ้น / pcs</small></th>
          <th class="n">เป้า ${hLabel} ${state.pct}%<br><small>ชิ้น / pcs</small></th>
          <th>แถวในไฟล์ / Row</th></tr></thead><tbody>${rows.map((r) => {
            const t = targetOf(r), s100 = num(r.kpi100PerMinute);
            return `<tr class="${r.issues.length ? "has-issue" : ""}"><td>${esc(r.productName || "—")}</td><td class="mono">${esc(r.partNo)}</td><td>${esc(r.step || "—")}</td>
              <td class="n">${fmt(t.speed, 2)}</td><td class="n">${s100 > 0 ? fmt(60 / s100, 1) : "—"}</td><td class="n">${fmt(t.perHour)}</td><td class="n strong">${fmt(t.target)}</td><td class="n">${esc(r.rowNumber || "")}</td></tr>`
              + (r.issues.length ? `<tr class="issue-row"><td colspan="8">⚠ ${r.issues.map(esc).join(" · ")}</td></tr>` : "");
          }).join("")}</tbody></table></div></details>`;
    }).join("") : `<p class="cap-empty">ไม่พบรายการที่ตรงกับตัวกรอง / No rows match the filters</p>`;
  };

  let timer;
  $("c-q").addEventListener("input", (e) => { state.q = e.target.value; clearTimeout(timer); timer = setTimeout(render, 150); });
  $("c-group").addEventListener("change", (e) => { state.group = e.target.value; fillMachines(); render(); });
  $("c-machine").addEventListener("change", (e) => { state.machine = e.target.value; render(); });
  $("c-hours").addEventListener("change", (e) => { state.hours = e.target.value; render(); });
  $("c-pct").addEventListener("change", (e) => { state.pct = e.target.value; render(); });
  $("c-issues").addEventListener("change", (e) => { state.issues = e.target.checked; render(); });
  $("c-refresh").addEventListener("click", load);
  load();
})();
