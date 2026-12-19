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
    if (document.hidden) return;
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
    if (muted()) return;
    fresh.reverse().slice(-4).forEach(([s, edited]) => show(s, edited));
  }
  const start = () => { void poll(); setInterval(poll, 30000); document.addEventListener("visibilitychange", () => { if (!document.hidden) void poll(); }); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
