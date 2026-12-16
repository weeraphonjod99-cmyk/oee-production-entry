// Daily all-machine cards (Dashboard, "รายวัน / Daily"): a download row on each machine card that opens
// that machine's shift report for the chosen date (machine-time-sheet.html?report=1 rebuilds it from the
// stored records and opens Print / Save as PDF).
(() => {
  "use strict";
  const SECTION = ".mr-all-machine-daily-report";
  const CARD = ".mr-all-machine-machine-card";
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
  const dateOf = (section) => { const v = section.querySelector('input[type="date"]')?.value || ""; return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : today(); };
  const shiftOf = (section) => section.querySelector(".mr-all-machine-shift-select")?.value || "all";
  const dmy = (d) => d.split("-").reverse().join("/");

  function open(machine, date, shift) {
    const u = new URL("./machine-time-sheet.html", location.href);
    u.searchParams.set("name", machine); u.searchParams.set("date", date); u.searchParams.set("shift", shift); u.searchParams.set("report", "1");
    window.open(u.href, "_blank", "noopener");
  }

  function enhance() {
    const section = document.querySelector(SECTION);
    if (!section) return;
    const date = dateOf(section), shift = shiftOf(section);
    section.querySelectorAll(CARD).forEach((card) => {
      const name = card.querySelector(".mr-all-machine-card-name")?.textContent.trim();
      const records = Number((card.querySelector(".mr-all-machine-card-heading small")?.textContent || "").replace(/[^\d]/g, "")) || 0;
      const sig = `${name}|${date}|${shift}|${records > 0}`;
      let row = card.querySelector(".dcr-row");
      if (row && row.dataset.sig === sig) return;
      if (!name || !records) { row?.remove(); return; }
      if (!row) { row = document.createElement("div"); row.className = "dcr-row"; const sum = card.querySelector(".mr-all-machine-summary"); if (sum) sum.after(row); else card.append(row); }
      row.dataset.sig = sig;
      const shifts = shift === "day" || shift === "night" ? [shift] : ["day", "night"];
      row.innerHTML = `<span class="dcr-title">⤓ ใบรายงาน ${esc(dmy(date))} / Report</span><span class="dcr-btns">${shifts.map((s) => `<button type="button" class="dcr-btn" data-dcr-shift="${s}" title="ดาวน์โหลดใบรายงานกะ${s === "day" ? "กลางวัน" : "กลางคืน"} ${esc(name)} ${esc(dmy(date))} (PDF) / Download the ${s} shift report">${s === "day" ? "☀ กลางวัน / Day" : "☾ กลางคืน / Night"}</button>`).join("")}</span>`;
    });
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest(".dcr-btn"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const section = b.closest(SECTION), card = b.closest(CARD);
    const name = card?.querySelector(".mr-all-machine-card-name")?.textContent.trim();
    if (section && name) open(name, dateOf(section), b.dataset.dcrShift);
  }, true);

  let timer = 0;
  const schedule = () => { if (!timer) timer = setTimeout(() => { timer = 0; enhance(); }, 300); };
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("change", (e) => { if (e.target.closest(SECTION)) schedule(); }, true);
  schedule();
})();
