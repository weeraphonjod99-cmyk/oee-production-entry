// The paper side of the part tags (part-tags.html): one description of each form, used for the screen, the print
// and the Excel file, so the three always look the same. Two forms, copied from the factory's own files:
//   "tracking"  JR QUALITY TRACKING LIST (auto parts and welding)
//   "flow"      Initial Flow Management Form (metal boxes, with a picture)
// In a row, "↑" means the cell is joined with the one above and "{q}" stands for the quantity of this tag.
(() => {
  "use strict";
  const PAGE = { w: 196, h: 283 }, GAP = 5, FORM_NO = "JRTLQRPF-030-01";
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const dmy = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "") ? d.split("-").reverse().join("/") : d || "";
  const LINK = (id) => `https://weeraphonjod99-cmyk.github.io/oee-production-entry/t/?${id}`;
  const HEAD = { sub: "", name: "Assembly Part Name.", part: "Assembly Part Number.", order: "Production Order No.", batch: "Assembly Part Batch Number Of Materials", date: "Production Date", machine: "M/C number", qty: "Quantity", operator: "Operator", inspector: "Inspectors" };
  const WIDTH = { process: 25, sub: 11, name: 25, part: 22, order: 25, batch: 28, date: 21, machine: 12, qty: 14, shift: 10, operator: 21, inspector: 17 };
  const list = (v) => String(v || "").split(",").filter(Boolean);

  // tag + { id, qty } → { cols (mm), rows (mm), cells [{ r, c, rs, cs, t, k (style), f (editable field), pic }] }
  function grid(tag, one, height) {
    const cells = [], add = (r, c, rs, cs, t, k = "", f = "", pic = "", pre = "") => cells.push({ r, c, rs, cs, t: String(t ?? ""), k, f, pic, pre });
    const q = one.qty === undefined || one.qty === null ? "" : String(one.qty);
    const fill = (v) => String(v ?? "").replace(/\{q\}/g, q);
    const rowsIn = tag.rows || [];
    if (tag.form === "flow") {
      const cols = [24, 27, 21, 36, 32, 28, 28], rows = [8, 5.5, 5.5, 5.5, 5.5];
      add(0, 0, 1, 6, "แบบฟอร์มการจัดการการไหลเวียนเบื้องต้น (Initial Flow Management Form)", "title");
      add(0, 6, 3, 1, FORM_NO, "qr", "", "qr");
      add(1, 0, 2, 1, "ชื่อสินค้า Product Name", "lab"); add(1, 1, 2, 2, tag.productName, "big", "productName");
      add(3, 0, 2, 1, "รหัสสินค้า Part Number", "lab"); add(3, 1, 2, 2, tag.partNo, "big", "partNo");
      add(1, 3, 4, 1, "", "pic", "", "photo");
      add(1, 4, 2, 2, tag.materialBatch, "top", "materialBatch", "", "Batch Number Of Materials (China) : ");
      add(3, 4, 1, 2, "New model", "lab"); add(3, 6, 1, 1, tag.model === "new" ? "✓" : "", "mid", "@model:new");
      add(4, 4, 1, 2, "Mass Production", "lab"); add(4, 6, 1, 1, tag.model === "mass" ? "✓" : "", "mid", "@model:mass");
      const each = Math.max(5, (height - rows.reduce((a, b) => a + b, 0)) / Math.max(1, rowsIn.length * 2));
      rowsIn.forEach((row, i) => {
        const r = rows.length; rows.push(each, each);
        const extra = [row.machine && `M/C ${row.machine}`, row.shift].filter(Boolean).join(" · ");
        add(r, 0, 1, 3, `${row.sub ? `${row.sub}\n` : ""}หมายเหตุ (Remarks) ${row.process}${extra ? `  (${extra})` : ""}`, "top small");
        add(r + 1, 0, 1, 3, row.order, "top small", `rows.${i}.order`, "", "Production Order No : ");
        ["จำนวน /Quantity", "วันที่ผลิต/ Production Date", "ผู้ปฏิบัติงาน/Operator", "ผู้ตรวจสอบ /Inspector"].forEach((t, n) => add(r, 3 + n, 1, 1, t, "lab"));
        ["qty", "date", "operator", "inspector"].forEach((k, n) => add(r + 1, 3 + n, 1, 1, k === "date" ? dmy(row.date) : fill(row[k]), "mid", `rows.${i}.${k}`));
      });
      return { cols, rows, cells };
    }
    const keys = ["process", ...(rowsIn.some((r) => r.sub) ? ["sub"] : []), "name", "part", ...list(tag.columns), "date", "machine", "qty", "shift", "operator", "inspector"];
    const sum = keys.reduce((s, k) => s + WIDTH[k], 0), cols = keys.map((k) => WIDTH[k] / sum * PAGE.w), n = keys.length;
    const labCols = keys[1] === "sub" ? 2 : 1, rows = [7, 5.8, 5.8];
    // The QR stands in the last two columns, beside the title, name and part number.
    add(0, 0, 1, n - 2, "JR QUALITY TRACKING LIST", "title"); add(0, n - 2, 3, 2, FORM_NO, "qr", "", "qr");
    add(1, 0, 1, labCols, "Product Name", "lab"); add(1, labCols, 1, n - 2 - labCols, tag.productName, "big", "productName");
    add(2, 0, 1, labCols, "Part No.", "lab"); add(2, labCols, 1, n - 2 - labCols, tag.partNo + (tag.label ? `   (${tag.label})` : ""), "big");
    list(tag.topRows).forEach((k) => {
      const r = rows.length; rows.push(5.2);
      add(r, 0, 1, labCols, k === "order" ? "Production Order No." : "Batch Number Of Materials", "lab");
      add(r, labCols, 1, n - labCols, k === "order" ? tag.orderNo : tag.materialBatch, "mid", k === "order" ? "orderNo" : "materialBatch");
    });
    const h = rows.length; rows.push(8);
    add(h, 0, 1, labCols, "Production process", "head");
    keys.forEach((k, c) => { if (c >= labCols) add(h, c, 1, 1, k === "shift" ? tag.shiftLabel || "Shift D/N" : HEAD[k], "head"); });
    const total = rowsIn.length + (tag.blankRows || 0), each = Math.max(4.4, (height - rows.reduce((a, b) => a + b, 0) - 5) / Math.max(1, total));
    const first = rows.length;
    for (let i = 0; i < total; i++) rows.push(each);
    const year = (tag.productionDate || new Date(Date.now() + 7 * 36e5).toISOString()).slice(0, 4);
    // Sub-step of a line, through joined cells; without one, the process name takes both columns.
    const subOf = (i) => { while (i > 0 && rowsIn[i]?.sub === "↑") i--; return rowsIn[i]?.sub === "↑" ? "" : rowsIn[i]?.sub || ""; };
    keys.forEach((k, c) => {
      for (let i = 0; i < total; i++) {
        const row = rowsIn[i] || {};
        if (i && row[k] === "↑") continue;
        let rs = 1; while (i + rs < rowsIn.length && rowsIn[i + rs][k] === "↑") rs++;
        const wide = k === "process" && labCols === 2 && !Array.from({ length: rs }, (_, n) => subOf(i + n)).some(Boolean);
        if (k === "sub") { // joined with the process on its left when that one has no sub-steps
          let a = i; while (a > 0 && rowsIn[a]?.process === "↑") a--;
          let b = a + 1; while (b < rowsIn.length && rowsIn[b].process === "↑") b++;
          if (!Array.from({ length: b - a }, (_, n) => subOf(a + n)).some(Boolean)) continue;
        }
        const v = k === "date" ? dmy(row.date) || (rowsIn[i] ? `___/___/${year}` : "") : fill(row[k] === "↑" ? "" : row[k]);
        add(first + i, c, rs, wide ? 2 : 1, v, k === "process" || k === "sub" ? "lab" : "mid small", `rows.${i}.${k}`);
      }
    });
    const r = rows.length; rows.push(5);
    add(r, 0, 1, labCols, "Note", "lab bold"); add(r, labCols, 1, n - labCols, tag.note, "mid bold", "note");
    return { cols, rows, cells };
  }
  const heightOf = (tag) => PAGE.h / Math.min(4, Math.max(1, Number(tag.perPage) || 3)) - GAP;

  // ---------- QR ----------
  function qr(id) { const x = window.qrcode(0, "M"); x.addData(LINK(id), "Byte"); x.make(); return x; }
  function qrSvg(id) {
    const x = qr(id), n = x.getModuleCount(); let d = "";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (x.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
    return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges" role="img" aria-label="QR ${esc(id)}"><path d="${d}" fill="#000"/></svg>`;
  }
  function qrPng(id) {
    const x = qr(id), n = x.getModuleCount(), k = 8, cv = document.createElement("canvas"), g = cv.getContext("2d");
    cv.width = cv.height = (n + 4) * k; g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = "#000";
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (x.isDark(r, c)) g.fillRect((c + 2) * k, (r + 2) * k, k, k);
    return cv.toDataURL("image/png");
  }

  // ---------- screen and print ----------
  function html(tag, one, opt = {}) {
    const height = heightOf(tag), g = grid(tag, one, height), at = {};
    g.cells.forEach((c) => (at[c.r] ||= []).push(c));
    const ed = (f) => `contenteditable="true" spellcheck="false" data-f="${f}"`;
    const cell = (c) => {
      const span = `${c.rs > 1 ? ` rowspan="${c.rs}"` : ""}${c.cs > 1 ? ` colspan="${c.cs}"` : ""}`;
      if (c.pic === "qr") return `<td class="qr"${span}><div>${one.id ? qrSvg(one.id) : '<i class="noqr">QR</i>'}<span>${esc(one.id || "—").replace("-", "-<br>")}${one.total > 1 ? `<br>${one.no}/${one.total}` : ""}<br><small>${FORM_NO}</small></span></div></td>`;
      if (c.pic === "photo") return `<td class="pic"${span}>${opt.photo ? `<img src="${opt.photo}" alt="${esc(tag.partNo)}">` : ""}</td>`;
      const tick = c.f.startsWith("@model:"), edit = opt.edit && c.f && !tick;
      return `<td class="${c.k}"${span}${tick && opt.edit ? ` data-model="${c.f.slice(7)}" tabindex="0" role="checkbox" aria-checked="${!!c.t}" aria-label="${c.f.endsWith("new") ? "New model" : "Mass Production"}"` : ""}><div${edit && !c.pre ? ` ${ed(c.f)}` : ""}>${esc(c.pre)}${edit && c.pre ? `<span ${ed(c.f)}>${esc(c.t)}</span>` : esc(c.t).replace(/\n/g, "<br>")}</div></td>`;
    };
    return `<table class="paper ${tag.form === "flow" ? "flow" : "tracking"}" style="width:${PAGE.w}mm;height:${height}mm"><colgroup>${g.cols.map((w) => `<col style="width:${w.toFixed(2)}mm">`).join("")}</colgroup>${g.rows.map((h, r) => `<tr style="height:${h.toFixed(2)}mm">${(at[r] || []).sort((a, b) => a.c - b.c).map(cell).join("")}</tr>`).join("")}</table>`;
  }
  // Makes the letters of a very full tag smaller until the tag has its planned height.
  function fit(box) {
    box.querySelectorAll(".paper").forEach((p) => {
      const z = p.style.zoom; p.style.zoom = 1; const want = parseFloat(p.style.height) * 96 / 25.4 + 2;
      for (let k = 1; k >= .6; k -= .05) { p.style.setProperty("--k", k.toFixed(2)); if (p.offsetHeight <= want) break; }
      p.style.zoom = z;
    });
  }
  // tags: [{ tag, id, qty, no, total, photo }] → A4 pages
  function pages(tags) {
    const out = []; let page = [], left = 0;
    for (const t of tags) {
      const h = heightOf(t.tag) + GAP;
      if (!page.length || h > left + .01) { page = []; out.push(page); left = PAGE.h; }
      page.push(html(t.tag, t, { photo: t.photo })); left -= h;
    }
    return out.map((p) => `<section class="a4">${p.join("")}</section>`).join("");
  }

  // ---------- Excel (.xlsx without a library: stored zip) ----------
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = ~0; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  function zip(files) {
    const enc = new TextEncoder(), out = [], dir = []; let at = 0;
    for (const [n, data] of files) {
      const name = enc.encode(n), body = typeof data === "string" ? enc.encode(data) : data, sum = crc(body);
      const a = new DataView(new ArrayBuffer(30)); a.setUint32(0, 0x04034b50, true); a.setUint16(4, 20, true); a.setUint16(6, 0x800, true); a.setUint16(12, 33, true); a.setUint32(14, sum, true); a.setUint32(18, body.length, true); a.setUint32(22, body.length, true); a.setUint16(26, name.length, true);
      const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(14, 33, true); c.setUint32(16, sum, true); c.setUint32(20, body.length, true); c.setUint32(24, body.length, true); c.setUint16(28, name.length, true); c.setUint32(42, at, true);
      out.push(a.buffer, name, body); dir.push(c.buffer, name); at += 30 + name.length + body.length;
    }
    const size = dir.reduce((s, x) => s + x.byteLength, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
    return new Blob([...out, ...dir, e.buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }
  const bytes = (url) => Uint8Array.from(atob(url.slice(url.indexOf(",") + 1)), (c) => c.charCodeAt(0));
  const colName = (c) => { let s = ""; for (c++; c; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + (c - 1) % 26) + s; return s; };
  const ratio = (url) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i.naturalWidth / i.naturalHeight || 1); i.onerror = () => ok(1.4); i.src = url; });
  // Style numbers in styles.xml below.
  const STYLE = { title: 1, big: 2, lab: 3, "lab bold": 4, head: 3, mid: 5, "mid small": 6, "mid bold": 4, top: 7, "top small": 7, qr: 8, pic: 5 };
  async function excel(tags) {
    // One sheet per layout (tags of one set normally share it).
    const sheets = new Map();
    for (const t of tags) { const g = grid(t.tag, t, heightOf(t.tag)), key = g.cols.map((x) => x.toFixed(1)).join(); if (!sheets.has(key)) sheets.set(key, []); sheets.get(key).push({ t, g }); }
    const media = [], drawings = [], files = [], photoAt = new Map(), emu = (mm) => Math.round(mm * 36000);
    const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = "http://schemas.openxmlformats.org", R = `${M}/officeDocument/2006/relationships`, P = `${M}/package/2006`, CT = "application/vnd.openxmlformats-officedocument";
    let s = 0;
    for (const items of sheets.values()) {
      s++; const rows = [], merges = [], breaks = [], pics = [], rels = []; let r0 = 0, left = PAGE.h; const cols = items[0].g.cols, n = cols.length;
      for (const { t, g } of items) {
        const h = heightOf(t.tag) + GAP;
        if (r0 && h > left + .01) { breaks.push(r0); left = PAGE.h; } left -= h;
        const styles = g.rows.map(() => Array(n).fill(0)), values = g.rows.map(() => ({}));
        for (const c of g.cells) {
          for (let r = c.r; r < c.r + c.rs; r++) for (let k = c.c; k < c.c + c.cs; k++) styles[r][k] = STYLE[c.k] || 5;
          if (c.rs > 1 || c.cs > 1) merges.push(`${colName(c.c)}${r0 + c.r + 1}:${colName(c.c + c.cs - 1)}${r0 + c.r + c.rs}`);
          values[c.r][c.c] = c.pic === "qr" ? `${t.id}${t.total > 1 ? `  ${t.no}/${t.total}` : ""}` : c.pre + c.t;
          const x = cols.slice(0, c.c).reduce((a, b) => a + b, 0), w = cols.slice(c.c, c.c + c.cs).reduce((a, b) => a + b, 0), hh = g.rows.slice(c.r, c.r + c.rs).reduce((a, b) => a + b, 0);
          const place = (file, pw, ph, dx, dy) => { let col = 0, off = x + dx; while (col < n - 1 && off >= cols[col]) off -= cols[col++]; rels.push(file); pics.push(`<xdr:oneCellAnchor><xdr:from><xdr:col>${col}</xdr:col><xdr:colOff>${emu(off)}</xdr:colOff><xdr:row>${r0 + c.r}</xdr:row><xdr:rowOff>${emu(dy)}</xdr:rowOff></xdr:from><xdr:ext cx="${emu(pw)}" cy="${emu(ph)}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${pics.length + 2}" name="${file}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId${rels.length}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu(pw)}" cy="${emu(ph)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`); };
          if (c.pic === "qr" && t.id) { const file = `qr${media.length + 1}.png`; media.push([`xl/media/${file}`, bytes(qrPng(t.id))]); const z = Math.min(w - 1, hh - 3.4); place(file, z, z, (w - z) / 2, .4); }
          if (c.pic === "photo" && t.photo) {
            if (!photoAt.has(t.photo)) { const file = `photo${photoAt.size + 1}.jpeg`; photoAt.set(t.photo, [file, await ratio(t.photo)]); media.push([`xl/media/${file}`, bytes(t.photo)]); }
            const [file, k] = photoAt.get(t.photo), pw = Math.min(w - 2, (hh - 2) * k), ph = pw / k; place(file, pw, ph, (w - pw) / 2, (hh - ph) / 2);
          }
        }
        g.rows.forEach((mm, r) => rows.push(`<row r="${r0 + r + 1}" ht="${(mm * 2.835).toFixed(2)}" customHeight="1">${styles[r].map((st, c) => { const v = values[r][c], ref = `${colName(c)}${r0 + r + 1}`; return v === undefined || v === "" ? `<c r="${ref}" s="${st}"/>` : /^\d{1,9}$/.test(v) && STYLE.big !== st ? `<c r="${ref}" s="${st}"><v>${Number(v)}</v></c>` : `<c r="${ref}" s="${st}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`; }).join("")}</row>`));
        r0 += g.rows.length; rows.push(`<row r="${r0 + 1}" ht="${(GAP * 2.835).toFixed(2)}" customHeight="1"/>`); r0++;
      }
      files.push([`xl/worksheets/sheet${s}.xml`, `${X}<worksheet xmlns="${M}/spreadsheetml/2006/main" xmlns:r="${R}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0"/></sheetViews><cols>${cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${(w / 1.87).toFixed(2)}" customWidth="1"/>`).join("")}</cols><sheetData>${rows.join("")}</sheetData><mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells><printOptions horizontalCentered="1"/><pageMargins left="0.25" right="0.25" top="0.25" bottom="0.25" header="0" footer="0"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>${breaks.length ? `<rowBreaks count="${breaks.length}" manualBreakCount="${breaks.length}">${breaks.map((b) => `<brk id="${b}" max="16383" man="1"/>`).join("")}</rowBreaks>` : ""}${pics.length ? '<drawing r:id="rId1"/>' : ""}</worksheet>`]);
      if (pics.length) {
        drawings.push(s);
        files.push([`xl/worksheets/_rels/sheet${s}.xml.rels`, `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/drawing" Target="../drawings/drawing${s}.xml"/></Relationships>`],
          [`xl/drawings/drawing${s}.xml`, `${X}<xdr:wsDr xmlns:xdr="${M}/drawingml/2006/spreadsheetDrawing" xmlns:a="${M}/drawingml/2006/main" xmlns:r="${R}">${pics.join("")}</xdr:wsDr>`],
          [`xl/drawings/_rels/drawing${s}.xml.rels`, `${X}<Relationships xmlns="${P}/relationships">${rels.map((f, i) => `<Relationship Id="rId${i + 1}" Type="${R}/image" Target="../media/${f}"/>`).join("")}</Relationships>`]);
      }
    }
    const all = Array.from({ length: s }, (_, i) => i + 1), thin = '<left style="thin"/><right style="thin"/><top style="thin"/><bottom style="thin"/><diagonal/>';
    const xf = (font, h, v) => `<xf numFmtId="0" fontId="${font}" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${h}" vertical="${v}" wrapText="1"/></xf>`;
    const font = (z, b) => `<font>${b ? "<b/>" : ""}<sz val="${z}"/><name val="Tahoma"/></font>`;
    return zip([
      ["[Content_Types].xml", `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/xl/workbook.xml" ContentType="${CT}.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${CT}.spreadsheetml.styles+xml"/>${all.map((i) => `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="${CT}.spreadsheetml.worksheet+xml"/>`).join("")}${drawings.map((i) => `<Override PartName="/xl/drawings/drawing${i}.xml" ContentType="${CT}.drawing+xml"/>`).join("")}</Types>`],
      ["_rels/.rels", `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ["xl/workbook.xml", `${X}<workbook xmlns="${M}/spreadsheetml/2006/main" xmlns:r="${R}"><sheets>${all.map((i) => `<sheet name="Tags ${i}" sheetId="${i}" r:id="rId${i}"/>`).join("")}</sheets></workbook>`],
      ["xl/_rels/workbook.xml.rels", `${X}<Relationships xmlns="${P}/relationships">${all.map((i) => `<Relationship Id="rId${i}" Type="${R}/worksheet" Target="worksheets/sheet${i}.xml"/>`).join("")}<Relationship Id="rId${s + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
      ["xl/styles.xml", `${X}<styleSheet xmlns="${M}/spreadsheetml/2006/main"><fonts count="6">${font(9)}${font(13, 1)}${font(10, 1)}${font(7)}${font(8, 1)}${font(5)}</fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${thin}</border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="9"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${xf(1, "center", "center")}${xf(2, "center", "center")}${xf(3, "center", "center")}${xf(4, "center", "center")}${xf(0, "center", "center")}${xf(3, "center", "center")}${xf(3, "left", "top")}${xf(5, "center", "bottom")}</cellXfs></styleSheet>`],
      ...files, ...media,
    ]);
  }
  window.JRTL_TAG_PAPER = { html, pages, fit, excel, grid, LINK, dmy, esc };
})();
