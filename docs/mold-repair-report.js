// Mold repair reports (mold-repair-report.html): every repair made in the mold repair shop
// (repair records with place "shop", entered on repair-entry.html?type=mold), apart from the
// machine shift reports. Filter by date received, status and text; print the list or one repair.
(() => {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (v, d = 0) => Number(v || 0).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
  const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
  const dmy = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || "") ? `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : d || "");
  const dur = (m) => m == null || m === "" ? "—" : m < 60 ? `${m} นาที / min` : m >= 1440 ? `${Math.floor(m / 1440)} วัน / d ${Math.floor((m % 1440) / 60)} ชม. / h` : `${Math.floor(m / 60)} ชม. / h ${m % 60} นาที / min`;
  const thumb = (id, size = 600) => `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${size}`;
  const viewUrl = (id) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
  const editUrl = (r) => { const u = new URL("./repair-entry.html", location.href); u.searchParams.set("type", "mold"); u.searchParams.set("place", "shop"); u.searchParams.set("edit", r.id); return u.href; };

  let records = [];
  const visible = () => {
    const q = $("m-q").value.trim().toLowerCase(), st = $("m-status").value;
    return records.filter((r) => (!st || (st === "open" ? r.status !== "done" : r.status === "done"))
      && (!q || [r.toolingNo, r.partNo, r.productName, r.problem, r.repairer, r.machineName, r.cause, (r.repairItems || []).join(" ")].join(" ").toLowerCase().includes(q)));
  };

  function render() {
    const list = visible();
    const done = list.filter((r) => r.status === "done"), open = list.length - done.length;
    const molds = new Set(list.map((r) => String(r.toolingNo || "").trim().toLowerCase()).filter(Boolean)).size;
    const minutes = done.reduce((s, r) => s + (Number(r.minutes) || 0), 0);
    $("m-kpis").innerHTML = [
      ["งานซ่อม / Repairs", fmt(list.length)],
      ["เสร็จ / Done", fmt(done.length)],
      ["ยังไม่เสร็จ / Not finished", fmt(open), open ? "warn" : ""],
      ["แม่พิมพ์ / Molds", fmt(molds)],
      ["เวลาซ่อมรวม / Repair time", `${fmt(minutes / 60, 1)} ชม. / h`],
    ].map(([a, b, c]) => `<div class="${c || ""}"><span>${a}</span><strong>${b}</strong></div>`).join("");
    $("m-rows").innerHTML = list.map((r) => `<tr class="${r.status === "done" ? "" : "open"}">
      <td>${esc(dmy(r.productionDate))}<br><small>${esc(r.startTime)}</small></td>
      <td><b>${esc(r.toolingNo || "—")}</b></td>
      <td>${esc(r.partNo)}${r.productName ? `<br><small>${esc(r.productName)}</small>` : ""}${r.step ? `<br><small>Step ${esc(r.step)}</small>` : ""}</td>
      <td>${esc(r.machineName || "—")}${r.repairLocation ? `<br><small>📍 ${esc(locText(r.repairLocation))}</small>` : ""}</td>
      <td>${esc(r.problem)}${r.cause ? `<br><small>สาเหตุ / Cause: ${esc(r.cause)}</small>` : ""}</td>
      <td>${(r.repairItems || []).filter(Boolean).length ? `<ol>${r.repairItems.filter(Boolean).map((x) => `<li>${esc(x)}</li>`).join("")}</ol>` : "—"}${r.partsUsed ? `<small>อะไหล่ / Parts: ${esc(r.partsUsed)}</small>` : ""}</td>
      <td>${r.endTime ? `${esc(dmy(r.endDate || r.productionDate))}<br><small>${esc(r.endTime)}</small>` : "—"}</td>
      <td>${dur(r.minutes)}</td>
      <td>${esc(r.repairer)}${r.checkedBy ? `<br><small>ตรวจรับ / Checked: ${esc(r.checkedBy)}</small>` : ""}</td>
      <td><span class="rp-chip ${r.status === "done" ? "good" : "warn"}">${r.status === "done" ? "✅ เสร็จ / Done" : "⏳ ยังไม่เสร็จ / Not finished"}</span>${r.photoIds?.length ? `<br><small>📷 ${r.photoIds.length}</small>` : ""}</td>
      <td class="mr-noprint"><div class="mr-act"><button type="button" class="rp-btn" data-sheet="${esc(r.id)}">🖨 ใบซ่อม / Sheet</button><a class="rp-btn" href="${editUrl(r)}">✎ แก้ไข / Edit</a></div></td>
    </tr>`).join("") || `<tr><td colspan="11" class="mr-empty">ไม่มีงานซ่อมแม่พิมพ์ในช่วงนี้ / No mold repairs in this range</td></tr>`;
  }

  // Where the repair was done: the technicians' area or at a machine.
  const locText = (v) => (!v ? "" : /^พื้นที่ช่าง/.test(v) ? `🔧 ${v}` : `⚙️ ที่เครื่อง / At machine ${v}`);
  function sheet(r) {
    const el = $("m-sheet");
    el.innerHTML = `<h2>ใบรายงานซ่อมแม่พิมพ์ / Mold repair report</h2>
      <p class="sub">JRTL Production System · ช็อปซ่อมแม่พิมพ์ / Mold repair shop · ${esc(r.id.slice(0, 8).toUpperCase())}</p>
      <dl>
        <dt>เลขแม่พิมพ์ / Mold No.</dt><dd><b>${esc(r.toolingNo || "—")}</b></dd>
        <dt>Part No. / ชื่องาน / Part</dt><dd>${esc([r.partNo, r.productName].filter(Boolean).join(" · ") || "—")}${r.step ? ` · Step ${esc(r.step)}` : ""}</dd>
        <dt>ถอดมาจากเครื่อง / From machine</dt><dd>${esc(r.machineName || "—")}</dd>
        <dt>สถานที่ซ่อม / Repair location</dt><dd>${esc(locText(r.repairLocation) || "—")}</dd>
        <dt>ผู้แจ้ง / Reported by</dt><dd>${esc(r.reportedBy || "—")}</dd>
        <dt>รับซ่อม / Received</dt><dd>${esc(dmy(r.productionDate))} ${esc(r.startTime)}</dd>
        <dt>ซ่อมเสร็จ / Finished</dt><dd>${r.endTime ? `${esc(dmy(r.endDate || r.productionDate))} ${esc(r.endTime)}` : "ยังไม่เสร็จ / Not finished"}</dd>
        <dt>เวลาซ่อม / Duration</dt><dd>${dur(r.minutes)}</dd>
        <dt>อาการเสีย / Problem</dt><dd>${esc(r.problem)}</dd>
        <dt>สาเหตุ / Cause</dt><dd>${esc(r.cause || "—")}</dd>
        <dt>รายการซ่อม / Repair items</dt><dd>${(r.repairItems || []).filter(Boolean).map((x, i) => `${i + 1}. ${esc(x)}`).join("<br>") || "—"}</dd>
        <dt>อะไหล่ที่ใช้ / Parts used</dt><dd>${esc(r.partsUsed || "—")}</dd>
        <dt>หมายเหตุ / Note</dt><dd>${esc(r.note || "—")}</dd>
      </dl>
      ${r.photoIds?.length ? `<div class="pics">${r.photoIds.map((id) => `<a href="${viewUrl(id)}" target="_blank" rel="noopener"><img src="${thumb(id)}" alt="รูปการซ่อม / Repair photo"></a>`).join("")}</div>` : ""}
      <div class="signs">
        <div>${r.signature && /^data:image\/png;base64,/.test(r.signature) ? `<img src="${r.signature}" alt="">` : ""}ผู้ซ่อม / Repaired by: ${esc(r.repairer)}</div>
        <div>ผู้ตรวจรับ / Checked by: ${esc(r.checkedBy || "")}</div>
      </div>
      <div class="tools"><button type="button" class="rp-btn rp-btn-primary" id="m-sheet-print">🖨 พิมพ์ใบนี้ / Print this</button><button type="button" class="rp-btn" id="m-sheet-close">ปิด / Close</button></div>`;
    el.hidden = false;
    el.scrollIntoView({ behavior: "smooth" });
    $("m-sheet-print").addEventListener("click", () => { document.body.classList.add("mr-one"); window.print(); setTimeout(() => document.body.classList.remove("mr-one"), 500); });
    $("m-sheet-close").addEventListener("click", () => { el.hidden = true; });
  }

  async function load() {
    $("m-status-msg").textContent = "กำลังโหลด… / Loading…";
    try {
      const url = new URL(API);
      Object.entries({ action: "repairRecords", place: "shop", from: $("m-from").value, to: $("m-to").value, open: "1", signatures: "1" }).forEach(([k, v]) => url.searchParams.set(k, v));
      const ans = await (await fetch(url, { cache: "no-store" })).json();
      if (!ans || ans.ok === false || !Array.isArray(ans.records)) throw new Error(ans?.error || "");
      records = ans.records.filter((r) => r.place === "shop").sort((a, b) => `${b.productionDate} ${b.startTime}`.localeCompare(`${a.productionDate} ${a.startTime}`));
      $("m-status-msg").textContent = `อัปเดต / Updated ${new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })} · งานที่ยังไม่เสร็จแสดงด้วยแม้รับซ่อมก่อนช่วงนี้ / Unfinished repairs show even if received earlier`;
    } catch (e) {
      $("m-status-msg").textContent = /Unknown action|repairRecords/i.test(e.message || "") ? "ต้องอัปเดต Apps Script ก่อน / Apps Script needs updating" : "โหลดไม่สำเร็จ / Could not load";
    }
    render();
  }

  const t = today();
  $("m-from").value = `${t.slice(0, 8)}01`;
  $("m-to").value = t;
  for (const id of ["m-from", "m-to"]) $(id).addEventListener("change", load);
  $("m-status").addEventListener("change", render);
  $("m-q").addEventListener("input", render);
  $("m-reload").addEventListener("click", load);
  $("m-print-list").addEventListener("click", () => window.print());
  $("m-rows").addEventListener("click", (e) => { const b = e.target.closest("[data-sheet]"); if (!b) return; const r = records.find((x) => x.id === b.dataset.sheet); if (r) sheet(r); });
  load();
})();
