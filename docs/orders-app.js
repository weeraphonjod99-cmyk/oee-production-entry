// The production orders page as its own installable app (production-orders.html?app=1): sign-in with the employee ID
// and the install button. The app has its own session, so it never changes who is signed in to JRTL-PS on the same
// device. Opened from the JRTL-PS menu, a person already signed in there does not sign in again.
// An ID has no password: this shows who uses the app and keeps out unknown IDs, it is not a security boundary.
(() => {
  "use strict";
  const KEY = "jrtl-orders-session-v1", MAIN = "oee-production-session-v1", $ = (id) => document.getElementById(id);
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
  const standalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const app = standalone() || new URLSearchParams(location.search).get("app") === "1";
  let enter; window.JRTL_ORDERS_SIGNED_IN = new Promise((ok) => { enter = ok; });

  // ---------- sign-in ----------
  function inside(user) {
    $("a-login").hidden = true; document.documentElement.classList.remove("po-locked");
    if (user) { $("a-user").textContent = `${user.name} (${user.id})`; $("a-user").hidden = $("a-out").hidden = false; $("a-home").hidden = true; }
    enter();
  }
  const say = (text, bad) => { $("a-msg").textContent = text; $("a-msg").className = `rp-status-msg${bad ? " error" : ""}`; };
  $("a-form").addEventListener("submit", async (e) => {
    e.preventDefault(); const id = $("a-id").value.trim(), go = $("a-go"); if (go.disabled) return;
    if (!id) { say("กรุณาใส่รหัสพนักงาน / Enter your employee ID", true); $("a-id").focus(); return; }
    go.disabled = true; say("กำลังตรวจสอบรหัส… / Checking ID…");
    try {
      await window.JRTL_STAFF.load(); const p = window.JRTL_STAFF.find(id);
      if (!p) { say(window.JRTL_STAFF.ready() ? "ไม่พบรหัสพนักงานนี้ / Employee ID not found" : "โหลดรายชื่อพนักงานไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วเปิดหน้านี้ใหม่ / Employee list could not load. Check the internet and reopen this page", true); return; }
      const user = { id: p.id, name: p.name || p.id, at: new Date().toISOString() };
      localStorage.setItem(KEY, JSON.stringify(user)); say(""); inside(user);
    } catch { say("เข้าสู่ระบบไม่สำเร็จ ลองอีกครั้ง / Sign-in failed, try again", true); } finally { go.disabled = false; }
  });
  const signOut = () => { localStorage.removeItem(KEY); location.reload(); };
  $("a-out").addEventListener("click", signOut);
  const user = read(KEY), main = read(MAIN);
  if (user?.id && (app || !main?.username)) {
    inside(user);
    // Someone who has left the company is signed out the next time the app opens.
    void window.JRTL_STAFF.load().then(() => { if (window.JRTL_STAFF.ready() && !window.JRTL_STAFF.find(user.id)) signOut(); });
  } else if (!app && main?.username && !main.employee) inside(null);
  else { $("a-login").hidden = false; $("a-id").focus(); void window.JRTL_STAFF.load(); }

  // ---------- install ----------
  let offer = null; const buttons = document.querySelectorAll("[data-install]");
  const paint = () => { buttons.forEach((b) => { b.hidden = standalone(); }); $("a-here").hidden = !offer; };
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); offer = e; paint(); });
  addEventListener("appinstalled", () => { offer = null; $("a-dlg").close(); paint(); });
  const install = async () => { if (!offer) return; const o = offer; offer = null; paint(); o.prompt(); await o.userChoice.catch(() => null); };
  $("a-here").addEventListener("click", install);
  async function dialog() {
    // On a phone the browser's own question is enough; on a computer the QR for the phone is shown too.
    if (offer && matchMedia("(pointer: coarse)").matches) { void install(); return; }
    $("a-dlg").showModal();
    if (!$("a-qr").firstChild) {
      if (!window.qrcode) await new Promise((ok) => { const s = document.createElement("script"); s.src = "./vendor/qrcode-generator-1.4.4.js"; s.onload = s.onerror = ok; document.head.append(s); });
      if (window.qrcode) { const q = window.qrcode(0, "M"); q.addData(new URL("./production-orders.html?app=1", location.href).href); q.make(); $("a-qr").innerHTML = q.createSvgTag({ cellSize: 4, margin: 8, scalable: true }); }
    }
  }
  buttons.forEach((b) => b.addEventListener("click", dialog)); paint();
  if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("./production-orders-sw.js", { scope: "./production-orders" }).catch(() => {}));
})();
