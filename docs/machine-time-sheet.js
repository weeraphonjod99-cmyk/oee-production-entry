(() => {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const codes = [
    ["A", "ผลิตงาน / Running", null], ["B", "เปลี่ยนรุ่น / Changeover", "changeoverMinutes"],
    ["C", "ตรวจสอบ / Inspection", "inspectionMinutes"], ["D", "ซ่อมเครื่อง / Machine repair", "equipmentRepairMinutes"],
    ["E", "ซ่อมแม่พิมพ์ / Mold repair", "moldRepairMinutes"], ["F", "เปลี่ยนวัตถุดิบ / Material change", "materialChangeMinutes"],
    ["G", "หยุดไม่ทราบสาเหตุ / Unplanned stop", "emergencyStopMinutes"], ["H", "ประชุม / 5S / เปลี่ยนกะ", "meetingMinutes"],
    ["X", "หยุดตามแผน / Planned stop", "plannedStopMinutes"], ["N", "ทดลองงานใหม่ / New model", "newModelMinutes"],
  ];
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const clean = value => String(value == null ? "" : value).trim();
  const localDate = (date = new Date()) => {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
    const part = type => parts.find(item => item.type === type)?.value || "";
    return `${part("year")}-${part("month")}-${part("day")}`;
  };
  const localTime = (date = new Date()) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
  const initialName = clean(params.get("name"));
  const draftKey = `jrtl-time-sheet-v1:${initialName.toLowerCase()}`;
  const sentKey = `jrtl-time-sheet-sent-v1:${initialName.toLowerCase()}`;
  const formIds = ["employee", "date", "shift", "product", "part", "step", "material", "speed", "cavity", "good", "ng", "test", "notes"];
  const emptyRow = () => ({ id: crypto.randomUUID ? crypto.randomUUID() : `row-${Date.now()}-${Math.random()}`, code: "A", start: "", end: "", detail: "" });
  let machineId = clean(params.get("id"));
  let machineName = initialName;
  let products = [];
  let rows = [emptyRow()];
  let pendingSubmissionId = "";
  let sending = false;
  let saveTimer = null;
  let sentEntries = [];
  let statusRequest = 0;
  let editSubmission = null;

  function setStatus(message, kind = "") { $("status").textContent = message; $("status").className = `status ${kind}`; }
  function currentAdminSession() {
    try {
      const session = JSON.parse(localStorage.getItem("oee-production-session-v1") || "null");
      return session?.role === "admin" && session?.dieSyncToken ? session : null;
    } catch { return null; }
  }
  function adminTokenExpired(session) {
    try {
      const body = JSON.parse(atob(session.dieSyncToken.split(".")[0].replace(/-/g, "+").replace(/_/g, "/")));
      return !Number.isFinite(body.e) || body.e <= Date.now();
    } catch { return true; }
  }
  function showClearAuth(session = currentAdminSession()) {
    $("clear-auth").hidden = false;
    $("clear-auth-user").value = session?.username || "";
    $("clear-auth-status").textContent = "";
    $("clear-auth-password").focus();
  }
  async function reauthenticateClear() {
    const username = clean($("clear-auth-user").value).toLowerCase();
    const password = $("clear-auth-password").value;
    if (!username || !password) { $("clear-auth-status").textContent = "กรุณากรอกชื่อผู้ใช้และรหัสผ่าน"; return; }
    const button = $("clear-auth-submit"); button.disabled = true;
    $("clear-auth-status").textContent = "กำลังยืนยันบัญชีผู้ดูแล…";
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 30000);
    try {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(password));
      $("clear-auth-password").value = "";
      const passwordHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
      const response = await fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "signIn", payload: { username, passwordHash } }), signal: controller.signal });
      const answer = await response.json();
      if (!response.ok || !answer.ok || answer.session?.role !== "admin" || !answer.session?.dieSyncToken) {
        throw new Error(answer.error || "บัญชีนี้ไม่มีสิทธิ์ผู้ดูแล หรือรหัสผ่านไม่ถูกต้อง");
      }
      localStorage.setItem("oee-production-session-v1", JSON.stringify(answer.session));
      $("clear-auth").hidden = true;
      setStatus("เข้าสู่ระบบผู้ดูแลอีกครั้งแล้ว หากต้องการล้างรายงาน กรุณากดปุ่มล้างและยืนยันใหม่", "success");
    } catch (error) {
      $("clear-auth-status").textContent = error.name === "AbortError" ? "การยืนยันหมดเวลา กรุณาลองอีกครั้ง" : (error.message || "ยืนยันบัญชีไม่สำเร็จ");
    } finally { clearTimeout(timer); $("clear-auth-password").value = ""; button.disabled = false; }
  }
  function getForm() { return Object.fromEntries(formIds.map(id => [id, $(id).value])); }
  function applyForm(values = {}) { formIds.forEach(id => { if (values[id] != null) $(id).value = String(values[id]); }); }
  function saveDraft() {
    try {
      localStorage.setItem(draftKey, JSON.stringify({ format: "jrtl-time-sheet-v1", machineId, machineName, form: getForm(), rows, pendingSubmissionId, editSubmission, savedAt: new Date().toISOString() }));
      $("saved-note").textContent = `บันทึกร่างอัตโนมัติ ${localDate()} ${localTime()} · ยังไม่ส่ง Google Sheet`;
    } catch { $("saved-note").textContent = "พื้นที่เก็บร่างในเบราว์เซอร์ไม่พร้อม กรุณาดาวน์โหลดไฟล์ร่างไว้"; }
  }
  function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(saveDraft, 350); }
  function clockMinutes(value) { if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null; const [h, m] = value.split(":").map(Number); return h * 60 + m; }
  function normalizeClock(value) {
    const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(clean(value));
    return match ? `${match[1].padStart(2, "0")}:${match[2]}` : clean(value);
  }
  function evaluate() {
    const night = $("shift").value === "night";
    const base = night ? 1200 : 480;
    const totals = Object.fromEntries(codes.map(([code]) => [code, 0]));
    const intervals = [];
    const errors = [];
    rows.forEach((row, index) => {
      if (!row.start && !row.end && !row.detail) return;
      const fromClock = clockMinutes(row.start), toClock = clockMinutes(row.end);
      if (fromClock == null || toClock == null) { errors.push(`แถว ${index + 1}: ระบุเวลาเริ่มและสิ้นสุดให้ครบ`); return; }
      const from = night && fromClock < 480 ? fromClock + 1440 : fromClock;
      const to = night && toClock <= 480 ? toClock + 1440 : toClock;
      if (from < base || to > base + 720 || to <= from) { errors.push(`แถว ${index + 1}: เวลาอยู่นอกกะหรือสิ้นสุดก่อนเริ่ม (${night ? "20:00–08:00" : "08:00–20:00"})`); return; }
      intervals.push({ row, index, from, to, minutes: to - from });
      totals[row.code] += to - from;
    });
    const ordered = [...intervals].sort((a, b) => a.from - b.from);
    for (let i = 1; i < ordered.length; i++) if (ordered[i].from < ordered[i - 1].to) errors.push(`แถว ${ordered[i - 1].index + 1} กับ ${ordered[i].index + 1}: ช่วงเวลาทับกัน`);
    const total = Object.values(totals).reduce((sum, minutes) => sum + minutes, 0);
    return { totals, total, intervals, errors };
  }
  const duration = minutes => minutes < 60 ? `${minutes} นาที` : `${Math.floor(minutes / 60)} ชม. ${minutes % 60} นาที`;
  function render() {
    const body = $("time-rows"); body.replaceChildren();
    rows.forEach((row, index) => {
      const tr = document.createElement("tr");
      const no = tr.insertCell(); no.textContent = String(index + 1);
      for (const field of ["start", "end"]) {
        const cell = tr.insertCell(); cell.className = "time-cell";
        const input = document.createElement("input"); input.type = "time"; input.value = row[field]; input.setAttribute("aria-label", `แถว ${index + 1} เวลา${field === "start" ? "เริ่ม" : "สิ้นสุด"}`);
        input.addEventListener("change", () => { row[field] = input.value; updateSummary(); scheduleSave(); }); cell.append(input);
      }
      const codeCell = tr.insertCell(); codeCell.className = "code-cell"; const select = document.createElement("select"); select.setAttribute("aria-label", `แถว ${index + 1} รหัสงาน`);
      codes.forEach(([code, label]) => select.add(new Option(`${code} · ${label}`, code))); select.value = row.code;
      select.addEventListener("change", () => { row.code = select.value; updateSummary(); scheduleSave(); }); codeCell.append(select);
      for (const [field, className, placeholder] of [["productName", "job-cell", "ใช้รุ่นด้านบน"], ["partNo", "part-cell", "ใช้ Part No. ด้านบน"], ["machineSpeed", "speed-cell", "ใช้ความเร็วด้านบน"]]) {
        const cell = tr.insertCell(); cell.className = className;
        const input = document.createElement("input"); input.value = row[field] || ""; input.placeholder = placeholder;
        input.setAttribute("aria-label", `แถว ${index + 1} ${field}`);
        if (field === "machineSpeed") { input.type = "number"; input.min = "0.01"; input.step = "0.01"; input.inputMode = "decimal"; }
        else if (field === "productName") input.setAttribute("list", "product-list");
        else input.setAttribute("list", "part-list");
        input.addEventListener("input", () => { row[field] = input.value; scheduleSave(); }); cell.append(input);
      }
      const durationCell = tr.insertCell(); durationCell.className = "duration-cell"; durationCell.dataset.durationFor = row.id;
      const detailCell = tr.insertCell(); detailCell.className = "detail-cell"; const detail = document.createElement("input"); detail.value = row.detail; detail.placeholder = "เช่น ซ่อมเซนเซอร์ / เปลี่ยนแม่พิมพ์"; detail.setAttribute("aria-label", `แถว ${index + 1} รายละเอียด`);
      detail.addEventListener("input", () => { row.detail = detail.value; updateSummary(); scheduleSave(); }); detailCell.append(detail);
      const removeCell = tr.insertCell(); removeCell.className = "remove-cell"; const remove = document.createElement("button"); remove.type = "button"; remove.className = "row-remove"; remove.textContent = "ลบ"; remove.setAttribute("aria-label", `ลบแถว ${index + 1}`);
      remove.addEventListener("click", () => { rows = rows.filter(item => item.id !== row.id); if (!rows.length) rows = [emptyRow()]; render(); scheduleSave(); }); removeCell.append(remove);
      body.append(tr);
    });
    updateSummary();
  }
  function jobFor(row) {
    return {
      productName: clean(row.productName) || clean($("product").value),
      partNo: clean(row.partNo) || clean($("part").value),
      machineSpeed: Number(row.machineSpeed || $("speed").value),
    };
  }
  function localSentEntries() {
    try {
      const history = JSON.parse(localStorage.getItem(sentKey) || "[]");
      return history.filter(item => item.payload?.date === $("date").value && item.payload?.shift === $("shift").value)
        .flatMap(item => (item.payload.timeIntervals || []).map((row, index) => ({
          submissionId: item.payload.id, productionDate: item.payload.date, shift: item.payload.shift,
          machineId, machineName, productName: row.productName || item.payload.productName,
          partNo: row.partNo || item.payload.partNo, machineSpeed: row.machineSpeed || item.payload.machineSpeed,
          entryUser: item.payload.entryUser, startTime: row.start, endTime: row.end, activityCode: row.code,
          minutes: row.minutes, detail: row.detail, goodQty: index === 0 ? item.payload.goodQty : "",
          ngQty: index === 0 ? item.payload.ngQty : "", testQty: index === 0 ? item.payload.testQty : "",
        })));
    } catch { return []; }
  }
  function renderSent(entries = sentEntries, source = "Google Sheet") {
    sentEntries = entries;
    const clearButton = $("clear-shift");
    if (clearButton) { clearButton.hidden = !currentAdminSession(); clearButton.disabled = !entries.length || source !== "Google Sheet"; }
    const body = $("sent-rows"); body.replaceChildren();
    const totals = { minutes: 0, good: 0, ng: 0, test: 0 };
    const editButtons = new Set();
    entries.forEach((entry, index) => {
      totals.minutes += Number(entry.minutes || 0); totals.good += Number(entry.goodQty || 0);
      totals.ng += Number(entry.ngQty || 0); totals.test += Number(entry.testQty || 0);
      const tr = document.createElement("tr");
      const cells = [index + 1, entry.startTime, entry.endTime, entry.activityCode, `${entry.productName || "—"} / ${entry.partNo || "—"}`,
        entry.machineSpeed ? `${entry.machineSpeed} ชิ้น/นาที` : "—", `${entry.minutes || 0} นาที`, entry.goodQty === "" ? "—" : Number(entry.goodQty || 0).toLocaleString(),
        `${entry.entryUser || "—"}${entry.detail ? ` · ${entry.detail}` : ""}`];
      cells.forEach((value, position) => { const td = tr.insertCell(); td.textContent = String(value ?? ""); if (position === 7) td.className = "qty"; });
      const action = tr.insertCell();
      if (source === "Google Sheet" && entry.submissionId && !editButtons.has(entry.submissionId)) {
        editButtons.add(entry.submissionId);
        const button = document.createElement("button"); button.type = "button"; button.className = "button"; button.textContent = "แก้ไข";
        button.setAttribute("aria-label", `แก้ไขรอบที่ส่งแล้ว แถว ${index + 1}`);
        button.addEventListener("click", () => beginEdit(entry.submissionId)); action.append(button);
      }
      body.append(tr);
    });
    if (!entries.length) { const tr = document.createElement("tr"); const td = tr.insertCell(); td.colSpan = 10; td.className = "empty-record"; td.textContent = "กะนี้ยังไม่มีช่วงเวลาที่ส่งแล้ว"; body.append(tr); }
    $("sent-summary").replaceChildren();
    const quantitiesBySubmission = new Map();
    entries.forEach(entry => {
      const id = entry.submissionId || `${entry.startTime}-${entry.endTime}`;
      quantitiesBySubmission.set(id, (quantitiesBySubmission.get(id) || false) || entry.goodQty !== "");
    });
    const hasUnknownQty = [...quantitiesBySubmission.values()].some(known => !known);
    for (const [label, value] of [["ช่วงเวลา", `${entries.length} รายการ`], ["เวลารวม", duration(totals.minutes)], ["งานดี", `${totals.good.toLocaleString()}${hasUnknownQty ? "+" : ""}`], ["NG", `${totals.ng.toLocaleString()}${hasUnknownQty ? "+" : ""}`], ["Test", `${totals.test.toLocaleString()}${hasUnknownQty ? "+" : ""}`]]) {
      const span = document.createElement("span"); const strong = document.createElement("strong"); strong.textContent = value; span.append(`${label} `, strong); $("sent-summary").append(span);
    }
    $("sent-note").textContent = `${dateLabel($("date").value)} · ${$("shift").value === "day" ? "กะเช้า" : "กะดึก"} · ข้อมูลจาก ${source}${hasUnknownQty ? " · ยอดบางช่วงเก่าที่ไม่บันทึกแยกช่วงแสดงเป็น +" : ""}`;
  }
  function beginEdit(submissionId) {
    const entries = sentEntries.filter(entry => entry.submissionId === submissionId);
    if (!entries.length) return;
    if (rows.some(row => row.start || row.end || row.detail) || ["good", "ng", "test"].some(id => Number($(id).value || 0))) {
      if (!confirm("มีร่างที่ยังไม่ส่งอยู่ ต้องการแทนที่ร่างด้วยรายการที่เลือกแก้ไขหรือไม่?")) return;
    }
    const first = entries[0];
    editSubmission = { id: submissionId, version: first.submittedAt || "", date: first.productionDate, shift: first.shift };
    applyForm({ employee: first.entryUser, date: first.productionDate, shift: first.shift, product: first.productName,
      part: first.partNo, step: first.step || "-", speed: first.machineSpeed, cavity: first.cavityQty || 1,
      good: first.goodQty || 0, ng: first.ngQty || 0, test: first.testQty || 0 });
    rows = entries.map(entry => ({ id: emptyRow().id, start: normalizeClock(entry.startTime), end: normalizeClock(entry.endTime), code: entry.activityCode,
      detail: entry.detail || "", productName: entry.productName || "", partNo: entry.partNo || "", machineSpeed: entry.machineSpeed || "" }));
    pendingSubmissionId = ""; render(); scheduleSave();
    syncEditUi();
    $("time-form").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function syncEditUi() {
    $("edit-note").hidden = !editSubmission;
    $("cancel-edit").hidden = !editSubmission;
    $("edit-note").textContent = editSubmission ? `กำลังแก้ไขรอบที่ส่งแล้ว (${rows.length} ช่วงเวลา) · บันทึกจะปรับยอดเดิม ไม่บวกซ้ำ` : "";
    $("submit").textContent = editSubmission ? "บันทึกแก้ไขเข้า Google Sheet" : "ส่งยอดและตารางเวลาเข้า Google Sheet";
  }
  function cancelEdit() {
    editSubmission = null; rows = [emptyRow()]; pendingSubmissionId = "";
    ["good", "ng", "test"].forEach(id => { $(id).value = "0"; });
    syncEditUi(); render(); saveDraft();
  }
  async function loadShiftStatus() {
    const request = ++statusRequest, date = $("date").value, shift = $("shift").value;
    renderSent(localSentEntries(), "รายการในเครื่องนี้");
    if (!machineName || !date) return;
    try {
      const url = new URL(API); url.searchParams.set("action", "timeSheetStatus"); url.searchParams.set("machineId", machineId);
      url.searchParams.set("machineName", machineName); url.searchParams.set("date", date); url.searchParams.set("shift", shift);
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 30000);
      let response; try { response = await fetch(url, { cache: "no-store", signal: controller.signal }); } finally { clearTimeout(timer); }
      const result = await response.json();
      if (!response.ok || result.ok === false || !Array.isArray(result.entries)) throw new Error(result.error || "โหลดข้อมูลไม่ได้");
      if (request === statusRequest && date === $("date").value && shift === $("shift").value) renderSent(result.entries, "Google Sheet");
    } catch { if (request === statusRequest) $("sent-note").textContent += " · เชื่อมต่อชีตไม่ได้ แสดงข้อมูลที่เคยส่งจากเครื่องนี้"; }
  }
  async function clearShiftReport() {
    const session = currentAdminSession();
    if (!session) { showClearAuth(); setStatus("ต้องเข้าสู่ระบบด้วยบัญชี Administrator เพื่อจัดการรายงาน", "error"); return; }
    if (adminTokenExpired(session)) { showClearAuth(session); setStatus("สิทธิ์ผู้ดูแลหมดอายุ กรุณาเข้าสู่ระบบอีกครั้งก่อนล้างรายงาน", "error"); return; }
    if (!sentEntries.length) { setStatus("ไม่พบรายการของเครื่อง วันที่ และกะนี้", "error"); return; }
    const date = $("date").value, shift = $("shift").value;
    const shiftLabel = shift === "day" ? "กะเช้า" : "กะดึก";
    const target = `${machineName} · ${dateLabel(date)} · ${shiftLabel}`;
    if (!window.confirm(`ล้างยอดและช่วงเวลาทั้งหมดของ ${target} ออกจากรายงาน Google Sheet ใช่หรือไม่?\n\nจะลบเฉพาะเครื่อง วันที่ และกะนี้ ประวัติการดำเนินการจะเก็บไว้ตรวจสอบ`)) return;
    if (window.prompt(`พิมพ์ ลบ เพื่อยืนยันการล้างรายงานของ ${target}`) !== "ลบ") return;
    const button = $("clear-shift"); button.disabled = true; button.textContent = "กำลังล้างรายงาน…";
    setStatus(`กำลังล้างรายงาน ${target}…`);
    try {
      const response = await fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "deleteTimeSheetReport", payload: { token: session.dieSyncToken, machineId, machineName, date, shift } }) });
      const answer = await response.json();
      if (!response.ok || answer.ok === false) throw new Error(answer.error || "ล้างรายงานไม่สำเร็จ");
      try {
        const history = JSON.parse(localStorage.getItem(sentKey) || "[]");
        localStorage.setItem(sentKey, JSON.stringify(history.filter(item => item.payload?.date !== date || item.payload?.shift !== shift)));
      } catch {}
      await loadShiftStatus();
      const removed = answer.deleted?.deleted || {};
      setStatus(`ล้างรายงานแล้ว · ${target} · ยอด ${Number(removed.productionLogs || 0).toLocaleString()} รายการ · ช่วงเวลา ${Number(removed.timeIntervals || 0).toLocaleString()} แถว`, "success");
    } catch (error) {
      if (String(error.message).includes("SYNC_LOGIN_REQUIRED")) {
        showClearAuth(session);
        setStatus("สิทธิ์ผู้ดูแลหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง แล้วกดล้างรายงานใหม่", "error");
      } else setStatus(`ล้างรายงานไม่สำเร็จ: ${error.message || "กรุณาลองอีกครั้ง"}`, "error");
    } finally { button.textContent = "ล้างรายงานกะนี้ / Clear shift"; button.disabled = !sentEntries.length || !$('sent-note').textContent.includes('ข้อมูลจาก Google Sheet'); }
  }
  function updateSummary() {
    const result = evaluate();
    $("time-summary").replaceChildren();
    for (const [label, minutes] of [["เวลารวม", result.total], ["ผลิต A", result.totals.A], ["หยุด/กิจกรรมอื่น", result.total - result.totals.A]]) {
      const span = document.createElement("span"); span.append(`${label} `); const strong = document.createElement("strong"); strong.textContent = duration(minutes); span.append(strong); $("time-summary").append(span);
    }
    codes.filter(([code]) => result.totals[code] > 0).forEach(([code, label]) => { const span = document.createElement("span"); span.className = "code-total"; span.textContent = `${code} ${label}: ${duration(result.totals[code])}`; $("time-summary").append(span); });
    const minutesById = new Map(result.intervals.map(item => [item.row.id, item.minutes]));
    document.querySelectorAll("[data-duration-for]").forEach(cell => { const minutes = minutesById.get(cell.dataset.durationFor); cell.textContent = minutes == null ? "—" : duration(minutes); });
    $("time-errors").hidden = !result.errors.length;
    $("time-errors").replaceChildren(...result.errors.map(message => { const p = document.createElement("p"); p.textContent = message; return p; }));
    return result;
  }
  function parseCsv(csv) {
    const out = []; let row = [], field = "", quoted = false;
    for (let i = 0; i < csv.length; i++) {
      const char = csv[i];
      if (char === '"') { if (quoted && csv[i + 1] === '"') { field += '"'; i++; } else quoted = !quoted; }
      else if (char === "," && !quoted) { row.push(field); field = ""; }
      else if ((char === "\n" || char === "\r") && !quoted) { if (char === "\r" && csv[i + 1] === "\n") i++; row.push(field); if (row.some(Boolean)) out.push(row); row = []; field = ""; }
      else field += char;
    }
    row.push(field); if (row.some(Boolean)) out.push(row);
    const headers = out.shift() || []; return out.map(values => Object.fromEntries(headers.map((key, i) => [key, values[i] || ""])));
  }
  async function loadMachineData() {
    try {
      const response = await fetch("./assets/machine-time-sheet-machines.csv", { cache: "no-store" });
      if (!response.ok) throw new Error("Machine list unavailable");
      const machines = parseCsv(await response.text());
      const selected = machines.find(item => item.id === machineId) || machines.find(item => [item.name, ...String(item.aliases || "").split("|")].some((n) => clean(n) && clean(n).toLowerCase() === machineName.toLowerCase()));
      if (selected) { machineId = selected.id; machineName = selected.name; $("machine").value = machineName; $("machine-name").textContent = machineName; }
      else if (!machineName) { $("machine-name").textContent = "ไม่พบเครื่องจักร"; setStatus("กรุณาเปิดจากบัตรเครื่องหรือสแกน QR ประจำเครื่อง", "error"); }
    } catch { if (machineName) $("machine-name").textContent = machineName; }
    try {
      const response = await fetch("./assets/machine-time-sheet-products.csv", { cache: "no-store" });
      if (!response.ok) return;
      products = parseCsv(await response.text()).filter(item => item.machineId === machineId || clean(item.machineName).toLowerCase() === machineName.toLowerCase());
      $("product-list").replaceChildren(...[...new Set(products.map(item => item.productName))].map(name => new Option(name)));
      $("part-list").replaceChildren(...[...new Set(products.map(item => item.partNo))].map(name => new Option(name)));
      $("product-hint").textContent = `พบ ${products.length} รุ่นของเครื่องนี้ · เลือกจากรายการหรือกรอกงานใหม่`;
    } catch { $("product-hint").textContent = "โหลดรุ่นย้อนหลังไม่ได้ สามารถพิมพ์รุ่นและ Part No. เองได้"; }
  }
  function matchProduct() {
    const product = clean($("product").value).toLowerCase(), part = clean($("part").value).toLowerCase();
    const match = products.find(item => item.productName.toLowerCase() === product && (!part || item.partNo.toLowerCase() === part)) || products.find(item => item.partNo.toLowerCase() === part);
    if (match) { $("product").value = match.productName; $("part").value = match.partNo; $("step").value = match.step || "-"; scheduleSave(); }
  }
  function downloadDraft() {
    saveDraft();
    const payload = { format: "jrtl-time-sheet-v1", machineId, machineName, form: getForm(), rows, editSubmission, savedAt: new Date().toISOString() };
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `JRTL-Time-Sheet-${machineName.replace(/[^a-zA-Z0-9ก-๙_-]+/g, "-")}-${$("date").value}.json`; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); setStatus("ดาวน์โหลดไฟล์ร่างแล้ว เปิดไฟล์กลับมาแก้ได้", "success");
  }
  async function importDraft(file) {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.format !== "jrtl-time-sheet-v1" || !Array.isArray(data.rows) || !data.form) throw new Error("ไฟล์ไม่ใช่ใบลงเวลาของ JRTL");
      if (data.machineId !== machineId && clean(data.machineName).toLowerCase() !== machineName.toLowerCase()) throw new Error("ไฟล์นี้เป็นของเครื่องอื่น กรุณาเปิดที่เครื่องให้ตรง");
      if (data.rows.length > 120 || data.rows.some(row => !codes.some(([code]) => code === row.code))) throw new Error("ข้อมูลช่วงเวลาไม่ถูกต้อง");
      applyForm(data.form);
      rows = data.rows.map(row => ({ id: clean(row.id) || emptyRow().id, code: row.code, start: clean(row.start), end: clean(row.end), detail: clean(row.detail), productName: clean(row.productName), partNo: clean(row.partNo), machineSpeed: clean(row.machineSpeed) }));
      if (!rows.length) rows = [emptyRow()]; pendingSubmissionId = ""; editSubmission = data.editSubmission?.id ? data.editSubmission : null;
      syncEditUi(); render(); saveDraft(); void loadShiftStatus(); setStatus("เปิดไฟล์แล้ว แก้ไขและส่งยอดได้", "success");
    } catch (error) { setStatus(error.message || "เปิดไฟล์ไม่สำเร็จ", "error"); }
    $("import-file").value = "";
  }
  function validate(result) {
    const employee = clean($("employee").value), product = clean($("product").value), part = clean($("part").value);
    if (!machineName || !machineId) return "ไม่พบเครื่องจักร กรุณาเปิดจากบัตรเครื่องหรือ QR ประจำเครื่อง";
    if (employee.length < 2) return "กรุณาระบุชื่อพนักงานผู้กรอก";
    if (!$("date").value || !product || !part) return "กรุณาระบุวันที่ รุ่นงาน และ Part No.";
    if (!(Number($("speed").value) > 0) || !(Number($("cavity").value) > 0)) return "กรุณาระบุความเร็วเครื่องและจำนวนคาวิตี้";
    if (result.errors.length) return result.errors[0];
    if (!result.intervals.length) return "กรุณาเพิ่มช่วงเวลาเริ่ม–สิ้นสุดอย่างน้อย 1 ช่วง";
    const runningJobs = result.intervals.filter(item => item.row.code === "A").map(item => jobFor(item.row));
    if (runningJobs.some(job => !job.productName || !job.partNo || !(job.machineSpeed > 0))) return "ช่วงเวลาผลิต A ต้องมีรุ่น Part No. และความเร็ว";
    if (new Set(runningJobs.map(job => `${job.productName.toLowerCase()}|${job.partNo.toLowerCase()}|${job.machineSpeed}`)).size > 1) {
      return "ในหนึ่งรอบส่งยอดให้มีรุ่นงานและความเร็วเดียวกัน กรุณาส่งยอดรุ่นเดิมก่อน แล้วเปลี่ยนรุ่นส่งรอบใหม่";
    }
    const quantities = ["good", "ng", "test"].map(id => Number($(id).value || 0));
    if (quantities.some(number => !Number.isInteger(number) || number < 0)) return "ยอดผลิตต้องเป็นจำนวนเต็มที่ไม่ติดลบ";
    if (quantities.some(number => number > 0) && result.totals.A <= 0) return "มียอดผลิตแต่ยังไม่มีช่วงเวลา A ผลิตงาน";
    return "";
  }
  function payloadFor(result) {
    const now = new Date(), date = $("date").value, shift = $("shift").value;
    const running = result.intervals.find(item => item.row.code === "A");
    const currentJob = running ? jobFor(running.row) : { productName: clean($("product").value), partNo: clean($("part").value), machineSpeed: Number($("speed").value) };
    const nextDate = localDate(new Date(Date.parse(`${date}T08:00:00+07:00`) + 86400000));
    const details = [...result.intervals].sort((a, b) => a.from - b.from).map(item => { const job = jobFor(item.row); return `${item.row.start}–${item.row.end} | ${item.row.code} ${codes.find(([code]) => code === item.row.code)?.[1] || ""} | ${item.minutes} นาที | ${job.productName} / ${job.partNo} · ${job.machineSpeed} ชิ้น/นาที${clean(item.row.detail) ? ` | ${clean(item.row.detail).replace(/\s+/g, " ")}` : ""}`; });
    const data = {
      id: pendingSubmissionId || (crypto.randomUUID ? crypto.randomUUID() : `time-${Date.now()}`), recordDate: localDate(now), recordTime: localTime(now), entryUser: clean($("employee").value), submittedAt: `${localDate(now)} ${localTime(now)}`,
      timeIntervals: result.intervals.map(item => ({ start: item.row.start, end: item.row.end, code: item.row.code, minutes: item.minutes, detail: clean(item.row.detail).replace(/\s+/g, " "), ...jobFor(item.row) })),
      buttonDetails: [`ตารางเวลา / Time Sheet | ${date} | ${shift} | ผู้กรอก ${clean($("employee").value)}`, ...details, `รวม ${result.total} นาที · A ${result.totals.A} นาที · หยุด ${result.total - result.totals.A} นาที`].join("\n"),
      date, shift, shiftStartAt: `${date}T${shift === "night" ? "20:00" : "08:00"}:00+07:00`, shiftEndAt: shift === "night" ? `${nextDate}T08:00:00+07:00` : `${date}T20:00:00+07:00`,
      machineId, machineName, productName: currentJob.productName, partNo: currentJob.partNo, step: clean($("step").value) || "-", materialOfProduction: clean($("material").value),
      workMinutes: result.total, timeSlots: Math.round(result.total / 5), minutesPerSlot: 5, normalMinutes: result.totals.A, machineSpeed: currentJob.machineSpeed, cavityQty: Number($("cavity").value),
      goodQty: Number($("good").value || 0), ngQty: Number($("ng").value || 0), testQty: Number($("test").value || 0), note: clean($("notes").value), createdAt: now.toISOString(), updatedAt: now.toISOString(), source: "google-sheet",
    };
    codes.forEach(([code, , field]) => { if (field) data[field] = result.totals[code]; });
    return data;
  }
  async function submit(event) {
    event.preventDefault(); if (sending) return;
    const result = updateSummary(), error = validate(result);
    if (error) { setStatus(error, "error"); return; }
    const payload = payloadFor(result);
    if (editSubmission) {
      if (payload.date !== editSubmission.date || payload.shift !== editSubmission.shift) { setStatus("แก้ไขรายการเดิมต้องคงวันที่และกะเดิม", "error"); return; }
      payload.id = editSubmission.id;
    } else pendingSubmissionId = payload.id;
    saveDraft(); sending = true; $("submit").disabled = true; $("submit").textContent = "กำลังส่งตามคิว…"; setStatus("กำลังส่งข้อมูลไป Google Sheet กรุณารอการยืนยัน");
    try {
      const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 180000);
      let response;
      try { response = await fetch(API, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(editSubmission
        ? { action: "updateTimeSheetSubmission", payload: { ...payload, expectedSubmittedAt: editSubmission.version } }
        : { action: "appendLog", payload }), signal: controller.signal }); }
      finally { clearTimeout(timeout); }
      const text = await response.text(); let answer; try { answer = JSON.parse(text); } catch { throw new Error("คำตอบจาก Google Sheet ไม่ถูกต้อง"); }
      if (!response.ok || answer.ok === false) throw new Error(answer.error || "ส่งยอดไม่สำเร็จ");
      const wasEdit = Boolean(editSubmission);
      try { const history = JSON.parse(localStorage.getItem(sentKey) || "[]").filter(item => item.payload?.id !== payload.id); history.unshift({ payload, sentAt: new Date().toISOString() }); localStorage.setItem(sentKey, JSON.stringify(history.slice(0, 120))); } catch {}
      editSubmission = null; pendingSubmissionId = ""; rows = [emptyRow()]; ["good", "ng", "test"].forEach(id => { $(id).value = "0"; }); $("notes").value = "";
      syncEditUi();
      render(); saveDraft(); void loadShiftStatus(); setStatus(`${wasEdit ? "อัปเดตรายการเดิม" : "ส่งยอดและตารางเวลา"}เข้า Google Sheet แล้ว · ${machineName} · ${dateLabel(payload.date)} · ${payload.entryUser}`, "success");
    } catch (caught) { setStatus(`ยังยืนยันการบันทึกไม่ได้: ${caught.message || "เครือข่ายขัดข้อง"} · ร่างยังอยู่ กดส่งซ้ำได้ด้วยรหัสรายการเดิม`, "error"); saveDraft(); }
    finally { sending = false; $("submit").disabled = false; syncEditUi(); }
  }
  const dateLabel = value => value.split("-").reverse().join("/");
  function init() {
    $("machine").value = machineName; $("machine-name").textContent = machineName || "ไม่พบชื่อเครื่อง"; document.title = `${machineName || "ใบลงเวลา"} · JRTL-PS`;
    $("date").value = localDate(); $("shift").value = Number(localTime().slice(0, 2)) >= 20 || Number(localTime().slice(0, 2)) < 8 ? "night" : "day";
    if ($("shift").value === "night" && Number(localTime().slice(0, 2)) < 8) $("date").value = localDate(new Date(Date.now() - 86400000));
    try { const saved = JSON.parse(localStorage.getItem(draftKey) || "null"); if (saved?.format === "jrtl-time-sheet-v1" && saved.machineName === machineName) {
      const currentDate = $("date").value, currentShift = $("shift").value;
      applyForm(saved.form); if (Array.isArray(saved.rows) && saved.rows.length) rows = saved.rows; pendingSubmissionId = clean(saved.pendingSubmissionId);
      editSubmission = saved.editSubmission?.id ? saved.editSubmission : null;
      if (!editSubmission && !pendingSubmissionId && rows.every(row => !row.start && !row.end && !row.detail) &&
          ["good", "ng", "test"].every(id => Number(saved.form[id] || 0) === 0) && !clean(saved.form.notes) &&
          (saved.form.date !== currentDate || saved.form.shift !== currentShift)) {
        $("date").value = currentDate; $("shift").value = currentShift; rows = [emptyRow()];
        for (const id of ["product", "part", "step", "material", "speed", "cavity"]) $(id).value = "";
      }
    } } catch {}
    const qrEmployee = sessionStorage.getItem(`jrtl-time-sheet-employee:${initialName.toLowerCase()}`);
    if (qrEmployee) { $("employee").value = clean(qrEmployee); sessionStorage.removeItem(`jrtl-time-sheet-employee:${initialName.toLowerCase()}`); }
    else if (params.get("employee")) $("employee").value = clean(params.get("employee"));
    $("code-legend").replaceChildren(...codes.map(([code, label]) => { const span = document.createElement("span"); const b = document.createElement("b"); b.textContent = code; span.append(b, ` ${label}`); return span; }));
    $("add-row").addEventListener("click", () => { if (rows.length >= 120) { setStatus("เพิ่มได้สูงสุด 120 ช่วงเวลาต่อร่าง", "error"); return; } rows.push(emptyRow()); render(); scheduleSave(); });
    $("clear-shift")?.addEventListener("click", clearShiftReport);
    $("cancel-edit").addEventListener("click", cancelEdit);
    $("clear-auth-submit").addEventListener("click", reauthenticateClear);
    for (const id of ["clear-auth-user", "clear-auth-password"]) $(id).addEventListener("keydown", event => {
      if (event.key === "Enter") { event.preventDefault(); void reauthenticateClear(); }
    });
    $("download").addEventListener("click", downloadDraft); $("import").addEventListener("click", () => $("import-file").click()); $("import-file").addEventListener("change", event => importDraft(event.target.files[0]));
    $("product").addEventListener("change", matchProduct); $("part").addEventListener("change", matchProduct);
    $("time-form").addEventListener("input", scheduleSave); $("time-form").addEventListener("change", () => { updateSummary(); scheduleSave(); }); $("time-form").addEventListener("submit", submit);
    for (const id of ["date", "shift"]) $(id).addEventListener("change", () => { void loadShiftStatus(); });
    syncEditUi(); render(); void loadMachineData().then(() => loadShiftStatus());
  }
  init();
})();

