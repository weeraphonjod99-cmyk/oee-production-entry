import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// A small spreadsheet: cells hold a value, a formula or a note.
function makeSheet(rows) {
  let cells = rows.map((r) => r.map((v) => (typeof v === "string" && v.startsWith("=") ? { v: "", f: v } : { v, f: "" })));
  let maxRows = Math.max(cells.length, 10);
  const width = () => Math.max(0, ...cells.map((r) => r.length));
  const cell = (r, c) => { while (cells.length < r) cells.push([]); const row = cells[r - 1]; while (row.length < c) row.push({ v: "", f: "" }); return row[c - 1]; };
  const range = (r, c, nr = 1, nc = 1) => {
    const each = (fn) => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => fn(cell(r + i, c + j))));
    return {
      getValues: () => each((x) => x.v), getDisplayValues: () => each((x) => String(x.v ?? "")),
      getFormulas: () => each((x) => x.f), getNotes: () => each((x) => x.note || ""),
      setValues(v) { v.forEach((row, i) => row.forEach((val, j) => { const x = cell(r + i, c + j); if (typeof val === "string" && val.startsWith("=")) { x.f = val; x.v = ""; } else { x.v = val; x.f = ""; } })); return this; },
      setNote(t) { cell(r, c).note = t; return this; }, clearNote() { cell(r, c).note = ""; return this; },
      clearContent() { each((x) => { x.v = ""; x.f = ""; }); return this; }, setNumberFormat() { return this; },
      copyTo(t) { t._paste(each((x) => ({ ...x }))); },
      _paste(src) { src.forEach((row, i) => row.forEach((x, j) => { cell(r + i, c + j); cells[r - 1 + i][c - 1 + j] = { ...x }; })); },
    };
  };
  return {
    cells: () => cells,
    getLastRow: () => { for (let i = cells.length; i > 0; i--) if (cells[i - 1].some((x) => x.v !== "" || x.f)) return i; return 0; },
    getLastColumn: width, getMaxRows: () => maxRows,
    insertRowsAfter: (_, n) => { maxRows += n; },
    getRange: range,
    deleteRow: (r) => { cells.splice(r - 1, 1); },
    getDataRange: () => ({ getDisplayValues: () => cells.map((row) => Array.from({ length: width() }, (_, j) => String(row[j]?.v ?? ""))) }),
  };
}

const HEAD = ["วันที่เริ่มกะ / Work date", "กะ / Shift", "รหัสพนักงาน / Employee ID", "ชื่อ / Name", "เริ่ม / Start (HH:mm)", "จบ / End (HH:mm)", "โต๊ะ / Table",
  "Production Date", "Part No.", "OK ( ชิ้น)", "NG (ชิ้น)", "รหัสปัญหา NG (A-T)", "หยุด: รหัส / นาที", "พัก (นาที)", "ทดสอบ ( ชิ้น)", "หมายเหตุ / สาเหตุอื่น ๆ (P)",
  "%OK", "K ครีบ (ชิ้น)", "M รอย (ชิ้น)"];
function backend() {
  const blank = HEAD.map(() => "");
  const oee = makeSheet([["OEE Sorting 1–12", ...blank.slice(1)], [...blank], HEAD,
    ["2026-12-16", "เช้า", "NCN425", "", "08:00", "13:40", "Sorting 10", "-", "48187088", 2300, 5, "K/5", "", 70, "", "", "=J4/(J4+K4)", "=K4", "=0"]]);
  const sheets = { Sorting_OEE: oee };
  const context = vm.createContext({
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: () => null, put() {} }) },
    ensureSheet: (name, headers) => { if (!sheets[name]) sheets[name] = makeSheet([headers.slice()]); return sheets[name]; },
    getWorkbook: () => ({ getSheetByName: (n) => sheets[n] || null }),
    formatRecordDate: (v) => String(v).slice(0, 10),
  });
  vm.runInContext(readFileSync("google-sheet/SortingReports.gs", "utf8") + "\n" + readFileSync("google-sheet/SortingOee.gs", "utf8"), context);
  return { context, oee };
}
const send = (ctx, o) => ctx.saveSortingBlock_({ date: "2026-12-17", shift: "day", group: "Sorting 1", employeeId: "NCN543", employeeName: "นิตยา", ...o });
const J = (x) => JSON.parse(JSON.stringify(x));
const rowsOf = (oee) => oee.cells().slice(3).map((r) => r.map((x) => x.v));

test("finds the Sorting_OEE columns and NG codes by their headers", () => {
  const { context, oee } = backend();
  const l = context.sortingOeeLayout_(oee);
  assert.equal(l.ok, true);
  assert.equal(l.firstDataRow, 4);
  assert.deepEqual([l.col.date, l.col.shift, l.col.employeeId, l.col.name, l.col.start, l.col.end, l.col.table, l.col.partNo, l.col.ok, l.col.ng, l.col.ngCode, l.col.breakMin, l.col.note], [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 13, 15]);
  assert.deepEqual(J(l.codes).map((c) => c.code), ["K", "M"]);
});

test("a sent block becomes a Sorting_OEE row; slots of the same part join; a resend rewrites in place", () => {
  const { context, oee } = backend();
  const r1 = send(context, { submissionId: "srt-a-e1-s0", block: "08:00–10:00", rows: [{ partNo: "TM-755A-1", sortedQty: 342, ngQty: 2, ngReason: "K ครีบ" }] });
  assert.equal(r1.oeeSync.error, "");
  assert.equal(r1.oeeSync.ok, true);
  let rows = rowsOf(oee);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[1].slice(0, 16), ["2026-12-17", "เช้า", "NCN543", "นิตยา", "08:00", "10:00", "Sorting 1", "-", "TM-755A-1", 340, 2, "K/2", "", "", "", ""]);
  // Formulas were copied from the row above.
  assert.equal(oee.cells()[4][16].f, "=J4/(J4+K4)");
  assert.match(oee.cells()[4][2].note, /^JRTL-PS sorting 2026-12-17\|day\|ncn543$/);
  // The next slot of the same part joins the row; lunch (12–13) between slots joins too, counted as break.
  send(context, { submissionId: "srt-a-e1-s1", block: "10:00–12:00", rows: [{ partNo: "TM-755A-1", sortedQty: 300, ngQty: 1, ngReason: "บุบ" }] });
  send(context, { submissionId: "srt-a-e1-s2", block: "13:00–15:00", rows: [{ partNo: "TM-755A-1", sortedQty: 100 }], problem: "รองาน" });
  rows = rowsOf(oee);
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[1][4], rows[1][5], rows[1][9], rows[1][10], rows[1][11], rows[1][13]], ["08:00", "15:00", 739, 3, "K/2", 60]);
  assert.equal(rows[1][15], "NG 1 บุบ; รองาน");
  // A different part starts a new row; resending the first slot changes the numbers, not the row count.
  send(context, { submissionId: "srt-a-e1-s3", block: "15:00–17:00", rows: [{ partNo: "SB-068C-1", sortedQty: 50 }] });
  send(context, { submissionId: "srt-a-e1-s0", block: "08:00–10:00", rows: [{ partNo: "TM-755A-1", sortedQty: 400 }] });
  rows = rowsOf(oee);
  assert.equal(rows.length, 3);
  assert.deepEqual([rows[1][9], rows[1][10], rows[1][11]], [799, 1, ""]);
  assert.deepEqual([rows[2][4], rows[2][5], rows[2][8], rows[2][9]], ["15:00", "17:00", "SB-068C-1", 50]);
  // The row typed by hand is untouched.
  assert.deepEqual(rows[0].slice(0, 3), ["2026-12-16", "เช้า", "NCN425"]);
});

test("two people in the same slot keep their own reports and rows; one cannot replace the other's", () => {
  const { context, oee } = backend();
  send(context, { submissionId: "srt-grp-s1", block: "10:00–12:00", employeeId: "E200", employeeName: "พีระพัฒน์", rows: [{ partNo: "TM-755A-1", sortedQty: 576 }] });
  assert.throws(() => send(context, { submissionId: "srt-grp-s1", block: "10:00–12:00", rows: [{ partNo: "TM-755A-1", sortedQty: 234 }] }), /พีระพัฒน์/);
  send(context, { submissionId: "srt-mine-s1", block: "10:00–12:00", rows: [{ partNo: "TM-755A-1", sortedQty: 234 }] });
  const rows = rowsOf(oee);
  assert.deepEqual(rows.slice(1).map((r) => [r[2], r[9]]), [["E200", 576], ["NCN543", 234]]);
  assert.equal(context.getSortingBlocks_({ date: "2026-12-17", shift: "day" }).length, 2);
});

test("the sync action previews without writing, then writes the reports already sent", () => {
  const { context, oee } = backend();
  const h = vm.runInContext("SORTING_HEADERS", context);
  const blocks = context.ensureSheet("sorting_blocks", h);
  const rec = { submissionId: "srt-x-s0", productionDate: "2026-12-16", shift: "night", sortingGroup: "Sorting 2", block: "20:00–22:00", startTime: "20:00", endTime: "22:00", partNo: "48187096", goodQty: 900, ngQty: 0, employeeId: "NCN532", employeeName: "สมใจ" };
  blocks.getRange(2, 1, 1, h.length).setValues([h.map((k) => rec[k] ?? "")]);
  const preview = context.syncSortingOeeAction_({ date: "2026-12-16" });
  assert.equal(preview.length, 2);
  assert.equal(preview[1].people[0].rows[0].ok, 900);
  assert.equal(rowsOf(oee).length, 1);
  context.syncSortingOeeAction_({ date: "2026-12-16", shift: "night", apply: "1" });
  context.syncSortingOeeAction_({ date: "2026-12-16", shift: "night", apply: "1" });
  const rows = rowsOf(oee);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[1].slice(0, 3), ["2026-12-16", "ดึก", "NCN532"]);
});

test("the parts' production date is saved and goes to Sorting_OEE column H; a new date starts a new row", () => {
  const { context, oee } = backend();
  send(context, { submissionId: "srt-md-s0", block: "08:00–10:00", rows: [{ partNo: "TM-755A-1", sortedQty: 100, madeDate: "2026-12-15" }] });
  send(context, { submissionId: "srt-md-s1", block: "10:00–12:00", rows: [{ partNo: "TM-755A-1", sortedQty: 50, madeDate: "2026-12-15", start: "10:00", end: "11:00" }, { partNo: "TM-755A-1", sortedQty: 60, madeDate: "2026-12-16", start: "11:00", end: "12:00" }] });
  const saved = context.getSortingBlocks_({ date: "2026-12-17", shift: "day" });
  assert.deepEqual(saved.map((r) => r.madeDate), ["2026-12-15", "2026-12-15", "2026-12-16"]);
  const rows = rowsOf(oee);
  assert.deepEqual(rows.slice(1).map((r) => [r[4], r[5], r[7], r[9]]), [["08:00", "11:00", "2026-12-15", 150], ["11:00", "12:00", "2026-12-16", 60]]);
  assert.throws(() => send(context, { submissionId: "srt-md-s2", block: "13:00–15:00", rows: [{ partNo: "X", sortedQty: 1, madeDate: "15/12" }] }), /production date/);
  // Without a date the cell keeps "-".
  send(context, { submissionId: "srt-md-s3", block: "15:00–17:00", rows: [{ partNo: "SB-068C-1", sortedQty: 5 }] });
  assert.equal(rowsOf(oee)[3][7], "-");
});
