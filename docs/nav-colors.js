// Gives every sidebar menu its own colour (icon tile, hover tint and active fill).
// Colours follow the menu's name, not its position, so a menu keeps its colour when
// the menu list changes for a user's role.
(function () {
  "use strict";
  const COLORS = [
    [/งานคลังสินค้า|warehouse work/i, "#0e7490"],
    [/คลัง|warehouse/i, "#0f766e"],
    [/ออเดอร์|production orders/i, "#7c3aed"],
    [/ใบแท็ก|part tags/i, "#be185d"],
    [/กรอกยอด|employee entry/i, "#1d5fd1"],
    [/ภาพรวม|dashboard/i, "#7c3aed"],
    [/ข้อมูลพนักงาน|employees/i, "#0d9488"],
    [/กำลังผลิต|capacity/i, "#16a34a"],
    [/รายงานการผลิต|production report/i, "#ea580c"],
    [/ค้นหาการผลิต|production search/i, "#0891b2"],
    [/รายการชิ้นงาน|part list/i, "#b7791f"],
    [/งานเสีย|defect/i, "#dc2626"],
    [/ประวัติ|history/i, "#64748b"],
    [/machine|เครื่องจักร/i, "#4338ca"],
    [/tooling|แม่พิมพ์/i, "#c026d3"],
    [/spare|อะไหล่/i, "#65a30d"],
    [/ร้องเรียน|complaint/i, "#e11d48"],
    [/ผู้ใช้|users/i, "#0284c7"],
    [/เยี่ยมชม|visitor/i, "#d97706"],
  ];
  const EXTRA = ["#0f766e", "#9333ea", "#be123c", "#0369a1", "#a16207", "#15803d"];
  const pick = (text) => {
    for (const [re, c] of COLORS) if (re.test(text)) return c;
    let h = 0;
    for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return EXTRA[h % EXTRA.length];
  };
  function paint() {
    document.querySelectorAll(".side-nav nav > button").forEach((b) => {
      const text = (b.textContent || "").trim();
      if (!text || b.dataset.ncText === text) return;
      b.dataset.ncText = text;
      b.classList.add("nc");
      b.style.setProperty("--nc", pick(text));
    });
  }
  let queued = false;
  const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; paint(); }); } };
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  schedule();
})();
