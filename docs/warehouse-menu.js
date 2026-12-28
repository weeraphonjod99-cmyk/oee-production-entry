// Sidebar items for the warehouse's daily output report (warehouse-report.html), after Production Report, the
// Kingdee production orders and stock (production-orders.html), and the
// part tags (part-tags.html) and the work of the warehouse (warehouse-work.html), after it, or after Employee Entry for users whose menu has no reports.
(() => {
  "use strict";
  const make = (key, icon, label, href) => {
    const b = document.createElement("button");
    b.type = "button"; b.dataset[key] = "1";
    b.innerHTML = `<span class="nav-icon-badge" aria-hidden="true">${icon}</span> ${label}`;
    b.addEventListener("click", () => window.location.assign(href));
    return b;
  };
  const add = () => {
    const nav = document.querySelector(".side-nav nav");
    if (!nav) return;
    const find = (re) => [...nav.querySelectorAll("button")].find((b) => re.test(b.textContent));
    const report = find(/Production Report/i);
    let ware = nav.querySelector("[data-warehouse]"), tags = nav.querySelector("[data-part-tags]");
    if (!ware && report) report.after(ware = make("warehouse", "📦", "ยอดผลิตส่งคลัง / Warehouse Report", "./warehouse-report.html"));
    if (ware && !nav.querySelector("[data-orders]")) ware.after(make("orders", "📋", "ติดตามออเดอร์ / Production Orders", "./production-orders.html"));
    if (!tags) (nav.querySelector("[data-orders]") || ware || find(/Employee Entry/i))?.after(make("partTags", "🏷️", "ใบแท็กงาน / Part Tags", "./part-tags.html"));
    if (!nav.querySelector("[data-warehouse-work]")) nav.querySelector("[data-part-tags]")?.after(make("warehouseWork", "🚚", "งานคลังสินค้า / Warehouse Work", "./warehouse-work.html"));
  };
  add();
  new MutationObserver(add).observe(document.documentElement, { childList: true, subtree: true });
})();
