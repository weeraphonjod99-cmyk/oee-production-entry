(() => {
  "use strict";

  // Employee Entry: machine picker.
  // Adds a toolbar (search, machine type, status) above the machine cards and restyles
  // the cards to be shorter and easier to scan. The cards themselves come from the
  // compiled app; this script only reads them, adds classes and hides the ones that do
  // not match the filters. All text is Thai + English (see CLAUDE.md).

  const STORE = "jrtl-emm-filter-v1";

  const TYPES = [
    { id: "all", th: "ทั้งหมด", en: "All" },
    { id: "press", th: "ปั๊ม", en: "Press" },
    { id: "bending", th: "พับ", en: "Bending" },
    { id: "welding", th: "เชื่อม", en: "Welding" },
    { id: "riveting", th: "ย้ำรีเวท", en: "Riveting" },
    { id: "cnc", th: "CNC", en: "" },
    { id: "other", th: "อื่นๆ", en: "Other" },
  ];
  const STATUSES = [
    { id: "any", th: "ทุกสถานะ", en: "Any status" },
    { id: "live", th: "กำลังกรอก", en: "Live" },
    { id: "orders", th: "มีออเดอร์", en: "Has orders" },
    { id: "recorded", th: "บันทึกแล้วกะนี้", en: "Recorded this shift" },
    { id: "idle", th: "ยังไม่บันทึกกะนี้", en: "Not recorded yet" },
  ];
  const TYPE_TAG = { press: "ปั๊ม / Press", bending: "พับ / Bending", welding: "เชื่อม / Welding", riveting: "ย้ำรีเวท / Riveting", cnc: "CNC", other: "อื่นๆ / Other" };

  let state = { q: "", type: "all", status: "any" };
  try { state = Object.assign(state, JSON.parse(sessionStorage.getItem(STORE) || "{}")); } catch (e) { /* keep defaults */ }
  const save = () => { try { sessionStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* ignore */ } };

  const text = (el) => (el ? el.textContent || "" : "").replace(/\s+/g, " ").trim();
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const typeOf = (card) => {
    const kind = text(card.querySelector(".press-full-name"));
    const name = text(card.querySelector(".machine-card-name"));
    if (/ปั๊ม/.test(kind)) return "press";
    if (/พับ/.test(kind) || /bending/i.test(name)) return "bending";
    if (/เชื่อม/.test(kind) || /^SW|RW\b|spot/i.test(name)) return "welding";
    if (/รีเวท|ย้ำ/.test(kind) || /rivet|^RV\d/i.test(name)) return "riveting";
    if (/CNC/i.test(kind) || /CNC/i.test(name)) return "cnc";
    if (/^\d+#\s/.test(name)) return "press";
    return "other";
  };

  const statusOf = (card) => ({
    live: !!card.querySelector(".machine-activity-badge, .machine-shared-status"),
    orders: !!card.querySelector(".machine-order-status.has-orders"),
    recorded: card.classList.contains("machine-has-shift-record") || !!card.querySelector(".machine-shift-light"),
  });

  const matches = (info) => {
    if (state.type !== "all" && info.type !== state.type) return false;
    if (state.status === "live" && !info.status.live) return false;
    if (state.status === "orders" && !info.status.orders) return false;
    if (state.status === "recorded" && !info.status.recorded) return false;
    if (state.status === "idle" && info.status.recorded) return false;
    if (state.q) {
      const words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
      if (!words.every((w) => info.haystack.includes(w))) return false;
    }
    return true;
  };

  const css = `
.employee-machine-menu{gap:14px!important}
.emm-toolbar{display:grid;gap:8px;padding:10px 12px;border:1px solid #dbe6f0;border-radius:12px;background:#f7fafd}
.emm-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
.emm-search{position:relative;flex:1 1 280px;min-width:200px;max-width:460px}
.emm-search input{box-sizing:border-box;width:100%;height:36px;padding:0 34px 0 36px;border:1px solid #c9d8e6;border-radius:10px;background:#fff;color:#12304f;font-family:inherit;font-size:14px;font-weight:600}
.emm-search input:focus{outline:none;border-color:#1f7a4c;box-shadow:0 0 0 3px #1f7a4c22}
.emm-search svg{position:absolute;left:11px;top:50%;width:17px;height:17px;transform:translateY(-50%);stroke:#6b8199;fill:none;stroke-width:2}
.emm-clear{position:absolute;right:6px;top:50%;transform:translateY(-50%);width:26px;height:26px;border:0;border-radius:7px;background:transparent;color:#6b8199;font-family:inherit;font-size:16px;font-weight:700;line-height:1;cursor:pointer}
.emm-clear:hover{background:#e8eff6}
.emm-label{min-width:92px;color:#5b6f84;font-size:12px;font-weight:700;white-space:nowrap}
.emm-chip{display:inline-flex;align-items:center;gap:6px;height:29px;padding:0 10px;border:1px solid #cfdbe7;border-radius:999px;background:#fff;color:#28435e;font-family:inherit;font-size:12.5px;font-weight:700;line-height:1;cursor:pointer;white-space:nowrap}
.emm-chip:hover{border-color:#1f7a4c;color:#17603b}
.emm-chip[aria-pressed="true"]{background:#1f7a4c;border-color:#1f7a4c;color:#fff}
.emm-chip:focus-visible{outline:3px solid #f4ae24;outline-offset:2px}
.emm-chip b{min-width:18px;padding:2px 6px;border-radius:999px;background:#eef3f8;color:#3b556f;font-size:11px;text-align:center}
.emm-chip[aria-pressed="true"] b{background:#ffffff2e;color:#fff}
.emm-chip[disabled]{opacity:.45;cursor:default}
.emm-dot{width:8px;height:8px;border-radius:50%;background:#94a3b8}
.emm-dot.live{background:#f97316}.emm-dot.orders{background:#d97706}.emm-dot.recorded{background:#16a34a}.emm-dot.idle{background:#cbd5e1}
.emm-result{margin-left:auto;color:#5b6f84;font-size:12px;font-weight:700;white-space:nowrap}
.emm-empty{display:none;padding:28px 12px;border:1px dashed #c9d8e6;border-radius:12px;color:#5b6f84;font-weight:700;text-align:center}
.emm-empty.show{display:block}
.emm-empty button{margin-top:10px}
.employee-machine-menu .machine-icon-grid{grid-template-columns:repeat(auto-fill,minmax(232px,1fr))!important;gap:14px!important}
.employee-machine-menu .machine-icon-card.emm-hidden{display:none!important}
.employee-machine-menu .machine-icon-card{display:flex!important;flex-direction:column;gap:8px!important;min-height:0!important;padding:12px!important;padding-bottom:12px!important;border:1px solid #d8e3ee!important;border-radius:12px!important;background:#fff!important;box-shadow:0 1px 3px #12345a12;transform:none!important}
.employee-machine-menu .machine-icon-card:hover{border-color:#1f7a4c!important;box-shadow:0 8px 22px #1f7a4c22!important}
.employee-machine-menu .machine-card-header{align-items:center!important;gap:9px!important}
.employee-machine-menu .machine-icon-symbol{flex:0 0 auto;width:34px!important;height:34px!important;border-radius:9px!important;background:#1f7a4c!important}
.employee-machine-menu .machine-icon-symbol svg{width:22px;height:22px}
.employee-machine-menu .machine-card-name{font-size:19px!important;font-weight:800!important;line-height:1.15!important;text-align:left!important;color:#0f2a47!important;overflow-wrap:anywhere}
.employee-machine-menu .press-photo-block{position:relative;margin:0!important;gap:2px!important}
.employee-machine-menu .press-photo-block img{height:128px!important;border-radius:10px!important;background:linear-gradient(180deg,#f1f5f9,#e6edf4)!important;border:1px solid #e1e8ef!important;margin-bottom:5px}
.employee-machine-menu .press-photo-block[data-emm-type]::after{content:attr(data-emm-type);position:absolute;left:7px;top:7px;padding:3px 8px;border-radius:999px;background:#ffffffe8;border:1px solid #d5e0ea;color:#28435e;font-size:11px;font-weight:700;line-height:1.2}
.employee-machine-menu .press-full-name{font-size:12.5px!important;font-weight:700!important;color:#203a55;line-height:1.35!important}
.employee-machine-menu .press-model{font-size:11.5px!important;color:#64788c!important}
.employee-machine-menu .machine-live-idle{display:inline-flex!important;align-items:center;gap:6px;align-self:flex-start;padding:4px 10px!important;border:1px solid #e2e8f0!important;border-radius:999px!important;background:#f8fafc!important;color:#526478!important;font-size:12px!important;font-weight:700!important;text-align:left!important}
.employee-machine-menu .machine-live-idle::before{content:"";width:7px;height:7px;border-radius:50%;background:#94a3b8}
.employee-machine-menu .machine-card-main small{color:#526478!important;font-size:12px!important;font-weight:600!important}
.employee-machine-menu .machine-order-status{padding:7px 9px!important;border-radius:9px!important}
.employee-machine-menu .machine-order-status strong{font-size:12px!important;font-weight:700!important;line-height:1.3!important}
.employee-machine-menu .machine-order-status.no-orders{background:#f8fafc!important;border-color:#e2e8f0!important;color:#64748b!important}
.employee-machine-menu .machine-activity-badge{min-height:0!important;padding:7px 10px!important;font-size:15px!important;border-radius:9px!important}
.employee-machine-menu .machine-activity-badge b{font-size:16px!important;padding:2px 7px!important}
.employee-machine-menu .machine-card-detail{padding-top:8px!important;border-top:1px dashed #dbe4ec!important;color:#3c5268!important;font-size:12px!important;font-weight:700!important;line-height:1.4}
.employee-machine-menu .machine-card-detail::before{content:"บันทึกล่าสุด / Last record";display:block;color:#7a8ea2;font-size:10.5px;font-weight:700;margin-bottom:1px}
.employee-machine-menu .machine-icon-card{container-type:inline-size}
.employee-machine-menu .machine-card-reset{margin-top:auto!important;align-self:stretch;justify-self:stretch;height:30px;padding:0 10px!important;border-radius:8px!important;font-size:12px!important;font-weight:700!important;white-space:nowrap}
.employee-machine-menu .machine-qr-action{position:static!important;align-self:stretch;height:30px;padding:0 10px!important;border-radius:8px!important;font-size:12px!important;white-space:nowrap}
.employee-machine-menu .machine-icon-card:not(:has(.machine-card-reset)) .machine-qr-action{margin-top:auto}
@container (min-width:250px){
  .employee-machine-menu .machine-card-reset{align-self:flex-start;max-width:calc(100% - 132px)}
  .employee-machine-menu .machine-qr-action{position:absolute!important;right:12px!important;bottom:12px!important;width:auto}
  .employee-machine-menu .machine-icon-card:not(:has(.machine-card-reset)) .machine-qr-action{position:static!important;align-self:flex-end}
}
@media (max-width:640px){
  .emm-search{max-width:none;flex-basis:100%}
  .emm-result{margin-left:0;width:100%}
  .emm-label{min-width:0}
  .emm-row.emm-scroll{flex-wrap:nowrap;overflow-x:auto;padding-bottom:2px;scrollbar-width:none}
  .emm-row.emm-scroll::-webkit-scrollbar{display:none}
  .employee-machine-menu .machine-icon-grid{grid-template-columns:1fr 1fr!important;gap:10px!important}
  .employee-machine-menu .machine-card-name{font-size:16px!important}
  .employee-machine-menu .press-photo-block img{height:104px!important}
}
@media (max-width:420px){
  .employee-machine-menu .machine-icon-grid{grid-template-columns:1fr!important}
}`;

  const ensureStyle = () => {
    if (document.getElementById("emm-style")) return;
    const style = document.createElement("style");
    style.id = "emm-style";
    style.textContent = css;
    document.head.appendChild(style);
  };

  const chip = (group, item, count) =>
    `<button type="button" class="emm-chip" data-group="${group}" data-id="${item.id}" aria-pressed="false">` +
    (group === "status" && item.id !== "any" ? `<i class="emm-dot ${item.id}"></i>` : "") +
    `<span>${esc(item.en ? `${item.th} / ${item.en}` : item.th)}</span><b>${count}</b></button>`;

  const buildToolbar = (menu) => {
    const bar = document.createElement("div");
    bar.className = "emm-toolbar";
    bar.innerHTML =
      `<div class="emm-row">` +
      `<label class="emm-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>` +
      `<input type="search" placeholder="ค้นหาเครื่อง รุ่น ยี่ห้อ / Search machine, model, brand" aria-label="ค้นหาเครื่องจักร / Search machines">` +
      `<button type="button" class="emm-clear" aria-label="ล้างคำค้น / Clear search" hidden>×</button></label>` +
      `<span class="emm-result" aria-live="polite"></span></div>` +
      `<div class="emm-row emm-scroll"><span class="emm-label">ประเภท / Type</span><span class="emm-types" style="display:contents"></span></div>` +
      `<div class="emm-row emm-scroll"><span class="emm-label">สถานะ / Status</span><span class="emm-statuses" style="display:contents"></span></div>`;
    const empty = document.createElement("div");
    empty.className = "emm-empty";
    empty.innerHTML = `ไม่พบเครื่องที่ตรงกับตัวกรอง / No machines match these filters<br><button type="button" class="emm-chip emm-reset">ล้างตัวกรอง / Clear filters</button>`;

    const input = bar.querySelector("input");
    const clear = bar.querySelector(".emm-clear");
    input.value = state.q;
    input.addEventListener("input", () => { state.q = input.value.trim(); save(); apply(menu); });
    clear.addEventListener("click", () => { input.value = ""; state.q = ""; save(); apply(menu); input.focus(); });
    bar.addEventListener("click", (event) => {
      const button = event.target.closest(".emm-chip[data-group]");
      if (!button || button.disabled) return;
      state[button.dataset.group] = button.dataset.id;
      save();
      apply(menu);
    });
    empty.querySelector(".emm-reset").addEventListener("click", () => {
      state = { q: "", type: "all", status: "any" };
      input.value = "";
      save();
      apply(menu);
    });
    return { bar, empty };
  };

  const apply = (menu) => {
    const grid = menu.querySelector(".machine-icon-grid");
    if (!grid) return;
    const cards = [...grid.querySelectorAll(".machine-icon-card")];
    const infos = cards.map((card) => {
      const type = typeOf(card);
      const block = card.querySelector(".press-photo-block");
      if (block && block.getAttribute("data-emm-type") !== TYPE_TAG[type]) block.setAttribute("data-emm-type", TYPE_TAG[type]);
      const haystack = [".machine-card-name", ".press-full-name", ".press-model"].map((s) => text(card.querySelector(s))).join(" ").toLowerCase();
      return { card, type, status: statusOf(card), haystack };
    });

    const bar = menu.querySelector(":scope > .emm-toolbar");
    if (!bar) return;

    // Each chip's count assumes the other filters (and the search) stay as they are.
    const statusIs = (i, id) => id === "live" ? i.status.live : id === "orders" ? i.status.orders : id === "recorded" ? i.status.recorded : id === "idle" ? !i.status.recorded : true;
    const searchOk = (i) => {
      const words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
      return words.every((w) => i.haystack.includes(w));
    };
    const typeCount = (id) => infos.filter((i) => (id === "all" || i.type === id) && statusIs(i, state.status) && searchOk(i)).length;
    const statusCount = (id) => infos.filter((i) => (state.type === "all" || i.type === state.type) && statusIs(i, id) && searchOk(i)).length;

    const types = TYPES.filter((t) => t.id === "all" || infos.some((i) => i.type === t.id));
    if (!types.some((t) => t.id === state.type)) state.type = "all";
    const typeHtml = types.map((t) => chip("type", t, typeCount(t.id))).join("");
    const statusHtml = STATUSES.map((s) => chip("status", s, statusCount(s.id))).join("");
    const typesBox = bar.querySelector(".emm-types");
    const statusBox = bar.querySelector(".emm-statuses");
    if (typesBox.dataset.html !== typeHtml) { typesBox.innerHTML = typeHtml; typesBox.dataset.html = typeHtml; }
    if (statusBox.dataset.html !== statusHtml) { statusBox.innerHTML = statusHtml; statusBox.dataset.html = statusHtml; }
    bar.querySelectorAll(".emm-chip[data-group]").forEach((b) => {
      const on = state[b.dataset.group] === b.dataset.id;
      if (b.getAttribute("aria-pressed") !== String(on)) b.setAttribute("aria-pressed", String(on));
      const n = Number(b.querySelector("b")?.textContent || 0);
      b.disabled = !on && n === 0 && b.dataset.id !== "all" && b.dataset.id !== "any";
    });
    bar.querySelector(".emm-clear").hidden = !state.q;

    let shown = 0;
    infos.forEach((info) => {
      const ok = matches(info);
      if (ok) shown += 1;
      if (info.card.classList.contains("emm-hidden") === ok) info.card.classList.toggle("emm-hidden", !ok);
    });
    const result = `แสดง ${shown} จาก ${infos.length} เครื่อง / Showing ${shown} of ${infos.length}`;
    const resultEl = bar.querySelector(".emm-result");
    if (resultEl.textContent !== result) resultEl.textContent = result;
    const empty = menu.querySelector(":scope > .emm-empty");
    if (empty) empty.classList.toggle("show", shown === 0 && infos.length > 0);
  };

  const install = () => {
    const menu = document.querySelector(".employee-machine-menu");
    if (!menu) return;
    ensureStyle();
    const heading = menu.querySelector(":scope > .machine-menu-heading");
    const grid = menu.querySelector(":scope > .machine-icon-grid");
    if (!heading || !grid) return;
    if (!menu.querySelector(":scope > .emm-toolbar")) {
      const { bar, empty } = buildToolbar(menu);
      heading.after(bar);
      grid.after(empty);
    }
    apply(menu);
  };

  let scheduled = false;
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; install(); });
  };
  const start = () => {
    install();
    new MutationObserver((records) => {
      // Ignore changes made inside our own toolbar.
      if (records.every((r) => r.target.closest && r.target.closest(".emm-toolbar"))) return;
      schedule();
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
