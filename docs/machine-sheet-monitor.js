// Time sheet add-on: shows this machine's row of the 2-hour monitor (output against target per slot,
// % and target per hour, reporters) under the shift summary, the same row the dashboard shows.
(() => {
  const $ = (id) => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  let frame = null, lastSrc = "", timer = 0;

  function build() {
    const summary = document.querySelector(".summary-panel");
    if (!summary || $("sheet-mon")) return;
    const box = document.createElement("section");
    box.className = "panel sheet-mon"; box.id = "sheet-mon";
    box.innerHTML = `<div class="panel-head"><h2>ยอดเทียบเป้า ราย 2 ชม. / Output vs target per 2 h</h2><span class="hint">ข้อมูลเดียวกับหน้า Dashboard · กดที่แถวเพื่อเปิดมอนิเตอร์ / Same as the dashboard · tap the row to open the monitor</span></div>
      <iframe id="sheet-mon-frame" title="ยอดเทียบเป้า ราย 2 ชม. / Output vs target per 2 h" loading="lazy"></iframe>`;
    summary.after(box);
    frame = $("sheet-mon-frame");
  }

  function sync() {
    build(); if (!frame) return;
    const name = ($("machine")?.value || params.get("name") || "").trim(), id = (params.get("id") || "").trim();
    const date = $("date")?.value, shift = $("shift")?.value;
    if ((!name && !id) || !date || !shift) return;
    const u = new URL("./machine-2h-monitor.html", location.href);
    u.searchParams.set("v", "mat-20261229");
    u.searchParams.set("view", "row"); u.searchParams.set("embed", "1");
    if (id) u.searchParams.set("id", id); if (name) u.searchParams.set("name", name);
    u.searchParams.set("date", date); u.searchParams.set("shift", shift);
    if (u.href !== lastSrc) { lastSrc = u.href; frame.src = u.href; }
  }
  const refresh = () => { clearTimeout(timer); timer = setTimeout(() => { try { frame?.contentWindow?.postMessage({ type: "jrtl-2h-refresh" }, location.origin); } catch {} }, 1500); };

  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || e.data?.type !== "jrtl-2h-monitor" || !frame || e.source !== frame.contentWindow) return;
    frame.style.height = `${Math.max(60, Number(e.data.height) || 0)}px`;
  });

  function init() {
    sync();
    for (const id of ["date", "shift"]) $(id)?.addEventListener("change", () => setTimeout(sync, 50));
    const m = $("machine"); if (m) new MutationObserver(sync).observe(m, { attributes: true });
    setTimeout(sync, 1500); setTimeout(sync, 5000);
    // A slot sent or edited (green status): reload the row.
    const st = $("status");
    if (st) new MutationObserver(() => { if (st.classList.contains("success")) refresh(); sync(); }).observe(st, { attributes: true, childList: true });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true }); else init();
})();
