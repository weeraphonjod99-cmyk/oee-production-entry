import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const load = () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(new URL("../docs/shift-slots.js", import.meta.url), "utf8"), { window });
  const S = window.JRTL_SHIFT_SLOTS, plain = (v) => JSON.parse(JSON.stringify(v));
  return { ...S, slots: (x) => plain(S.slots(x)), place: (r, x) => plain(S.place(r, x)) };
};

test("day and night report slots", () => {
  const S = load();
  assert.deepEqual(S.slots("day").map((s) => s.label), ["08:00–10:00", "10:00–12:00", "13:00–15:00", "15:00–17:00", "17:30–20:00"]);
  assert.deepEqual(S.slots("night").map((s) => s.label), ["20:00–22:00", "22:00–00:00", "01:00–03:00", "03:00–05:00", "05:30–08:00"]);
  assert.equal(S.slots("day").reduce((a, s) => a + s.len, 0), 630);
  assert.equal(S.slots("night").reduce((a, s) => a + s.len, 0), 630);
  // Breaks belong to the next slot.
  assert.equal(S.indexOf("12:15", "day"), 2);
  assert.equal(S.indexOf("17:10", "day"), 4);
  assert.equal(S.indexOf("00:30", "night"), 2);
  assert.equal(S.indexOf("05:10", "night"), 4);
  assert.equal(S.indexOf("07:59", "night"), 4);
  assert.equal(S.indexOf("20:00", "day"), -1);
});

test("older 2-hour records are placed by their own time and split at slot edges", () => {
  const S = load();
  assert.deepEqual(S.place({ block: "12:00–14:00", startTime: "12:00", endTime: "14:00" }, "day"), [{ i: 2, frac: 1 }]);
  assert.deepEqual(S.place({ block: "14:00–16:00", startTime: "14:00", endTime: "16:00" }, "day"), [{ i: 2, frac: 0.5 }, { i: 3, frac: 0.5 }]);
  assert.deepEqual(S.place({ block: "16:00–18:00", startTime: "16:00", endTime: "18:00" }, "day"), [{ i: 3, frac: 0.5 }, { i: 4, frac: 0.5 }]);
  assert.deepEqual(S.place({ block: "22:00–00:00", startTime: "22:00", endTime: "00:00" }, "night"), [{ i: 1, frac: 1 }]);
  assert.deepEqual(S.place({ block: "02:00–04:00", startTime: "02:00", endTime: "04:00" }, "night"), [{ i: 2, frac: 0.5 }, { i: 3, frac: 0.5 }]);
  assert.deepEqual(S.place({ block: "10:00–12:00" }, "day"), [{ i: 1, frac: 1 }]);
});
