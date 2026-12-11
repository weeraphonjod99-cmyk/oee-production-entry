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
      bar.style.width = Math.min(100, (machine.output / maxValue) * 100) + "%";
      plot.append(bar);
      if (machine.targetComplete) {
        const marker = element("i", "mr-all-machine-quick-marker");
        marker.style.left = Math.min(100, (machine.target / maxValue) * 100) + "%";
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
      ".mr-all-machine-quick-list{max-height:190px;overflow:auto;border:1px solid #e5edf5;border-radius:8px}",
      ".mr-all-machine-quick-row{display:grid;grid-template-columns:minmax(115px,.9fr) minmax(100px,1.6fr) 78px 110px 42px;align-items:center;gap:8px;padding:5px 9px;border-bottom:1px solid #edf2f7;font-size:10px;min-height:25px}",
      ".mr-all-machine-quick-row:last-child{border-bottom:0}",
      ".mr-all-machine-quick-machine{overflow-wrap:anywhere;color:#143d66}",
      ".mr-all-machine-quick-plot{position:relative;height:9px;overflow:visible;border-radius:99px;background:#e6eef7}",
      ".mr-all-machine-quick-bar{position:absolute;inset:0 auto 0 0;border-radius:99px;background:linear-gradient(90deg,#5aa8ef,#287fc8)}",
      ".mr-all-machine-quick-marker{position:absolute;top:-3px;width:2px;height:15px;transform:translateX(-50%);border-radius:2px;background:#f58220}",
      ".mr-all-machine-quick-actual{color:#17466f;text-align:right;white-space:nowrap}",
      ".mr-all-machine-quick-target{color:#b85b0a;text-align:right;white-space:nowrap;font-weight:700}",
      ".mr-all-machine-quick-target.missing{color:#8798a8;font-weight:500}",
      ".mr-all-machine-quick-jobs{color:#71869b;text-align:right;white-space:nowrap}",
      ".mr-all-machine-quick-empty{margin:0;padding:10px;border-radius:7px;background:#f7fafd;color:#71869b;font-size:11px}",
      "@media(max-width:700px){." + summaryClass + "{padding:9px}.mr-all-machine-quick-totals{margin-left:0}.mr-all-machine-quick-list{max-height:220px}.mr-all-machine-quick-row{grid-template-columns:minmax(92px,1fr) auto auto;gap:4px 7px;padding:7px}.mr-all-machine-quick-machine{grid-column:1}.mr-all-machine-quick-actual{grid-column:2}.mr-all-machine-quick-target{grid-column:3}.mr-all-machine-quick-jobs{display:none}.mr-all-machine-quick-plot{grid-column:1/-1;grid-row:2}}",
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