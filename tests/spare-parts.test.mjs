import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";

function fakeSheet() {
  const rows = [];
  return {
    rows,
    getLastRow: () => rows.length,
    getMaxRows: () => Math.max(1000, rows.length),
    getRange(r, c, nr = 1, nc = 1) {
      return {
        setValues(v) { v.forEach((row, i) => { rows[r - 1 + i] = rows[r - 1 + i] || []; row.forEach((x, j) => { rows[r - 1 + i][c - 1 + j] = x; }); }); return this; },
        getDisplayValue() { return String((rows[r - 1] || [])[c - 1] ?? ""); },
        getDisplayValues() { return Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String((rows[r - 1 + i] || [])[c - 1 + j] ?? ""))); },
        setNumberFormat() { return this; }, setFontWeight() { return this; },
      };
    },
    setFrozenRows() {},
    deleteRows(r, n) { rows.splice(r - 1, n); },
  };
}

function backend() {
  const sheets = {}, props = {}, clock = { skip: 0 }; // clock.skip: minutes passed since now
  let n = 0;
  const context = vm.createContext({
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = String(v); } }) },
    Utilities: { formatDate: (d) => new Date(new Date(d).getTime() + clock.skip * 60000).toISOString().slice(0, 19), getUuid: () => `id-${String(++n).padStart(4, "0")}-xxxxxxxx`,
      DigestAlgorithm: { SHA_256: "sha256" }, computeDigest: (_, text) => [...createHash("sha256").update(text).digest()].map((b) => (b > 127 ? b - 256 : b)) },
    ensureSheetSize() {},
    // As in Code.gs: the token names the account, an unknown one is refused.
    requireDieSyncUser_: (token) => { const u = { boss: { username: "boss", displayName: "A", role: "admin" }, worker: { username: "w", displayName: "W", role: "production" } }[token]; if (!u) throw new Error("SYNC_LOGIN_REQUIRED"); return u; },
    getWorkbook: () => ({
      getSheetByName: (name) => sheets[name] || null,
      insertSheet: (name) => (sheets[name] = fakeSheet()),
    }),
  });
  vm.runInContext(readFileSync(new URL("../google-sheet/SpareParts.gs", import.meta.url), "utf8"), context);
  context.sheets = sheets; context.clock = clock;
  return context;
}

const punch = { code: "pn-6x40", name: "Punch Ø6 x 40", category: "die", minStock: 5, maxStock: 20, unitCost: 350, stock: 8, usedFor: "D25.TL.072" };

test("new part keeps opening stock as a count move; code is upper-cased", () => {
  const app = backend();
  const part = app.saveSparePart_({ part: punch, by: "ช่าง A" });
  assert.equal(part.code, "PN-6X40");
  assert.equal(part.stock, 8);
  const data = app.getSpareParts_({});
  assert.equal(data.parts.length, 1);
  assert.equal(data.moves.length, 1);
  assert.equal(data.moves[0].type, "count");
  assert.equal(data.moves[0].stockAfter, 8);
});

test("editing a part never changes its stock and duplicate codes are refused", () => {
  const app = backend();
  const part = app.saveSparePart_({ part: punch, by: "A" });
  const edited = app.saveSparePart_({ part: { ...punch, id: part.id, name: "Punch 6x40 SKH51", stock: 999 }, by: "B" });
  assert.equal(edited.stock, 8);
  assert.equal(edited.name, "Punch 6x40 SKH51");
  assert.throws(() => app.saveSparePart_({ part: { ...punch, name: "copy" }, by: "A" }), /ซ้ำ|already used/);
  assert.throws(() => app.saveSparePart_({ part: { ...punch, code: "X", minStock: 10, maxStock: 2 }, by: "A" }), /Max stock/);
});

test("receive, issue and count update stock and log each move", () => {
  const app = backend();
  const part = app.saveSparePart_({ part: punch, by: "A" });
  let r = app.moveSparePart_({ move: { type: "in", partId: part.id, qty: 10, unitCost: 400, by: "A", refNo: "PO-1" } });
  assert.equal(r.part.stock, 18);
  assert.equal(r.part.unitCost, 400);
  r = app.moveSparePart_({ move: { type: "out", partId: part.id, qty: 3, by: "B", refType: "die", refNo: "D25.TL.072", reason: "แตก / Broken", date: "2026-12-16" } });
  assert.equal(r.part.stock, 15);
  assert.equal(r.move.date, "2026-12-16");
  assert.throws(() => app.moveSparePart_({ move: { type: "out", partId: part.id, qty: 99, by: "B", refNo: "X" } }), /Not enough stock/);
  assert.throws(() => app.moveSparePart_({ move: { type: "out", partId: part.id, qty: 1, by: "B" } }), /die or machine/);
  assert.throws(() => app.moveSparePart_({ move: { type: "in", partId: part.id, qty: 0, by: "B" } }), /more than 0/);
  r = app.moveSparePart_({ move: { type: "count", partId: part.id, qty: 12, by: "C" } });
  assert.equal(r.part.stock, 12);
  assert.equal(r.move.qty, -3);
  const data = app.getSpareParts_({});
  assert.equal(data.parts[0].stock, 12);
  assert.deepEqual(data.moves.map((m) => m.type), ["count", "in", "out", "count"]);
});

test("import adds new codes, updates existing ones and reports bad rows", () => {
  const app = backend();
  app.saveSparePart_({ part: punch, by: "A" });
  const r = app.importSpareParts_({ by: "A", rows: [
    { code: "PN-6X40", name: "Punch renamed", stock: 50 },
    { code: "SP-01", name: "Spring 20x50", category: "die", stock: 4 },
    { code: "", name: "no code" },
  ] });
  assert.equal(r.added, 1);
  assert.equal(r.updated, 1);
  assert.equal(r.errorCount, 1);
  const parts = app.getSpareParts_({}).parts;
  assert.equal(parts.find((p) => p.code === "PN-6X40").stock, 8);
  assert.equal(parts.find((p) => p.code === "PN-6X40").name, "Punch renamed");
  assert.equal(parts.find((p) => p.code === "SP-01").stock, 4);
});

test("bulk import writes many parts at once and keeps codes unique within the file", () => {
  const app = backend();
  const rows = Array.from({ length: 2500 }, (_, i) => ({ code: `D21.TL.61 / ${i}`, name: String(i), category: "die", stock: i % 3, minStock: 1 }));
  rows.push({ code: "d21.tl.61 / 5", name: "again", stock: 9 });
  const r = app.importSpareParts_({ by: "A", rows });
  assert.equal(r.added, 2500);
  assert.equal(r.updated, 1);
  const data = app.getSpareParts_({});
  assert.equal(data.parts.length, 2500);
  assert.equal(data.parts.find((p) => p.code === "D21.TL.61 / 5").name, "again");
  assert.equal(data.moves.filter((m) => m.type === "count").length, rows.filter((p, i) => i < 2500 && p.stock > 0).length);
});

test("history import applies moves in order, fixes short stock and skips ids sent before", () => {
  const app = backend();
  app.importSpareParts_({ by: "A", openingDate: "2026-11-30", rows: [{ code: "M1 / 22", name: "22", stock: 2 }, { code: "M1 / 23", name: "23", stock: 0 }] });
  const moves = [
    { id: "xl-r5", type: "in", code: "M1 / 23", qty: 4, date: "2026-12-08", unitCost: 50, by: "JILADA" },
    { id: "xl-i5", type: "out", code: "m1 / 22", qty: 3, date: "2026-12-01", refType: "die", refNo: "M1", by: "B" },
    { id: "xl-i6", type: "out", code: "M1 / 23", qty: 1, date: "2026-12-09", refType: "die", refNo: "M1" },
    { id: "xl-x", type: "out", code: "NOPE", qty: 1 },
  ];
  let r = app.importSpareMoves_({ by: "Import", moves });
  assert.equal(r.imported, 3);
  assert.equal(r.corrections, 1);
  assert.deepEqual([...r.shortParts], ["M1 / 22"]);
  assert.equal(r.errorCount, 1);
  let data = app.getSpareParts_({ days: 3660 });
  assert.equal(data.parts.find((p) => p.code === "M1 / 22").stock, 0);
  assert.equal(data.parts.find((p) => p.code === "M1 / 23").stock, 3);
  assert.equal(data.parts.find((p) => p.code === "M1 / 23").unitCost, 50);
  assert.equal(data.moves.find((m) => m.type === "count" && m.code === "M1 / 22").date, "2026-11-30");
  const fix = data.moves.find((m) => m.id === "xl-i5-fix");
  assert.equal(fix.stockAfter, 3);
  r = app.importSpareMoves_({ by: "Import", moves });
  assert.equal(r.imported, 0);
  assert.equal(r.skipped, 3);
  data = app.getSpareParts_({ days: 3660 });
  assert.equal(data.parts.find((p) => p.code === "M1 / 23").stock, 3);
});

test("photos are added to Drive, kept when the part is edited, and removed to the trash", () => {
  const app = backend();
  const files = [], trashed = [];
  app.PropertiesService = { getScriptProperties: () => ({ getProperty: () => "folder", setProperty() {} }) };
  app.DriveApp = {
    Access: { ANYONE_WITH_LINK: 1 }, Permission: { VIEW: 1 },
    getFolderById: () => ({ createFile: (blob) => { const id = "f" + (files.length + 1); files.push(blob); return { getId: () => id, setSharing() {} }; } }),
    getFileById: (id) => ({ setTrashed: () => trashed.push(id) }),
  };
  app.Utilities.base64Decode = () => [1];
  app.Utilities.newBlob = (b, t, n) => ({ t, n });
  const part = app.saveSparePart_({ part: punch, by: "A" });
  const jpg = { name: "a.jpg", data: "data:image/jpeg;base64,/9j/AAAA" };
  let p = app.saveSparePartPhotos_({ partId: part.id, add: [jpg, jpg], by: "A" });
  assert.deepEqual([...p.photoIds], ["f1", "f2"]);
  p = app.saveSparePart_({ part: { ...punch, id: part.id, name: "renamed" }, by: "B" });
  assert.deepEqual([...p.photoIds], ["f1", "f2"]);
  app.moveSparePart_({ move: { type: "in", partId: part.id, qty: 1, by: "A" } });
  p = app.saveSparePartPhotos_({ partId: part.id, remove: ["f1"], by: "A" });
  assert.deepEqual([...p.photoIds], ["f2"]);
  assert.deepEqual(trashed, ["f1"]);
  assert.throws(() => app.saveSparePartPhotos_({ partId: part.id, add: Array(6).fill(jpg), by: "A" }), /At most 6/);
  assert.throws(() => app.saveSparePartPhotos_({ partId: part.id, add: [{ data: "data:image/png;base64,AAAA" }], by: "A" }), /Invalid photo/);
});

test("an older sheet without the photo and limit columns gets the new header", () => {
  const app = backend();
  app.saveSparePart_({ part: punch, by: "A" });
  const sheet = app.sheets["อะไหล่ / Spare parts"];
  sheet.rows[0] = sheet.rows[0].slice(0, -3);
  sheet.rows[1] = sheet.rows[1].slice(0, -3);
  const parts = app.getSpareParts_({}).parts;
  assert.deepEqual(sheet.rows[0].slice(-3), ["photoIds", "issueLimit", "limitPeriod"]);
  assert.deepEqual([...parts[0].photoIds], []);
  assert.equal(parts[0].issueLimit, 0); assert.equal(parts[0].limitPeriod, "day");
});

test("without Google Drive permission photos are kept in the sheet, read back and removed", () => {
  const app = backend();
  app.repairDriveNeedsAuthorization_ = () => true;
  app.DriveApp = new Proxy({}, { get() { throw new Error("Drive must not be called"); } });
  const part = app.saveSparePart_({ part: punch, by: "A" });
  const other = app.saveSparePart_({ part: { ...punch, code: "SP-2" }, by: "A" });
  const big = "data:image/jpeg;base64," + "A".repeat(100000);
  const small = "data:image/jpeg;base64,/9j/THUMB";
  let p = app.saveSparePartPhotos_({ partId: part.id, add: [{ data: big, thumb: small }, { data: "data:image/jpeg;base64,/9j/B" }], by: "A" });
  const [a, b] = [...p.photoIds];
  assert.match(a, /^sheet-/);
  app.saveSparePartPhotos_({ partId: other.id, add: [{ data: "data:image/jpeg;base64,/9j/C" }], by: "A" });
  const data = app.sheets["รูปอะไหล่ / Spare part photos"];
  assert.ok(data.rows.slice(1).every((r) => String(r[4]).length <= 45000));
  let got = app.getSparePartPhotos_({ ids: `${a},${b}`, kind: "full" }).photos;
  assert.equal(got[a], big);
  assert.equal(got[b], "data:image/jpeg;base64,/9j/B");
  got = app.getSparePartPhotos_({ ids: `${a},${b}` });
  assert.equal(got.photos[a], small);
  assert.equal(got.photos[b], "data:image/jpeg;base64,/9j/B");
  assert.equal(got.driveReady, false);
  p = app.saveSparePartPhotos_({ partId: part.id, remove: [a], by: "A" });
  assert.deepEqual([...p.photoIds], [b]);
  assert.ok(data.rows.slice(1).every((r) => r[0] !== a));
  assert.equal(data.rows.length, 3);
  assert.throws(() => app.saveSparePartPhotos_({ partId: part.id, add: [{ data: "data:image/jpeg;base64," + "A".repeat(250000) }], by: "A" }), /too large/);
});

test("purchase orders: one per supplier, numbered by month, listed with the parts, closed or cancelled", () => {
  const app = backend();
  const a = app.saveSparePart_({ part: { ...punch, supplier: "ABC" }, by: "A" });
  const b = app.saveSparePart_({ part: { ...punch, code: "SP-2", name: "Spring", unitCost: 85 }, by: "A" });
  const pos = app.createSparePOs_({ by: "Buyer", date: "2026-12-21", needBy: "2027-01-05", orders: [
    { supplier: "ABC", lines: [{ partId: a.id, qty: 12 }, { partId: b.id, qty: 3, unitCost: 90 }] },
    { supplier: "", lines: [{ partId: b.id, qty: 5 }] },
  ] });
  assert.deepEqual(pos.map((p) => p.poNo), ["PO-2612-001", "PO-2612-002"]);
  assert.equal(pos[0].total, 12 * 350 + 3 * 90);
  assert.equal(pos[0].lines[0].code, "PN-6X40");
  assert.equal(pos[1].lines[0].unitCost, 85);
  const more = app.createSparePOs_({ by: "Buyer", date: "2026-12-22", orders: [{ supplier: "X", lines: [{ partId: a.id, qty: 1 }] }] });
  assert.equal(more[0].poNo, "PO-2612-003");
  assert.throws(() => app.createSparePOs_({ by: "B", orders: [{ lines: [{ partId: a.id, qty: 0 }] }] }), /more than 0/);
  assert.throws(() => app.createSparePOs_({ by: "B", orders: [{ lines: [{ partId: "nope", qty: 1 }] }] }), /Part not found/);
  assert.throws(() => app.createSparePOs_({ by: "", orders: [] }), /name is required/);
  const closed = app.setSparePOStatus_({ id: pos[1].id, status: "cancelled", by: "Buyer" });
  assert.equal(closed.status, "cancelled");
  assert.throws(() => app.setSparePOStatus_({ id: pos[1].id, status: "lost", by: "Buyer" }), /Invalid status/);
  const data = app.getSpareParts_({ days: 3660 });
  assert.equal(data.pos.length, 3);
  assert.equal(data.pos.find((p) => p.id === pos[1].id).status, "cancelled");
  assert.equal(data.parts.find((p) => p.id === a.id).stock, 8);
});

test("store staff: import adds and updates by ID, skips bad rows, and lists id, name and section", () => {
  const g = backend();
  assert.deepEqual(JSON.parse(JSON.stringify(g.getSpareStaff_())), { people: [] });
  assert.throws(() => g.importSpareStaff_({ rows: [{ id: "1", name: "x" }] }), /Your name is required/);
  const a = g.importSpareStaff_({ by: "Store", rows: [{ id: "69144", name: "A", section: "พ่นสี" }, { id: " 66029 ", name: "B" }, { id: "", name: "C" }, { id: "12", name: "" }] });
  assert.equal(a.added, 2); assert.equal(a.skipped, 2);
  const b = g.importSpareStaff_({ by: "Store", rows: [{ id: "69144", name: "A2", section: "QC" }, { id: "70001", name: "D" }] });
  assert.equal(b.added, 1); assert.equal(b.updated, 1); assert.equal(b.total, 3);
  const people = JSON.parse(JSON.stringify(g.getSpareStaff_().people));
  assert.deepEqual(people, [{ id: "69144", name: "A2", section: "QC" }, { id: "66029", name: "B", section: "" }, { id: "70001", name: "D", section: "" }]);
});

test("issue limit: per employee and period, over-limit needs an approver, bulk set and kept on CSV import", () => {
  const app = backend();
  const part = app.saveSparePart_({ part: { ...punch, stock: 100, issueLimit: 2, limitPeriod: "day" }, by: "A" });
  assert.equal(part.issueLimit, 2); assert.equal(part.limitPeriod, "day");
  const out = (qty, by, date, extra = {}) => app.moveSparePart_({ move: { type: "out", partId: part.id, qty, by, refNo: "D1", date, ...extra } });
  out(1, "Somchai (10001)", "2026-12-24");
  out(1, "Somchai (10001)", "2026-12-24");
  assert.throws(() => out(1, "Somchai (10001)", "2026-12-24"), /Over the issue limit for PN-6X40: 2 per day, already taken 2, 0 left/);
  out(2, "Other (10002)", "2026-12-24");               // another person has their own limit
  out(2, "Somchai (10001)", "2026-12-25");             // next day starts again
  out(5, "Store keeper", "2026-12-24");                // no employee ID: no limit
  const r = out(1, "Somchai (10001)", "2026-12-25", { approvedBy: "Leader", note: "urgent" });
  assert.match(r.move.note, /^urgent · .*Over-limit approved by: Leader$/);
  // week window is Monday to Sunday
  app.setSpareLimits_({ ids: [part.id], issueLimit: 3, limitPeriod: "week", by: "A" });
  assert.deepEqual([...app.spareLimitWindow_("2026-12-24", "week")], ["2026-12-21", "2026-12-27"]);
  assert.deepEqual([...app.spareLimitWindow_("2026-02-10", "month")], ["2026-02-01", "2026-02-28"]);
  assert.throws(() => out(1, "Somchai (10001)", "2026-12-27"), /3 per week, already taken 5/);
  out(1, "Somchai (10001)", "2026-12-28");
  // a CSV import without limit columns keeps the limit
  app.importSpareParts_({ by: "A", rows: [{ ...punch, name: "Punch renamed" }] });
  const kept = app.getSpareParts_({}).parts[0];
  assert.equal(kept.issueLimit, 3); assert.equal(kept.limitPeriod, "week"); assert.equal(kept.name, "Punch renamed");
  app.setSpareLimits_({ ids: [part.id], issueLimit: 0, by: "A" });
  assert.equal(app.getSpareParts_({}).parts[0].issueLimit, 0);
});

test("only die parts need a die number; other parts say what they are for", () => {
  const app = backend();
  const glove = app.saveSparePart_({ part: { code: "ST-130", name: "Gloves", category: "consumable", stock: 10 }, by: "A" });
  const r = app.moveSparePart_({ move: { type: "out", partId: glove.id, qty: 1, by: "Somchai (10001)", refType: "die" } });
  assert.equal(r.part.stock, 9); assert.equal(r.move.refNo, ""); assert.equal(r.move.refType, "other");
  const die = app.saveSparePart_({ part: { code: "PN-1", name: "Punch", category: "die", stock: 5 }, by: "A" });
  assert.throws(() => app.moveSparePart_({ move: { type: "out", partId: die.id, qty: 1, by: "B" } }), /die or machine/);
  const press = app.saveSparePart_({ part: { code: "MC-1", name: "Belt", category: "machine", stock: 5 }, by: "A" });
  assert.equal(app.moveSparePart_({ move: { type: "out", partId: press.id, qty: 1, by: "B" } }).part.stock, 4); // machine parts: no number needed
  // self-service: other parts must say what they are for, die parts must name the die
  assert.throws(() => app.createSpareRequest_({ lines: [{ partId: glove.id, qty: 1 }], by: "S (10001)" }), /what it is for/);
  assert.equal(app.createSpareRequest_({ lines: [{ partId: glove.id, qty: 1 }], by: "S (10001)", reason: "ทำความสะอาด" }).request.reason, "ทำความสะอาด");
  assert.throws(() => app.createSpareRequest_({ lines: [{ partId: die.id, qty: 1 }], by: "S (10001)", reason: "x" }), /die or machine/);
  assert.equal(app.createSpareRequest_({ lines: [{ partId: die.id, qty: 1 }], by: "S (10001)", refNo: "D25.TL.072" }).request.refNo, "D25.TL.072");
});

test("issue area: moves only from inside the radius or a trusted device, only administrators change settings", () => {
  const app = backend();
  const part = app.saveSparePart_({ part: { code: "ST-1", name: "Oil", category: "lube", stock: 50 }, by: "A" });
  const out = (extra) => app.moveSparePart_({ move: { type: "out", partId: part.id, qty: 1, by: "S (10001)", ...extra } });
  assert.equal(out({}).part.stock, 49); // off: no position needed
  assert.throws(() => app.setSpareGeofence_({ on: true, lat: 13.7, lng: 100.5, radius: 300, by: "A" }), /SYNC_LOGIN_REQUIRED/);
  assert.throws(() => app.setSpareGeofence_({ token: "worker", on: true, lat: 13.7, lng: 100.5, radius: 300 }), /Administrators only/);
  assert.throws(() => app.setSpareGeofence_({ token: "worker", readOnly: true }), /Administrators only/);
  const g = app.setSpareGeofence_({ token: "boss", on: true, lat: 13.7, lng: 100.5, radius: 300 });
  assert.equal(g.on, true);
  assert.deepEqual(JSON.parse(JSON.stringify(app.spareGeoPublic_())), { on: true, radius: 300, updatedAt: g.updatedAt, updatedBy: "A" });
  assert.throws(() => out({}), /location \(GPS\)/);
  assert.throws(() => out({ lat: 13.72, lng: 100.5, acc: 10 }), /Outside the factory area: 2224 m away/);
  const r = out({ lat: 13.7015, lng: 100.5, acc: 20 });
  assert.equal(r.part.stock, 48); assert.match(r.move.location, /^13\.701500,100\.500000 ±20m · 167m$/);
  assert.equal(app.spareGeoCheck_({ lat: "13.72", lng: "100.5", acc: "5" }).inside, false);
  assert.equal(app.spareGeoCheck_({ lat: "13.7", lng: "100.5" }).inside, true);
  assert.throws(() => app.setSpareGeofence_({ token: "worker", on: false, radius: 300 }), /Administrators only/);
  assert.throws(() => app.trustSpareDevice_({ token: "worker", label: "PC" }), /Administrators only/);
  const t = app.trustSpareDevice_({ token: "boss", label: "Store PC" });
  assert.equal(out({ device: t.token }).move.location, "เครื่องที่อนุญาต / Trusted device: Store PC");
  assert.throws(() => out({ device: "nope" }), /location \(GPS\)/);
  app.trustSpareDevice_({ token: "boss", remove: t.settings.trusted[0].id });
  assert.throws(() => out({ device: t.token }), /location \(GPS\)/);
  const off = app.setSpareGeofence_({ token: "boss", on: false, radius: 300 });
  assert.equal(off.on, false); assert.equal(off.lat, 13.7);
  assert.equal(out({}).part.stock, 46);
});

test("issue requests: a QR request deducts nothing until the store hands out with a photo", () => {
  const app = backend();
  app.repairDriveNeedsAuthorization_ = () => true; // photos go to the sheet tab
  const oil = app.saveSparePart_({ part: { code: "ST-669", name: "WD40", category: "lube", stock: 5, issueLimit: 3, limitPeriod: "day" }, by: "A" });
  const glove = app.saveSparePart_({ part: { code: "ST-130", name: "Gloves", category: "consumable", stock: 10 }, by: "A" });
  assert.throws(() => app.createSpareRequest_({ lines: [{ partId: oil.id, qty: 1 }], reason: "ใช้งาน / use", by: "Somchai" }), /employee ID/);
  const r = app.createSpareRequest_({ lines: [{ partId: oil.id, qty: 2 }, { partId: glove.id, qty: 4 }], reason: "ใช้งาน / use", by: "Somchai (10001)", date: "2026-12-24", reason: "Other" }).request;
  assert.equal(r.no, "R261224-001"); assert.equal(r.status, "open"); assert.equal(r.lines.length, 2);
  assert.equal(app.getSpareParts_({ days: 3660 }).parts.find((p) => p.id === oil.id).stock, 5); // nothing deducted yet
  // the open request counts against the limit and the free stock
  assert.throws(() => app.createSpareRequest_({ lines: [{ partId: oil.id, qty: 2 }], reason: "ใช้งาน / use", by: "Somchai (10001)", date: "2026-12-24" }), /issue limit/);
  assert.throws(() => app.createSpareRequest_({ lines: [{ partId: oil.id, qty: 4 }], reason: "ใช้งาน / use", by: "Malee (10002)", date: "2026-12-24" }), /3 free/);
  const r2 = app.createSpareRequest_({ lines: [{ partId: glove.id, qty: 1 }], reason: "ใช้งาน / use", by: "Malee (10002)", date: "2026-12-24" }).request;
  assert.equal(r2.no, "R261224-002");
  assert.equal(app.getSpareRequest_({ id: "r261224-002" }).request.id, r2.id);
  // hand out: photo required, less than asked is allowed
  assert.throws(() => app.fulfilSpareRequest_({ id: r.id, by: "Store" }), /photo/);
  const photo = { name: "x.jpg", data: "data:image/jpeg;base64,AAAA", thumb: "data:image/jpeg;base64,AA==" };
  const done = app.fulfilSpareRequest_({ id: r.id, by: "Store", photo, qty: { [glove.id]: 3 } });
  assert.equal(done.request.status, "done"); assert.match(done.request.photoId, /^sheet-/); assert.equal(done.request.doneBy, "Store");
  assert.deepEqual(JSON.parse(JSON.stringify(done.moves.map((m) => [m.code, m.qty, m.by]))), [["ST-669", 2, "Somchai (10001)"], ["ST-130", 3, "Somchai (10001)"]]);
  assert.match(done.moves[0].note, /Request R261224-001 · จ่ายโดย \/ Handed out by Store/);
  assert.deepEqual([...done.request.lines.map((l) => l.given)], [2, 3]);
  assert.equal(done.parts.find((p) => p.id === glove.id).stock, 7);
  assert.throws(() => app.fulfilSpareRequest_({ id: r.id, by: "Store", photo }), /Already handed out/);
  assert.equal(app.cancelSpareRequest_({ id: r2.id, by: "Malee (10002)" }).request.status, "cancelled");
  assert.throws(() => app.fulfilSpareRequest_({ id: r2.id, by: "Store", photo }), /cancelled/);
  assert.deepEqual([...app.getSpareParts_({ days: 3660 }).requests.map((x) => x.status)], ["done", "cancelled"]);
});

test("a request holds its parts for 30 minutes: others cannot book or take them, then it cancels itself", () => {
  const app = backend();
  app.repairDriveNeedsAuthorization_ = () => true;
  const part = app.saveSparePart_({ part: { code: "ST-1", name: "Gloves", category: "consumable", stock: 3 }, by: "A" });
  const photo = { name: "x.jpg", data: "data:image/jpeg;base64,AAAA", thumb: "data:image/jpeg;base64,AA==" };
  const ask = (id, qty) => app.createSpareRequest_({ lines: [{ partId: part.id, qty }], reason: "ใช้งาน / use", by: `P (${id})` }).request;
  const take = (qty) => app.moveSparePart_({ move: { type: "out", partId: part.id, qty, by: "Q (10002)" } });
  const status = (r) => app.getSpareRequest_({ id: r.id }).request.status;
  const a = ask("10001", 2);
  assert.ok(a.leftSec > 1790 && a.leftSec <= 1800);
  assert.throws(() => ask("10002", 2), /1 free/);
  assert.throws(() => take(2), /2 reserved, 1 free/);
  assert.equal(take(1).part.stock, 2); // what nobody booked can still be taken
  app.clock.skip = 29; assert.equal(status(a), "open"); assert.throws(() => take(1), /reserved/);
  app.clock.skip = 31; assert.equal(status(a), "expired");
  assert.equal(app.getSpareParts_({ days: 3660 }).requests[0].status, "expired");
  assert.throws(() => app.fulfilSpareRequest_({ id: a.id, by: "Store", photo }), /passed its 30 minutes/);
  const b = ask("10002", 2); // free again for others
  assert.throws(() => app.cancelSpareRequest_({ id: a.id, by: "x" }), /already closed/);
  // a was scanned in time but b now holds the parts: they stay with b
  assert.throws(() => app.fulfilSpareRequest_({ id: a.id, by: "Store", photo, inTime: true }), /2 reserved, 0 free/);
  app.clock.skip = 31 + 35; // b was scanned in time and the photo took a while: still allowed, up to 40 minutes
  assert.equal(app.fulfilSpareRequest_({ id: b.id, by: "Store", photo, inTime: true }).parts[0].stock, 0);
  assert.equal(status(b), "done");
});

test("a request scanned in time cannot be handed out after the 10 extra minutes", () => {
  const app = backend();
  app.repairDriveNeedsAuthorization_ = () => true;
  const part = app.saveSparePart_({ part: { code: "ST-1", name: "Gloves", category: "consumable", stock: 3 }, by: "A" });
  const r = app.createSpareRequest_({ lines: [{ partId: part.id, qty: 1 }], reason: "ใช้งาน / use", by: "P (10001)" }).request;
  app.clock.skip = 41;
  assert.throws(() => app.fulfilSpareRequest_({ id: r.id, by: "Store", inTime: true, photo: { data: "data:image/jpeg;base64,AAAA" } }), /passed its 30 minutes/);
  assert.equal(app.getSpareParts_({ days: 3660 }).parts[0].stock, 3);
});

test("self-service catalog and own requests show no stock, moves or other people", () => {
  const app = backend();
  const oil = app.saveSparePart_({ part: { code: "ST-669", name: "WD40", category: "lube", stock: 5, unitCost: 120, supplier: "ACME", issueLimit: 3, limitPeriod: "day" }, by: "A" });
  app.saveSparePart_({ part: { code: "OLD-1", name: "Old", category: "other", stock: 1, active: false }, by: "A" });
  const today = app.Utilities.formatDate(new Date(), "Asia/Bangkok", "yyyy-MM-dd").slice(0, 10);
  app.moveSparePart_({ move: { type: "out", partId: oil.id, qty: 1, by: "Somchai (10001)", date: today } });
  app.createSpareRequest_({ lines: [{ partId: oil.id, qty: 1 }], reason: "ใช้งาน / use", by: "Somchai (10001)", date: today });
  app.createSpareRequest_({ lines: [{ partId: oil.id, qty: 1 }], reason: "ใช้งาน / use", by: "Malee (10002)", date: today });
  const cat = JSON.parse(JSON.stringify(app.getSpareCatalog_()));
  assert.deepEqual(Object.keys(cat).sort(), ["geo", "often", "parts"]);
  const p = cat.parts.find((x) => x.code === "ST-669");
  assert.equal(p.free, 2); // 4 in stock, 2 held by requests
  for (const k of ["stock", "unitCost", "supplier", "minStock", "note", "updatedBy"]) assert.ok(!(k in p), k);
  assert.ok(!cat.parts.some((x) => x.code === "OLD-1"));
  assert.deepEqual(cat.often, [oil.id]);
  const mine = JSON.parse(JSON.stringify(app.getSpareMine_({ emp: "10001" })));
  assert.equal(mine.requests.length, 1); assert.match(mine.requests[0].by, /10001/);
  assert.deepEqual(mine.used, { [oil.id]: 2 });
  assert.throws(() => app.getSpareMine_({ emp: "" }), /not valid/);
});
