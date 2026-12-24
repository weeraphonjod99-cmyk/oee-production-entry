// One-sheet Excel file (.xlsx) without a library. rows: arrays of text or numbers; the first `head` rows stay on
// screen while scrolling and the last of them is the column header.
//   JRTL_XLSX({ name, widths, head, rows }) → Blob
(() => {
  "use strict";
  const esc = (v) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = ~0; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  function zip(files) {
    const enc = new TextEncoder(), out = [], dir = []; let at = 0;
    const head = (sig, extra, name, body) => { const h = new DataView(new ArrayBuffer(extra)); h.setUint32(0, sig, true); return { h, name, body }; };
    for (const [n, text] of files) {
      const name = enc.encode(n), body = enc.encode(text), sum = crc(body);
      const a = head(0x04034b50, 30).h; a.setUint16(4, 20, true); a.setUint16(6, 0x800, true); a.setUint16(12, 33, true); a.setUint32(14, sum, true); a.setUint32(18, body.length, true); a.setUint32(22, body.length, true); a.setUint16(26, name.length, true);
      const c = head(0x02014b50, 46).h; c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(14, 33, true); c.setUint32(16, sum, true); c.setUint32(20, body.length, true); c.setUint32(24, body.length, true); c.setUint16(28, name.length, true); c.setUint32(42, at, true);
      out.push(a.buffer, name, body); dir.push(c.buffer, name); at += 30 + name.length + body.length;
    }
    const size = dir.reduce((s, x) => s + x.byteLength, 0), e = head(0x06054b50, 22).h;
    e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
    return new Blob([...out, ...dir, e.buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  }
  window.JRTL_XLSX = ({ name, widths, head, rows }) => {
    const T = (v, s = 0) => `<c t="inlineStr" s="${s}"><is><t xml:space="preserve">${esc(v)}</t></is></c>`, N = (v) => `<c s="2"><v>${v}</v></c>`;
    const line = (r, i) => `<row r="${i + 1}">${r.map((v) => typeof v === "number" && Number.isFinite(v) ? N(v) : T(v, i === head - 1 ? 1 : i < head ? 3 : 0)).join("")}</row>`;
    const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="${head}" topLeftCell="A${head + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${rows.map(line).join("")}</sheetData></worksheet>`;
    const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = "http://schemas.openxmlformats.org", R = `${M}/officeDocument/2006/relationships`, P = `${M}/package/2006`, CT = "application/vnd.openxmlformats-officedocument.spreadsheetml";
    return zip([
      ["[Content_Types].xml", `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${CT}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${CT}.styles+xml"/></Types>`],
      ["_rels/.rels", `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ["xl/workbook.xml", `${X}<workbook xmlns="${M}/spreadsheetml/2006/main" xmlns:r="${R}"><sheets><sheet name="${esc(name)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
      ["xl/_rels/workbook.xml.rels", `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`],
      ["xl/styles.xml", `${X}<styleSheet xmlns="${M}/spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="Tahoma"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font><font><b/><sz val="14"/><name val="Tahoma"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F2A44"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
      ["xl/worksheets/sheet1.xml", sheet],
    ]);
  }
})();
