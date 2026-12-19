import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

test("latest submissions are grouped by submission, newest first, with summed output", () => {
  const app = vm.createContext({});
  vm.runInContext(readFileSync(new URL("../google-sheet/Code.gs", import.meta.url), "utf8"), app);
  vm.runInContext(readFileSync(new URL("../google-sheet/RecentSubmissions.gs", import.meta.url), "utf8"), app);
  const H = vm.runInContext("SHIFT_BLOCK_HEADERS", app);
  const row = (o) => H.map((h) => String(o[h] ?? ""));
  const data = [H.slice(),
    row({ submissionId: "a", machineName: "2# MHS-80T", startTime: "08:00", endTime: "09:00", activityCode: "A", goodQty: "1,000", ngQty: "2", minutes: "60", entryUser: "x", submittedAt: "2026-12-19 10:01" }),
    row({ submissionId: "a", machineName: "2# MHS-80T", startTime: "09:00", endTime: "10:00", activityCode: "B", goodQty: "0", minutes: "60", submittedAt: "2026-12-19 10:01" }),
    row({ submissionId: "b", machineName: "SW7 LC/NLC BOX", startTime: "08:00", endTime: "10:00", activityCode: "A", goodQty: "120", minutes: "120", submittedAt: "2026-12-19 10:05" })];
  const sheet = { getLastRow: () => data.length, getLastColumn: () => H.length, getRange: (r, c, n, w) => ({ getDisplayValues: () => data.slice(r - 1, r - 1 + n).map((x) => x.slice(c - 1, c - 1 + w)) }) };
  const out = app.recentSubmissionsFrom_(sheet, 400, 30);
  assert.equal(out.map((s) => s.id).join(","), "b,a");
  assert.equal(out[1].goodQty, 1000); assert.equal(out[1].ngQty, 2); assert.equal(out[1].minutes, 120);
  assert.equal(`${out[1].start}-${out[1].end}`, "08:00-10:00"); assert.equal(out[1].codes.join(""), "AB");
});
