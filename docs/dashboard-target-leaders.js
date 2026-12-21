// Dashboard section "who hit the target": the parts (jobs), machines and people with the highest output against
// target, for a day, week, month, quarter or year. The challenge board ranks people (or machines) with their
// photo, rank change against the previous period and the days they reached the target. Data: Apps Script action=productionDaily (logs per date × shift ×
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
  const state = Object.assign({ period: "month", key: "", shift: "", cmpKind: "people", cmpMetric: "pct", chKind: "people" }, (() => { try { return JSON.parse(localStorage.getItem(PREF) || "{}"); } catch { return {}; } })());
  const save = () => { try { localStorage.setItem(PREF, JSON.stringify(state)); } catch {} };
  let data = null, loading = false, loadedAt = 0, root = null;

  // ---------- periods ----------
  const TH_MONTH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const EN_MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  // A week runs Monday to Sunday; its key is the Monday's date.
  const mondayOf = (date) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
  const plusDays = (date, n) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const isoWeekNo = (monday) => { const d = new Date(`${plusDays(monday, 3)}T00:00:00Z`), jan1 = Date.UTC(d.getUTCFullYear(), 0, 1); return Math.floor((d - jan1) / 864e5 / 7) + 1; };
  const keyOf = (date, p) => p === "day" ? date : p === "week" ? mondayOf(date) : p === "month" ? date.slice(0, 7) : p === "quarter" ? `${date.slice(0, 4)}-Q${Math.floor((+date.slice(5, 7) - 1) / 3) + 1}` : date.slice(0, 4);
  const labelOf = (k, p) => {
    if (p === "day") { const [y, m, d] = k.split("-"); return `${d}/${m}/${y}`; }
    if (p === "week") { const end = plusDays(k, 6), dm = (x) => `${x.slice(8, 10)}/${x.slice(5, 7)}`; return `สัปดาห์ / Week ${isoWeekNo(k)} · ${dm(k)}–${dm(end)}/${end.slice(0, 4)}`; }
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

  // ---------- people photos ----------
  // The time sheet keeps the sender's name as typed ("นายวีระกร อุดทังไข (68034)", "สุชาติ"). It is matched to
  // the people system roster (action=staffRoster) by ID, then by full name, then by a first name or nickname
  // that only one employee has. A match gives the photo and joins spellings of the same person.
  const ROSTER = "jrtl-staff-roster-v1";
  let roster = [], personMemo = new Map();
  const squash = (v) => String(v || "").replace(/[\s\u200b]+/g, "");
  const noTitle = (v) => String(v || "").replace(/^\s*(นางสาว|นาย|นาง|น\.ส\.|Mr\.?|Mrs\.?|Ms\.?)\s*/i, "").trim();
  function setRoster(list) {
    roster = Array.isArray(list) ? list : [];
    personMemo = new Map();
  }
  try { const c = JSON.parse(localStorage.getItem(ROSTER) || "null"); if (c?.people) setRoster(c.people); } catch {}
  async function loadRoster() {
    try {
      const url = new URL(API); url.searchParams.set("action", "staffRoster");
      const ans = await (await fetch(url, { cache: "no-store" })).json();
      if (Array.isArray(ans?.people) && ans.people.length) { setRoster(ans.people); try { localStorage.setItem(ROSTER, JSON.stringify({ at: Date.now(), people: ans.people })); } catch {} render(); }
    } catch {}
  }
  function person(raw) {
    raw = String(raw || "—");
    if (personMemo.has(raw)) return personMemo.get(raw);
    const idm = /\(([^()]+)\)\s*$/.exec(raw), base = raw.replace(/\s*\([^()]*\)\s*$/, "");
    const first = noTitle(base).split(/\s+/)[0] || "";
    let e = idm ? roster.find((x) => String(x.id) === idm[1].trim()) : null;
    if (!e) e = roster.find((x) => squash(x.name) === squash(base)) || roster.find((x) => squash(noTitle(x.name)) === squash(noTitle(base)));
    if (!e && first) { const m = roster.filter((x) => noTitle(x.name).split(/\s+/)[0] === first || (x.nickname && x.nickname === first)); if (m.length === 1) e = m[0]; }
    const out = e ? { name: `${noTitle(e.name)}${e.nickname ? ` (${e.nickname})` : ""}`, photo: String(e.photoUrl || "").replace(/([?&]sz=)w\d+/, "$1w160"), section: e.section || "" } : { name: raw, photo: "", section: "" };
    personMemo.set(raw, out);
    photoByName.set(out.name, out.photo);
    return out;
  }
  const photoByName = new Map();
  const initials = (n) => esc(noTitle(n).replace(/\(.*\)/, "").trim().slice(0, 2) || "?");
  function avatar(kind, name, cls = "") {
    const src = kind === "people" ? photoByName.get(name) : kind === "machines" ? (window.JRTL_MACHINE_PHOTO?.(name) || "") : "";
    if (kind === "parts") return "";
    const fb = kind === "machines" ? "⚙" : initials(name);
    return `<span class="tl-av ${cls}"><b>${fb}</b>${src ? `<img src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ""}</span>`;
  }

  // ---------- ranking ----------
  function rank(rows, nameOf, extra) {
    const map = new Map();
    for (const r of rows) {
      const id = extra.id(r); if (id == null || id < 0) continue;
      const name = nameOf(id);
      let x = map.get(name); if (!x) map.set(name, x = { id, name, out: 0, target: 0, run: 0, machines: new Set(), days: new Map() });
      const o = extra.out(r), t = extra.target(r);
      x.out += o; x.target += t; x.run += extra.run(r); x.machines.add(r[2]);
      const d = x.days.get(r[0]) || { o: 0, t: 0 }; d.o += o; d.t += t; x.days.set(r[0], d);
    }
    return [...map.values()].filter((x) => x.target > 0).map((x) => {
      const days = [...x.days.values()].filter((d) => d.t > 0);
      return { ...x, pct: x.out / x.target, daysOn: days.filter((d) => d.o >= d.t).length, daysAll: days.length };
    })
      .sort((a, b) => b.pct - a.pct || b.out - a.out);
  }
  function compute(key = state.key) {
    const inKey = (r) => keyOf(r[0], state.period) === key && (!state.shift || r[1] === state.shift);
    const rows = data.rows.filter(inKey), prow = (data.peopleRows || []).filter(inKey);
    const logOf = { out: (r) => r[4] + r[5], target: (r) => r[9], run: (r) => r[8] };
    const partName = (i) => { const [no, name] = data.parts[i] || []; return name && name !== no ? `${no} · ${name}` : String(no || "—"); };
    return {
      parts: rank(rows, partName, { id: (r) => r[3], ...logOf }),
      machines: rank(rows, (i) => machineName(data.machines[i]), { id: (r) => r[2], ...logOf }),
      people: rank(prow, (i) => person((data.people || [])[i]).name, { id: (r) => r[4], out: (r) => r[5], target: (r) => r[7], run: (r) => r[6] }),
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
      return `<li class="tl-row" title="${esc(tip)}"><span class="tl-rank">${i + 1}</span><span class="tl-name">${kind === "people" ? avatar(kind, x.name, "sm") : ""}${esc(x.name)}</span>
        <span class="tl-track"><i class="tl-bar tl-${st}" style="width:${w.toFixed(1)}%"></i><i class="tl-ref" style="left:${ref.toFixed(1)}%"></i></span>
        <span class="tl-val"><b>${sign} ${pctTxt(x.pct)}</b><small>${fmt(x.out)} / ${fmt(x.target)}</small></span></li>`;
    }).join("")}</ol>${list.length > TOP ? `<button type="button" class="tl-more" data-more="${kind}">${open ? "แสดง 10 อันดับ / Show top 10" : `แสดงทั้งหมด ${list.length} รายการ / Show all ${list.length}`}</button>` : ""}`;
  }

  // ---------- highest vs lowest ----------
  // One card comparing the best and the worst of people, machines or parts in the period: four stat tiles (highest,
  // lowest, the gap, the median), a strip with every item as a dot on one axis, and the top 5 beside the bottom 5 on
  // the same scale. Metric: % of target, or output pieces.
  const KINDS = { people: "คน / People", machines: "เครื่อง / Machines", parts: "งาน / Parts" };
  const METRICS = { pct: "% เทียบเป้า / % of target", out: "ยอด / Output" };
  function cmpHtml(c) {
    const kind = KINDS[state.cmpKind] ? state.cmpKind : "people", metric = METRICS[state.cmpMetric] ? state.cmpMetric : "pct";
    const val = (x) => metric === "pct" ? x.pct : x.out;
    const show = (v) => metric === "pct" ? pctTxt(v) : `${fmt(v)} ชิ้น / pcs`;
    const list = [...c[kind]].sort((a, b) => val(b) - val(a) || b.pct - a.pct);
    const seg = (key, opts, cur) => `<div class="tl-seg tl-seg-s" role="group">${Object.entries(opts).map(([k, t]) => `<button type="button" data-${key}="${k}" class="${k === cur ? "on" : ""}">${t}</button>`).join("")}</div>`;
    const head = `<header><h3>เปรียบเทียบ สูงสุด – ต่ำสุด / Highest vs lowest</h3><div class="tl-cmp-ctl">${seg("cmpk", KINDS, kind)}${seg("cmpm", METRICS, metric)}</div></header>
      <p class="tl-sub">เทียบคนที่ทำได้มากที่สุดกับน้อยที่สุดในช่วงที่เลือก (เฉพาะรายการที่มีเป้า) / The best and the worst in the selected period (items with a target only)</p>`;
    if (list.length < 2) return `<article class="tl-card tl-cmp">${head}<p class="tl-empty">ต้องมีอย่างน้อย 2 รายการ / At least 2 items are needed</p></article>`;
    const hi = list[0], lo = list[list.length - 1], vals = list.map(val).sort((a, b) => a - b);
    const mid = vals.length % 2 ? vals[(vals.length - 1) / 2] : (vals[vals.length / 2 - 1] + vals[vals.length / 2]) / 2;
    const gap = val(hi) - val(lo);
    const gapTxt = metric === "pct" ? `${Math.round(gap * 100)} จุด / pts` : `${fmt(gap)} ชิ้น / pcs`;
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const tile = (cls, label, main, sub) => `<div class="tl-tile ${cls}"><span>${label}</span><b>${main}</b><small>${esc(sub)}</small></div>`;
    const [hs, hsg] = status(hi.pct), [ls, lsg] = status(lo.pct);
    const tiles = `<div class="tl-tiles">
      ${tile("tl-t-hi", "▲ สูงสุด / Highest", `${metric === "pct" ? hsg + " " : ""}${show(val(hi))}`, hi.name)}
      ${tile("tl-t-lo", "▼ ต่ำสุด / Lowest", `${metric === "pct" ? lsg + " " : ""}${show(val(lo))}`, lo.name)}
      ${tile("", "↕ ส่วนต่าง / Gap", gapTxt, `เฉลี่ย / Average ${show(avg)}`)}
      ${tile("", "◆ ค่ากลาง / Median", show(mid), `${list.length} รายการ / items · ได้เป้า / on target ${list.filter((x) => x.pct >= 1).length}`)}</div>`;
    // Strip: every item as a dot on one axis, top 5 and bottom 5 outlined.
    const N = Math.min(5, Math.floor(list.length / 2)), top = list.slice(0, N), bottom = list.slice(-N).reverse();
    const max = Math.max(...vals, metric === "pct" ? 1.1 : 1) * 1.04;
    const pos = (v) => Math.max(0, Math.min(100, (v / max) * 100)).toFixed(2);
    const ticks = metric === "pct" ? [0, 0.5, 1, 1.5, 2, 2.5, 3].filter((t) => t <= max) : [0, max / 4, max / 2, (3 * max) / 4].map((t) => Math.round(t));
    const strip = `<div class="tl-strip" aria-label="การกระจาย / Spread">
      ${metric === "pct" ? `<i class="tl-strip-ref" style="left:${pos(1)}%"></i>` : ""}
      ${list.map((x, i) => { const [st] = status(x.pct), ring = i < N ? " tl-d-top" : i >= list.length - N ? " tl-d-bot" : "";
        return `<i class="tl-dot tl-${st}${ring}" style="left:${pos(val(x))}%;top:${8 + (i % 3) * 9}px" title="${esc(`${x.name}\n${show(val(x))} · ${fmt(x.out)} / ${fmt(x.target)} (${pctTxt(x.pct)})`)}"></i>`; }).join("")}
      <div class="tl-strip-ax">${ticks.map((t) => `<span style="left:${pos(t)}%">${metric === "pct" ? Math.round(t * 100) + "%" : fmt(t)}</span>`).join("")}</div></div>`;
    const scale = Math.max(...vals) || 1;
    const col = (title, items, cls) => `<div class="tl-cmp-col ${cls}"><h4>${title}</h4><ol class="tl-list">${items.map((x) => {
      const [st, sign] = status(x.pct), rankNo = list.indexOf(x) + 1;
      return `<li class="tl-row" title="${esc(`${x.name}\nยอด / Output ${fmt(x.out)} · เป้า / Target ${fmt(x.target)} · ${pctTxt(x.pct)}`)}"><span class="tl-rank">${rankNo}</span><span class="tl-name">${esc(x.name)}</span>
        <span class="tl-track"><i class="tl-bar tl-${st}" style="width:${((val(x) / scale) * 100).toFixed(1)}%"></i>${metric === "pct" ? `<i class="tl-ref" style="left:${((1 / scale) * 100).toFixed(1)}%"></i>` : ""}</span>
        <span class="tl-val"><b>${metric === "pct" ? sign + " " : ""}${metric === "pct" ? pctTxt(x.pct) : fmt(x.out)}</b><small>${metric === "pct" ? `${fmt(x.out)} / ${fmt(x.target)}` : `${sign} ${pctTxt(x.pct)}`}</small></span></li>`;
    }).join("")}</ol></div>`;
    return `<article class="tl-card tl-cmp">${head}${tiles}${strip}
      <div class="tl-cmp-cols">${col(`▲ สูงสุด ${N} อันดับ / Top ${N}`, top, "tl-c-top")}${col(`▼ ต่ำสุด ${N} อันดับ / Bottom ${N}`, bottom, "tl-c-bot")}</div>
      <p class="tl-sub tl-cmp-foot">จุด = 1 ${KINDS[kind]} · ขอบเขียว = สูงสุด ${N} · ขอบแดง = ต่ำสุด ${N} · แท่งทั้งสองฝั่งใช้สเกลเดียวกัน / Dot = one item · green ring = top ${N} · red ring = bottom ${N} · both sides share one scale</p></article>`;
  }
  // ---------- challenge board ----------
  // Who reached the target best in the period, with photos: a podium for the top 3, then every entry with its
  // rank change against the previous period that has data, and the days it reached the target.
  const MEDAL = ["🥇", "🥈", "🥉"];
  function challengeHtml(c, prev) {
    const kind = state.chKind === "machines" ? "machines" : "people";
    // Points: 1 for each day the output reached that day's target, added up over the period. Ties: % of target, then output.
    const byPoints = (l) => [...(l || [])].sort((a, b) => b.daysOn - a.daysOn || b.pct - a.pct || b.out - a.out);
    const list = byPoints(c[kind]), prevRank = new Map(byPoints(prev?.[kind]).map((x, i) => [x.name, i + 1]));
    const seg = `<div class="tl-seg tl-seg-s" role="group">${[["people", "คน / People"], ["machines", "เครื่อง / Machines"]].map(([k, t]) => `<button type="button" data-chk="${k}" class="${k === kind ? "on" : ""}">${t}</button>`).join("")}</div>`;
    const head = `<header><h3>🏆 แข่งขันทำยอดได้ตามเป้า / Target challenge</h3>${seg}</header>
      <p class="tl-sub">คะแนน = วันที่ทำได้เป้า วันละ 1 คะแนน นับสะสมใน${state.period === "week" ? "สัปดาห์" : state.period === "day" ? "วัน" : state.period === "month" ? "เดือน" : state.period === "quarter" ? "ไตรมาส" : "ปี"}นี้ · คะแนนเท่ากันเรียงตาม % ยอดเทียบเป้า · ▲▼ = อันดับขึ้น-ลงจากช่วงก่อน / Points = 1 for each day on target, added up this ${state.period} · ties by output vs target · ▲▼ = rank change from the previous period</p>`;
    if (!list.length) return `<article class="tl-card tl-ch">${head}<p class="tl-empty">ยังไม่มีข้อมูลที่มีเป้าในช่วงนี้ / No data with a target in this period</p></article>`;
    const move = (x, i) => {
      if (!prev) return "";
      const was = prevRank.get(x.name);
      if (!was) return `<span class="tl-mv new" title="ไม่มีในช่วงก่อน / Not in the previous period">ใหม่ / New</span>`;
      const d = was - (i + 1);
      return d > 0 ? `<span class="tl-mv up" title="จากอันดับ / From rank ${was}">▲ ${d}</span>` : d < 0 ? `<span class="tl-mv down" title="จากอันดับ / From rank ${was}">▼ ${-d}</span>` : `<span class="tl-mv same" title="อันดับเดิม / Same rank">–</span>`;
    };
    const days = (x) => `${x.daysOn}/${x.daysAll} วัน / d`;
    const pts = (x) => `${fmt(x.daysOn)} คะแนน / pts`;
    // Bar colour: share of the worked days that reached the target (all, at least half, fewer), with a sign.
    const hit = (x) => { const r = x.daysAll ? x.daysOn / x.daysAll : 0; return r >= 1 ? ["good", "✓"] : r >= 0.5 ? ["warn", "●"] : ["bad", "▼"]; };
    const podium = list.slice(0, 3).map((x, i) => { const [st, sign] = hit(x); return `<div class="tl-pod tl-pod-${i + 1}" title="${esc(`${x.name}\nคะแนน / Points ${x.daysOn} · ได้เป้า / On target ${days(x)}\nยอด / Output ${fmt(x.out)} · เป้า / Target ${fmt(x.target)} · ${pctTxt(x.pct)}`)}">
        <span class="tl-medal" aria-label="อันดับ / Rank ${i + 1}">${MEDAL[i]}</span>${avatar(kind, x.name, "lg")}
        <b class="tl-pod-name">${esc(x.name)}</b><span class="tl-pod-pct tl-t-${st}">${sign} ${pts(x)}</span>
        <small>ได้เป้า / on target ${days(x)} · ${pctTxt(x.pct)} · ${fmt(x.out)} / ${fmt(x.target)}</small>${move(x, i)}</div>`; }).join("");
    const open = opened.has("ch"), shown = open ? list : list.slice(0, TOP);
    // Bars: points against the most days anyone worked in the period (the most points possible).
    const most = Math.max(1, ...list.map((x) => x.daysAll));
    const rows = shown.map((x, i) => { const [st, sign] = hit(x), w = Math.min(100, (x.daysOn / most) * 100);
      return `<li class="tl-ch-row" title="${esc(`${x.name}\nยอด / Output ${fmt(x.out)} · เป้า / Target ${fmt(x.target)} · ${pctTxt(x.pct)}\nเวลาผลิต / Run ${(x.run / 60).toFixed(1)} ชม. / h · คะแนน / Points ${x.daysOn} · ได้เป้า / On target ${days(x)}`)}">
        <span class="tl-rank">${i < 3 ? MEDAL[i] : i + 1}</span><span class="tl-ch-name">${esc(x.name)}${move(x, i)}</span>
        <span class="tl-ch-track"><i class="tl-bar tl-${st}" style="width:calc((100% - 30px) * ${(w / 100).toFixed(4)} + 4px)">${avatar(kind, x.name, "bar")}</i></span>
        <span class="tl-val"><b class="tl-pts">${sign} ${fmt(x.daysOn)} <em>คะแนน/pts</em></b><small>${days(x)} · ${pctTxt(x.pct)}</small></span></li>`; }).join("");
    return `<article class="tl-card tl-ch">${head}<div class="tl-podium">${podium}</div><ol class="tl-ch-list">${rows}</ol>
      ${list.length > TOP ? `<button type="button" class="tl-more" data-more="ch">${open ? "แสดง 10 อันดับ / Show top 10" : `แสดงทั้งหมด ${list.length} รายการ / Show all ${list.length}`}</button>` : ""}</article>`;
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
    const c = compute(), prevKey = at > 0 ? keys[at - 1] : "", prev = prevKey ? compute(prevKey) : null;
    const on = (l) => l.filter((x) => x.pct >= 1).length;
    const card = (kind, title, sub, list) => `<article class="tl-card"><header><h3>${title}</h3><span class="tl-count"><b>${on(list)}</b> / ${list.length} ได้เป้า / on target</span></header><p class="tl-sub">${sub}</p>${listHtml(list, kind, opened.has(kind))}</article>`;
    body.innerHTML = `<div class="tl-legend"><span><i class="tl-good"></i>✓ ได้เป้า ≥ 100% / On target</span><span><i class="tl-warn"></i>● 85–99%</span><span><i class="tl-bad"></i>▼ ต่ำกว่า 85% / Below 85%</span><span><i class="tl-refkey"></i>เส้นเป้า 100% / Target line</span></div>
      <div class="tl-grid">
        ${card("parts", "งานที่ได้เป้ามากที่สุด / Top parts", "Part No. เรียงตาม % ยอดเทียบเป้า (รวมทุกเครื่อง) / Parts ranked by output vs target (all machines)", c.parts)}
        ${card("machines", "เครื่องที่ได้เป้า / Machines", "เครื่องเรียงตาม % ยอดเทียบเป้า / Machines ranked by output vs target", c.machines)}
        ${card("people", "คนที่ได้เป้า / People", "ผู้ส่งยอดในใบลงเวลา: ยอดของช่วงที่ส่ง เทียบเป้าตามนาทีเดินเครื่อง / Time-sheet senders: output of the slots they sent vs target for their run minutes", c.people)}
      </div>
      ${challengeHtml(c, prev)}
      ${cmpHtml(c)}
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
        <p>งาน เครื่อง และคน ที่ทำยอดได้เทียบเป้าสูงสุด ราย วัน · สัปดาห์ · เดือน · ไตรมาส · ปี / Parts, machines and people with the highest output vs target by day, week, month, quarter or year</p></div>
        <button type="button" class="pd2h-full tl-refresh">รีเฟรช / Refresh</button></header>
      <div class="tl-controls">
        <div class="tl-seg" role="group" aria-label="ช่วงเวลา / Period"><button type="button" data-period="day">วัน / Day</button><button type="button" data-period="week">สัปดาห์ / Week</button><button type="button" data-period="month">เดือน / Month</button><button type="button" data-period="quarter">ไตรมาส / Quarter</button><button type="button" data-period="year">ปี / Year</button></div>
        <div class="tl-nav"><button type="button" data-nav="-1" aria-label="ก่อนหน้า / Previous">‹</button><strong class="tl-label">—</strong><button type="button" data-nav="1" aria-label="ถัดไป / Next">›</button></div>
        <label class="tl-shift-l"><span>กะ / Shift</span><select class="tl-shift"><option value="">ทุกกะ / All</option><option value="d">กลางวัน / Day</option><option value="n">กลางคืน / Night</option></select></label>
      </div>
      <div class="tl-body"></div>`;
    el.addEventListener("click", (e) => {
      const p = e.target.closest("[data-period]"); if (p) { state.period = p.dataset.period; state.key = ""; save(); render(); return; }
      const n = e.target.closest("[data-nav]"); if (n) { const keys = keysWithData(), i = keys.indexOf(state.key) + Number(n.dataset.nav); if (keys[i]) { state.key = keys[i]; save(); render(); } return; }
      const ck = e.target.closest("[data-cmpk]"); if (ck) { state.cmpKind = ck.dataset.cmpk; save(); render(); return; }
      const ch = e.target.closest("[data-chk]"); if (ch) { state.chKind = ch.dataset.chk; save(); render(); return; }
      const cm = e.target.closest("[data-cmpm]"); if (cm) { state.cmpMetric = cm.dataset.cmpm; save(); render(); return; }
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
        const go = () => { if (started) return; started = true; void load(false); void loadRoster(); };
        if ("IntersectionObserver" in window) { const io = new IntersectionObserver((l) => { if (l.some((x) => x.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: "300px" }); io.observe(root); } else go();
      }
    }
    addNavLink();
  };
  setInterval(() => { if (!document.hidden) refresh(); }, 2000);
  refresh();
})();
