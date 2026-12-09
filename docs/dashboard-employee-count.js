(() => {
  "use strict";

  const DB = "https://wachirawit-c8582-default-rtdb.asia-southeast1.firebasedatabase.app/ppms";
  const EMPLOYEES_URL = DB + "/employees.json";
  const DELETED_URL = DB + "/deletedEmployeeIds.json";
  const GROUPS = [
    { key: "press", label: "ปั๊ม / Press", match: /ปั๊ม|ปั้ม|press|stamping|stamp/ },
    { key: "bending", label: "Bending", match: /bending/ },
    { key: "welding", label: "Welding", match: /welding/ },
    { key: "sorting", label: "Sorting", match: /sorting|sort|คัดแยก|คัดงาน/ },
  ];
  let state = "idle";
  let rows = [];
  let error = "";
  let lastUpdated = "";

  const clean = value => String(value ?? "").trim();
  const employeeId = employee => clean(employee?.id || employee?.employeeId || employee?.employeeCode || employee?.empId);
  const department = employee => clean(employee?.department || employee?.section || employee?.division || employee?.departmentName);
  const normalize = value => clean(value).toLocaleLowerCase("th").replace(/\s+/g, " ");

  function classify(employee) {
    const dept = normalize(department(employee));
    return GROUPS.find(group => group.match.test(dept))?.key || "";
  }

  function ensureStyles() {
    if (document.getElementById("jrtl-employee-count-style")) return;
    const style = document.createElement("style");
    style.id = "jrtl-employee-count-style";
    style.textContent = ".jrtl-employee-count{grid-column:1/-1;width:100%;box-sizing:border-box;margin-top:12px;padding:14px;border:1px solid #c9dbee;border-radius:12px;background:#f8fbff;color:#17466f}.jrtl-employee-count-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}.jrtl-employee-count h3{margin:0;font-size:17px;font-weight:800}.jrtl-employee-count p{margin:4px 0 0;color:#58738e;font-size:12px}.jrtl-employee-count-refresh{padding:7px 11px;border:1px solid #b9d1e9;border-radius:7px;background:#fff;color:#17466f;font:inherit;cursor:pointer}.jrtl-employee-count-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;align-items:end}.jrtl-employee-count-card{display:flex;min-height:145px;flex-direction:column;justify-content:flex-end;align-items:center;gap:7px;padding:10px 8px;border:1px solid #d2e2f2;border-radius:9px;background:#fff}.jrtl-employee-count-value{font-size:17px;font-weight:800}.jrtl-employee-count-track{display:flex;width:min(100%,120px);height:84px;align-items:flex-end;justify-content:center;border-bottom:1px solid #9db8d1;background:repeating-linear-gradient(to top,transparent 0,transparent 20px,#e7eff7 21px,#e7eff7 22px)}.jrtl-employee-count-bar{width:42%;min-height:3px;border-radius:5px 5px 0 0;background:linear-gradient(180deg,#57a4ed,#3189d4);transition:height .2s ease}.jrtl-employee-count-label{font-size:13px;font-weight:700;text-align:center}.jrtl-employee-count-status{margin-top:9px;color:#58738e;font-size:11px}@media(max-width:620px){.jrtl-employee-count{padding:10px}.jrtl-employee-count-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.jrtl-employee-count-card{min-height:130px}.jrtl-employee-count-head{align-items:flex-start;flex-direction:column}}";
    document.head.append(style);
  }

  async function fetchJson(url) {
    const response = await fetch(url, { method: "GET", mode: "cors", credentials: "omit", cache: "no-store" });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return response.json();
  }

  async function load(force = false) {
    if (state === "loading" && !force) return;
    state = "loading";
    error = "";
    render();
    try {
      const [rawEmployees, rawDeleted] = await Promise.all([
        fetchJson(EMPLOYEES_URL),
        fetchJson(DELETED_URL).catch(() => []),
      ]);
      const deletedValues = Array.isArray(rawDeleted) ? rawDeleted : Object.values(rawDeleted || {});
      const deleted = new Set(deletedValues.map(value => String(value)));
      const sourceRows = Array.isArray(rawEmployees)
        ? rawEmployees
        : Object.entries(rawEmployees || {}).map(([key, value]) => value && typeof value === "object" ? { ...value, id: value.id ?? key } : null).filter(Boolean);
      const seen = new Set();
      rows = sourceRows.filter(employee => {
        const id = employeeId(employee);
        if (!id || deleted.has(id) || seen.has(id)) return false;
        seen.add(id);
        return true;
      }).map(employee => ({ key: classify(employee) })).filter(employee => employee.key);
      state = "ready";
      lastUpdated = new Date().toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
    } catch (cause) {
      state = "error";
      error = "โหลดข้อมูลพนักงานไม่สำเร็จ (" + (cause?.message || "เชื่อมต่อไม่ได้") + ")";
    }
    render();
  }

  function render() {
    const target = document.querySelector(".mr-all-machine-daily-report");
    if (!target?.parentElement) return;
    ensureStyles();
    let panel = target.parentElement.querySelector(":scope > .jrtl-employee-count");
    if (!panel) {
      panel = document.createElement("section");
      panel.className = "jrtl-employee-count";
      panel.setAttribute("aria-label", "กราฟจำนวนพนักงานตามแผนก");
      target.insertAdjacentElement("afterend", panel);
    }
    const counts = Object.fromEntries(GROUPS.map(group => [group.key, 0]));
    rows.forEach(row => { counts[row.key] = (counts[row.key] || 0) + 1; });
    const max = Math.max(1, ...Object.values(counts));
    const statusText = state === "loading" || state === "idle" ? "กำลังโหลดรายชื่อพนักงาน…" : state === "error" ? error : "อัปเดต " + lastUpdated + " · รวมเฉพาะพนักงานที่อยู่ใน ปั๊ม, Bending, Welding และ Sorting";
    const signature = JSON.stringify([state, error, lastUpdated, counts]);
    if (panel.dataset.signature === signature) return;
    panel.innerHTML = '<div class="jrtl-employee-count-head"><div><h3>จำนวนพนักงานตามแผนก</h3><p>Employee Count · ปั๊ม, Bending, Welding และ Sorting</p></div><button class="jrtl-employee-count-refresh" type="button" ' + (state === "loading" ? "disabled" : "") + '>รีเฟรช</button></div><div class="jrtl-employee-count-grid">' + GROUPS.map(group => {
      const count = counts[group.key] || 0;
      const height = count ? Math.max(4, count / max * 100) : 0;
      return '<article class="jrtl-employee-count-card"><strong class="jrtl-employee-count-value">' + count.toLocaleString("th-TH") + ' คน</strong><div class="jrtl-employee-count-track"><i class="jrtl-employee-count-bar" style="height:' + height + '%"></i></div><div class="jrtl-employee-count-label">' + group.label + '</div></article>';
    }).join("") + '</div><div class="jrtl-employee-count-status" role="status">' + statusText + '</div>';
    panel.querySelector(".jrtl-employee-count-refresh")?.addEventListener("click", () => load(true));
    panel.dataset.signature = signature;
  }

  function mount() {
    if (document.querySelector(".mr-all-machine-daily-report")) {
      render();
      if ((state === "idle" || state === "loading") && !window.__JRTL_EMPLOYEE_COUNT_LOADING__) {
        window.__JRTL_EMPLOYEE_COUNT_LOADING__ = true;
        load().finally(() => { window.__JRTL_EMPLOYEE_COUNT_LOADING__ = false; });
      }
    }
  }

  const observer = new MutationObserver(mount);
  if (document.documentElement) observer.observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
})();