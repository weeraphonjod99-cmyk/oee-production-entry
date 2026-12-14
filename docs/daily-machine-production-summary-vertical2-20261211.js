(() => {
  const sectionSelector = ".mr-all-machine-daily-report";
  const summaryClass = "mr-all-machine-quick-summary";
  const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
  let renderTimer = 0;

  const text = (node) => (node?.textContent || "").replace(/\s+/g, " ").trim();
  const parseNumber = (value) => {
    if (!value || /—|เป้าไม่ครบ|ไม่พบเป้า|no target/i.test(value)) return null;
    const number = Number(String(value).replace(/[^\d.-]/g, ""));
    return Number.isFinite(number) ? number : null;
  };
  const element = (tag, className, value) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = value;
    return node;
  };

  const readRows = (section) => {
    const rows = [];
    section.querySelectorAll(".mr-all-machine-machine-card").forEach((machineCard) => {
      const machineName = text(machineCard.querySelector(".mr-all-machine-card-name"));
      if (!machineName) return;
      machineCard.querySelectorAll(".mr-all-machine-work-card").forEach((workCard) => {
        const headingNode = workCard.querySelector(".mr-all-machine-work-heading");
        const heading = text(headingNode);
        const productName = text(headingNode?.querySelector("strong")) || heading.replace(/\s+\d+\s*งาน[\s\S]*$/i, "").trim();
        if (!productName || /ไม่ระบุชิ้นงาน/i.test(productName)) return;
        const countMatch = text(headingNode?.querySelector("small")).match(/(\d+)/) || heading.match(/(\d+)\s*งาน/i);
        const values = text(workCard.querySelector(".mr-all-machine-work-values"));
        const match = values.match(/^\s*([\d,.]+)\s*\/\s*(.+?)\s*$/);
        const output = match ? parseNumber(match[1]) : 0;
        const target = match ? parseNumber(match[2]) : null;
        const itemCount = countMatch ? Number(countMatch[1]) : 0;
        if (!(itemCount > 0 || output > 0 || (target ?? 0) > 0)) return;
        rows.push({ machineName, output: output ?? 0, target, itemCount });
      });
    });
    return rows;
  };

  const groupByMachine = (rows) => {
    const grouped = new Map();
    rows.forEach((row) => {
      const current = grouped.get(row.machineName) || {
        machineName: row.machineName, output: 0, target: 0, jobs: 0, rows: 0, targetRows: 0,
      };
      current.output += row.output;
      current.jobs += row.itemCount;
      current.rows += 1;
      if (row.target !== null) {
        current.target += row.target;
        current.targetRows += 1;
      }
      grouped.set(row.machineName, current);
    });
    return [...grouped.values()]
      .map((machine) => ({ ...machine, targetComplete: machine.rows > 0 && machine.targetRows === machine.rows }))
      .sort((a, b) => b.output - a.output || a.machineName.localeCompare(b.machineName));
  };

  const render = () => {
    renderTimer = 0;
    const section = document.querySelector(sectionSelector);
    if (!section) return;
    const rows = readRows(section);
    const machines = groupByMachine(rows);
    let summary = section.querySelector("." + summaryClass);
    if (!summary) {
      summary = element("section", summaryClass);
      const kpis = section.querySelector(".mr-all-machine-kpis");
      const legend = section.querySelector(".mr-all-machine-legend");
      if (kpis) kpis.insertAdjacentElement("afterend", summary);
      else if (legend) section.insertBefore(summary, legend);
      else section.append(summary);
    }
    const filters = [
      section.querySelector('input[type="date"]')?.value || "",
      section.querySelector(".mr-all-machine-shift-select")?.value || "all",
    ];
    const signature = JSON.stringify([filters, machines]);
    if (summary.dataset.signature === signature) return;
    summary.dataset.signature = signature;
    summary.replaceChildren();

    const totalOutput = machines.reduce((sum, machine) => sum + machine.output, 0);
    const totalTarget = machines.reduce((sum, machine) => sum + (machine.targetComplete ? machine.target : 0), 0);
    const completeMachines = machines.filter((machine) => machine.targetComplete).length;
    const heading = element("div", "mr-all-machine-quick-heading");
    const title = element("strong", "", "สรุปผลผลิตรวมรายเครื่อง / Output by Machine");
    const caption = element("span", "", "แท่ง = ผลิตจริง (สีตาม % เทียบเป้า) · เส้นตั้งสีเข้ม = เป้าหมาย · เรียงจากผลิตมากไปน้อย / Bar = output (colour by % of target) · dark line = target · largest first");
    const totalPct = totalTarget > 0 ? Math.round((machines.reduce((sum, machine) => sum + (machine.targetComplete ? machine.output : 0), 0) / totalTarget) * 100) : null;
    const totals = element(
      "span",
      "mr-all-machine-quick-totals",
      numberFormat.format(machines.length) + " เครื่อง / machines · " + numberFormat.format(rows.length) +
        " รายการ / items · ผลิต / Output " + numberFormat.format(totalOutput) + " ชิ้น / pcs" +
        (totalPct !== null ? " · เทียบเป้า / Attainment " + totalPct + "% (" + numberFormat.format(completeMachines) + " เครื่องที่มีเป้าครบ / machines with full target)" : ""),
    );
    heading.append(title, caption, totals);
    summary.append(heading);

    if (!machines.length) {
      summary.append(element("p", "mr-all-machine-quick-empty", "ไม่มีรายการผลิตในวันที่และกะที่เลือก / No production for this date and shift"));
      return;
    }

    const maxValue = Math.max(1, ...machines.flatMap((machine) => [machine.output, machine.targetComplete ? machine.target : 0]));
    const scale = (value) => Math.min(100, (value / maxValue) * 100);
    const list = element("div", "mr-all-machine-quick-list");
    const legend = element("div", "mr-all-machine-quick-legend");
    [["good", "≥ 100% ของเป้า / of target"], ["warn", "80–99%"], ["bad", "< 80%"], ["none", "ไม่มีเป้าครบ / No full target"]].forEach(([tone, label]) => {
      const key = element("span", "", label);
      key.dataset.jrtlTargetAlertDone = "1"; // legend text, not a status: keep target-status-alerts.js from turning it into a red pill
      key.prepend(element("i", "mr-all-machine-quick-swatch " + tone));
      legend.append(key);
    });
    const targetKey = element("span", "", "เป้าหมาย / Target");
    targetKey.prepend(element("i", "mr-all-machine-quick-swatch target"));
    legend.append(targetKey);
    machines.forEach((machine) => {
      const pct = machine.targetComplete && machine.target > 0 ? Math.round((machine.output / machine.target) * 100) : null;
      const tone = pct === null ? "none" : pct >= 100 ? "good" : pct >= 80 ? "warn" : "bad";
      const item = element("div", "mr-all-machine-quick-row " + tone);
      item.title = machine.machineName + " · ผลิต / Output " + numberFormat.format(machine.output) +
        (machine.targetComplete ? " · เป้า / Target " + numberFormat.format(machine.target) + " (" + pct + "%)" : " · เป้าไม่ครบ / Target incomplete " + machine.targetRows + "/" + machine.rows) +
        " · " + numberFormat.format(machine.jobs) + " งาน / jobs";
      const name = element("span", "mr-all-machine-quick-machine", machine.machineName);
      const plot = element("div", "mr-all-machine-quick-plot");
      const bar = element("div", "mr-all-machine-quick-bar");
      bar.style.width = (machine.output > 0 ? Math.max(0.8, scale(machine.output)) : 0) + "%";
      plot.append(bar);
      if (machine.targetComplete && machine.target > 0) {
        const marker = element("i", "mr-all-machine-quick-marker");
        marker.style.left = scale(machine.target) + "%";
        plot.append(marker);
      }
      const numbers = element("span", "mr-all-machine-quick-numbers");
      numbers.append(element("span", "mr-all-machine-quick-actual", numberFormat.format(machine.output)));
      numbers.append(element(
        "span",
        machine.targetComplete ? "mr-all-machine-quick-target" : "mr-all-machine-quick-target missing",
        machine.targetComplete ? "/ " + numberFormat.format(machine.target) : "เป้าไม่ครบ / No target " + machine.targetRows + "/" + machine.rows,
      ));
      numbers.append(element("small", "mr-all-machine-quick-jobs", numberFormat.format(machine.jobs) + " งาน / jobs"));
      const badge = element("b", "mr-all-machine-quick-pct", pct === null ? "—" : pct + "%");
      item.append(name, plot, numbers, badge);
      list.append(item);
    });
    summary.append(legend);
    summary.append(list);
  };

  const schedule = () => {
    if (renderTimer) clearTimeout(renderTimer);
    renderTimer = window.setTimeout(render, 100);
  };

  const ensureStyles = () => {
    if (document.getElementById("mr-all-machine-quick-summary-styles")) return;
    const style = element("style");
    style.id = "mr-all-machine-quick-summary-styles";
    style.textContent = [
      "." + summaryClass + "{margin:10px 0 12px;padding:10px 12px;border:1px solid #d1e2f2;border-radius:10px;background:#fff;color:#17466f}",
      ".mr-all-machine-quick-heading{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;margin-bottom:7px}",
      ".mr-all-machine-quick-heading strong{font-size:13px}",
      ".mr-all-machine-quick-heading span{color:#58738e;font-size:10px}",
      ".mr-all-machine-quick-totals{margin-left:auto;font-weight:700}",
      ".mr-all-machine-quick-legend{display:flex;flex-wrap:wrap;gap:4px 14px;margin:0 0 7px;color:#58738e;font-size:10px}",
      ".mr-all-machine-quick-legend span{display:inline-flex;align-items:center;gap:5px}",
      ".mr-all-machine-quick-swatch{display:inline-block;width:14px;height:9px;border-radius:2px}",
      ".mr-all-machine-quick-swatch.target{width:3px;height:13px;border-radius:1px;background:#1d3550}",
      ".mr-all-machine-quick-list{display:grid;gap:2px;max-height:360px;overflow:auto;padding:4px 6px;border:1px solid #e5edf5;border-radius:8px}",
      ".mr-all-machine-quick-row{display:grid;grid-template-columns:minmax(96px,150px) minmax(120px,1fr) minmax(150px,auto) 50px;align-items:center;gap:10px;padding:5px 4px;border-bottom:1px solid #eef3f8;font-size:11px;min-width:0}",
      ".mr-all-machine-quick-row:last-child{border-bottom:0}",
      ".mr-all-machine-quick-row:hover{background:#f5f9fd}",
      "." + summaryClass + " .mr-all-machine-quick-machine{overflow:hidden;color:#143d66;text-overflow:ellipsis;white-space:nowrap;font-size:12.5px;font-weight:700}",
      ".mr-all-machine-quick-plot{position:relative;height:16px;border-radius:4px;background:#eef3f8}",
      ".mr-all-machine-quick-bar{position:absolute;top:0;bottom:0;left:0;border-radius:4px;background:#7a9cc0}",
      ".good .mr-all-machine-quick-bar,.mr-all-machine-quick-swatch.good{background:#2f9e68}",
      ".warn .mr-all-machine-quick-bar,.mr-all-machine-quick-swatch.warn{background:#e3a21a}",
      ".bad .mr-all-machine-quick-bar,.mr-all-machine-quick-swatch.bad{background:#d65a4a}",
      ".mr-all-machine-quick-swatch.none{background:#7a9cc0}",
      ".mr-all-machine-quick-marker{position:absolute;top:-3px;bottom:-3px;width:3px;margin-left:-1.5px;border-radius:1px;background:#1d3550}",
      "." + summaryClass + " .mr-all-machine-quick-numbers{display:flex;align-items:baseline;gap:5px;white-space:nowrap;font-variant-numeric:tabular-nums}",
      "." + summaryClass + " .mr-all-machine-quick-actual{color:#17466f;font-size:13px;font-weight:800}",
      "." + summaryClass + " .mr-all-machine-quick-target{color:#5f7a92;font-size:11px}",
      "." + summaryClass + " .mr-all-machine-quick-target.missing{color:#8798a8;font-size:10px}",
      "." + summaryClass + " .mr-all-machine-quick-jobs{color:#8a9bab;font-size:10px}",
      "." + summaryClass + " .mr-all-machine-quick-pct{justify-self:end;min-width:44px;padding:2px 6px;border-radius:999px;background:#eef3f8;color:#5f7a92;text-align:center;font-size:11px;font-variant-numeric:tabular-nums;box-sizing:border-box}",
      "." + summaryClass + " .good .mr-all-machine-quick-pct{background:#e3f4ea;color:#1c7a4b}",
      "." + summaryClass + " .warn .mr-all-machine-quick-pct{background:#fbf0d6;color:#8a5d00}",
      "." + summaryClass + " .bad .mr-all-machine-quick-pct{background:#fbe5e1;color:#a93a2c}",
      ".mr-all-machine-quick-empty{margin:0;padding:10px;border-radius:7px;background:#f7fafd;color:#71869b;font-size:11px}",
      "@media(max-width:700px){." + summaryClass + "{padding:9px}.mr-all-machine-quick-totals{margin-left:0}.mr-all-machine-quick-list{max-height:420px}.mr-all-machine-quick-row{grid-template-columns:minmax(0,1fr) auto;gap:4px 8px;padding:6px 2px}.mr-all-machine-quick-plot{grid-column:1/-1;grid-row:2}.mr-all-machine-quick-numbers{grid-column:1/-1;grid-row:3}.mr-all-machine-quick-pct{grid-column:2;grid-row:1}}",
    ].join("");
    document.head.append(style);
  };

  const observe = () => {
    ensureStyles();
    schedule();
    const root = document.getElementById("root") || document.body;
    if (!root || root.dataset.allMachineQuickSummaryObserved === "1") return;
    root.dataset.allMachineQuickSummaryObserved = "1";
    new MutationObserver(schedule).observe(root, { childList: true, subtree: true, characterData: true });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) schedule(); });
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", observe, { once: true });
  else observe();
})();