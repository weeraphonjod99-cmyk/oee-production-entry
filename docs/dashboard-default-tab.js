(() => {
  "use strict";

  // Open the Dashboard whenever the app opens or reloads, and again after signing in.
  // The compiled app starts on the employee entry page; this clicks the Dashboard
  // menu item once each time the side menu is first drawn. Users without access to
  // the Dashboard have no such item and stay where the app puts them.
  const handled = new WeakSet();
  const isDashboardItem = button => /ภาพรวม\s*\/\s*Dashboard/i.test(button.textContent || "");
  const openDashboard = () => {
    const nav = document.querySelector(".side-nav nav");
    if (!nav || handled.has(nav)) return;
    const button = [...nav.querySelectorAll("button")].find(isDashboardItem);
    if (!button) return;
    handled.add(nav);
    if (!button.classList.contains("active")) button.click();
  };
  openDashboard();
  new MutationObserver(openDashboard).observe(document.documentElement, { childList: true, subtree: true });
})();
