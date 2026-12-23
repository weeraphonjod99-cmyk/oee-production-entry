(() => {
  "use strict";

  const RELOAD_AFTER_MS = 5 * 60 * 1000;
  let loadedAt = 0;
  let hidden = []; // people an administrator deleted here (they stay in the source system)
  let employees = [];
  let loaded = false;
  let loading = false;
  let lastError = "";
  let searchText = "";
  let departmentFilter = "";
  let viewMode = "list";
  try { if (localStorage.getItem("jrtl-employee-view") === "org") viewMode = "org"; } catch {}
  // Org chart tiers, from the head of a department down to operators.
  const TIERS = [
    { th: "ผู้จัดการ", en: "Manager", test: position => /manager|ผู้จัดการ/.test(position) },
    { th: "หัวหน้างาน / ผู้เชี่ยวชาญ", en: "Supervisor / Specialist", test: position => /supervisor|specialist|หัวหน้าแผนก|หัวหน้างาน/.test(position) },
    { th: "วิศวกร", en: "Engineer", test: position => /engineer|วิศวกร/.test(position) },
    { th: "หัวหน้าทีม", en: "Leader", test: position => /leader|หัวหน้า/.test(position) && !/sub\s*leader|รองหัวหน้า/.test(position) },
    { th: "รองหัวหน้าทีม", en: "Sub Leader", test: position => /sub\s*leader|รองหัวหน้า/.test(position) },
    { th: "เจ้าหน้าที่ / ช่างเทคนิค", en: "Staff / Technician", test: position => !/^operator|พนักงาน/.test(position) && /technician|admin|document|store|support|qc|qa|ช่าง|เจ้าหน้าที่/.test(position) },
    { th: "พนักงาน", en: "Operator", test: () => true },
  ];
  const tierIndex = employee => TIERS.findIndex(tier => tier.test(norm(employee.position)));
  // Within a tier: "Head …" before others, then by name.
  const seniority = employee => (/head/i.test(employee.position) ? 0 : 1);
  // Departments left out of this system's employee views on request (Quality, aluminium melting, powder coating, die-casting mold maintenance, deburring/sand blasting/X-ray).
  const EXCLUDED_DEPARTMENTS = /^quality$|อลูมิเนียม|aluminium|aluminum|powder\s*coating|die-?casting\s*mold|คัดครีบ|พ่นทราย|x-?ray/i;
  const GROUP_FILTERS = {
    press: { label: "ปั๊ม / Press", match: /ปั๊ม|ปั้ม|press|stamping|stamp/ },
    bending: { label: "Bending", match: /bending/ },
    welding: { label: "Welding", match: /welding/ },
    sorting: { label: "Sorting", match: /sorting|sort|คัดแยก|คัดงาน/ },
    "engineering-support": { label: "Engineering Support", match: /engineering\s*support/ },
    "machine-maintenance": { label: "Machine Maintenance", match: /machine\s*maintenance/ },
    "support-production": { label: "Support Production", match: /^support\s*production/ },
    tapping: { label: "Tapping", match: /tapping/ },
    "tooling-maintenance": { label: "Tooling Maintenance", match: /tooling\s*maintenance/ },
    "warehouse-support": { label: "Warehouse Support Production", match: /warehouse\s*support\s*production/ },
  };

  const text = value => String(value ?? "").trim();
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
  const norm = value => text(value).toLocaleLowerCase("th");
  const employeeId = employee => text(employee?.id || employee?.employeeId || employee?.employeeCode || employee?.empId);
  const employeeName = employee => text(employee?.thaiName || employee?.name || employee?.fullName || employee?.employeeName) || "ไม่ระบุชื่อ";
  const employeeEnglishName = employee => text(employee?.englishName || (employee?.thaiName && employee?.name && employee.thaiName !== employee.name ? employee.name : ""));
  const employeePosition = employee => text(employee?.position || employee?.jobTitle || employee?.title) || "ไม่ระบุตำแหน่ง";
  const employeeDepartment = employee => text(employee?.department || employee?.section || employee?.division || employee?.departmentName) || "ไม่ระบุแผนก";
  const groupForDepartment = department => Object.entries(GROUP_FILTERS).find(([, group]) => group.match.test(norm(department).replace(/\s+/g, " ")))?.[0] || "";
  const employeePhoto = employee => text(employee?.photoUrl || employee?.photoData || employee?.photo || employee?.imageUrl || employee?.picture);

  function makeInitials(employee) {
    const name = employeeName(employee).replace(/^(MR\.|MS\.|MRS\.)\s*/i, "").trim();
    return [...name].slice(0, 2).join("").toUpperCase() || "พน";
  }

  function normalizedPhoto(source) {
    if (!source) return "";
    try {
      const url = new URL(source, location.href);
      if (url.hostname === "drive.google.com" && url.pathname.includes("thumbnail")) {
        url.searchParams.set("sz", "w320");
      }
      return ["https:", "http:", "data:"].includes(url.protocol) ? url.href : "";
    } catch {
      return "";
    }
  }

  function avatarHtml(employee) {
    const photo = normalizedPhoto(employeePhoto(employee));
    const fallback = makeInitials(employee);
    return photo ? `<img src="${escapeHtml(photo)}" alt="รูปพนักงาน ${escapeHtml(employeeName(employee))}" loading="lazy" referrerpolicy="no-referrer" data-fallback="${escapeHtml(fallback)}">` : `<span${employee.photoKey ? ` data-photo-key="${escapeHtml(employee.photoKey)}" data-alt="รูปพนักงาน ${escapeHtml(employeeName(employee))}"` : ""}>${escapeHtml(fallback)}</span>`;
  }

  // Initials are shown until the picture stored in the person's row has loaded.
  const photoObserver = "IntersectionObserver" in window ? new IntersectionObserver(entries => entries.forEach(entry => {
    if (!entry.isIntersecting) return;
    photoObserver.unobserve(entry.target);
    window.__JRTL_PERSON_PHOTO__(entry.target.dataset.photoKey).then(source => {
      if (!source || !entry.target.isConnected) return;
      const image = document.createElement("img");
      image.src = source; image.alt = entry.target.dataset.alt || "";
      entry.target.replaceWith(image);
    });
  }), { rootMargin: "200px" }) : null;

  function renderOrgChart(rows) {
    const departments = new Map();
    rows.forEach(employee => {
      const key = employeeDepartment(employee);
      if (!departments.has(key)) departments.set(key, []);
      departments.get(key).push(employee);
    });
    const blocks = [...departments.entries()].map(([department, members]) => {
      const tiers = TIERS.map(() => []);
      members.forEach(employee => tiers[tierIndex(employee)].push(employee));
      tiers.forEach(list => list.sort((a, b) => seniority(a) - seniority(b) || a.name.localeCompare(b.name, "th") || a.id.localeCompare(b.id, "en", { numeric: true })));
      const top = tiers.findIndex(list => list.length);
      return { department, members, tiers, top };
    }).sort((a, b) => a.top - b.top || b.members.length - a.members.length || a.department.localeCompare(b.department, "th"));

    return `<div class="jed-org">${blocks.map(block => {
      const head = block.tiers[block.top]?.[0];
      const tierRows = block.tiers.map((list, index) => list.length ? `<div class="jed-tier jed-tier-${index}${index === block.top ? " jed-tier-top" : ""}"><div class="jed-tier-label"><b>${escapeHtml(TIERS[index].th)}</b><span>${escapeHtml(TIERS[index].en)} · ${list.length} คน / people</span></div><div class="jed-tier-people">${list.map(employee => `<article class="jed-person" title="${escapeHtml(`${employee.name} · ${employee.position} · ${employee.id}`)}"><div class="jed-person-avatar">${avatarHtml(employee)}</div><div><h4>${escapeHtml(employee.name)}</h4><p>${escapeHtml(employee.position)}</p><small>${escapeHtml(employee.id)}</small></div>${deleteButton(employee)}</article>`).join("")}</div></div>` : "").join("");
      return `<details class="jed-dept" open><summary><span class="jed-dept-name">${escapeHtml(block.department)}</span><span class="jed-dept-meta">${block.members.length.toLocaleString("th-TH")} คน / people${head && block.top < TIERS.length - 1 ? ` · หัวหน้าสูงสุด / Head: ${escapeHtml(head.name)} (${escapeHtml(head.position)})` : ""}</span></summary><div class="jed-dept-body">${tierRows}</div></details>`;
    }).join("")}</div>`;
  }

  function filteredEmployees() {
    const query = norm(searchText);
    return employees.filter(employee => {
      if (departmentFilter.startsWith("group:")) {
        if (groupForDepartment(employeeDepartment(employee)) !== departmentFilter.slice(6)) return false;
      } else if (departmentFilter && employeeDepartment(employee) !== departmentFilter) return false;
      if (!query) return true;
      return [employeeId(employee), employeeName(employee), employeeEnglishName(employee), employeePosition(employee), employeeDepartment(employee)]
        .some(value => norm(value).includes(query));
    });
  }

  // ---- delete / restore (administrators) ----
  const session = () => { try { return JSON.parse(localStorage.getItem("oee-production-session-v1") || "null"); } catch { return null; } };
  const isAdmin = () => session()?.role === "admin";
  const liveToken = () => {
    const token = session()?.dieSyncToken;
    try { return JSON.parse(atob(token.split(".")[0].replace(/-/g, "+").replace(/_/g, "/"))).e > Date.now() ? token : ""; } catch { return ""; }
  };
  const deleteButton = employee => isAdmin() ? `<button type="button" class="jed-delete" data-delete-id="${escapeHtml(employee.id)}" title="ลบ / Delete" aria-label="ลบ ${escapeHtml(employee.name)} / Delete">🗑</button>` : "";

  // One dialog for both: confirm a deletion, or list the deleted people to put them back.
  function openPeopleDialog(employee) {
    const dialog = document.createElement("dialog");
    dialog.className = "jed-dialog";
    let busy = false, message = "", needLogin = !liveToken();
    const draw = () => {
      const login = needLogin ? `<fieldset><legend>ยืนยันสิทธิ์ผู้ดูแล / Administrator sign-in</legend><label>ชื่อผู้ใช้ / Username<input name="user" autocomplete="username" value="${escapeHtml(session()?.username || "")}"></label><label>รหัสผ่าน / Password<input name="password" type="password" autocomplete="current-password"></label></fieldset>` : "";
      const off = busy ? " disabled" : "";
      dialog.innerHTML = `<form method="dialog">${employee
        ? `<h2>ลบพนักงาน / Delete employee</h2><p class="jed-dialog-person"><b>${escapeHtml(employee.name)}</b><span>${escapeHtml(employee.id)} · ${escapeHtml(employee.position)} · ${escapeHtml(employee.department)}</span></p>
           <p>คนนี้จะหายจากรายชื่อ จำนวนพนักงาน และใช้รหัสเข้าระบบนี้ไม่ได้ ข้อมูลในเว็บต้นทางไม่ถูกลบ และกู้คืนได้ / Removed from the list, the headcount and sign-in here. The source website is not changed, and you can restore them.</p>`
        : `<h2>พนักงานที่ลบ / Deleted employees</h2>${hidden.length ? `<ul>${hidden.map(person => `<li><span><b>${escapeHtml(person.name || person.id)}</b><small>${escapeHtml(person.id)} · ${escapeHtml(person.department)} · ลบเมื่อ / Deleted ${escapeHtml(person.deletedAt)} (${escapeHtml(person.deletedBy)})</small></span><button type="button" data-restore="${escapeHtml(person.id)}"${off}>กู้คืน / Restore</button></li>`).join("")}</ul>` : `<p>ไม่มีรายชื่อที่ลบ / No deleted employees</p>`}`}
        ${employee || hidden.length ? login : ""}<p class="jed-dialog-status" role="status">${escapeHtml(message)}</p>
        <div class="jed-dialog-actions"><button type="button" data-close${off}>${employee ? "ยกเลิก / Cancel" : "ปิด / Close"}</button>${employee ? `<button type="button" class="danger" data-confirm${off}>${busy ? "กำลังลบ… / Deleting…" : "ลบ / Delete"}</button>` : ""}</div></form>`;
    };
    const run = async (person, hide) => {
      const user = dialog.querySelector('[name="user"]')?.value.trim().toLowerCase(), password = dialog.querySelector('[name="password"]')?.value;
      if (needLogin && (!user || !password)) { message = "กรอกชื่อผู้ใช้และรหัสผ่านผู้ดูแล / Enter the administrator username and password"; draw(); return; }
      busy = true; message = hide ? "" : "กำลังกู้คืน… / Restoring…"; draw();
      try {
        if (needLogin) {
          const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(password));
          const passwordHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
          const signedIn = await window.__JRTL_ADMIN_SIGN_IN__(user, passwordHash);
          localStorage.setItem("oee-production-session-v1", JSON.stringify(signedIn));
          needLogin = false;
        }
        hidden = await window.__JRTL_SET_EMPLOYEE_HIDDEN__(liveToken(), person, hide);
        if (hide) employees = employees.filter(item => item.id !== person.id);
        busy = false; message = hide ? "" : `กู้คืน ${person.name || person.id} แล้ว / Restored`;
        renderDirectory();
        window.dispatchEvent(new Event("jrtl-people-changed"));
        if (hide) dialog.close(); else { draw(); }
        // Restored: the person's details come back from the source.
        void loadEmployees(true, true);
      } catch (error) {
        busy = false;
        if (/SYNC_LOGIN_REQUIRED/.test(error?.message || "")) { needLogin = true; message = "สิทธิ์หมดอายุ กรุณาเข้าสู่ระบบผู้ดูแลอีกครั้ง / Sign-in expired, please sign in again"; }
        else message = `${hide ? "ลบไม่สำเร็จ / Not deleted" : "กู้คืนไม่สำเร็จ / Not restored"}: ${error?.name === "AbortError" || error?.name === "TypeError" ? "เชื่อมต่อไม่ได้ / No connection" : error?.message || ""}`;
        draw();
      }
    };
    dialog.addEventListener("click", event => {
      if (event.target.closest("[data-close]")) dialog.close();
      else if (event.target.closest("[data-confirm]")) void run(employee, true);
      else { const button = event.target.closest("[data-restore]"); const person = button && hidden.find(item => item.id === button.dataset.restore); if (person) void run(person, false); }
    });
    // Enter in the password box confirms the deletion instead of closing the dialog.
    dialog.addEventListener("submit", event => { event.preventDefault(); if (employee && !busy) void run(employee, true); });
    dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
    dialog.addEventListener("close", () => dialog.remove());
    draw(); document.body.append(dialog); dialog.showModal();
  }

  function renderDirectory() {
    const panel = document.querySelector(".jrtl-employee-directory");
    if (!panel) return;
    const departments = [...new Set(employees.map(employeeDepartment))].sort((a, b) => a.localeCompare(b, "th"));
    const rows = filteredEmployees();
    const groupOptions = Object.entries(GROUP_FILTERS).map(([key, group]) =>
      `<option value="group:${key}" ${departmentFilter === "group:" + key ? "selected" : ""}>${escapeHtml(group.label)}</option>`
    ).join("");
    const departmentOptions = [`<option value="">ทุกแผนก / All</option>`, `<optgroup label="กลุ่มตามกราฟกำลังพล / Manpower groups">${groupOptions}</optgroup>`, ...departments.map(department =>
      `<option value="${escapeHtml(department)}" ${department === departmentFilter ? "selected" : ""}>${escapeHtml(department)}</option>`
    )].join("");
    const cards = viewMode === "org" ? "" : rows.map(employee => {
      const name = employeeName(employee);
      const englishName = employeeEnglishName(employee);
      return `<article class="jed-card">${deleteButton(employee)}<div class="jed-avatar">${avatarHtml(employee)}</div><div class="jed-identity"><h3>${escapeHtml(name)}</h3>${englishName ? `<p class="jed-english-name">${escapeHtml(englishName)}</p>` : ""}<p class="jed-employee-id"><span>รหัสพนักงาน / ID</span><b>${escapeHtml(employeeId(employee) || "—")}</b></p><p><span>ตำแหน่ง / Position</span><b>${escapeHtml(employeePosition(employee))}</b></p><p><span>แผนก / Dept.</span><b>${escapeHtml(employeeDepartment(employee))}</b></p></div></article>`;
    }).join("");

    panel.innerHTML = `<header class="jed-header"><div><span class="jed-eyebrow">PERSONNEL DIRECTORY</span><h1>ข้อมูลพนักงาน / Employee Directory</h1><p>รายชื่อและจำนวนพนักงานอัปเดตจากเว็บต้นทาง (Production People Management System) โดยอัตโนมัติ / Names and headcount update automatically from the source website</p></div><a href="https://wachirawitro070899.github.io/Production-People-Management-System-V5/" target="_blank" rel="noopener noreferrer">เปิดระบบต้นทาง / Open source ↗</a></header><div class="jed-toolbar"><label>ค้นหาพนักงาน / Search<input class="jed-search" type="search" placeholder="ชื่อ หรือ รหัส / Name or ID" value="${escapeHtml(searchText)}"></label><label>แผนก / Department<select class="jed-department">${departmentOptions}</select></label><div class="jed-view" role="group" aria-label="รูปแบบการแสดงผล"><button type="button" data-view="list" aria-pressed="${viewMode === "list"}">รายชื่อ / List</button><button type="button" data-view="org" aria-pressed="${viewMode === "org"}">ผังองค์กร / Org chart</button></div><button class="jed-refresh" type="button" ${loading ? "disabled" : ""}>${loading ? "กำลังโหลด… / Loading…" : "รีเฟรชข้อมูล / Refresh"}</button>${isAdmin() ? `<button class="jed-deleted" type="button">พนักงานที่ลบ / Deleted (${hidden.length})</button>` : ""}<div class="jed-count"><b>${rows.length.toLocaleString("th-TH")}</b><span>จาก / of ${employees.length.toLocaleString("th-TH")} คน / people</span></div></div><div class="jed-status${lastError ? " error" : ""}" role="status">${escapeHtml(loading ? "กำลังโหลดรายชื่อพนักงาน…" : lastError || (loaded ? `อัปเดตข้อมูล / Updated ${new Date(loadedAt).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })} · อัปเดตอัตโนมัติทุก 5 นาที / Auto-refresh every 5 min` : "กำลังเตรียมโหลดข้อมูล… / Preparing…"))}</div>${rows.length ? (viewMode === "org" ? renderOrgChart(rows) : `<div class="jed-grid">${cards}</div>`) : `<div class="jed-empty">${loading ? "กำลังโหลดรายชื่อพนักงาน…" : lastError ? "โหลดข้อมูลไม่สำเร็จ กรุณากดรีเฟรชข้อมูล" : "ไม่พบรายชื่อที่ตรงกับการค้นหา"}</div>`}`;

    panel.querySelector(".jed-search")?.addEventListener("input", event => {
      searchText = event.target.value;
      const start = event.target.selectionStart;
      const end = event.target.selectionEnd;
      renderDirectory();
      const next = panel.querySelector(".jed-search");
      next?.focus();
      next?.setSelectionRange(start, end);
    });
    panel.querySelector(".jed-department")?.addEventListener("change", event => {
      departmentFilter = event.target.value;
      renderDirectory();
    });
    panel.querySelectorAll("[data-delete-id]").forEach(button => button.addEventListener("click", () => {
      const employee = employees.find(item => item.id === button.dataset.deleteId);
      if (employee) openPeopleDialog(employee);
    }));
    panel.querySelector(".jed-deleted")?.addEventListener("click", () => openPeopleDialog(null));
    panel.querySelector(".jed-refresh")?.addEventListener("click", () => loadEmployees(true));
    panel.querySelectorAll(".jed-view button").forEach(button => button.addEventListener("click", () => {
      viewMode = button.dataset.view === "org" ? "org" : "list";
      try { localStorage.setItem("jrtl-employee-view", viewMode); } catch {}
      renderDirectory();
    }));
    photoObserver?.disconnect();
    panel.querySelectorAll("[data-photo-key]").forEach(place => photoObserver?.observe(place));
    panel.querySelectorAll(".jed-avatar img, .jed-person-avatar img").forEach(image => image.addEventListener("error", () => {
      const placeholder = document.createElement("span");
      placeholder.textContent = image.dataset.fallback || "พน";
      image.replaceWith(placeholder);
    }, { once: true }));
  }

  async function loadEmployees(force = false, quiet = false) {
    if (loading || (loaded && !force)) return;
    loading = true;
    lastError = "";
    // A background refresh keeps the list on screen instead of flashing "Loading".
    if (!quiet) renderDirectory();
    try {
      // Read through people-source.js (small summary; pictures stored in a row are loaded when they come on screen).
      const { employees: rawEmployees, deleted: deletedIds, former: rawFormer, hidden: hiddenPeople } = await window.__JRTL_PEOPLE__(force);
      hidden = Array.isArray(hiddenPeople) ? hiddenPeople : [];
      const deleted = new Set((Array.isArray(deletedIds) ? deletedIds : Object.values(deletedIds || {})).map(value => String(value)));
      // The main app moves a person who resigns into formerEmployees, but a stale device can write the
      // employee row back afterwards. Anyone still listed there as resigned is treated as gone.
      const resigned = new Set();
      (Array.isArray(rawFormer) ? rawFormer : Object.entries(rawFormer || {}).map(([key, value]) => value && typeof value === "object" ? { ...value, id: value.id ?? key } : null)).forEach(former => {
        const id = employeeId(former);
        if (id && (former.archived === true || String(former.archived) === "true" || /resign/i.test(String(former.employmentStatus || former.archiveReason || "")))) resigned.add(id);
      });
      const stillActive = employee => !resigned.has(employeeId(employee));
      const rows = Array.isArray(rawEmployees) ? rawEmployees : Object.entries(rawEmployees || {}).map(([key, value]) => value && typeof value === "object" ? { ...value, id: value.id ?? key } : null).filter(Boolean);
      employees = rows.filter(employee => employee && typeof employee === "object" && employeeId(employee) && !deleted.has(employeeId(employee)) && stillActive(employee) && !EXCLUDED_DEPARTMENTS.test(employeeDepartment(employee))).map(employee => ({
        id: employeeId(employee),
        name: employeeName(employee),
        thaiName: text(employee.thaiName),
        englishName: employeeEnglishName(employee),
        position: employeePosition(employee),
        department: employeeDepartment(employee),
        photo: employeePhoto(employee),
        photoKey: !employeePhoto(employee) && employee.hasPhoto ? employee._key : "",
      })).sort((a, b) => a.department.localeCompare(b.department, "th") || a.name.localeCompare(b.name, "th") || a.id.localeCompare(b.id, "en", { numeric: true }));
      loaded = true;
      loadedAt = Date.now();
    } catch (error) {
      lastError = `อ่านข้อมูลจากระบบพนักงานไม่ได้ (${error?.message || "เชื่อมต่อไม่สำเร็จ"})`;
    } finally {
      loading = false;
      // Keep the cursor in the search box and the scroll position through a background refresh.
      const search = document.activeElement?.classList?.contains("jed-search") ? document.activeElement : null;
      const caret = search ? [search.selectionStart, search.selectionEnd] : null;
      const panel = document.querySelector(".jrtl-employee-directory"), top = panel?.scrollTop;
      renderDirectory();
      if (panel && top != null) panel.scrollTop = top;
      if (caret) { const next = document.querySelector(".jed-search"); next?.focus(); next?.setSelectionRange(caret[0], caret[1]); }
    }
  }

  function openDirectory() {
    document.body.classList.add("jrtl-directory-open");
    document.querySelector(".employee-directory-nav")?.classList.add("active");
    document.querySelectorAll(".side-nav nav button").forEach(button => {
      if (!button.classList.contains("employee-directory-nav")) button.classList.remove("active");
    });
    // Re-read the main app's list when the page has been open a while, so new hires and resignations show.
    if (!loaded || Date.now() - loadedAt > RELOAD_AFTER_MS) loadEmployees(true);
    else renderDirectory();
  }

  // Every 5 minutes, re-read the people system while the directory is open and the tab is visible,
  // so it matches the main app (new hires, resignations, moves between sections).
  const isOpen = () => document.body.classList.contains("jrtl-directory-open");
  const keepFresh = () => { if (isOpen() && !document.hidden && Date.now() - loadedAt >= RELOAD_AFTER_MS) loadEmployees(true, loaded); };
  setInterval(keepFresh, 30 * 1000);
  document.addEventListener("visibilitychange", keepFresh);

  window.__JRTL_OPEN_EMPLOYEE_GROUP__ = key => {
    if (!Object.hasOwn(GROUP_FILTERS, key)) return false;
    searchText = "";
    departmentFilter = "group:" + key;
    openDirectory();
    return true;
  };

  window.__JRTL_OPEN_EMPLOYEE_DEPARTMENT__ = name => {
    searchText = "";
    departmentFilter = String(name || "");
    openDirectory();
    return true;
  };

  function closeDirectory() {
    document.body.classList.remove("jrtl-directory-open");
    document.querySelector(".employee-directory-nav")?.classList.remove("active");
  }

  function positionPanel() {
    const panel = document.querySelector(".jrtl-employee-directory");
    const sideNav = document.querySelector(".side-nav");
    if (!panel || !sideNav) return;
    const bounds = sideNav.getBoundingClientRect();
    const horizontalLayout = window.matchMedia("(max-width: 1180px)").matches;
    panel.style.left = horizontalLayout ? "0px" : `${Math.max(0, bounds.right)}px`;
    panel.style.top = horizontalLayout ? `${Math.max(0, bounds.bottom)}px` : "0px";
  }

  function mount() {
    const nav = document.querySelector(".side-nav nav");
    const workspace = document.querySelector(".workspace");
    const topbar = workspace?.querySelector(":scope > .topbar");
    if (!nav || !workspace || !topbar) return;

    if (!nav.querySelector(".employee-directory-nav")) {
      const button = document.createElement("button");
      button.className = "employee-directory-nav";
      button.type = "button";
      button.innerHTML = `<span aria-hidden="true" class="jed-nav-icon">👥</span><span>ข้อมูลพนักงาน / Employees</span>`;
      const dashboardButton = [...nav.querySelectorAll("button")].find(item => /ภาพรวม\s*\/\s*Dashboard/.test(item.textContent || ""));
      nav.insertBefore(button, dashboardButton?.nextSibling || null);
    }

    let panel = document.querySelector(".jrtl-employee-directory");
    if (!panel) {
      panel = document.createElement("section");
      panel.className = "jrtl-employee-directory";
      panel.setAttribute("aria-label", "ข้อมูลพนักงาน");
      document.body.append(panel);
      renderDirectory();
    }
    positionPanel();
  }

  document.addEventListener("click", event => {
    const directoryButton = event.target.closest(".employee-directory-nav");
    if (directoryButton) {
      event.preventDefault();
      event.stopImmediatePropagation();
      openDirectory();
      return;
    }
    if (event.target.closest(".side-nav nav button")) closeDirectory();
  }, true);
  const observer = new MutationObserver(() => mount());
  if (document.documentElement) observer.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener("resize", positionPanel, { passive: true });
  window.addEventListener("scroll", positionPanel, { passive: true });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
})();

