// Popup on the app's main page when a machine sends its output from the time sheet: which machine, which slot,
// how many good / NG pieces and who sent it. Polls the latest submissions every 30 seconds while the page is
// shown; submissions already there when the page opens are not announced.
(() => {
  "use strict";
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const SEEN_KEY = "jrtl-submission-alerts-seen-v1", MUTE_KEY = "jrtl-submission-alerts-muted";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fmt = (v) => (Number(v) || 0).toLocaleString("th-TH");
  let seen = null; // id -> submittedAt
  try { const s = JSON.parse(sessionStorage.getItem(SEEN_KEY) || "null"); if (s && typeof s === "object") seen = s; } catch {}
  const muted = () => { try { return localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; } };

  // System notifications (the phone's notification list / the app icon): need the user's permission, asked
  // with a button because phones only ask after a tap. The icon badge counts sends since the app was last looked at.
  const canNotify = "Notification" in window && "serviceWorker" in navigator;
  let swReg = null, unread = 0;
  if (canNotify) navigator.serviceWorker.register("./app-notify-sw.js", { scope: "./" }).then((r) => { swReg = r; }).catch(() => {});
  const setBadge = (n) => { try { if (n > 0) navigator.setAppBadge?.(n); else navigator.clearAppBadge?.(); } catch {} };
  function systemNotify(s, edited) {
    if (!canNotify || Notification.permission !== "granted") return;
    const slot = s.start && s.end ? `${s.start}–${s.end}` : s.block || "";
    const qty = !s.goodQty && !s.ngQty && !(s.codes || []).includes("A") ? `หยุด / Stop ${(s.codes || []).join(", ")} · ${fmt(s.minutes)} นาที / min` : `งานดี / Good ${fmt(s.goodQty)} ชิ้น / pcs${s.ngQty ? ` · NG ${fmt(s.ngQty)}` : ""}`;
    const title = `${edited ? "✏️ แก้ไขยอด / Updated" : "📥 ส่งยอด / Sent"} · ${s.machineName || s.machineId || ""}`;
    const opts = { body: `${slot}${s.partNo ? ` · ${s.partNo}` : ""}\n${qty}\nโดย / by ${s.entryUser || "—"}`, tag: `sub-${s.id}`, icon: "./icon-192.png", badge: "./icon-192.png", renotify: true };
    const reg = swReg || null;
    (reg ? reg.showNotification(title, opts) : Promise.reject()).catch(() => { try { new Notification(title, opts); } catch {} });
  }
  function bellButton() {
    if (!canNotify || Notification.permission !== "default" || document.getElementById("sub-bell")) return;
    const b = document.createElement("button"); b.type = "button"; b.id = "sub-bell"; b.className = "sub-bell";
    b.innerHTML = "🔔 เปิดแจ้งเตือนส่งยอด<br><small>Turn on output alerts</small>";
    b.addEventListener("click", async () => { try { await Notification.requestPermission(); } catch {} b.remove(); if (Notification.permission === "granted") systemNotify({ id: "test", machineName: "JRTL-PS", start: "", end: "", goodQty: 0, ngQty: 0, codes: ["A"], entryUser: "แจ้งเตือนเปิดแล้ว / Alerts on" }, false); });
    stack().before(b);
  }

  function stack() {
    let box = document.getElementById("sub-alerts");
    if (!box) { box = document.createElement("div"); box.id = "sub-alerts"; box.className = "sub-alerts"; box.setAttribute("aria-live", "polite"); document.body.append(box); }
    return box;
  }
  function show(s, edited) {
    const box = stack();
    while (box.children.length >= 4) box.firstElementChild.remove();
    const el = document.createElement("div");
    el.className = `sub-alert${edited ? " is-edit" : ""}`;
    const stop = !s.goodQty && !s.ngQty && !(s.codes || []).includes("A");
    const slot = s.start && s.end ? `${s.start}–${s.end}` : s.block || "";
    const shift = s.shift === "夜" || s.shift === "night" ? "กะดึก / Night" : "กะวัน / Day";
    el.innerHTML = `<button type="button" class="sub-alert-x" aria-label="ปิด / Close">✕</button>
      <div class="sub-alert-title">${edited ? "✏️ แก้ไขยอด / Output updated" : "📥 ส่งยอดแล้ว / Output sent"}</div>
      <div class="sub-alert-machine">${esc(s.machineName || s.machineId || "—")}</div>
      <div class="sub-alert-line">${esc(slot)} · ${shift}${s.partNo ? ` · ${esc(s.partNo)}` : ""}</div>
      <div class="sub-alert-qty">${stop ? `หยุด / Stop ${esc((s.codes || []).join(", "))} · ${fmt(s.minutes)} นาที / min` : `งานดี / Good <b>${fmt(s.goodQty)}</b> ชิ้น / pcs${s.ngQty ? ` · NG <b>${fmt(s.ngQty)}</b>` : ""}`}</div>
      <div class="sub-alert-by">โดย / by ${esc(s.entryUser || "—")} · ${esc(String(s.submittedAt || "").slice(11, 16))}</div>`;
    el.querySelector(".sub-alert-x").addEventListener("click", () => el.remove());
    box.append(el);
    setTimeout(() => { el.classList.add("is-out"); setTimeout(() => el.remove(), 400); }, 15000);
  }
  async function poll() {
    let list;
    try {
      const res = await fetch(`${API}?action=recentSubmissions&t=${Date.now()}`, { cache: "no-store" });
      const ans = await res.json(); if (!ans || ans.ok === false || !Array.isArray(ans.submissions)) return;
      list = ans.submissions;
    } catch { return; }
    const first = !seen; seen = seen || {};
    const fresh = [];
    for (const s of list) {
      const was = seen[s.id];
      if (!first && was !== s.submittedAt) fresh.push([s, was != null]);
      seen[s.id] = s.submittedAt;
    }
    // Keep the memory small: only ids still in the latest list.
    const ids = new Set(list.map((s) => s.id)); Object.keys(seen).forEach((k) => { if (!ids.has(k)) delete seen[k]; });
    try { sessionStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch {}
    if (muted() || !fresh.length) return;
    fresh.reverse();
    fresh.forEach(([s, edited]) => systemNotify(s, edited));
    if (document.hidden) { unread += fresh.length; setBadge(unread); }
    else fresh.slice(-4).forEach(([s, edited]) => show(s, edited));
  }
  // Every 30 s while shown; every minute in the background (the browser may slow or stop it once the app is closed).
  let last = 0;
  const tick = () => { const gap = document.hidden ? 60000 : 30000; if (Date.now() - last >= gap - 1000) { last = Date.now(); void poll(); } };
  const start = () => {
    last = Date.now(); void poll(); bellButton(); setInterval(tick, 10000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { unread = 0; setBadge(0); last = Date.now(); void poll(); } });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
