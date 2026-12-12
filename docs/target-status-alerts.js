(() => {
  const install = () => {
    if (document.getElementById("jrtl-target-status-alert-style")) return;
    const style = document.createElement("style");
    style.id = "jrtl-target-status-alert-style";
    style.textContent = `
      .jrtl-target-status-missing{background:#fde8e7!important;color:#b42318!important;border:1px solid #f3aaa5!important;border-radius:5px;padding:2px 6px;font-weight:700!important}
      .jrtl-target-status-below{background:#fff4cc!important;color:#805b00!important;border:1px solid #f2d06b!important;border-radius:5px;padding:2px 6px;font-weight:700!important}
      .daily-machine-status.below{background:#fff4cc;color:#805b00;border:1px solid #f2d06b;border-radius:5px;padding:4px 6px}
      .daily-machine-status.unknown{background:#fde8e7;color:#b42318;border:1px solid #f3aaa5;border-radius:5px;padding:4px 6px}
      .moc-target-missing{color:#b42318!important}
      .moc-target-below{color:#a87500!important}
    `;
    document.head.append(style);
  };
  const missing = /(?:ไม่มี|ขาด|ไม่ครบ|ไม่พบ|ยังไม่มี|จับคู่ไม่ได้).{0,28}(?:เป้า|target)|(?:เป้า|target).{0,28}(?:ไม่มี|ขาด|ไม่ครบ|ไม่ตรง|ไม่พบ|unmatched|missing)|(?:ชื่อเครื่อง|machine|part|รหัส|เป้า|target).{0,24}(?:ไม่ตรงกัน|ไม่ตรง|mismatch|ผิด)|(?:ไม่ตรงกัน|mismatch).{0,24}(?:เป้า|target|รหัส)|unmatched target|missing target/i;
  const below = /ต่ำกว่าเป้า|ต่ำกว่าเป้าหมาย|ต่ำกว่าแผน|below target|under target/i;
  const updateLegend = root => {
    if (!root) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let textNode;
    while ((textNode = walker.nextNode())) {
      const original = textNode.nodeValue || "";
      const updated = original
        .replace(/แดง\s*=\s*ต่ำกว่าเป้า/g, "เหลือง = ต่ำกว่าเป้า · แดง = ไม่มีเป้าหมาย")
        .replace(/red\s*=\s*below/gi, "yellow = below target · red = target missing");
      if (updated !== original) textNode.nodeValue = updated;
    }
  };
  const scan = root => {
    if (!root || root.nodeType !== 1) return;
    updateLegend(root);
    const nodes = [];
    if (root.matches?.("strong,span,small,b,td,th,button,[role=status],[class*=badge],[class*=status]")) nodes.push(root);
    nodes.push(...root.querySelectorAll?.("strong,span,small,b,td,th,button,[role=status],[class*=badge],[class*=status]") || []);
    for (const node of nodes) {
      if (node.dataset.jrtlTargetAlertDone === "1") continue;
      if (node.closest?.("#pd-overview, #pd-machine-tracker")) continue; // the overview and machine tracker colour their own status labels
      const label = (node.innerText || node.textContent || "").replace(/\s+/g, " ").trim();
      if (!label || label.length > 150) continue;
      if ([...node.children].some(child => (child.innerText || child.textContent || "").trim() === label)) continue;
      if (missing.test(label)) {
        node.classList.add("jrtl-target-status-missing");
        node.dataset.jrtlTargetAlert = "missing";
        node.dataset.jrtlTargetAlertDone = "1";
      } else if (below.test(label)) {
        node.classList.add("jrtl-target-status-below");
        node.dataset.jrtlTargetAlert = "below";
        node.dataset.jrtlTargetAlertDone = "1";
      }
    }
  };
  const start = () => {
    install();
    scan(document.body);
    const observer = new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) if (node.nodeType === 1) scan(node);
        if (record.type === "characterData") scan(record.target.parentElement);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();