// Sidebar item for the warehouse's daily output report (warehouse-report.html), after Production Report.
(() => {
  "use strict";
  const add = () => {
    const nav = document.querySelector(".side-nav nav");
    if (!nav || nav.querySelector("[data-warehouse]")) return;
    const after = [...nav.querySelectorAll("button")].find((b) => /Production Report/i.test(b.textContent));
    if (!after) return;
    const b = document.createElement("button");
    b.type = "button"; b.dataset.warehouse = "1";
    b.innerHTML = '<span class="nav-icon-badge" aria-hidden="true">📦</span> ยอดผลิตส่งคลัง / Warehouse Report';
    b.addEventListener("click", () => window.location.assign("./warehouse-report.html"));
    after.after(b);
  };
  add();
  new MutationObserver(add).observe(document.documentElement, { childList: true, subtree: true });
})();
