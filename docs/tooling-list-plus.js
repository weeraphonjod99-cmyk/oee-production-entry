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

  // ---------- summary cards (all records, not only the 50 rows on the page) ----------
  // Same six tabs and the same row rule as the page: a record is a row with its own text and a
  // Part No. or Part Name. The page's own sheet requests are read as they arrive; if none is seen,
  // the tabs are loaded here once.
  const BOOK = "1GJT6p_Yfn7Lda-kYgH7-lFofOO0GOn1ZfwWjTlGXm2c";
  const SHEETS = [{ gid: "253202641", name: "JRTL TooLing List 2024", year: "2024" }, { gid: "1138052328", name: "JRTL TooLing List2025", year: "2025" }, { gid: "704073111", name: "JRTL Tooling List2026", year: "2026" },
    { gid: "1102046676", name: "CNC Fixture", year: "" }, { gid: "2031114030", name: "Welding / Riveting jig fixture", year: "" }, { gid: "1083557117", name: "2024 Assemble", year: "2024" }];
  const parsed = new Map(); // gid -> records
  let fetching = null, summarySig = "", waitTimer = 0;
  const cellText = (n) => n.nodeType === 3 ? n.textContent || "" : n.nodeName.toLowerCase() === "br" ? "\n" : [...n.childNodes].map(cellText).join("");
  function parseSheet(html, sheet) {
    const doc = new DOMParser().parseFromString(html, "text/html"), rows = [], spans = new Map();
    const isImg = (src) => /^https:\/\/docs\.google\.com\/sheets-images-rt\//.test(src || "");
    for (const tr of doc.getElementsByTagName("tr")) {
      const th = [...tr.getElementsByTagName("th")].find((x) => (x.id || "").startsWith(sheet.gid + "R")); if (!th) continue;
      const row = Number(th.id.slice((sheet.gid + "R").length)) + 1, cells = [], imgs = {};
      for (const [c, sp] of spans) { cells[c] = sp.value; if (--sp.left <= 0) spans.delete(c); }
      let own = false, c = 0;
      for (const td of [...tr.childNodes].filter((n) => n.nodeName.toLowerCase() === "td")) {
        while (cells[c] !== undefined) c++;
        const v = cellText(td).trim(); if (v) own = true;
        const w = Number(td.getAttribute("colspan") || 1), h = Number(td.getAttribute("rowspan") || 1);
        for (let i = 0; i < w; i++) { cells[c + i] = i ? "" : v; if (h > 1) spans.set(c + i, { value: i ? "" : v, left: h - 1 }); }
        imgs[c] = [...td.getElementsByTagName("img")].some((im) => isImg(im.getAttribute("src"))); c += w;
      }
      rows.push({ row, own, cells, imgs });
    }
    const head = rows.findIndex((r) => r.cells.includes("Part No.") && r.cells.includes("Part Name")); if (head < 0) return [];
    const names = rows[head].cells.map((v) => { v = (v || "").replace(/\s+/g, " ").trim(); return v === "No." ? "SL.NO" : v || "Operation"; });
    const col = (n) => names.indexOf(n), pic = col("Part Picture");
    const embedded = new Set(); const re = /posObj\('([0-9]+)',\s*'(embed_[0-9]+)',\s*(\d+),\s*(\d+),/g; let m;
    while ((m = re.exec(html))) if (m[1] === sheet.gid && Number(m[4]) === pic) embedded.add(Number(m[3]) + 1);
    return rows.slice(head + 1).filter((r) => r.own && (r.cells[col("Part No.")] || r.cells[col("Part Name")])).map((r) => ({
      sheet: sheet.name, gid: sheet.gid, year: sheet.year,
      customer: (r.cells[col("Customer")] || "").trim(), machine: (r.cells[col("Mech. No.")] || "").trim(),
      photo: !!r.imgs[pic] || embedded.has(r.row),
    }));
  }
  const nativeFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    const url = typeof input === "string" ? input : input?.url || "";
    const res = nativeFetch(input, init);
    if (url.includes(BOOK) && url.includes("/htmlview/sheet")) {
      const gid = (/[?&]gid=(\d+)/.exec(url) || [])[1], sheet = SHEETS.find((x) => x.gid === gid);
      if (sheet) res.then((r) => r.ok && r.clone().text()).then((html) => { if (html) { parsed.set(gid, parseSheet(html, sheet)); schedule(); } }).catch(() => {});
    }
    return res;
  };
  function loadAll() {
    if (fetching) return fetching;
    fetching = Promise.all(SHEETS.filter((x) => !parsed.has(x.gid)).map((x) =>
      nativeFetch(`https://docs.google.com/spreadsheets/d/${BOOK}/htmlview/sheet?headers=true&gid=${x.gid}`, { credentials: "omit", cache: "no-store" })
        .then((r) => { if (!r.ok) throw Error("HTTP " + r.status); return r.text(); }).then((html) => parsed.set(x.gid, parseSheet(html, x)))))
      .then(schedule).catch(() => { fetching = null; });
    return fetching;
  }
  const countBy = (list, key) => { const m = new Map(); list.forEach((r) => { const k = key(r); m.set(k, (m.get(k) || 0) + 1); }); return [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), "th", { numeric: true })); };
  const filterSelect = (list, word) => [...list.querySelectorAll(".tooling-filters label")].find((l) => l.textContent.includes(word))?.querySelector("select");
  function setFilter(sel, value) {
    if (!sel) return;
    const next = sel.value === value ? "" : value; // a second tap clears the filter
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(sel, next);
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  }
  const NONE = "ไม่ระบุ / Unspecified";
  function renderSummary(list) {
    let box = list.querySelector(":scope .tlp-summary");
    const filters = list.querySelector(".tooling-filters"); if (!filters) return;
    if (!box) { box = document.createElement("section"); box.className = "tlp-summary"; box.setAttribute("aria-label", "สรุปจำนวนแม่พิมพ์ / Tooling summary"); filters.before(box); box.addEventListener("click", (e) => onSummaryClick(list, e)); }
    const done = SHEETS.every((x) => parsed.has(x.gid));
    if (!done) { if (!box.dataset.sig) box.innerHTML = `<p class="tlp-sum-wait">กำลังนับจำนวนแม่พิมพ์… / Counting tooling…</p>`; if (!waitTimer) waitTimer = setTimeout(loadAll, 4000); return; }
    const all = SHEETS.flatMap((x) => parsed.get(x.gid));
    const sel = { year: filterSelect(list, "Year")?.value || "", sheet: filterSelect(list, "Sheet")?.value || "", customer: filterSelect(list, "Customer")?.value || "", machine: filterSelect(list, "Machine")?.value || "" };
    const sig = JSON.stringify([all.length, ...SHEETS.map((x) => parsed.get(x.gid).length), sel]);
    if (sig === summarySig && box.dataset.sig) return;
    summarySig = sig; box.dataset.sig = "1";
    const photos = all.filter((r) => r.photo).length;
    const customers = countBy(all, (r) => r.customer || NONE), machines = countBy(all, (r) => r.machine || NONE);
    const years = countBy(all, (r) => r.year || NONE).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    const sheets = SHEETS.map((x) => [x, parsed.get(x.gid).length]);
    const chip = (kind, value, label, n, on) => value === NONE
      ? `<span class="tlp-chip is-none">${esc(label)} <b>${n.toLocaleString()}</b></span>`
      : `<button type="button" class="tlp-chip${on ? " is-on" : ""}" data-kind="${kind}" data-value="${esc(value)}" aria-pressed="${on}">${esc(label)} <b>${n.toLocaleString()}</b></button>`;
    const top = (rows, kind, n) => rows.slice(0, n).map(([v, c]) => chip(kind, v, v, c, sel[kind] === v)).join("") + (rows.length > n ? `<span class="tlp-more">+${rows.length - n} อื่น ๆ / more</span>` : "");
    box.innerHTML = `
      <div class="tlp-kpis">
        <div class="tlp-kpi tlp-kpi-main"><span>แม่พิมพ์ทั้งหมด / Total tooling</span><strong>${all.length.toLocaleString()}</strong><small>จาก ${SHEETS.length} แท็บ / from ${SHEETS.length} sheets</small></div>
        <div class="tlp-kpi"><span>ลูกค้า / Customers</span><strong>${customers.filter(([v]) => v !== NONE).length.toLocaleString()}</strong><small>ไม่ระบุ / unspecified ${(customers.find(([v]) => v === NONE)?.[1] || 0).toLocaleString()}</small></div>
        <div class="tlp-kpi"><span>เครื่องจักร / Machines</span><strong>${machines.filter(([v]) => v !== NONE).length.toLocaleString()}</strong><small>ไม่ระบุ / unspecified ${(machines.find(([v]) => v === NONE)?.[1] || 0).toLocaleString()}</small></div>
        <div class="tlp-kpi"><span>มีรูปชิ้นงาน / With photo</span><strong>${photos.toLocaleString()}</strong><small>ไม่มีรูป / no photo ${(all.length - photos).toLocaleString()} · ${all.length ? Math.round(photos / all.length * 100) : 0}%</small></div>
      </div>
      <div class="tlp-groups">
        <div class="tlp-group"><h4>แยกหมวด / By sheet</h4><div class="tlp-chips">${sheets.map(([x, n]) => chip("sheet", x.gid, x.name, n, sel.sheet === x.gid)).join("")}</div></div>
        <div class="tlp-group"><h4>แยกปี / By year</h4><div class="tlp-chips">${years.map(([v, n]) => chip("year", v, v, n, sel.year === v)).join("")}</div></div>
        <div class="tlp-group"><h4>ลูกค้า (มากสุด) / Top customers</h4><div class="tlp-chips">${top(customers, "customer", 10)}</div></div>
        <div class="tlp-group"><h4>เครื่องจักร (มากสุด) / Top machines</h4><div class="tlp-chips">${top(machines, "machine", 12)}</div></div>
      </div>
      <p class="tlp-sum-note">แตะชิ้นเพื่อกรองตาราง แตะซ้ำเพื่อยกเลิก / Tap a chip to filter the table, tap again to clear</p>`;
  }
  function onSummaryClick(list, e) {
    const b = e.target.closest(".tlp-chip[data-kind]"); if (!b) return;
    const word = { year: "Year", sheet: "Sheet", customer: "Customer", machine: "Machine" }[b.dataset.kind];
    setFilter(filterSelect(list, word), b.dataset.value);
    summarySig = ""; schedule();
  }

  // ---------- mount ----------
  function refresh() {
    document.querySelectorAll(".tooling-list").forEach((list) => {
      const scroll = list.querySelector(".tooling-scroll"), table = scroll?.querySelector("table");
      if (!scroll || !table) return;
      if (!list.querySelector(":scope .tlp-bar")) scroll.before(buildBar(list, table));
      applyColumns(table);
      highlight(list);
      renderSummary(list);
    });
  }
  let queued = false;
  const schedule = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; refresh(); }); };
  const start = () => {
    new MutationObserver(schedule).observe(document.getElementById("root") || document.body, { childList: true, subtree: true, characterData: true });
    document.addEventListener("input", (e) => { if (e.target.closest?.(".tooling-filters")) setTimeout(schedule, 50); });
    document.addEventListener("change", (e) => { if (e.target.closest?.(".tooling-filters")) { summarySig = ""; setTimeout(schedule, 50); } });
    refresh();
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
