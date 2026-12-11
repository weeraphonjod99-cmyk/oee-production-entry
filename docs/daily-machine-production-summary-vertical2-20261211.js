(() => {
  const sectionSelector = ".mr-all-machine-daily-report";
  const summaryClass = "mr-all-machine-quick-summary";
  const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
  let renderTimer = 0;

  const text = (node) => (node?.textContent || "").replace(/\s+/g, " ").trim();
  const parseNumber = (value) => {
    if (!value || /—|เป้าไม่ครบ|ไม่พบเป้า/i.test(value)) return null;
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
        const match = values.match(/^\s*([\d,.]+)\s*\/\s*([^\s]+)\s*$/);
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
    const caption = element("span", "", "รวมทุกชิ้นงานของแต่ละเครื่อง · แท่งสีฟ้า = ผลิตจริง · เส้นสีส้ม = เป้าหมาย");
    const totals = element(
      "span",
      "mr-all-machine-quick-totals",
      numberFormat.format(machines.length) + " เครื่อง · " + numberFormat.format(rows.length) +
        " รายการ · ผลิต " + numberFormat.format(totalOutput) + " · เป้าครบ " +
        numberFormat.format(completeMachines) + " เครื่อง (" + numberFormat.format(totalTarget) + " ชิ้น)",
    );
    heading.append(title, caption, totals);
    summary.append(heading);

    if (!machines.length) {
      summary.append(element("p", "mr-all-machine-quick-empty", "ไม่มีรายการผลิตในวันที่และกะที่เลือก"));
      return;
    }

    const maxValue = Math.max(1, ...machines.flatMap((machine) => [machine.output, machine.targetComplete ? machine.target : 0]));
    const list = element("div", "mr-all-machine-quick-list");
    machines.forEach((machine) => {
      const item = element("div", "mr-all-machine-quick-row");
      const name = element("strong", "mr-all-machine-quick-machine", machine.machineName);
      const plot = element("div", "mr-all-machine-quick-plot");
      const bar = element("div", "mr-all-machine-quick-bar");
      bar.style.height = (machine.output > 0 ? Math.max(4, Math.min(100, (machine.output / maxValue) * 100)) : 0) + "%";
      plot.append(bar);
      if (machine.targetComplete) {
        const marker = element("i", "mr-all-machine-quick-marker");
        marker.style.bottom = Math.min(100, (machine.target / maxValue) * 100) + "%";
        plot.append(marker);
      }
      const actual = element("strong", "mr-all-machine-quick-actual", numberFormat.format(machine.output));
      const targetText = machine.targetComplete
        ? "เป้า " + numberFormat.format(machine.target)
        : "เป้าไม่ครบ " + machine.targetRows + "/" + machine.rows;
      const target = element(
        "span",
        machine.targetComplete ? "mr-all-machine-quick-target" : "mr-all-machine-quick-target missing",
        targetText,
      );
      const jobs = element("small", "mr-all-machine-quick-jobs", numberFormat.format(machine.jobs) + " งาน");
      item.append(name, plot, actual, target, jobs);
      list.append(item);
    });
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
      ".mr-all-machine-quick-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(105px,1fr));gap:7px;max-height:270px;overflow:auto;padding:3px;border:1px solid #e5edf5;border-radius:8px}",
      ".mr-all-machine-quick-row{display:grid;grid-template-rows:auto 84px auto auto auto;align-items:center;gap:4px;padding:7px 6px;border:1px solid #e5edf5;border-radius:7px;font-size:10px;min-width:0;min-height:145px;box-sizing:border-box}",
      ".mr-all-machine-quick-row:last-child{border-bottom:1px solid #e5edf5}",
      ".mr-all-machine-quick-machine{overflow-wrap:anywhere;color:#143d66;text-align:center;line-height:1.2;min-height:2.4em}",
      ".mr-all-machine-quick-plot{position:relative;height:84px;overflow:hidden;align-self:stretch;border-radius:5px 5px 2px 2px;background:repeating-linear-gradient(to top,transparent 0 calc(25% - 1px),#dce8f3 calc(25% - 1px) 25%);border-bottom:1px solid #aebfd0}",
      ".mr-all-machine-quick-bar{position:absolute;bottom:0;left:30%;width:40%;border-radius:5px 5px 0 0;background:linear-gradient(to top,#287fc8,#5aa8ef)}",
      ".mr-all-machine-quick-marker{position:absolute;left:0;right:0;height:2px;transform:translateY(50%);background:#f58220}",
      ".mr-all-machine-quick-actual{color:#17466f;text-align:center;white-space:nowrap;font-size:11px}",
      ".mr-all-machine-quick-target{color:#b85b0a;text-align:center;white-space:nowrap;font-weight:700;font-size:9px}",
      ".mr-all-machine-quick-target.missing{color:#8798a8;font-weight:500}",
      ".mr-all-machine-quick-jobs{color:#71869b;text-align:center;white-space:nowrap;font-size:9px}",
      ".mr-all-machine-quick-empty{margin:0;padding:10px;border-radius:7px;background:#f7fafd;color:#71869b;font-size:11px}",
      "@media(max-width:700px){." + summaryClass + "{padding:9px}.mr-all-machine-quick-totals{margin-left:0}.mr-all-machine-quick-list{grid-template-columns:repeat(auto-fill,minmax(84px,1fr));max-height:300px;gap:5px}.mr-all-machine-quick-row{grid-template-rows:auto 68px auto auto auto;min-height:130px;padding:6px 4px}.mr-all-machine-quick-plot{height:68px}}",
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