import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// StopPhotos.gs with an in-memory tab and Drive folder.
function backend({ driveReady = true } = {}) {
  const rows = [], files = [], sheetPhotos = {}, state = { driveReady };
  const sheet = {
    getLastRow: () => rows.length,
    getRange(r, c, nr = 1, nc = 1) {
      return {
        setValues(v) { v.forEach((row, i) => { rows[r - 1 + i] = rows[r - 1 + i] || []; row.forEach((x, j) => { rows[r - 1 + i][c - 1 + j] = x; }); }); return this; },
        setValue(v) { rows[r - 1][c - 1] = v; return this; },
        getDisplayValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => String((rows[r - 1 + i] || [])[c - 1 + j] ?? ""))),
        setNumberFormat() { return this; }, setFontWeight() { return this; },
      };
    }, setFrozenRows() {},
  };
  const props = {};
  let made = false;
  const context = vm.createContext({ console: { log() {} },
    timeSheetBook_: () => ({ getSheetByName: () => (made ? sheet : null), insertSheet: () => { made = true; return sheet; } }),
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    DriveApp: { Access: {}, Permission: {}, createFolder: () => folder, getFolderById: () => folder },
    Utilities: { base64Decode: () => [1], newBlob: (b, t, n) => ({ n }), formatDate: () => "2026-12-23 10:00:00" },
    ensureSheetSize() {}, bumpDataCacheVersion_() {}, cachedRead_: (_n, _t, read) => read(),
    repairDriveNeedsAuthorization_: () => !state.driveReady,
    saveSortingPhotos_: (p) => { const id = "sp-" + "a".repeat(9) + Object.keys(sheetPhotos).length; sheetPhotos[id] = p.photos[0].data; return [id]; },
    getSortingPhotos_: ({ ids }) => ({ photos: { [ids]: sheetPhotos[ids] } }),
  });
  const folder = { getId: () => "folder", getUrl: () => "url", createFile: (blob) => { files.push(blob.n); const id = "drive" + files.length; return { getId: () => id, setSharing() {}, setDescription() {} }; } };
  vm.runInContext(readFileSync("google-sheet/StopPhotos.gs", "utf8"), context);
  return { context, files, rows, state };
}
const photo = (o = {}) => ({ key: "key-0000001", data: "data:image/jpeg;base64,AAAA", submissionId: "s1", productionDate: "2026-12-23", shift: "day", machineId: "bending-1", machineName: "Bending #1",
  block: "10:00–12:00", startTime: "10:00", endTime: "10:30", code: "D", partNo: "BRU53715", detail: "เซนเซอร์", employeeName: "A", ...o });

test("saves the photo in the Drive folder and lists it for its machine and shift", () => {
  const b = backend(), saved = b.context.saveStopPhoto_(photo());
  assert.equal(saved.photoId, "drive1"); assert.equal(saved.data, undefined);
  assert.equal(b.files[0], "2026-12-23_1000_Bending -1_D ซ่อมเครื่อง_key-0000.jpg");
  const q = { date: "2026-12-23", shift: "day" };
  assert.equal(b.context.getStopPhotos_({ ...q, machineName: "bending #1" })[0].link, "https://drive.google.com/file/d/drive1/view");
  assert.equal(b.context.getStopPhotos_({ ...q, machineName: "Bending #2" }).length, 0);
  assert.equal(b.context.getStopPhotos_({ ...q, shift: "night" }).length, 0);
});

test("a resend of the same photo is not stored twice", () => {
  const b = backend(); b.context.saveStopPhoto_(photo());
  assert.equal(b.context.saveStopPhoto_(photo()).photoId, "drive1");
  assert.equal(b.files.length, 1); assert.equal(b.rows.length, 2);
});

test("only codes D, E and G, only JPEG, at most 6 per record", () => {
  const b = backend();
  for (const code of ["A", "B", "X", "constructor"]) assert.throws(() => b.context.saveStopPhoto_(photo({ code })), /D, E, G/);
  assert.throws(() => b.context.saveStopPhoto_(photo({ data: "data:text/html;base64,AAAA" })), /Invalid photo/);
  for (let i = 0; i < 6; i++) b.context.saveStopPhoto_(photo({ key: "key-000000" + i, code: "G" }));
  assert.throws(() => b.context.saveStopPhoto_(photo({ key: "key-0000009", code: "G" })), /At most 6/);
  assert.equal(b.context.saveStopPhoto_(photo({ key: "key-0000010", code: "E" })).code, "E");
});

test("before Drive is allowed photos go to the photo sheet; setupStopPhotos moves them once", () => {
  const b = backend({ driveReady: false });
  assert.match(b.context.saveStopPhoto_(photo()).photoId, /^sp-/); assert.equal(b.files.length, 0);
  b.state.driveReady = true; b.context.setupStopPhotos();
  const row = b.context.getStopPhotos_({ date: "2026-12-23", shift: "day" })[0];
  assert.equal(row.photoId, "drive1"); assert.match(row.link, /drive1/);
  b.context.setupStopPhotos(); assert.equal(b.files.length, 1);
});
