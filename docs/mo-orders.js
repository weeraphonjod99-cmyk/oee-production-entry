// Production orders (MO) for the other pages: the open orders of Kingdee, kept on the device, and the dialog that
// chooses one for a time sheet row. Reads the same files as production-orders.html (kingdee-worker.js). Read only.
(() => {
  "use strict";
  const BOX = "jrtl-kingdee-v1", BOX_URL = "./kingdee-open-orders.json", EVERY = 20 * 60000, AT = "jrtl-mo-checked";
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fmt = (n) => Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const key = (v) => String(v ?? "").toUpperCase().replace(/[^0-9A-Z\u0E00-\u0E7F\u4E00-\u9FFF]/g, "");
  const bare = (k) => k.replace(/A[A-F]$/, ""); // drawing revision (-AA) may be written or not
  const dmy = (d) => String(d).slice(0, 10).split("-").reverse().join("/");
  const cleanMo = (v) => String(v ?? "").replace(/\s+/g, "").toUpperCase().slice(0, 40);

  const DEPTS = {
    "Electrical Stamping Production Line": "ปั๊มงานไฟฟ้า / Electrical stamping", "Automotive Stamping Production Line": "ปั๊มงานรถยนต์ / Automotive stamping",
    "Welding、Riveting、Tapping Production Line": "เชื่อม รีเวท ต๊าป / Welding, riveting, tapping", "Automotive Welding & Riveting Production Line": "เชื่อมและรีเวทงานรถยนต์ / Automotive welding & riveting", "Automotive welding and riveting production line": "เชื่อมและรีเวทงานรถยนต์ / Automotive welding & riveting", "Welding & Riveting Production Line": "เชื่อมและรีเวท / Welding & riveting",
    "Electrical Post-Processing Production Line": "งานหลังปั๊มงานไฟฟ้า / Electrical post-processing", "Automotive Post-Processing Production Line": "งานหลังปั๊มงานรถยนต์ / Automotive post-processing",
    "Painting Production Line": "พ่นสี / Painting", "Powder Coating Production Line": "พ่นสีฝุ่น / Powder coating",
    "Electrical Packaging Production Line": "แพ็คงานไฟฟ้า / Electrical packaging", "Automotive Packaging Production Line": "แพ็คงานรถยนต์ / Automotive packaging",
    "Aluminum Die Casting - Die Casting Production Line": "ฉีดอลูมิเนียม / Die casting", "Aluminum Die Casting - CNC Production line": "CNC งานอลูมิเนียม / Die casting CNC", "Aluminum Die Casting - Grinding and Shot Blasting Production Line": "เจียรและยิงทรายงานอลูมิเนียม / Die casting grinding & blasting", "Aluminum Die Casting - Post-Processing Production Line": "งานหลังฉีดอลูมิเนียม / Die casting post-processing", "Aluminum Die Casting - Packaging Production Line": "แพ็คงานอลูมิเนียม / Die casting packaging",
    "Assembly Production Line": "ประกอบ / Assembly", "H9 Assembly Production Line": "ประกอบ H9 / H9 assembly", "H1 Assembly Production Line": "ประกอบ H1 / H1 assembly", "PIU Assembly Production Line": "ประกอบ PIU / PIU assembly",
  };
  const dept = (d) => DEPTS[d] || d || "—";
  // The machines of this system that do the work of a Kingdee production line. Lines without machines here have none.
  const kindOfDept = (d) => /cnc/i.test(d) ? /^cnc/i : /stamping/i.test(d) ? /^(?:[1-9]|1[0-3])\s*#|^bending/i : /welding/i.test(d) ? /^sw|^#\s*\d+\s*rw\b|^rv|^riveting|^tapping|^spot/i : null;
  // Part numbers may be written with a customer prefix or two in one: "NMS/BRU30889", "1185579-AB (1185580-AB)".
  const partKeys = (part) => [...new Set([part, ...String(part).split(/[\/(),&+]/)].map((x) => bare(key(x))).filter((x) => x.length > 3))];
  // ---------- the open orders ----------
  let data = null, byMo = new Map(), pending = null; const watchers = [];
  function use(d) {
    data = d; byMo = new Map(d.orders.map((o) => { o.left = Math.max(0, o.qty - o.rep); o.parts = partKeys(o.spec); o.find = key([o.mo, o.code, o.spec, o.name].join(" ")); return [o.mo, o]; }));
    watchers.forEach((f) => { try { f(); } catch {} });
  }
  const box = async (d) => { try { const c = await caches.open(BOX); if (d) await c.put(BOX_URL, new Response(JSON.stringify(d))); else { const r = await c.match(BOX_URL); return r ? await r.json() : null; } } catch { return null; } };
  const checkedAt = () => { try { return Number(localStorage.getItem(AT)) || 0; } catch { return 0; } };
  // The copy on the device first; the files (about 1.6 MB) are asked for at most every 20 minutes.
  function load() {
    return (pending ||= (async () => {
      if (!data) { const d = await box(); if (d?.orders) use(d); }
      if (data && Date.now() - checkedAt() < EVERY) return;
      const answer = await new Promise((ok, no) => {
        const w = new Worker("./kingdee-worker.js?v=mat-20261229"), end = (f, x) => { w.terminate(); f(x); };
        w.onmessage = (e) => e.data.error ? end(no, new Error(e.data.error)) : end(ok, e.data);
        w.onerror = (e) => end(no, new Error(e.message || "worker"));
        w.postMessage({ light: true, known: data?.mark || "" });
      });
      if (answer.data) { use(answer.data); await box(answer.data); }
      try { localStorage.setItem(AT, String(Date.now())); } catch {}
    })().finally(() => { pending = null; }));
  }
  const get = (mo) => byMo.get(cleanMo(mo)) || null;
  const fits = (o, machine) => { const re = kindOfDept(o.dept); return !!re && re.test(String(machine || "").trim()); };
  // Orders for a part: this machine's line first, then those with pieces left to make, then the newest.
  function forPart(part, machine) {
    if (!data || !key(part)) return [];
    const want = partKeys(part);
    return data.orders.filter((o) => o.parts.some((p) => want.includes(p))).sort((a, b) => fits(b, machine) - fits(a, machine) || (b.left > 0) - (a.left > 0) || (a.mo < b.mo ? 1 : -1));
  }
  const forCode = (code) => { const k = cleanMo(code); return k && data ? data.orders.filter((o) => cleanMo(o.code) === k).sort((a, b) => (b.left > 0) - (a.left > 0) || (a.mo < b.mo ? 1 : -1)) : []; };
  // Material codes to offer: those ordered for the part, then the others of this machine's line. → [{ code, name, spec }]
  function codes(part, machine) {
    if (!data) return [];
    const list = [...forPart(part, machine), ...data.orders.filter((o) => fits(o, machine))], seen = new Set();
    return list.filter((o) => o.code && !seen.has(o.code) && seen.add(o.code)).slice(0, 300);
  }
  // "ordered · left" of an order; "" when Kingdee has no open order with this number.
  const brief = (mo) => { const o = get(mo); return o ? `สั่ง / Ordered ${o.qty ? fmt(o.qty) : "—"} · เหลือ / Left ${o.qty ? fmt(o.left) : "—"}` : ""; };

  // ---------- dialog ----------
  // choose({ part, code, machine, parts, value }) → { mo, order } (mo "" = none), or null when closed without choosing.
  function choose({ part = "", code = "", machine = "", parts = [], value = "" }) {
    return new Promise((done) => {
      const dlg = document.createElement("dialog"); dlg.className = "mo-dialog"; let answer = null;
      dlg.innerHTML = `<header><h3>เลือกใบสั่งผลิต / Choose the order</h3><button type="button" data-x aria-label="ปิด / Close">✕</button></header>
        <p class="mo-for"><span data-no-lang>${esc(machine)}${part ? ` · ${esc(part)}` : ""}</span></p>
        <input type="search" autocomplete="off" placeholder="MO, Part No., เลขวัสดุ, ชื่องาน / Search" aria-label="ค้นหาเลข MO, Part No., เลขวัสดุ หรือชื่องาน / Search MO, part no., material code or name">
        <div class="mo-list"></div><footer><button type="button" data-mo="">ไม่ระบุ / None</button><small class="mo-at"></small></footer>`;
      const input = dlg.querySelector("input"), list = dlg.querySelector(".mo-list");
      const seen = new Set(parts.flatMap(partKeys));
      const card = (o) => `<button type="button" class="mo-card${o.mo === cleanMo(value) ? " on" : ""}" data-mo="${esc(o.mo)}"><span class="mo-no"><b data-no-lang>${esc(o.mo)}</b>${o.doc === "Approved" ? "" : "<i>รออนุมัติ / Not approved</i>"}${o.qty && !o.left ? "<i>รายงานครบแล้ว / Fully reported</i>" : ""}</span>
        <span class="mo-part" data-no-lang><b>${esc(o.spec || o.code)}</b> ${esc(o.name)}</span><small>เลขวัสดุ / Material code <b data-no-lang>${esc(o.code)}</b></small><small>${esc(dept(o.dept))} · ${dmy(o.day)}</small>
        <span class="mo-qty">สั่ง / Ordered <b>${o.qty ? fmt(o.qty) : "—"}</b> · เหลือ / Left <b>${o.qty ? fmt(o.left) : "—"}</b></span></button>`;
      const group = (title, rows) => rows.length ? `<h4>${title}</h4>${rows.map(card).join("")}` : "";
      const draw = () => {
        const words = input.value.trim().split(/\s+/).map(key).filter(Boolean);
        dlg.querySelector(".mo-at").textContent = data ? `ข้อมูล Kingdee ณ / Kingdee data as of ${new Date(data.at).toLocaleString("en-GB", { timeZone: "Asia/Bangkok", dateStyle: "short", timeStyle: "short" })}` : "";
        if (!words.length) {
          if (!data) { list.innerHTML = '<p class="mo-empty">กำลังโหลดใบสั่งผลิต… พิมพ์เลข MO เองได้ / Loading orders… you can type the MO number</p>'; return; }
          const same = [...new Set([...forCode(code), ...forPart(part, machine)])], has = new Set(same.map((o) => o.mo)), mine = (o) => o.parts.some((p) => seen.has(p));
          const line = data.orders.filter((o) => !has.has(o.mo) && o.left > 0 && fits(o, machine)).sort((a, b) => mine(b) - mine(a) || (a.mo < b.mo ? 1 : -1)).slice(0, 40);
          list.innerHTML = (group("งานนี้ / This part", same.slice(0, 30)) || (part ? '<p class="mo-empty">ไม่พบใบที่เปิดอยู่ของ Part นี้ ค้นหาด้วยเลข MO ได้ / No open order for this part: search by MO number</p>' : "")) + group("ใบอื่นของไลน์นี้ / Other orders of this line", line);
          return;
        }
        const hits = (data?.orders || []).filter((o) => words.every((w) => o.find.includes(w))).sort((a, b) => fits(b, machine) - fits(a, machine) || (b.left > 0) - (a.left > 0)).slice(0, 60), typed = cleanMo(input.value);
        list.innerHTML = hits.map(card).join("") + (/\d{4}/.test(typed) && !get(typed) ? `<button type="button" class="mo-typed" data-mo="${esc(typed)}">ใช้เลขที่พิมพ์ / Use the typed number: <b data-no-lang>${esc(typed)}</b></button>` : "") || '<p class="mo-empty">ไม่พบใบสั่งผลิต / No order found</p>';
      };
      input.addEventListener("input", draw); watchers.push(draw);
      dlg.addEventListener("click", (e) => {
        if (e.target === dlg || e.target.closest("[data-x]")) return dlg.close();
        const b = e.target.closest("[data-mo]"); if (!b) return;
        answer = { mo: b.dataset.mo, order: get(b.dataset.mo) }; dlg.close();
      });
      dlg.addEventListener("close", () => { watchers.splice(watchers.indexOf(draw), 1); dlg.remove(); done(answer); });
      document.body.append(dlg); draw(); dlg.showModal();
      if (matchMedia("(pointer: coarse)").matches) input.blur(); // no keyboard over the list on phones
      void load().catch(() => { if (!data) list.innerHTML = '<p class="mo-empty">โหลดใบสั่งผลิตไม่ได้ พิมพ์เลข MO เองได้ / Could not load the orders, you can type the MO number</p>'; });
    });
  }
  window.JRTL_MO = { load, get, forCode, codes, brief, choose, forPart, cleanMo, dept, kindOfDept, partKeys, onChange: (f) => watchers.push(f) };
})();
