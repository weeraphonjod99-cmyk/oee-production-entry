import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// Runs the wording part of docs/lang.js with the real label files.
const read = (f) => readFileSync(new URL("../docs/" + f, import.meta.url), "utf8");
function load(lang) {
  const window = { addEventListener() {} };
  window.top = window;
  const type = () => ({ prototype: {} });
  const ctx = vm.createContext({ window, URL, URLSearchParams, WeakMap, location: { search: "", pathname: "/production-tv" }, localStorage: { getItem: () => null },
    document: { currentScript: { src: "https://x/lang.js" }, readyState: "complete" }, Node: type(), CharacterData: type(), HTMLElement: type(), Element: type() });
  vm.runInContext(read("lang-pairs.js"), ctx); vm.runInContext(read("lang-words.js"), ctx);
  vm.runInContext(read("lang.js").replace("window.JRTL_LANG = {", "window.JRTL_LANG = { force: (v) => { build(); lang = v; },"), ctx);
  window.JRTL_LANG.force(lang);
  return window.JRTL_LANG.translate;
}
const both = load("both"), th = load("th"), en = load("en"), zh = load("zh");
const check = (text, t, e, z) => assert.deepEqual([both(text), th(text), en(text), zh(text)], [text, t, e, z]);

test("a label is shown in the chosen language, and as written by default", () => {
  check("ภาพรวม / Dashboard", "ภาพรวม", "Dashboard", "看板");
  check("🖨 พิมพ์ / Print", "🖨 พิมพ์", "🖨 Print", "🖨 打印");
  check("ไม่มี Downtime", "ไม่มี Downtime", "No downtime", "无停机");
});
test("values next to a label stay", () => {
  check("งานดี / Good 1,234 ชิ้น / pcs", "งานดี 1,234 ชิ้น", "Good 1,234 pcs", "良品 1,234 件");
  check("เครื่อง / Machine Door NLC · กะกลางวัน / Day", "เครื่อง Door NLC · กะกลางวัน", "Machine Door NLC · Day", "设备 Door NLC · 白班");
  check("ลาออก ธ.ค. 69 / Leavers ธ.ค. 69", "ลาออก ธ.ค. 69", "Leavers Dec 69", "离职 12月 69");
});
test("numbers in the banner of the time sheet stay", () => {
  check("⚠ กะที่แล้วยังส่งไม่ครบ / Previous shift not complete 2/4 ช่วง / blocks", "⚠ กะที่แล้วยังส่งไม่ครบ 2/4 ช่วง", "⚠ Previous shift not complete 2/4 blocks", "⚠ 上一班未提交完整 2/4 时段");
  check("กลางวัน / Day 08:00–20:00", "กลางวัน 08:00–20:00", "Day 08:00–20:00", "白班 08:00–20:00");
  check("เวลาผลิต / Run 32.8 ชม. / h", "เวลาผลิต 32.8 ชม.", "Run 32.8 h", "运行 32.8 小时");
});
test("data is never changed or dropped", () => {
  for (const f of [th, en, zh]) for (const data of ["สมชาย ใจดี", "ดี", "BRU123 / BRU456", "งานพิเศษ / Input Connector", "Bending #1", "ชิ้นงานมีครีบ DIE แตก", "SW#2 Spot"]) assert.equal(f(data), data);
});
test("every line of lang-words.js is complete", () => {
  const rows = read("lang-words.js").split("String.raw`")[1].split("`;")[0].trim().split("\n").filter(Boolean);
  assert.ok(rows.length > 1300);
  for (const r of rows) { const w = r.split(" => "); assert.ok((w.length === 2 || w.length === 3) && w.every((x) => x.trim()), r); assert.equal(/[\u0E00-\u0E7F]/.test(w[0]), w.length === 3, r); }
});
