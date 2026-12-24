// Dashboard section: the per-machine 2-hour monitor (machine-2h-monitor.html) embedded under the overview.
// The monitor page does the work; this only places it, loads it when scrolled near, and sizes the frame.
(() => {
  const ID = "pd-2h-monitor";
  const PAGE = "./machine-2h-monitor.html";
  const pageUrl = (machine, embed) => {
    const url = new URL(PAGE, location.href);
    if (embed) { url.searchParams.set("embed", "1"); url.searchParams.set("v", "machine-groups-20261218"); }
    if (machine?.id) url.searchParams.set("id", machine.id);
    if (machine?.name) url.searchParams.set("name", machine.name);
    return url.href;
  };

  const build = () => {
    const root = document.createElement("section");
    root.id = ID;
    root.className = "pd-2h-monitor";
    root.innerHTML = `
      <header class="pd2h-head">
        <div><h2>มอนิเตอร์ราย 2 ชั่วโมง / 2-hour monitor</h2>
          <p>ทุกเครื่องที่กำลังผลิตขึ้นเองโดยไม่ต้องเลือก · กดที่เครื่องเพื่อดูรายละเอียด · รีเฟรชทุก 1 นาที / Every machine that is producing shows up on its own · tap one for its detail · refreshes every minute</p></div>
        <a class="pd2h-full" target="_blank" rel="noopener" href="${pageUrl(null, false)}">⛶ เปิดเต็มจอ / Full screen</a>
      </header>
      <div class="pd2h-frame-wrap"><p class="pd2h-wait">กำลังโหลดมอนิเตอร์… / Loading monitor…</p></div>`;
    const wrap = root.querySelector(".pd2h-frame-wrap");
    const load = () => {
      if (wrap.querySelector("iframe")) return;
      const frame = document.createElement("iframe");
      frame.title = "มอนิเตอร์ราย 2 ชั่วโมง / 2-hour monitor";
      frame.src = pageUrl(null, true);
      frame.setAttribute("scrolling", "no");
      frame.addEventListener("load", () => wrap.querySelector(".pd2h-wait")?.remove(), { once: true });
      wrap.append(frame);
    };
    // Load only when the section comes near the screen, so the dashboard does not wait on it.
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((list) => { if (list.some((e) => e.isIntersecting)) { io.disconnect(); load(); } }, { rootMargin: "300px" });
      io.observe(root);
    } else load();
    return root;
  };

  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || e.data?.type !== "jrtl-2h-monitor") return;
    const root = document.getElementById(ID);
    const frame = root?.querySelector("iframe");
    if (!frame || e.source !== frame.contentWindow) return;
    if (e.data.height > 0) frame.style.height = `${e.data.height}px`;
    root.querySelector(".pd2h-full").href = pageUrl(e.data.machine, false);
  });

  const addNavLink = () => {
    const nav = document.getElementById("pd-nav");
    if (!nav || nav.querySelector(`a[href="#${ID}"]`)) return;
    const a = document.createElement("a");
    a.href = `#${ID}`;
    a.textContent = "มอนิเตอร์ 2 ชม. / 2h monitor";
    const overview = nav.querySelector('a[href="#pd-overview"]');
    if (overview) overview.after(a); else nav.append(a);
  };
  // Link to the read-only production capacity page (capacity.html).
  const addCapacityLink = () => {
    const nav = document.getElementById("pd-nav");
    if (!nav || nav.querySelector('a[data-jrtl-capacity]')) return;
    const a = document.createElement("a");
    a.href = "./capacity.html";
    a.target = "_blank";
    a.rel = "noopener";
    a.dataset.jrtlCapacity = "1";
    a.textContent = "กำลังการผลิต / Capacity ↗";
    nav.append(a);
  };
  const addArchiveLink = () => {
    const nav = document.getElementById("pd-nav");
    if (!nav || nav.querySelector('a[data-jrtl-archive]')) return;
    const a = document.createElement("a");
    a.href = "./shift-report-archive.html";
    a.target = "_blank";
    a.rel = "noopener";
    a.dataset.jrtlArchive = "1";
    a.textContent = "รายงานย้อนหลัง / Past reports ↗";
    nav.append(a);
  };

  // Links to the analytics page and the wall-screen TV page.
  const addPageLink = (key, href, text) => {
    const nav = document.getElementById("pd-nav");
    nav?.querySelector('a[data-jrtl-page="analytics"]')?.remove(); // now a dashboard section (#pd-analytics)
    if (!nav || nav.querySelector(`a[data-jrtl-page="${key}"]`)) return;
    const a = document.createElement("a");
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener";
    a.dataset.jrtlPage = key;
    a.textContent = text;
    nav.append(a);
  };

  // Dashboard section: the production analytics page (production-analytics.html) embedded after the 2-hour monitor.
  const PA_ID = "pd-analytics";
  const buildAnalytics = () => {
    const root = document.createElement("section");
    root.id = PA_ID;
    root.className = "pd-2h-monitor pd-analytics";
    root.innerHTML = `
      <header class="pd2h-head">
        <div><h2>ประสิทธิภาพเครื่องและวิเคราะห์การผลิต / Machine efficiency &amp; production analytics</h2>
          <p>ประสิทธิภาพการเดินเครื่องรายเครื่อง (OEE) ราย วัน · สัปดาห์ · เดือน · ไตรมาส · ปี · % Yield แยกเครื่อง · ยอดผลิต FG/NG และชั่วโมงเครื่อง · % NG · Trend NG แยกเครื่อง · Export PowerPoint / Machine efficiency (OEE) by machine per day · week · month · quarter · year · % yield by machine · FG/NG output and machine hours · NG rate · NG trend by machine · PowerPoint export</p></div>
        <a class="pd2h-full" target="_blank" rel="noopener" href="./production-analytics.html">⛶ เปิดเต็มจอ / Full screen</a>
      </header>
      <div class="pd2h-frame-wrap"><p class="pd2h-wait">กำลังโหลดกราฟวิเคราะห์… / Loading analytics…</p></div>`;
    const wrap = root.querySelector(".pd2h-frame-wrap");
    const load = () => {
      if (wrap.querySelector("iframe")) return;
      const frame = document.createElement("iframe");
      frame.title = "วิเคราะห์การผลิต / Production analytics";
      frame.src = new URL("./production-analytics.html?embed=1&v=pa-plan630-20261216", location.href).href;
      frame.setAttribute("scrolling", "no");
      frame.style.height = "1600px";
      frame.addEventListener("load", () => wrap.querySelector(".pd2h-wait")?.remove(), { once: true });
      wrap.append(frame);
    };
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((list) => { if (list.some((e) => e.isIntersecting)) { io.disconnect(); load(); } }, { rootMargin: "300px" });
      io.observe(root);
    } else load();
    return root;
  };
  window.addEventListener("message", (e) => {
    if (e.origin !== location.origin || e.data?.type !== "jrtl-analytics") return;
    const frame = document.getElementById(PA_ID)?.querySelector("iframe");
    if (!frame || e.source !== frame.contentWindow) return;
    if (e.data.height > 0) frame.style.height = `${e.data.height}px`;
  });
  const addAnalyticsNavLink = () => {
    const nav = document.getElementById("pd-nav");
    if (!nav || nav.querySelector(`a[href="#${PA_ID}"]`)) return;
    const a = document.createElement("a");
    a.href = `#${PA_ID}`;
    a.textContent = "ประสิทธิภาพเครื่อง / Machine efficiency";
    const after = nav.querySelector('a[href="#pd-g-machine"]') || nav.querySelector(`a[href="#${ID}"]`) || nav.querySelector('a[href="#pd-overview"]');
    if (after) after.after(a); else nav.append(a);
  };

  const refresh = () => {
    const layout = document.querySelector(".dashboard-layout");
    if (!layout) return;
    if (!layout.querySelector(`:scope > #${ID}`)) layout.append(build());
    if (!layout.querySelector(`:scope > #${PA_ID}`)) layout.append(buildAnalytics());
    addNavLink();
    addAnalyticsNavLink();
    addCapacityLink();
    addArchiveLink();
    addPageLink("tv", "./production-tv.html", "จอ TV ยอดผลิต / Production TV ↗");
    addPageLink("warehouse", "./warehouse-report.html", "ยอดผลิตส่งคลัง / Warehouse report ↗");
    addPageLink("sorting", "./sorting-qr-print.html", "คัดงาน QR / รายงาน · Sorting QR / report ↗");
  };
  setInterval(() => { if (!document.hidden) refresh(); }, 2000);
  refresh();
})();
