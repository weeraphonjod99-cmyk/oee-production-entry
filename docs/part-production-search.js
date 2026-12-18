// Part production search (Dashboard, under the "Output vs target" chart of the machine tracker):
// type a Part No. or product name and see on which days / months / years it was produced, on which machines,
// and how many pieces. Uses the production logs already loaded by the dashboard (globalThis.__PD__).
(() => {
  if (globalThis.__JRTL_PART_SEARCH__) return;
  const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
  const H = () => globalThis.__PD__;
  const norm = (v) => String(v ?? "").normalize("NFKC").toLowerCase().replace(/[^0-9a-z\u0E00-\u0E7F]/g, "");
  const state = { q: "", part: "", by: "month", year: "", open: "" };
  let index = { src: null, parts: [] };

  // One entry per Part No. (spelling differences in dashes and spaces join), with the logs that made it.
  const partsIndex = () => {
    const h = H(), src = h.allLogs();
    if (src === index.src) return index.parts;
    const map = new Map(), limit = h.today();
    for (const l of src) {
      const part = String(l.partNo || "").trim(), date = String(l.date || "").slice(0, 10);
      if (!part || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > limit) continue;
      const k = norm(part);
      let p = map.get(k);
      if (!p) { p = { key: k, part, product: "", logs: [] }; map.set(k, p); }
      if (l.productName) p.product = String(l.productName).trim();
      p.logs.push({ date, machine: String(l.machineName || l.machineId || "—").trim(), shift: h.shiftOf(l.shift), good: h.num(l.goodQty), ng: h.num(l.ngQty), out: h.outputOf(l) });
    }
    index = { src, parts: [...map.values()].sort((a, b) => a.part.localeCompare(b.part, "th", { numeric: true })) };
    return index.parts;
  };

  const keyOf = (d, by) => by === "year" ? d.slice(0, 4) : by === "month" ? d.slice(0, 7) : d;
  const labelOf = (k, by) => {
    if (by === "year") return `${k} <small>(พ.ศ. ${+k + 543})</small>`;
    if (by === "month") return `${TH_MONTHS[+k.slice(5, 7) - 1]} ${k.slice(0, 4)} <small>/ ${k.slice(5, 7)}-${k.slice(0, 4)}</small>`;
    return `${+k.slice(8)}/${+k.slice(5, 7)}/${k.slice(0, 4)}`;
  };
  const dayTh = (d) => `${+d.slice(8)}/${+d.slice(5, 7)}/${d.slice(0, 4)}`;

  const matches = (q) => {
    const n = norm(q); if (!n) return [];
    return partsIndex().filter((p) => p.key.includes(n) || norm(p.product).includes(n)).slice(0, 30);
  };

  function resultHtml(p) {
    const h = H();
    const logs = p.logs.filter((l) => !state.year || l.date.startsWith(state.year));
    const years = [...new Set(p.logs.map((l) => l.date.slice(0, 4)))].sort().reverse();
    const sum = (list, k) => list.reduce((a, l) => a + l[k], 0);
    const groups = new Map();
    for (const l of logs) { const k = keyOf(l.date, state.by); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(l); }
    const rows = [...groups].sort((a, b) => b[0].localeCompare(a[0]));
    const max = Math.max(1, ...rows.map(([, l]) => sum(l, "out")));
    const days = new Set(logs.map((l) => l.date)), machines = [...new Set(logs.map((l) => l.machine))];
    const dates = [...days].sort();
    const head = `<div class="ps-sum">
        <div><span>ผลิตรวม / Total output</span><b>${h.fmt(sum(logs, "out"))}</b><small>ชิ้น / pcs</small></div>
        <div><span>งานดี / Good</span><b>${h.fmt(sum(logs, "good"))}</b></div>
        <div><span>NG</span><b>${h.fmt(sum(logs, "ng"))}</b></div>
        <div><span>จำนวนวันที่ผลิต / Days produced</span><b>${h.fmt(days.size)}</b><small>วัน / days</small></div>
        <div><span>ผลิตครั้งแรก – ล่าสุด / First – last</span><b class="ps-dates">${dates.length ? `${dayTh(dates[0])} – ${dayTh(dates[dates.length - 1])}` : "—"}</b></div>
        <div class="ps-wide"><span>เครื่องที่ผลิต / Machines</span><b class="ps-mach">${h.esc(machines.join(", ") || "—")}</b></div>
      </div>`;
    const ctrl = `<div class="ps-ctrl">
        <div class="ps-seg" role="group" aria-label="แสดงตาม / Group by">${[["day", "รายวัน / Day"], ["month", "รายเดือน / Month"], ["year", "รายปี / Year"]].map(([k, t]) => `<button type="button" data-ps-by="${k}" class="${state.by === k ? "is-on" : ""}">${t}</button>`).join("")}</div>
        <label class="ps-yr"><span>ปี / Year</span><select class="ps-year"><option value="">ทุกปี / All years</option>${years.map((y) => `<option value="${y}"${state.year === y ? " selected" : ""}>${y}</option>`).join("")}</select></label>
      </div>`;
    if (!rows.length) return head + ctrl + `<p class="pd-empty">ไม่มีการผลิตในช่วงที่เลือก / No production in this period</p>`;
    const body = rows.map(([k, l]) => {
      const out = sum(l, "out"), byMachine = new Map();
      l.forEach((x) => byMachine.set(x.machine, (byMachine.get(x.machine) || 0) + x.out));
      const shifts = [...new Set(l.map((x) => x.shift))].map((s) => s === "night" ? "กลางคืน / Night" : s === "day" ? "กลางวัน / Day" : s).join(", ");
      const nDays = new Set(l.map((x) => x.date)).size;
      const open = state.by !== "day" && state.open === k;
      const detail = open ? `<tr class="ps-detail"><td colspan="7"><table><thead><tr><th>วันที่ / Date</th><th>เครื่อง / Machine</th><th>กะ / Shift</th><th class="n">งานดี / Good</th><th class="n">NG</th><th class="n">รวม / Total</th></tr></thead><tbody>${[...l].sort((a, b) => b.date.localeCompare(a.date) || a.machine.localeCompare(b.machine, "th", { numeric: true })).map((x) => `<tr><td>${dayTh(x.date)}</td><td>${h.esc(x.machine)}</td><td>${x.shift === "night" ? "กลางคืน / Night" : "กลางวัน / Day"}</td><td class="n">${h.fmt(x.good)}</td><td class="n">${h.fmt(x.ng)}</td><td class="n">${h.fmt(x.out)}</td></tr>`).join("")}</tbody></table></td></tr>` : "";
      return `<tr class="${state.by !== "day" ? "ps-click" : ""}${open ? " is-open" : ""}" data-ps-key="${k}">
        <td>${state.by !== "day" ? `<span class="ps-caret">${open ? "▾" : "▸"}</span> ` : ""}${labelOf(k, state.by)}</td>
        <td class="n">${state.by === "day" ? "" : h.fmt(nDays)}</td>
        <td>${[...byMachine].sort((a, b) => b[1] - a[1]).map(([m, v]) => `${h.esc(m)} <small>${h.compact(v)}</small>`).join(", ")}</td>
        <td>${shifts}</td>
        <td class="n">${h.fmt(sum(l, "good"))}</td><td class="n">${h.fmt(sum(l, "ng"))}</td>
        <td class="n ps-out"><span class="ps-bar" style="width:${Math.max(2, out / max * 100).toFixed(1)}%"></span><b>${h.fmt(out)}</b></td></tr>${detail}`;
    }).join("");
    return head + ctrl + `<div class="ps-table-wrap"><table class="ps-table"><thead><tr><th>${state.by === "year" ? "ปี / Year" : state.by === "month" ? "เดือน / Month" : "วันที่ / Date"}</th><th class="n">${state.by === "day" ? "" : "วัน / Days"}</th><th>เครื่อง / Machines</th><th>กะ / Shift</th><th class="n">งานดี / Good</th><th class="n">NG</th><th class="n">รวม / Total (ชิ้น / pcs)</th></tr></thead><tbody>${body}</tbody></table></div>
      ${state.by !== "day" ? `<p class="mt-hint">กดที่แถวเพื่อดูรายวัน / Tap a row to see each day</p>` : ""}`;
  }

  function render(root) {
    const out = root.querySelector(".ps-result"), list = root.querySelector(".ps-list");
    const p = state.part ? partsIndex().find((x) => x.key === state.part) : null;
    if (p) { out.innerHTML = `<h5 class="ps-title">${H().esc(p.part)} <span>${H().esc(p.product)}</span></h5>` + resultHtml(p); list.hidden = true; return; }
    const m = matches(state.q);
    if (!state.q) { out.innerHTML = `<p class="pd-empty">พิมพ์ Part No. หรือชื่องาน เพื่อดูว่าผลิตวันไหน เดือนไหน ปีไหน จำนวนเท่าไร / Type a Part No. or product name to see when it was produced and how many</p>`; list.hidden = true; return; }
    out.innerHTML = m.length ? "" : `<p class="pd-empty">ไม่พบชิ้นงาน “${H().esc(state.q)}” / No part found</p>`;
    list.innerHTML = m.map((x) => `<button type="button" data-ps-part="${H().esc(x.key)}"><b>${H().esc(x.part)}</b> <span>${H().esc(x.product)}</span> <small>${H().fmt(x.logs.reduce((a, l) => a + l.out, 0))} ชิ้น / pcs</small></button>`).join("");
    list.hidden = !m.length;
  }

  let node = null;
  function build() {
    const root = document.createElement("section");
    root.className = "mt-chart ps-search";
    root.innerHTML = `<header><h4>ค้นหาการผลิตชิ้นงาน <span>Part production search</span></h4></header>
      <div class="ps-box"><input type="search" class="ps-q" placeholder="Part No. หรือชื่องาน / Part No. or product name" aria-label="ค้นหาชิ้นงาน / Search part" autocomplete="off"><div class="ps-list" hidden></div></div>
      <div class="ps-result"></div>`;
    const q = root.querySelector(".ps-q");
    q.addEventListener("input", () => { state.q = q.value; state.part = ""; state.open = ""; render(root); });
    q.addEventListener("keydown", (e) => { if (e.key === "Enter") { const b = root.querySelector(".ps-list button"); if (b) { e.preventDefault(); b.click(); } } });
    root.addEventListener("click", (e) => {
      const pick = e.target.closest("[data-ps-part]");
      if (pick) { const p = partsIndex().find((x) => x.key === pick.dataset.psPart); state.part = pick.dataset.psPart; state.year = ""; state.open = ""; q.value = p ? p.part : q.value; return render(root); }
      const by = e.target.closest("[data-ps-by]");
      if (by) { state.by = by.dataset.psBy; state.open = ""; return render(root); }
      const row = e.target.closest("tr.ps-click");
      if (row) { state.open = state.open === row.dataset.psKey ? "" : row.dataset.psKey; return render(root); }
    });
    root.addEventListener("change", (e) => { if (e.target.matches(".ps-year")) { state.year = e.target.value; state.open = ""; render(root); } });
    render(root);
    return root;
  }

  // Called by machine-tracker.js after each render: the same node is moved into the new slot, so the
  // search text and result stay while the tracker changes machine or period.
  globalThis.__JRTL_PART_SEARCH__ = {
    mount(slot) {
      if (!slot || !H()) return;
      if (!node) node = build();
      else if (index.src !== H().allLogs()) render(node);
      slot.replaceWith(node);
    },
  };
})();
