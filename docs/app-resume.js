// Coming back to the app (phone app switched, browser closed, tab reloaded) opens the page that was on screen,
// at the same place: the main menu page (or the Part List), and the section that was at the top of the screen.
// Saved on this device in localStorage; nothing is sent anywhere.
(() => {
  "use strict";
  if (window.__JRTL_APP_RESUME__) return;
  window.__JRTL_APP_RESUME__ = true;
  const KEY = "jrtl-app-resume-v1";
  const label = (b) => String(b?.textContent || "").replace(/^[^\p{L}\p{N}]+/u, "").replace(/\s+/g, " ").trim();
  const mainNav = () => [...document.querySelectorAll("nav")].find((n) => n.id !== "pd-nav" && n.querySelector("button"));
  const navButtons = () => [...(mainNav()?.querySelectorAll("button") || [])];
  const activePage = () => label(navButtons().find((b) => b.classList.contains("active")));
  const partListOpen = () => { const o = document.getElementById("jrtl-part-overlay"); return !!o && !o.hidden; };
  const scroller = () => (partListOpen() ? document.getElementById("jrtl-part-overlay") : document.scrollingElement);
  // The section at the top of the screen, so the place survives content that loads in a different order.
  function anchorNow(root) {
    const scope = root === document.scrollingElement ? document.querySelector("main") || document.body : root;
    let best = null;
    for (const el of scope.querySelectorAll("[id]")) {
      if (el.closest("nav") || !el.offsetParent) continue;
      const top = el.getBoundingClientRect().top;
      if (top <= 90 && (!best || top > best.top)) best = { id: el.id, top };
    }
    return best ? { id: best.id, offset: Math.round(90 - best.top) } : null;
  }
  let restoring = false;
  function save() {
    if (restoring) return;
    const page = activePage(); if (!page) return;
    const root = scroller();
    const state = { page, part: partListOpen(), y: Math.round(root.scrollTop), anchor: anchorNow(root), at: Date.now() };
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {}
  }
  let saveTimer = 0;
  const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(save, 400); };
  addEventListener("scroll", saveSoon, { passive: true, capture: true });
  document.addEventListener("click", (e) => { if (e.target.closest("nav button, nav a, #jrtl-part-overlay button")) setTimeout(save, 600); }, true);
  document.addEventListener("visibilitychange", () => { if (document.hidden) save(); });
  addEventListener("pagehide", save);

  // ---------- restore ----------
  let saved = null; try { saved = JSON.parse(localStorage.getItem(KEY) || "null"); } catch {}
  if (!saved || !saved.page || location.hash) return;
  restoring = true;
  const started = Date.now();
  let stop = false, pageDone = false, partDone = !saved.part, navSeen = 0, held = 0;
  // The employee scrolling or tapping ends the scroll restore; choosing a menu page themselves ends it all.
  const userMoved = () => { stop = true; };
  ["wheel", "touchstart", "keydown", "mousedown"].forEach((t) => addEventListener(t, userMoved, { once: true, passive: true, capture: true }));
  document.addEventListener("click", (e) => { if (e.isTrusted && e.target.closest("nav button")) { pageDone = partDone = true; } }, true);
  const tick = () => {
    if (Date.now() - started > 20000 || (stop && pageDone && partDone)) { restoring = false; return; }
    const buttons = navButtons();
    if (!pageDone) {
      if (!buttons.length) { navSeen = 0; return void setTimeout(tick, 250); }
      // Let the app finish its first load before changing page (some pages need data that loads at start).
      if (!navSeen) navSeen = Date.now();
      if (Date.now() - navSeen < 1500) return void setTimeout(tick, 250);
      const want = buttons.find((b) => label(b) === saved.page);
      if (want && !want.classList.contains("active")) want.click();
      pageDone = true;
    }
    if (!partDone) {
      const btn = buttons.find((b) => /Part List/i.test(label(b)));
      if (btn && !partListOpen()) btn.click();
      partDone = true;
    }
    if (stop) return void setTimeout(tick, 250);
    const root = scroller();
    const el = saved.anchor && document.getElementById(saved.anchor.id);
    const y = el && el.offsetParent ? Math.max(0, root.scrollTop + el.getBoundingClientRect().top - 90 + saved.anchor.offset) : saved.y;
    if (!(y > 0)) { restoring = false; return; }
    if (root.scrollHeight - root.clientHeight >= y - 2) {
      if (Math.abs(root.scrollTop - y) <= 2) held++; else { held = 0; root.scrollTop = y; }
      // At the place for about 2 s in a row: the page has settled, stop.
      if (held >= 5) { restoring = false; return; }
    }
    // Keep the place while the page is still loading and growing.
    setTimeout(tick, 400);
  };
  setTimeout(tick, 300);
})();
