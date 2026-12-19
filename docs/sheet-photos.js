// Photos kept in a Google Sheet instead of Google Drive have ids starting with "sp-" (repairs saved while Drive
// is not authorised for Apps Script, and sorting photos). Pages draw every photo as a Drive thumbnail / link;
// this script finds the ones with an "sp-" id, loads them from the API (?action=sortingPhoto) and shows them,
// and opens them in a viewer on tap. Works on any page that includes it, also for content added later.
(() => {
  const API = "https://script.google.com/macros/s/AKfycbz05f1rSaHl73PFVAoOA7T2DCfBwVEcTJ564zrwU2GariZgTkLH3KGbxzSSXtTwgXj6Wg/exec";
  const cache = new Map(), waiting = new Map();
  const idOf = (url) => { const m = String(url || "").match(/(?:[?&]id=|\/file\/d\/)(sp-[A-Za-z0-9]{8,40})/); return m ? m[1] : ""; };

  async function load(ids) {
    const need = [...new Set(ids)].filter((id) => !cache.has(id) && !waiting.has(id));
    for (let k = 0; k < need.length; k += 6) {
      const part = need.slice(k, k + 6);
      const job = (async () => {
        try {
          const url = new URL(API); url.searchParams.set("action", "sortingPhoto"); url.searchParams.set("ids", part.join(","));
          const ans = await (await fetch(url, { cache: "no-store" })).json();
          Object.entries(ans.photos || {}).forEach(([id, data]) => cache.set(id, data));
        } catch {}
        part.forEach((id) => { if (!cache.has(id)) cache.set(id, ""); waiting.delete(id); });
      })();
      part.forEach((id) => waiting.set(id, job));
    }
    await Promise.all(ids.map((id) => waiting.get(id)).filter(Boolean));
  }

  function view(src) {
    const box = document.createElement("div");
    box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "รูป / Photo");
    box.style.cssText = "position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.85);display:flex;align-items:center;justify-content:center;padding:16px";
    box.innerHTML = `<img alt="รูป / Photo" style="max-width:100%;max-height:100%;border-radius:8px"><button type="button" aria-label="ปิด / Close" style="position:absolute;top:12px;right:12px;font-size:22px;border:0;border-radius:50%;width:44px;height:44px;background:#fff;cursor:pointer">✕</button>`;
    box.querySelector("img").src = src;
    box.addEventListener("click", () => box.remove());
    document.body.append(box);
  }

  function scan(root) {
    const imgs = [...root.querySelectorAll('img[src*="id=sp-"]')].filter((img) => !img.dataset.spDone);
    const links = [...root.querySelectorAll('a[href*="/file/d/sp-"]')].filter((a) => !a.dataset.spDone);
    if (!imgs.length && !links.length) return;
    imgs.forEach((img) => { img.dataset.spDone = "1"; img.dataset.sp = idOf(img.src); img.removeAttribute("src"); img.alt = img.alt || "รูป / Photo"; });
    links.forEach((a) => {
      a.dataset.spDone = "1"; a.dataset.sp = idOf(a.href); a.removeAttribute("target"); a.href = "#";
      a.addEventListener("click", async (e) => { e.preventDefault(); await load([a.dataset.sp]); const d = cache.get(a.dataset.sp); if (d) view(d); else alert("โหลดรูปไม่ได้ / Photo could not be loaded"); });
    });
    load(imgs.map((img) => img.dataset.sp)).then(() => imgs.forEach((img) => { const d = cache.get(img.dataset.sp); if (d) img.src = d; else img.alt = "โหลดรูปไม่ได้ / Photo not loaded"; }));
  }

  const start = () => { scan(document); new MutationObserver(() => scan(document)).observe(document.body, { childList: true, subtree: true }); };
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  globalThis.JRTL_SHEET_PHOTOS = { load, cache };
})();
