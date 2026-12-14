(() => {
  const sectionSelector = ".production-report .pr-machine-summary-chart";
  const styleId = "pr-daily-machine-vertical-styles-v1";
  const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
  let timer = 0;

  const text = (node) => (node?.textContent || "").replace(/\s+/g, " ").trim();
  const number = (value) => {
    const match = String(value || "").replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
    return match ? Number(match[0]) : null;
  };
  const el = (tag, className, content) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content !== undefined) node.textContent = content;
    return node;
  };
  const addStyles = () => {
    if (document.getElementById(styleId)) return;
    const style = el("style");
    style.id = styleId;
    style.textContent = [
      ".pr-machine-summary-chart{overflow:hidden}",
      ".pr-daily-machine-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:10px 0 12px}",
      ".pr-daily-machine-kpi{min-width:0;padding:9px 11px;border:1px solid #cfe0f1;border-radius:8px;background:#fff}",
      ".pr-daily-machine-kpi-label{display:block;color:#58738e;font-size:10px}",
      ".pr-daily-machine-kpi-value{display:block;margin-top:3px;color:#123f69;font-size:16px;font-weight:800;line-height:1.25;overflow-wrap:anywhere}",
      ".pr-daily-machine-kpi-note{display:block;margin-top:3px;color:#647c92;font-size:9px;line-height:1.35}",
      ".pr-daily-machine-kpi.warn{border-color:#f3aaaa;background:#fff5f5}.pr-daily-machine-kpi.warn .pr-daily-machine-kpi-value{color:#c32323}",
      ".pr-machine-bars.pr-machine-bars-vertical-v1{display:grid;grid-template-columns:repeat(auto-fill,minmax(94px,1fr));align-items:stretch;gap:7px;max-height:460px;overflow:auto;margin-top:8px;padding:3px;border:1px solid #e5edf5;border-radius:8px}",
      ".pr-machine-bars-vertical-v1 .pr-machine-bar-row[hidden]{display:none!important}",
      ".pr-machine-bars-vertical-v1 .pr-machine-bar-row{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto 112px auto auto;align-content:start;gap:4px;min-width:0;min-height:174px;padding:7px 6px;border:1px solid #dce8f3;border-radius:7px;background:#fff;box-sizing:border-box}",
      ".pr-machine-bars-vertical-v1 .pr-machine-label{display:flex;width:auto;height:auto;min-height:2.4em;flex-direction:column;align-items:center;justify-content:center;gap:2px;text-align:center;line-height:1.2}",
      ".pr-machine-bars-vertical-v1 .pr-machine-label b{color:#173e65;font-size:10px;overflow-wrap:anywhere}",
      ".pr-machine-bars-vertical-v1 .pr-machine-label span{color:#71869a;font-size:9px}",
      ".pr-machine-bars-vertical-v1 .pr-machine-track{position:relative;align-self:stretch;width:100%;height:112px;overflow:hidden;border:0;border-bottom:1px solid #aebfd0;border-radius:4px 4px 1px 1px;background:repeating-linear-gradient(to top,transparent 0 calc(25% - 1px),#dce8f3 calc(25% - 1px) 25%)}",
      ".pr-machine-bars-vertical-v1 .pr-machine-fill{position:absolute;bottom:0;left:30%;width:40%;max-width:40%;height:var(--pr-actual-height,0%);border-radius:5px 5px 0 0;background:linear-gradient(to top,#3186cf,#5ba8ec)}",
      ".pr-machine-bars-vertical-v1 .pr-machine-target-marker{position:absolute;right:0;bottom:var(--pr-target-bottom,0%);left:0;top:auto;width:100%;height:2px;transform:translateY(50%);background:#f58220}",
      ".pr-machine-bars-vertical-v1 .pr-machine-values{width:auto;height:auto;color:#173e65;text-align:center;white-space:nowrap;font-size:10px;line-height:1.2}",
      ".pr-machine-bars-vertical-v1 .pr-machine-values b{font-weight:800}",
      ".pr-machine-bars-vertical-v1 .pr-machine-attainment{min-height:1.2em;color:#60788f;text-align:center;font-size:9px;line-height:1.2}",
      ".pr-machine-bars-vertical-v1 .pr-machine-attainment.met{color:#17834b;font-weight:700}.pr-machine-bars-vertical-v1 .pr-machine-attainment.below{color:#b85b0a;font-weight:700}.pr-machine-bars-vertical-v1 .pr-machine-attainment.missing{color:#8798a8}",
      ".pr-machine-summary-chart .pr-daily-machine-note{margin:6px 0 0;color:#647c92;font-size:9px}",
      "@media(max-width:760px){.pr-daily-machine-kpis{grid-template-columns:1fr}.pr-machine-bars.pr-machine-bars-vertical-v1{grid-template-columns:repeat(auto-fill,minmax(82px,1fr));max-height:420px;gap:5px}.pr-machine-bars-vertical-v1 .pr-machine-bar-row{grid-template-rows:auto 86px auto auto;min-height:146px;padding:6px 4px}.pr-machine-bars-vertical-v1 .pr-machine-track{height:86px}.pr-daily-machine-kpi-value{font-size:14px}}",
      "@media print{.pr-machine-bars.pr-machine-bars-vertical-v1{max-height:none;overflow:visible;grid-template-columns:repeat(6,minmax(0,1fr));gap:5px}.pr-machine-bars-vertical-v1 .pr-machine-bar-row{break-inside:avoid;min-height:145px}.pr-machine-bars-vertical-v1 .pr-machine-track{height:72px}.pr-daily-machine-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}}"
    ].join("");
    document.head.append(style);
  };
  const readRow = (row) => {
    const machine = text(row.querySelector(".pr-machine-label b"));
    const sublabel = text(row.querySelector(".pr-machine-label span"));
    const values = text(row.querySelector(".pr-machine-values"));
    const parts = values.split("/");
    const output = number(parts[0]) ?? 0;
    const target = parts.length > 1 && !/—|-/u.test(parts[1]) ? number(parts[1]) : null;
    const jobs = number(sublabel) ?? 0;
    return { row, machine, sublabel, output, target, jobs, noPlan: row.classList.contains("pr-no-plan") || /ไม่มีแผนการผลิต/.test(sublabel) };
  };
  const render = () => {
    timer = 0;
    const section = document.querySelector(sectionSelector);
    const bars = section?.querySelector(".pr-machine-bars");
    if (!section || !bars) return;
    addStyles();

    const allRows = [...bars.querySelectorAll(":scope > .pr-machine-bar-row")].map(readRow).filter(item => item.machine);
    const active = allRows.filter(item => !item.noPlan);
    const visible = active.sort((a, b) => b.output - a.output || a.machine.localeCompare(b.machine, "en"));
    const signature = JSON.stringify(visible.map(({machine,output,target,jobs})=>[machine,output,target,jobs]));
    bars.classList.add("pr-machine-bars-vertical-v1");

    allRows.forEach(item => { item.row.hidden = item.noPlan; });
    const ordered = [...visible.map(item=>item.row), ...allRows.filter(item=>item.noPlan).map(item=>item.row)];
    const current = [...bars.children];
    if (current.length !== ordered.length || current.some((node,index)=>node !== ordered[index])) bars.append(...ordered);

    const outputTotal = visible.reduce((sum, item) => sum + item.output, 0);
    const targeted = visible.filter(item => item.target !== null);
    const targetTotal = targeted.reduce((sum, item) => sum + item.target, 0);
    const jobTotal = visible.reduce((sum, item) => sum + item.jobs, 0);
    const kpiSignature = signature + "|" + outputTotal + "|" + targetTotal;
    let summary = section.querySelector(".pr-daily-machine-kpis");
    if (!summary) {
      summary = el("div", "pr-daily-machine-kpis");
      section.querySelector(".pr-chart-heading")?.insertAdjacentElement("afterend", summary);
    }
    if (summary.dataset.signature !== kpiSignature) {
      summary.dataset.signature = kpiSignature;
      summary.replaceChildren();
      const actual = el("div", "pr-daily-machine-kpi");
      actual.append(el("span","pr-daily-machine-kpi-label","ยอดผลิตจริง / Actual Output"),el("strong","pr-daily-machine-kpi-value",numberFormat.format(outputTotal)+" ชิ้น / pcs"),el("small","pr-daily-machine-kpi-note",numberFormat.format(jobTotal)+" รายการ / records · "+numberFormat.format(visible.length)+" เครื่อง / machines"));
      const missingTarget = visible.length > 0 && targeted.length < visible.length;
      const target = el("div", "pr-daily-machine-kpi"+(missingTarget ? " warn" : ""));
      target.append(el("span","pr-daily-machine-kpi-label","เป้าหมายรวม / Target"),el("strong","pr-daily-machine-kpi-value",numberFormat.format(targetTotal)+" ชิ้น / pcs"),el("small","pr-daily-machine-kpi-note","มีเป้าหมาย / With target "+numberFormat.format(targeted.length)+" / "+numberFormat.format(visible.length)+" เครื่อง / machines"));
      const attainment = el("div", "pr-daily-machine-kpi"+(missingTarget ? " warn" : ""));
      if (!visible.length) {
        attainment.append(el("span","pr-daily-machine-kpi-label","เทียบเป้าหมาย / Attainment"),el("strong","pr-daily-machine-kpi-value","ไม่มีรายการผลิต / No production"),el("small","pr-daily-machine-kpi-note","ไม่พบยอดผลิตตามตัวกรองที่เลือก / No output for this filter"));
      } else if (missingTarget) {
        attainment.append(el("span","pr-daily-machine-kpi-label","เทียบเป้าหมาย / Attainment"),el("strong","pr-daily-machine-kpi-value","เป้าหมายไม่ครบ / Target incomplete"),el("small","pr-daily-machine-kpi-note","ยังสรุปผลเทียบเป้าหมายทุกเครื่องไม่ได้ / Cannot compare every machine yet"));
      } else {
        const percent = targetTotal > 0 ? outputTotal / targetTotal * 100 : 0;
        attainment.append(el("span","pr-daily-machine-kpi-label","เทียบเป้าหมาย / Attainment"),el("strong","pr-daily-machine-kpi-value",percent.toLocaleString("th-TH",{maximumFractionDigits:1})+"%"),el("small","pr-daily-machine-kpi-note",(outputTotal>=targetTotal?"ถึงหรือเกินเป้าหมาย / At or above target":"ต่ำกว่าเป้าหมาย / Below target")+" "+numberFormat.format(Math.abs(outputTotal-targetTotal))+" ชิ้น / pcs"));
      }
      summary.append(actual,target,attainment);
    }

    const noteText = "แสดงเฉพาะเครื่องที่มีรายการผลิต · แท่งสีฟ้า = ยอดจริง · เส้นสีส้ม = เป้าหมาย / Machines with production only · blue bar = actual · orange line = target";
    let note = section.querySelector(".pr-daily-machine-note");
    if (!note) { note = el("p","pr-daily-machine-note",noteText); bars.insertAdjacentElement("afterend", note); }
    else if (note.textContent !== noteText) note.textContent = noteText;

    visible.forEach(item => {
      const scale = Math.max(1,item.output,item.target ?? 0);
      const fill = item.row.querySelector(".pr-machine-fill");
      if (fill) {
        fill.style.width = "40%";
        fill.style.height = Math.max(0,Math.min(100,item.output/scale*100))+"%";
        fill.style.left = "30%";
      }
      const marker = item.row.querySelector(".pr-machine-target-marker");
      if (marker && item.target !== null) {
        marker.style.left = "0";
        marker.style.right = "0";
        marker.style.top = "auto";
        marker.style.bottom = Math.max(0,Math.min(100,item.target/scale*100))+"%";
      }
      let attainment = item.row.querySelector(".pr-machine-attainment");
      if (!attainment) {
        attainment = el("div","pr-machine-attainment");
        item.row.append(attainment);
      }
      if (item.target === null) {
        attainment.className = "pr-machine-attainment missing";
        attainment.textContent = "เป้าไม่ครบ / No target";
      } else {
        const percent = item.target > 0 ? item.output / item.target * 100 : 0;
        attainment.className = "pr-machine-attainment "+(item.output >= item.target ? "met" : "below");
        attainment.textContent = percent.toLocaleString("th-TH",{maximumFractionDigits:1})+"% ของเป้า / of target";
      }
      const values = item.row.querySelector(".pr-machine-values");
      if (values) values.setAttribute("aria-label",item.machine+": ผลิตได้ / Output "+numberFormat.format(item.output)+" ชิ้น / pcs · เป้าหมาย / Target "+(item.target===null?"ไม่มีข้อมูล / No data":numberFormat.format(item.target)+" ชิ้น / pcs"));
    });
    bars.dataset.verticalSignature = signature;
  };
  const schedule = () => { if (timer) clearTimeout(timer); timer = setTimeout(render, 120); };
  const start = () => {
    addStyles();
    schedule();
    const root = document.getElementById("root") || document.body;
    if (!root || root.dataset.prDailyMachineVerticalObserver === "1") return;
    root.dataset.prDailyMachineVerticalObserver = "1";
    new MutationObserver(schedule).observe(root,{childList:true,subtree:true,characterData:true});
    document.addEventListener("visibilitychange",()=>{if(!document.hidden)schedule();});
  };
  if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",start,{once:true}); else start();
})();






