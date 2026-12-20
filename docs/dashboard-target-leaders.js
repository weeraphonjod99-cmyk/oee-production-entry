// Dashboard section "who hit the target": the parts (jobs), machines and people with the highest output against
// target, for a day, month, quarter or year. Data: Apps Script action=productionDaily (logs per date × shift ×
// machine × Part No. with their target, plus peopleRows from the time sheet: each sender's output, and a target
// of their run minutes × the log row's target rate). Attainment = (good + NG) ÷ target.
(() => {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const ID = "pd-target-leaders", CACHE = "jrtl-target-leaders-data-v1", PREF = "jrtl-target-leaders-view-v1";
  const TOP = 10;
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (v) => Math.round(v || 0).toLocaleString("en-US");
  const pctTxt = (p) => p == null ? "—" : `${Math.round(p * 100)}%`;
  const state = Object.assign({ period: "month", key: "", shift: "" }, (() => { try { return JSON.parse(localStorage.getItem(PREF) || "{}"); } catch { return {}; } })());
  const save = () => { try { localStorage.setItem(PREF, JSON.stringify(state)); } catch {} };
  let data = null, loading = false, loadedAt = 0, root = null;

  // ---------- periods ----------
  const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const EN_MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const keyOf = (date, p) => p === "day" ? date : p === "month" ? date.slice(0, 7) : p === "quarter" ? `${date.slice(0, 4)}-Q${Math.floor((+date.slice(5, 7) - 1) / 3) + 1}` : date.slice(0, 4);
  const labelOf = (k, p) => {
    if (p === "day") { const [y, m, d] = k.split("-"); return `${d}/${m}/${y}`; }
    if (p === "month") { const [y, m] = k.split("-"); return `${TH_MONTH[+m - 1]} / ${EN_MONTH[+m - 1]} ${y}`; }
    if (p === "quarter") return `ไตรมาส / Q${k.slice(-1)} ${k.slice(0, 4)}`;
    return `ปี / Year ${k}`;
  };
  const keysWithData = () => { if (!data) return []; const set = new Set(data.rows.map((r) => keyOf(r[0], state.period))); return [...set].sort(); };

  // Older records keep an older machine name (SW5 CU, SW7 LC 600): the machine list's current name and its aliases join them.
  const mKey = (v) => String(v || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  let canon = new Map();
  const machineName = (n) => canon.get(mKey(n)) || n || "—";
  fetch("./assets/machine-time-sheet-machines.csv", { cache: "no-store" }).then((r) => r.text()).then((csv) => {
    const lines = csv.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean), head = lines.shift().split(",");
    const ni = head.indexOf("name"), ai = head.indexOf("aliases");
    lines.forEach((l) => { const c = l.split(","); const name = c[ni]; if (!name) return; [name, ...String(c[ai] || "").split("|")].forEach((a) => { if (mKey(a)) canon.set(mKey(a), name); }); });
    render();
  }).catch(() => {});

  // ---------- ranking ----------
  function rank(rows, nameOf, extra) {
    const map = new Map();
    for (const r of rows) {
      const id = extra.id(r); if (id == null || id < 0) continue;
      const name = nameOf(id);
      let x = map.get(name); if (!x) map.set(name, x = { id, name, out: 0, target: 0, run: 0, machines: new Set() });
      x.out += extra.out(r); x.target += extra.target(r); x.run += extra.run(r); x.machines.add(r[2]);
    }
    return [...map.values()].filter((x) => x.target > 0).map((x) => ({ ...x, pct: x.out / x.target }))
      .sort((a, b) => b.pct - a.pct || b.out - a.out);
  }
  function compute() {
    const inKey = (r) => keyOf(r[0], state.period) === state.key && (!state.shift || r[1] === state.shift);
    const rows = data.rows.filter(inKey), prow = (data.peopleRows || []).filter(inKey);
    const logOf = { out: (r) => r[4] + r[5], target: (r) => r[9], run: (r) => r[8] };
    const partName = (i) => { const [no, name] = data.parts[i] || []; return name && name !== no ? `${no} · ${name}` : String(no || "—"); };
    return {
      parts: rank(rows, partName, { id: (r) => r[3], ...logOf }),
      machines: rank(rows, (i) => machineName(data.machines[i]), { id: (r) => r[2], ...logOf }),
      people: rank(prow, (i) => (data.people || [])[i] || "—", { id: (r) => r[4], out: (r) => r[5], target: (r) => r[7], run: (r) => r[6] }),
    };
  }

  // ---------- drawing ----------
  // Status of a ranked item: on target ≥ 100%, close 85–99%, below 85%. Shown with a sign and the %, never colour alone.
  const status = (p) => p >= 1 ? ["good", "✓"] : p >= 0.85 ? ["warn", "●"] : ["bad", "▼"];
  function listHtml(list, kind, open) {
    if (!list.length) return `<p class="tl-empty">ยังไม่มีข้อมูลที่มีเป้าในช่วงนี้ / No data with a target in this period</p>`;
    const shown = open ? list : list.slice(0, TOP);
    const scale = Math.min(2, Math.max(1.2, ...shown.map((x) => x.pct)));
    const ref = (1 / scale) * 100;
    return `<ol class="tl-list">${shown.map((x, i) => {
      const [st, sign] = status(x.pct), w = Math.min(100, (x.pct / scale) * 100);
      const tip = `${x.name}\nยอด / Output ${fmt(x.out)} · เป้า / Target ${fmt(x.target)} · ${pctTxt(x.pct)}\nเวลาผลิต / Run ${(x.run / 60).toFixed(1)} ชม. / h${kind !== "machines" ? ` · ${x.machines.size} เครื่อง / machines` : ""}`;
      return `<li class="tl-row" title="${esc(tip)}"><span class="tl-rank">${i + 1}</span><span class="tl-name">${esc(x.name)}</span>
        <span class="tl-track"><i class="tl-bar tl-${st}" style="width:${w.toFixed(1)}%"></i><i class="tl-ref" style="left:${ref.toFixed(1)}%"></i></span>
        <span class="tl-val"><b>${sign} ${pctTxt(x.pct)}</b><small>${fmt(x.out)} / ${fmt(x.target)}</small></span></li>`;
    }).join("")}</ol>${list.length > TOP ? `<button type="button" class="tl-more" data-more="${kind}">${open ? "แสดง 10 อันดับ / Show top 10" : `แสดงทั้งหมด ${list.length} รายการ / Show all ${list.length}`}</button>` : ""}`;
  }
  const opened = new Set();
  function render() {
    if (!root) return;
    const body = root.querySelector(".tl-body");
    if (!data) { body.innerHTML = `<p class="tl-empty">${loading ? "กำลังโหลด… อาจใช้เวลาราว 1 นาทีครั้งแรก / Loading… the first load can take about a minute" : "โหลดข้อมูลไม่ได้ กด รีเฟรช / Could not load — press Refresh"}</p>`; return; }
    const keys = keysWithData();
    if (!keys.includes(state.key)) state.key = keys[keys.length - 1] || "";
    const at = keys.indexOf(state.key);
    root.querySelector(".tl-label").textContent = state.key ? labelOf(state.key, state.period) : "—";
    root.querySelector('[data-nav="-1"]').disabled = at <= 0;
    root.querySelector('[data-nav="1"]').disabled = at < 0 || at >= keys.length - 1;
    root.querySelectorAll("[data-period]").forEach((b) => b.classList.toggle("on", b.dataset.period === state.period));
    root.querySelector(".tl-shift").value = state.shift;
    const c = compute();
    const on = (l) => l.filter((x) => x.pct >= 1).length;
    const card = (kind, title, sub, list) => `<article class="tl-card"><header><h3>${title}</h3><span class="tl-count"><b>${on(list)}</b> / ${list.length} ได้เป้า / on target</span></header><p class="tl-sub">${sub}</p>${listHtml(list, kind, opened.has(kind))}</article>`;
    body.innerHTML = `<div class="tl-legend"><span><i class="tl-good"></i>✓ ได้เป้า ≥ 100% / On target</span><span><i class="tl-warn"></i>● 85–99%</span><span><i class="tl-bad"></i>▼ ต่ำกว่า 85% / Below 85%</span><span><i class="tl-refkey"></i>เส้นเป้า 100% / Target line</span></div>
      <div class="tl-grid">
        ${card("parts", "งานที่ได้เป้ามากที่สุด / Top parts", "Part No. เรียงตาม % ยอดเทียบเป้า (รวมทุกเครื่อง) / Parts ranked by output vs target (all machines)", c.parts)}
        ${card("machines", "เครื่องที่ได้เป้า / Machines", "เครื่องเรียงตาม % ยอดเทียบเป้า / Machines ranked by output vs target", c.machines)}
        ${card("people", "คนที่ได้เป้า / People", "ผู้ส่งยอดในใบลงเวลา: ยอดของช่วงที่ส่ง เทียบเป้าตามนาทีเดินเครื่อง / Time-sheet senders: output of the slots they sent vs target for their run minutes", c.people)}
      </div>
      <p class="tl-note">เป้า = เป้าเดียวกับรายงาน OEE (ความเร็วตาม Capacity × เวลาผลิต) · ยอด = ดี + NG · ชี้ที่แถวเพื่อดูรายละเอียด / Target = the OEE report target (Capacity speed × production time) · Output = good + NG · hover a row for detail${loadedAt ? ` · ข้อมูล / Data ${new Date(loadedAt).toLocaleString("th-TH", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}` : ""}</p>`;
  }

  // ---------- data ----------
  try { const c = JSON.parse(localStorage.getItem(CACHE) || "null"); if (c?.data?.rows) { data = c.data; loadedAt = c.at; } } catch {}
  async function load(refresh) {
    if (loading) return; loading = true; render();
    try {
      const url = new URL(API); url.searchParams.set("action", "productionDaily"); if (refresh) url.searchParams.set("refresh", "1");
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 330000);
      let ans; try { ans = await (await fetch(url, { cache: "no-store", signal: ctl.signal })).json(); } finally { clearTimeout(t); }
      if (!ans || ans.ok === false || !Array.isArray(ans.rows)) throw new Error(ans?.error || "load");
      data = { machines: ans.machines, parts: ans.parts, rows: ans.rows, people: ans.people || [], peopleRows: ans.peopleRows || [] };
      loadedAt = Date.now();
      try { localStorage.setItem(CACHE, JSON.stringify({ at: loadedAt, data })); } catch {}
    } catch {} finally { loading = false; render(); }
  }

  // ---------- section ----------
  function build() {
    const el = document.createElement("section");
    el.id = ID; el.className = "pd-2h-monitor pd-target-leaders";
    el.innerHTML = `<header class="pd2h-head"><div><h2>สรุปผู้ทำได้ตามเป้า / Target leaders</h2>
        <p>งาน เครื่อง และคน ที่ทำยอดได้เทียบเป้าสูงสุด ราย วัน · เดือน · ไตรมาส · ปี / Parts, machines and people with the highest output vs target by day, month, quarter or year</p></div>
        <button type="button" class="pd2h-full tl-refresh">รีเฟรช / Refresh</button></header>
      <div class="tl-controls">
        <div class="tl-seg" role="group" aria-label="ช่วงเวลา / Period"><button type="button" data-period="day">วัน / Day</button><button type="button" data-period="month">เดือน / Month</button><button type="button" data-period="quarter">ไตรมาส / Quarter</button><button type="button" data-period="year">ปี / Year</button></div>
        <div class="tl-nav"><button type="button" data-nav="-1" aria-label="ก่อนหน้า / Previous">‹</button><strong class="tl-label">—</strong><button type="button" data-nav="1" aria-label="ถัดไป / Next">›</button></div>
        <label class="tl-shift-l"><span>กะ / Shift</span><select class="tl-shift"><option value="">ทุกกะ / All</option><option value="d">กลางวัน / Day</option><option value="n">กลางคืน / Night</option></select></label>
      </div>
      <div class="tl-body"></div>`;
    el.addEventListener("click", (e) => {
      const p = e.target.closest("[data-period]"); if (p) { state.period = p.dataset.period; state.key = ""; save(); render(); return; }
      const n = e.target.closest("[data-nav]"); if (n) { const keys = keysWithData(), i = keys.indexOf(state.key) + Number(n.dataset.nav); if (keys[i]) { state.key = keys[i]; save(); render(); } return; }
      const m = e.target.closest("[data-more]"); if (m) { const k = m.dataset.more; opened.has(k) ? opened.delete(k) : opened.add(k); render(); return; }
      if (e.target.closest(".tl-refresh")) void load(true);
    });
    el.querySelector(".tl-shift").addEventListener("change", (e) => { state.shift = e.target.value; save(); render(); });
    return el;
  }
  const addNavLink = () => {
    const nav = document.getElementById("pd-nav");
    if (!nav || nav.querySelector(`a[href="#${ID}"]`)) return;
    const a = document.createElement("a"); a.href = `#${ID}`; a.textContent = "ได้เป้า / Target leaders";
    const after = nav.querySelector('a[href="#pd-analytics"]'); if (after) after.before(a); else nav.append(a);
  };
  let started = false;
  const refresh = () => {
    const layout = document.querySelector(".dashboard-layout");
    if (!layout) return;
    if (!layout.querySelector(`:scope > #${ID}`)) {
      root = build(); layout.append(root); render();
      if (!started) {
        // Load when the section comes near the screen, so the dashboard does not wait on it.
        const go = () => { if (started) return; started = true; void load(false); };
        if ("IntersectionObserver" in window) { const io = new IntersectionObserver((l) => { if (l.some((x) => x.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: "300px" }); io.observe(root); } else go();
      }
    }
    addNavLink();
  };
  setInterval(() => { if (!document.hidden) refresh(); }, 2000);
  refresh();
})();
