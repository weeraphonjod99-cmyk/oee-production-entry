// Tooling List (ทะเบียนแม่พิมพ์ / Tooling List) add-ons for the compiled app's .tooling-list page:
// compact/comfortable rows, a column chooser, a photo viewer, and search-match highlighting.
// The table itself is React-owned, so nothing here changes its nodes: rows and columns are styled
// through classes and one generated <style>, and matches use the CSS Custom Highlight API.
(() => {
  const PREF = "jrtl-tooling-list-plus-v1";
  const load = () => { try { return JSON.parse(localStorage.getItem(PREF) || "{}") || {}; } catch { return {}; } };
  const prefs = Object.assign({ density: "compact", hidden: [] }, load());
  const save = () => { try { localStorage.setItem(PREF, JSON.stringify(prefs)); } catch {} };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  const colStyle = document.createElement("style");
  colStyle.id = "tlp-columns";
  document.head.append(colStyle);

  // Header key: the English source name in <small>, or the whole label for Year / Sheet.
  const headers = (table) => [...table.querySelectorAll("thead th")].map((th, i) => {
    const small = th.querySelector("small");
    const key = (small ? small.textContent : th.textContent).trim();
    const label = small ? th.textContent.replace(small.textContent, "").trim() : th.textContent.trim();
    return { i, key, label: label && label !== key ? `${label} / ${key}` : key };
  });

  function applyColumns(table) {
    const hidden = new Set(prefs.hidden);
    const idx = headers(table).filter((h) => hidden.has(h.key)).map((h) => h.i + 1);
    colStyle.textContent = idx.map((n) => `.tooling-list .tooling-scroll tr > :nth-child(${n})`).join(",") + (idx.length ? "{display:none}" : "");
  }

  function buildBar(list, table) {
    const bar = document.createElement("div");
    bar.className = "tlp-bar";
    bar.innerHTML = `
      <div class="tlp-seg" role="group" aria-label="ความสูงแถว / Row height">
        <button type="button" data-density="compact">กระชับ / Compact</button>
        <button type="button" data-density="comfortable">ปกติ / Comfortable</button>
      </div>
      <div class="tlp-cols-wrap">
        <button type="button" class="tlp-btn" data-act="cols" aria-expanded="false">☰ คอลัมน์ / Columns <span class="tlp-count"></span></button>
        <div class="tlp-cols" hidden></div>
      </div>
      <span class="tlp-hint">แตะรูปเพื่อดูภาพใหญ่ · คำค้นจะถูกไฮไลต์ในตาราง / Tap a photo to enlarge · search matches are highlighted</span>`;
    const panel = bar.querySelector(".tlp-cols");
    const colsBtn = bar.querySelector('[data-act="cols"]');
    const setDensity = () => {
      list.classList.toggle("tlp-compact", prefs.density === "compact");
      bar.querySelectorAll("[data-density]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.density === prefs.density)));
    };
    const renderCols = () => {
      const hs = headers(table), hidden = new Set(prefs.hidden);
      panel.innerHTML = `<div class="tlp-cols-head"><b>แสดงคอลัมน์ / Show columns</b><button type="button" data-act="all">แสดงทั้งหมด / Show all</button></div>` +
        hs.map((h) => `<label><input type="checkbox" value="${esc(h.key)}"${hidden.has(h.key) ? "" : " checked"}> ${esc(h.label)}</label>`).join("");
      const n = hs.filter((h) => hidden.has(h.key)).length;
      bar.querySelector(".tlp-count").textContent = n ? `(ซ่อน ${n} / ${n} hidden)` : "";
    };
    bar.addEventListener("click", (e) => {
      const d = e.target.closest("[data-density]");
      if (d) { prefs.density = d.dataset.density; save(); setDensity(); return; }
      if (e.target.closest('[data-act="cols"]')) {
        const open = panel.hidden; panel.hidden = !open; colsBtn.setAttribute("aria-expanded", String(open));
        if (open) renderCols();
        return;
      }
      if (e.target.closest('[data-act="all"]')) { prefs.hidden = []; save(); applyColumns(table); renderCols(); }
    });
    panel.addEventListener("change", (e) => {
      const cb = e.target.closest("input[type=checkbox]"); if (!cb) return;
      const hidden = new Set(prefs.hidden);
      if (cb.checked) hidden.delete(cb.value); else hidden.add(cb.value);
      prefs.hidden = [...hidden]; save(); applyColumns(table); renderCols();
    });
    document.addEventListener("click", (e) => { if (!panel.hidden && !e.target.closest(".tlp-cols-wrap")) { panel.hidden = true; colsBtn.setAttribute("aria-expanded", "false"); } });
    setDensity(); renderCols();
    return bar;
  }

  // ---------- photo viewer ----------
  let viewer = null, shots = [], at = 0, caption = "";
  function showShot() {
    const img = viewer.querySelector("img");
    img.src = shots[at]; img.alt = caption;
    viewer.querySelector(".tlp-cap").textContent = `${caption}${shots.length > 1 ? ` · ${at + 1} / ${shots.length}` : ""}`;
    viewer.querySelector(".tlp-open").href = shots[at];
    viewer.querySelectorAll(".tlp-nav").forEach((b) => { b.hidden = shots.length < 2; });
  }
  function openViewer(links, index, text) {
    if (!viewer) {
      viewer = document.createElement("div");
      viewer.className = "tlp-viewer";
      viewer.setAttribute("role", "dialog");
      viewer.setAttribute("aria-label", "รูปชิ้นงาน / Part picture");
      viewer.innerHTML = `<div class="tlp-frame"><img crossorigin="anonymous" referrerpolicy="no-referrer" alt="">
        <button type="button" class="tlp-nav tlp-prev" aria-label="รูปก่อนหน้า / Previous">‹</button><button type="button" class="tlp-nav tlp-next" aria-label="รูปถัดไป / Next">›</button>
        <div class="tlp-foot"><span class="tlp-cap"></span><a class="tlp-open" target="_blank" rel="noreferrer">เปิดรูปต้นฉบับ / Open original ↗</a><button type="button" class="tlp-close">ปิด / Close ✕</button></div></div>`;
      viewer.addEventListener("click", (e) => {
        if (e.target === viewer || e.target.closest(".tlp-close")) return closeViewer();
        if (e.target.closest(".tlp-prev")) { at = (at - 1 + shots.length) % shots.length; showShot(); }
        if (e.target.closest(".tlp-next")) { at = (at + 1) % shots.length; showShot(); }
      });
      document.body.append(viewer);
    }
    shots = links; at = index; caption = text;
    viewer.hidden = false; showShot();
    viewer.querySelector(".tlp-close").focus();
  }
  function closeViewer() { if (viewer) viewer.hidden = true; }
  document.addEventListener("keydown", (e) => {
    if (!viewer || viewer.hidden) return;
    if (e.key === "Escape") closeViewer();
    if (e.key === "ArrowLeft" && shots.length > 1) { at = (at - 1 + shots.length) % shots.length; showShot(); }
    if (e.key === "ArrowRight" && shots.length > 1) { at = (at + 1) % shots.length; showShot(); }
  });
  document.addEventListener("click", (e) => {
    const a = e.target.closest(".tooling-list .tooling-images a");
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    const links = [...a.closest(".tooling-images").querySelectorAll("a")];
    openViewer(links.map((x) => x.querySelector("img")?.src || x.href), links.indexOf(a), (a.querySelector("img")?.alt || "").replace(/\s*\(\d+\)$/, ""));
  }, true);

  // ---------- search highlight (no DOM changes) ----------
  const canHighlight = typeof CSS !== "undefined" && CSS.highlights && typeof Highlight === "function";
  function highlight(list) {
    if (!canHighlight) return;
    const q = (list.querySelector('.tooling-filters input[type="search"]')?.value || "").trim().toLowerCase();
    if (q.length < 2) { CSS.highlights.delete("tlp-match"); return; }
    const ranges = [];
    const walker = document.createTreeWalker(list.querySelector(".tooling-scroll tbody") || list, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode()) && ranges.length < 2000) {
      const text = node.nodeValue.toLowerCase();
      let i = text.indexOf(q);
      while (i >= 0) { const r = new Range(); r.setStart(node, i); r.setEnd(node, i + q.length); ranges.push(r); i = text.indexOf(q, i + q.length); }
    }
    CSS.highlights.set("tlp-match", new Highlight(...ranges));
  }

  // ---------- mount ----------
  function refresh() {
    document.querySelectorAll(".tooling-list").forEach((list) => {
      const scroll = list.querySelector(".tooling-scroll"), table = scroll?.querySelector("table");
      if (!scroll || !table) return;
      if (!list.querySelector(":scope .tlp-bar")) scroll.before(buildBar(list, table));
      applyColumns(table);
      highlight(list);
    });
  }
  let queued = false;
  const schedule = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; refresh(); }); };
  const start = () => {
    new MutationObserver(schedule).observe(document.getElementById("root") || document.body, { childList: true, subtree: true, characterData: true });
    document.addEventListener("input", (e) => { if (e.target.closest?.(".tooling-filters")) setTimeout(schedule, 50); });
    refresh();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
