// Turns a report page (a full HTML document) into an A4 PDF file and downloads it.
// Used by the time sheet (machine-time-sheet.html) and the sorting report (sorting-entry.html).
// The page is drawn in a hidden frame at A4 width, captured with html2canvas and cut into pages
// with jsPDF; pages break between table rows and sections, not through them.
// Libraries are in docs/vendor and load only when a PDF is made.
(() => {
  "use strict";
  const LIBS = ["./vendor/html2canvas-1.4.1.min.js?v=1", "./vendor/jspdf-2.5.2.umd.min.js?v=1"];
  const A4_W = 210, A4_H = 297, MARGIN = 10;
  const WIDTH_PX = 760;   // drawn width (A4 minus margins at about 96 dpi)
  let ready = null;
  const loadScript = (src) => new Promise((ok, bad) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => bad(new Error("โหลดตัวสร้าง PDF ไม่ได้ / Could not load the PDF maker")); document.head.appendChild(s); });
  const loadLibs = () => ready || (ready = LIBS.reduce((p, src) => p.then(() => loadScript(src)), Promise.resolve()).catch((e) => { ready = null; throw e; }));

  async function render(docHtml) {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true"); frame.tabIndex = -1;
    frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${WIDTH_PX}px;height:1200px;border:0;visibility:hidden`;
    document.body.appendChild(frame);
    const d = frame.contentDocument;
    d.open(); d.write(docHtml); d.close();
    // Screen-only parts (toolbar) out; print-only padding off.
    const st = d.createElement("style");
    st.textContent = ".bar{display:none!important}.wrap{padding:0!important}html,body{background:#fff!important;width:" + WIDTH_PX + "px}";
    d.head.appendChild(st);
    await new Promise((ok) => (d.readyState === "complete" ? ok() : frame.addEventListener("load", ok, { once: true })));
    await Promise.all([...d.images].map((img) => img.complete ? null : new Promise((ok) => { img.onload = img.onerror = ok; })));
    try { await d.fonts?.ready; } catch {}
    frame.style.height = d.documentElement.scrollHeight + "px";
    return frame;
  }

  // Places where a page may end: the bottom of every row, heading, card and section.
  function breakPoints(d) {
    const top = d.body.getBoundingClientRect().top, out = new Set();
    d.body.querySelectorAll("tr, h1, h2, p, .hd, .meta, .kp, .sign, .two, .pics, figure, table, section, .block, li").forEach((el) => {
      const r = el.getBoundingClientRect(); if (r.height > 0) out.add(Math.round(r.bottom - top));
    });
    // Never cut through a block marked .pdf-keep (e.g. a WI step with its picture).
    const keep = [...d.body.querySelectorAll(".pdf-keep")].map((el) => { const r = el.getBoundingClientRect(); return [Math.round(r.top - top), Math.round(r.bottom - top)]; });
    return [...out].filter((v) => !keep.some(([a, b]) => v > a + 1 && v < b - 1)).sort((a, b) => a - b);
  }

  async function download(docHtml, fileName) {
    await loadLibs();
    const frame = await render(docHtml);
    try {
      const d = frame.contentDocument, body = d.body;
      const scale = Math.min(2, Math.max(1.5, window.devicePixelRatio || 1));
      const canvas = await window.html2canvas(body, { scale, backgroundColor: "#ffffff", useCORS: true, windowWidth: WIDTH_PX, width: WIDTH_PX, height: body.scrollHeight, logging: false });
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
      const contentW = A4_W - MARGIN * 2, pxPerMm = WIDTH_PX / contentW, pageH = Math.floor((A4_H - MARGIN * 2) * pxPerMm);
      const total = body.scrollHeight, points = breakPoints(d);
      let y = 0, first = true;
      while (y < total - 2) {
        let end = Math.min(total, y + pageH);
        if (end < total) { const p = points.filter((v) => v > y + pageH * 0.4 && v <= end).pop(); if (p) end = p; }
        const h = end - y, slice = document.createElement("canvas");
        slice.width = Math.round(WIDTH_PX * scale); slice.height = Math.round(h * scale);
        const ctx = slice.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, slice.width, slice.height);
        ctx.drawImage(canvas, 0, Math.round(y * scale), slice.width, slice.height, 0, 0, slice.width, slice.height);
        if (!first) pdf.addPage();
        pdf.addImage(slice.toDataURL("image/jpeg", 0.92), "JPEG", MARGIN, MARGIN, contentW, h / pxPerMm);
        first = false; y = end;
      }
      const name = String(fileName || "report").replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, "_") + ".pdf";
      pdf.save(name);
      return name;
    } finally { frame.remove(); }
  }

  window.JRTL_PDF = { download };
})();
