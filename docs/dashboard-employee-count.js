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
    { key: "engineering-support", label: "Engineering Support", match: /engineering\s*support/ },
    { key: "machine-maintenance", label: "Machine Maintenance", match: /machine\s*maintenance/ },
    { key: "support-production", label: "Support Production", match: /^support\s*production/ },
    { key: "tapping", label: "Tapping", match: /tapping/ },
    { key: "tooling-maintenance", label: "Tooling Maintenance", match: /tooling\s*maintenance/ },
    { key: "warehouse-support", label: "Warehouse Support Production", match: /warehouse\s*support\s*production/ },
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
    style.textContent += ".jrtl-employee-count-dept-group{cursor:pointer}.jrtl-employee-count-dept-group:hover .jrtl-employee-count-svg-bar,.jrtl-employee-count-dept-group:focus .jrtl-employee-count-svg-bar{fill:#1769ae}.jrtl-employee-count-dept-group:focus{outline:2px solid #17466f;outline-offset:2px}.jrtl-employee-count-chart-wrap{width:100%;overflow-x:auto;border:1px solid #d2e2f2;border-radius:9px;background:#fff;padding:6px;box-sizing:border-box}.jrtl-employee-count-chart{display:block;width:100%;min-width:650px;height:auto}.jrtl-employee-count-gridline{stroke:#dce8f2;stroke-width:1}.jrtl-employee-count-axis{fill:#5d7894;font-size:14px}.jrtl-employee-count-svg-bar{fill:#398bd1}.jrtl-employee-count-bar-label{fill:#17466f;font-size:16px;font-weight:800}.jrtl-employee-count-dept-label{fill:#315879;font-size:12px;font-weight:700}";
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
    const statusText = state === "loading" || state === "idle" ? "กำลังโหลดรายชื่อพนักงาน…" : state === "error" ? error : "อัปเดต " + lastUpdated + " · รวมพนักงานใน 10 กลุ่มแผนกที่แสดงในกราฟ";
    const signature = JSON.stringify([state, error, lastUpdated, counts]);
    if (panel.dataset.signature === signature) return;

    const head = document.createElement("div");
    head.className = "jrtl-employee-count-head";
    const title = document.createElement("div");
    title.innerHTML = "<h3>จำนวนพนักงานตามแผนก</h3><p>Employee Count · 10 แผนก</p>";
    const refresh = document.createElement("button");
    refresh.className = "jrtl-employee-count-refresh";
    refresh.type = "button";
    refresh.textContent = "รีเฟรช";
    refresh.disabled = state === "loading";
    refresh.addEventListener("click", () => load(true));
    head.append(title, refresh);

    const W = 960, H = 370, L = 82, R = 28, T = 24, B = 96;
    const PW = W - L - R, PH = H - T - B;
    const rawStep = Math.max(1, max / 4);
    const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const normalized = rawStep / magnitude;
    const step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;
    const scaleMax = step * 4;
    const svgNS = "http://www.w3.org/2000/svg";
    const make = (name, attrs = {}, text = null) => {
      const element = document.createElementNS(svgNS, name);
      Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, String(value)));
      if (text !== null) element.textContent = text;
      return element;
    };
    const svg = make("svg", {
      viewBox: "0 0 " + W + " " + H,
      role: "img",
      "aria-label": "กราฟแท่งจำนวนพนักงานแยกตามแผนก ปั๊ม Bending Welding และ Sorting",
    });
    svg.classList.add("jrtl-employee-count-chart");

    for (let index = 0; index <= 4; index += 1) {
      const value = scaleMax * (1 - index / 4);
      const y = T + PH * index / 4;
      svg.append(
        make("line", { x1: L, x2: W - R, y1: y, y2: y, class: "jrtl-employee-count-gridline" }),
        make("text", { x: L - 12, y: y + 5, "text-anchor": "end", class: "jrtl-employee-count-axis" }, Math.round(value).toLocaleString("th-TH")),
      );
    }

    const slot = PW / GROUPS.length;
    const barWidth = Math.min(120, slot * 0.46);
    GROUPS.forEach((group, index) => {
      const count = counts[group.key] || 0;
      const x = L + slot * (index + 0.5);
      const barHeight = count ? count / scaleMax * PH : 0;
      const y = T + PH - barHeight;
      const deptGroup = make("g", { class: "jrtl-employee-count-dept-group", role: "button", tabindex: 0, "aria-label": "ดูรายชื่อพนักงานแผนก " + group.label + " " + count + " คน" });
      deptGroup.append(make("title", {}, "ดูรายชื่อพนักงานแผนก " + group.label));
      const openGroup = () => window.__JRTL_OPEN_EMPLOYEE_GROUP__?.(group.key);
      deptGroup.addEventListener("click", openGroup);
      deptGroup.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openGroup(); } });
      if (count > 0) {
        deptGroup.append(make("rect", {
          x: x - barWidth / 2, y, width: barWidth, height: barHeight, rx: 5, class: "jrtl-employee-count-svg-bar",
        }));
      }
      const valueLabel = make("text", {
        x, y: count ? Math.max(T + 17, y - 9) : T + PH - 8,
        "text-anchor": "middle", class: "jrtl-employee-count-bar-label",
      }, count.toLocaleString("th-TH") + " คน");
      const words = group.label.split(/\s+/);
      const labelLines = [];
      let line = "";
      words.forEach(word => {
        const candidate = line ? line + " " + word : word;
        if (line && candidate.length > 12) { labelLines.push(line); line = word; }
        else line = candidate;
      });
      if (line) labelLines.push(line);
      const deptLabel = make("text", {
        x, y: H - B + 20, "text-anchor": "middle", class: "jrtl-employee-count-dept-label",
      });
      deptLabel.append(make("title", {}, group.label));
      labelLines.forEach((part, lineIndex) => deptLabel.append(
        make("tspan", { x, dy: lineIndex ? 14 : 0 }, part),
      ));
      deptGroup.append(valueLabel, deptLabel);svg.append(deptGroup);
    });

    const chartWrap = document.createElement("div");
    chartWrap.className = "jrtl-employee-count-chart-wrap";
    chartWrap.append(svg);
    const status = document.createElement("div");
    status.className = "jrtl-employee-count-status";
    status.setAttribute("role", "status");
    status.textContent = statusText;
    panel.replaceChildren(head, chartWrap, status);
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

  let mountQueued = false;
  const scheduleMount = () => {
    if (document.hidden || mountQueued) return;
    mountQueued = true;
    requestAnimationFrame(() => { mountQueued = false; if (!document.hidden) mount(); });
  };
  document.addEventListener("visibilitychange", scheduleMount);
  const observer = new MutationObserver(scheduleMount);
  if (document.documentElement) observer.observe(document.documentElement, { childList: true, subtree: true });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
})();