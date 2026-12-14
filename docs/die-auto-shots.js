// Auto shot counting: every 2-hour time-sheet submission that names a Tooling No. is turned into
// shots (pieces ÷ cavity) by the Apps Script (sheet "tooling_shots"). This script adds those shots
// to each die's counter, so PM due / near-due work without typing shots by hand, and lists them.
// Auto shots are not written into db.shots: they come from the server each time, so they never
// conflict with the shared die data sync.
(function () {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const CACHE = "jrtl_die_auto_shots_v1";
  const REFRESH_MS = 5 * 60 * 1000;
  const key = (s) => String(s || "").normalize("NFKC").toUpperCase().replace(/[^0-9A-Z]/g, "");
  const num = (v) => Number(v) || 0;
  const fmtN = (v) => Number(v || 0).toLocaleString("en-US");
  const escH = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const dmy = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? d.split("-").reverse().join("/") : d || "");

  let rows = [];
  let byKey = new Map();
  let loadedAt = "";
  let failed = false;
  let showAll = false;

  function setRows(list) {
    rows = (Array.isArray(list) ? list : []).filter((r) => r && r.toolingNo && num(r.shots) > 0);
    byKey = new Map();
    rows.forEach((r) => { const k = key(r.toolingNo); byKey.set(k, (byKey.get(k) || 0) + num(r.shots)); });
  }

  try { const c = JSON.parse(localStorage.getItem(CACHE) || "null"); if (c && Array.isArray(c.rows)) { setRows(c.rows); loadedAt = c.at || ""; } } catch {}

  // Shots of one die = the auto shots of every Tooling No. in its tooling group (same Die No.).
  function autoShotsFor(d) {
    if (!d || typeof toolingMembers !== "function") return 0;
    const seen = new Set();
    let sum = 0;
    toolingMembers(d).forEach((m) => { const k = key(m.dieNo); if (k && !seen.has(k)) { seen.add(k); sum += byKey.get(k) || 0; } });
    return sum;
  }
  window.dieAutoShotsFor = autoShotsFor;

  if (typeof total === "function" && !total.__autoShots) {
    const manualTotal = total;
    // eslint-disable-next-line no-global-assign
    total = function (d) { return manualTotal(d) + autoShotsFor(d); };
    total.__autoShots = true;
  }

  function dieKeys() {
    const map = new Map();
    (window.db?.dies || (typeof db !== "undefined" ? db.dies : []) || []).forEach((d) => { const k = key(d.dieNo); if (k && !map.has(k)) map.set(k, d); });
    return map;
  }

  function panel() {
    let el = document.getElementById("autoShotPanel");
    if (el) return el;
    const host = document.getElementById("shots");
    if (!host) return null;
    el = document.createElement("div");
    el.className = "panel";
    el.id = "autoShotPanel";
    host.insertBefore(el, host.firstChild);
    el.addEventListener("click", (e) => {
      if (e.target.closest("[data-auto-refresh]")) load();
      if (e.target.closest("[data-auto-more]")) { showAll = !showAll; draw(); }
    });
    return el;
  }

  function draw() {
    const el = panel();
    if (!el) return;
    const dies = dieKeys();
    const groups = new Map();
    rows.forEach((r) => {
      const k = key(r.toolingNo);
      const g = groups.get(k) || { toolingNo: r.toolingNo, shots: 0, pieces: 0, last: "", die: dies.get(k) };
      g.shots += num(r.shots);
      g.pieces += num(r.goodQty) + num(r.ngQty) + num(r.testQty);
      if ((r.productionDate || "") > g.last) g.last = r.productionDate;
      groups.set(k, g);
    });
    const list = [...groups.values()].sort((a, b) => b.shots - a.shots);
    const unmatched = list.filter((g) => !g.die);
    const recent = rows.slice().sort((a, b) => String(b.submittedAt || b.productionDate).localeCompare(String(a.submittedAt || a.productionDate)));
    const shown = showAll ? recent : recent.slice(0, 30);
    const totalShots = list.reduce((s, g) => s + g.shots, 0);
    const status = failed
      ? "โหลดไม่สำเร็จ ใช้ข้อมูลล่าสุดที่เก็บไว้ / Load failed, showing the last saved data"
      : loadedAt ? `อัปเดต / Updated ${new Date(loadedAt).toLocaleString("th-TH")}` : "กำลังโหลด… / Loading…";
    el.innerHTML = `
      <div class="auto-shot-head">
        <h2>ยอดปั๊มอัตโนมัติจากใบลงเวลา / Auto shots from the time sheet</h2>
        <button type="button" class="secondary" data-auto-refresh>รีเฟรช / Refresh</button>
      </div>
      <p class="muted">นับจากใบลงเวลา 2 ชม. ทุกครั้งที่ส่งยอด: Shots = (ดี + NG + ทดลอง) ÷ คาวิตี้ แล้วรวมเข้ายอดของแม่พิมพ์ตาม Tooling No. โดยอัตโนมัติ · ไม่ต้องกรอกซ้ำด้านล่าง ใช้ช่องด้านล่างเฉพาะงานที่ไม่ได้ลงใบลงเวลา<br>
      Counted from every 2-hour time-sheet submission: Shots = (good + NG + test) ÷ cavity, added to the die with the same Tooling No. · Do not enter these again below; use the form below only for work not in the time sheet.</p>
      <div class="auto-shot-kpis">
        <div><b>${fmtN(totalShots)}</b><span>Shots รวม / Total shots</span></div>
        <div><b>${fmtN(list.length)}</b><span>แม่พิมพ์ที่ใช้งาน / Dies used</span></div>
        <div><b>${fmtN(rows.length)}</b><span>รอบที่ส่ง / Submissions</span></div>
        <div class="${unmatched.length ? "warn" : ""}"><b>${fmtN(unmatched.length)}</b><span>ไม่พบในทะเบียน / Not in register</span></div>
      </div>
      <small class="muted" role="status">${escH(status)}</small>
      ${unmatched.length ? `<div class="notice auto-shot-unmatched">Tooling No. ที่ไม่พบใน Die No. ของทะเบียน (ยอดยังไม่ถูกนับ) / Tooling Nos. not found in the die register (not counted yet): ${unmatched.map((g) => `<b>${escH(g.toolingNo)}</b> (${fmtN(g.shots)})`).join(", ")}</div>` : ""}
      <h3>รวมตามแม่พิมพ์ / By die</h3>
      <div class="tablewrap"><table><thead><tr><th>Tooling No.</th><th>Part No.</th><th>Shots อัตโนมัติ / Auto shots</th><th>ชิ้นงาน / Pieces</th><th>ผลิตล่าสุด / Last run</th></tr></thead><tbody>
      ${list.map((g) => `<tr><td><b>${escH(g.toolingNo)}</b></td><td>${g.die ? escH(typeof toolingMembers === "function" ? toolingMembers(g.die).map((m) => m.partNo).filter(Boolean).join(", ") : g.die.partNo) : '<span class="muted">ไม่พบ / Not found</span>'}</td><td>${fmtN(g.shots)}</td><td>${fmtN(g.pieces)}</td><td>${escH(dmy(g.last))}</td></tr>`).join("") || '<tr><td colspan="5" class="muted">ยังไม่มียอดจากใบลงเวลา / No time-sheet shots yet</td></tr>'}
      </tbody></table></div>
      <h3>รายการล่าสุด / Latest submissions</h3>
      <div class="tablewrap"><table><thead><tr><th>วันที่ / Date</th><th>กะ / Shift</th><th>เครื่อง / Machine</th><th>Part No.</th><th>Step</th><th>Tooling No.</th><th>ชิ้นงาน / Pieces</th><th>คาวิตี้ / Cavity</th><th>Shots</th><th>ผู้กรอก / Entered by</th></tr></thead><tbody>
      ${shown.map((r) => `<tr><td>${escH(dmy(r.productionDate))}</td><td>${r.shift === "night" ? "กลางคืน / Night" : "กลางวัน / Day"}</td><td>${escH(r.machineName)}</td><td>${escH(r.partNo)}</td><td>${escH(r.step)}</td><td>${escH(r.toolingNo)}</td><td>${fmtN(num(r.goodQty) + num(r.ngQty) + num(r.testQty))}</td><td>${fmtN(r.cavityQty)}</td><td><b>${fmtN(r.shots)}</b></td><td>${escH(r.entryUser)}</td></tr>`).join("") || '<tr><td colspan="10" class="muted">ยังไม่มีรายการ / No submissions yet</td></tr>'}
      </tbody></table></div>
      ${recent.length > 30 ? `<button type="button" class="secondary" data-auto-more>${showAll ? "แสดงน้อยลง / Show less" : `แสดงทั้งหมด ${fmtN(recent.length)} รายการ / Show all`}</button>` : ""}`;
  }

  function rerender() {
    try { if (typeof render === "function") render(); } catch (e) { console.warn("die-auto-shots render", e); }
    draw();
  }

  async function load() {
    try {
      const res = await fetch(`${API}?action=toolingShots&_=${Date.now()}`, { cache: "no-store" });
      const data = await res.json();
      if (!data || !data.ok) throw new Error(data?.error || "toolingShots failed");
      setRows(data.shots);
      loadedAt = new Date().toISOString();
      failed = false;
      try { localStorage.setItem(CACHE, JSON.stringify({ at: loadedAt, rows })); } catch {}
    } catch (e) {
      failed = true;
      console.warn("die-auto-shots", e);
    }
    rerender();
  }

  if (!document.getElementById("auto-shot-style")) {
    const st = document.createElement("style");
    st.id = "auto-shot-style";
    st.textContent = `
      #autoShotPanel .auto-shot-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}
      #autoShotPanel .auto-shot-head h2{margin:0}
      #autoShotPanel h3{margin:16px 0 6px;font-size:15px}
      #autoShotPanel .auto-shot-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px;margin:10px 0 6px}
      #autoShotPanel .auto-shot-kpis div{border:1px solid #d7e0ea;border-radius:10px;padding:8px 10px;background:#f7fafd}
      #autoShotPanel .auto-shot-kpis div.warn{border-color:#e2b04a;background:#fff8e6}
      #autoShotPanel .auto-shot-kpis b{display:block;font-size:22px}
      #autoShotPanel .auto-shot-kpis span{font-size:12px;color:#5b6b7c}
      #autoShotPanel .auto-shot-unmatched{margin-top:8px}`;
    document.head.appendChild(st);
  }

  rerender();
  load();
  setInterval(load, REFRESH_MS);
})();
