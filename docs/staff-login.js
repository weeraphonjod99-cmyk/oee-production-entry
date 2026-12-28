// Sign in with an employee ID, and the employee view of the app.
//  - The sign-in card gets an "employee ID" box. The ID is checked against the current people list (staff-lookup.js).
//  - The session is a normal "production" session with employee:true. index.html patches the app's own page check so
//    that such a session opens only Employee Entry, Part Tags and Warehouse Work (their own pages) and Dashboard; this script hides the other menu items and keeps
//    only the target and live production parts of the Dashboard. Everything not listed below stays hidden, so new
//    menu items and dashboard panels are not shown to employees until they are added here.
// This is a view limit, not a security boundary: an ID has no password and the data API itself is open.
(() => {
  "use strict";
  const KEY = "oee-production-session-v1", RESUME = "jrtl-app-resume-v1", CLS = "jrtl-employee";
  const root = document.documentElement;
  const session = () => { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch { return null; } };
  const isEmployee = () => session()?.employee === true;
  const MENU = /Employee Entry|Part Tags|Warehouse Work|\/\s*Dashboard/i;
  const SECTIONS = ["pd-nav", "pd-overview", "pd-2h-monitor", "pd-g-daily", "pd-g-machine", "pd-machine-tracker", "pd-target-leaders"];
  const LINKS = ["#pd-overview", "#pd-2h-monitor", "#pd-g-machine", "#pd-target-leaders", "./production-tv.html"];

  const style = document.createElement("style");
  style.textContent = `
.${CLS} .side-nav nav > *:not([data-emp-ok]),
.${CLS} .dashboard-layout > *${SECTIONS.map((id) => `:not(#${id})`).join("")},
.${CLS} #pd-nav > *${LINKS.map((h) => `:not([href="${h}"])`).join("")},
.${CLS} #pd-g-daily button,
.${CLS} .capacity-source-status > a,
.${CLS} .topbar-actions [data-emp-hide],
.${CLS} #jrtl-process-launch { display: none !important; }
.${CLS} .user-panel > div > span { font-size: 0 !important; }
.${CLS} .user-panel > div > span::after { content: "พนักงาน / Employee"; font-size: 11px; }
.staff-login { display: grid; gap: 10px; padding: 14px; border: 2px solid #1f7a4c; border-radius: 12px; background: #f3faf6; }
.staff-login label { display: grid; gap: 6px; margin: 0; font-weight: 700; color: #12304f; }
.staff-login input { box-sizing: border-box; width: 100%; min-height: 48px; padding: 0 14px; border: 1px solid #9cc7b0; border-radius: 10px; font: inherit; font-size: 20px; font-weight: 700; background: #fff; color: #12304f; }
.staff-login input:focus-visible { outline: 3px solid #1f7a4c55; }
.staff-login button { min-height: 48px; border: 0; border-radius: 10px; background: #1f7a4c; color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
.staff-login button:disabled { opacity: .6; }
.staff-login p { margin: 0; font-size: 13px; color: #4b6078; }
.staff-login p.bad { color: #b42318; font-weight: 700; }
.staff-login-or { margin: 4px 0 0; text-align: center; font-size: 13px; color: #5b6f84; }`;
  document.head.append(style);

  async function signIn(box) {
    const input = box.querySelector("input"), button = box.querySelector("button"), msg = box.querySelector("p");
    const say = (text, bad) => { msg.textContent = text; msg.className = bad ? "bad" : ""; };
    const id = input.value.trim();
    if (!id) { say("กรุณาใส่รหัสพนักงาน / Enter your employee ID", true); input.focus(); return; }
    if (button.disabled) return;
    button.disabled = true; say("กำลังตรวจสอบรหัส… / Checking ID…");
    try {
      await window.JRTL_STAFF.load();
      const person = window.JRTL_STAFF.find(id);
      if (!person) {
        say(window.JRTL_STAFF.ready() ? "ไม่พบรหัสพนักงานนี้ / Employee ID not found" : "โหลดรายชื่อพนักงานไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วเปิดหน้านี้ใหม่ / Employee list could not load. Check the internet and reopen this page", true);
        return;
      }
      localStorage.setItem(KEY, JSON.stringify({ username: person.id, displayName: person.name || person.id, role: "production", employee: true, signedInAt: new Date().toISOString() }));
      localStorage.removeItem(RESUME); // the previous user's page on a shared device
      location.reload();
    } catch { say("เข้าสู่ระบบไม่สำเร็จ ลองอีกครั้ง / Sign-in failed, try again", true); }
    finally { button.disabled = false; }
  }

  function addLogin(card) {
    const box = document.createElement("div");
    box.className = "staff-login";
    box.innerHTML = `<label>พนักงาน: ใส่รหัสพนักงาน / Employee ID<input type="text" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" enterkeyhint="go" placeholder="รหัสพนักงาน / Employee ID"></label><button type="button">เข้าใช้งานด้วยรหัสพนักงาน / Sign in with ID</button><p role="status">ไม่ต้องใช้รหัสผ่าน / No password needed</p>`;
    const or = document.createElement("p");
    or.className = "staff-login-or";
    or.textContent = "หรือเข้าด้วยชื่อผู้ใช้และรหัสผ่าน / Or sign in with a username and password";
    card.querySelector(".login-brand").after(box, or);
    box.querySelector("button").addEventListener("click", () => signIn(box));
    // Enter must not submit the username and password form around this box.
    box.querySelector("input").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); signIn(box); } });
    window.JRTL_STAFF?.load();
  }

  function apply() {
    const card = document.querySelector("form.login-card");
    if (card) {
      root.classList.remove(CLS); // signed out
      if (!card.querySelector(".staff-login") && card.querySelector(".login-brand")) addLogin(card);
      return;
    }
    if (!root.classList.contains(CLS)) return;
    document.querySelectorAll(".side-nav nav > button:not([data-emp-ok])").forEach((b) => { if (MENU.test(b.textContent)) b.dataset.empOk = "1"; });
    document.querySelectorAll(".topbar-actions button:not([data-emp-hide])").forEach((b) => { if (/^\s*(CSV|PDF)\s*$/.test(b.textContent)) b.dataset.empHide = "1"; });
  }

  root.classList.toggle(CLS, isEmployee());
  // Other scripts click menu items themselves (for example to reopen the last page): stop those too.
  addEventListener("click", (e) => {
    if (!root.classList.contains(CLS)) return;
    const b = e.target instanceof Element && e.target.closest(".side-nav nav > button");
    if (b && !MENU.test(b.textContent)) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; apply(); }); }).observe(root, { childList: true, subtree: true });
  apply();

  // Someone who has left the company is signed out the next time the app opens.
  if (isEmployee()) window.JRTL_STAFF?.load().then(() => {
    const s = session();
    if (s?.employee && window.JRTL_STAFF.ready() && !window.JRTL_STAFF.find(s.username)) { localStorage.removeItem(KEY); location.reload(); }
  });
})();
