(() => {
  const installMonthlySummaryMenu = () => {
    const nav = document.querySelector('.side-nav nav');
    if (!nav || nav.querySelector('[data-monthly-summary-menu]')) return;
    if ([...nav.querySelectorAll('button')].some((button) => /สรุปรายงาน.*เดือน|Monthly Summary/i.test(button.textContent || ''))) return;

    const dashboardButton = [...nav.querySelectorAll('button')].find((button) =>
      /ภาพรวม\s*\/\s*Dashboard/i.test(button.textContent || '')
    );
    if (!dashboardButton) return;

    const reportButton = [...nav.querySelectorAll('button')].find((button) =>
      /รายงานการผลิต\s*\/\s*Production Report/i.test(button.textContent || '')
    );
    const menuButton = document.createElement('button');
    menuButton.type = 'button';
    menuButton.dataset.monthlySummaryMenu = 'true';
    menuButton.setAttribute('aria-label', 'สรุปรายงานประจำเดือน / Monthly Summary');
    menuButton.innerHTML = '<span aria-hidden="true">▦</span> สรุปรายงานประจำเดือน / Monthly Summary';
    menuButton.addEventListener('click', () => {
      dashboardButton.click();
      let tries = 0;
      const jump = () => {
        const report = document.querySelector('.monthly-report');
        // On the reorganised dashboard the report box is flattened: wait for its section title, then scroll there.
        const title = document.getElementById('pd-g-month');
        if (report && !title && tries++ < 30) return void window.setTimeout(jump, 100);
        if (report) {
          (title || report.querySelector('header') || report).scrollIntoView({ behavior: 'smooth', block: 'start' });
          report.setAttribute('tabindex', '-1');
          report.focus({ preventScroll: true });
        }
      };
      window.setTimeout(jump, 180);
    });

    if (reportButton?.parentElement === nav) reportButton.insertAdjacentElement('afterend', menuButton);
    else dashboardButton.insertAdjacentElement('afterend', menuButton);
  };

  installMonthlySummaryMenu();
  const observer = new MutationObserver(installMonthlySummaryMenu);
  observer.observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('pageshow', installMonthlySummaryMenu);
})();


(() => {
  const clean = value => String(value ?? "").trim().replace(/[‐‑‒–—]/g, "-").replace(/\s+/g, " ").toLowerCase();
  const partKey = value => clean(value).replace(/^nms\s*\/\s*(?=bru\d)/, "").replace(/[^a-z0-9]/g, "");
  const stepKey = value => {
    const key = clean(value).replace(/^(?:step|ขั้นตอน)\s*/i, "").replace(/\s+/g, "");
    return ["-", "—", ""].includes(key) ? "" : key;
  };
  const aliases = {
    "sw#1 spot": "sw1# spot", "sw4 nms/cu box": "sw4 nms", "sw4 nmscu box": "sw4 nms",
    "sw5 cu cover": "sw5 cu", "sw6 nlc door": "sw6 nlc", "sw7 lc /nlc box": "sw7 lc 600",
    "sw7 lc/nlc box": "sw7 lc 600", "sw7 lc nlc box": "sw7 lc 600",
    "sw8 lc door": "sw8 door lc", "tapping lc/nlc box": "tapping",
    "tapping lcnlc box": "tapping", "13#-110t": "13# 110t", "riveting pdb": "riveting"
  };
  const machineKey = value => {
    const valueKey = clean(value), alias = aliases[valueKey] || valueKey;
    const numbered = alias.match(/^(?:#(\d+)|(\d+)#)\s*(.*)$/);
    return numbered ? numbered[3] + "|#" + (numbered[1] || numbered[2]) : alias;
  };
  const reactFiber = node => node && Object.keys(node).find(key => key.startsWith("__reactFiber$"));
  const findSources = root => {
    const key = reactFiber(root) || [...root.querySelectorAll("*")].map(reactFiber).find(Boolean);
    if (!key) return { capacity: null, logs: [] };
    let start = root[key]; while (start?.return) start = start.return;
    const queue = [start], seen = new Set(); let capacity = window.__JRTL_CAPACITY__ || null, logs = window.__JRTL_REPORT_LOGS__ || [];
    const isCapacity = value => value && Array.isArray(value.machines) && value.machines.some(machine =>
      Array.isArray(machine?.records) && machine.records.some(row => row && (typeof row.partNo === "string" || typeof row.partNumber === "string") && ("kpi85PerMinute" in row || "target8h" in row || "target8h100" in row)));
    const findCapacity = (value, depth = 0, seen = new Set()) => {
      if (!value || typeof value !== "object" || seen.has(value)) return null;
      // Large arrays are production logs or rendered rows, never the capacity object: skip them.
      if (Array.isArray(value) && value.length > 50) return null;
      if (value.nodeType || value.$$typeof) return null;
      if (isCapacity(value)) return value;
      if (depth >= 4) return null;
      seen.add(value);
      const entries = Object.entries(value);
      entries.sort(([a], [b]) => Number(/capacity|target|production|machine/i.test(b)) - Number(/capacity|target|production|machine/i.test(a)));
      for (const [, child] of entries) {
        const found = findCapacity(child, depth + 1, seen);
        if (found) return found;
      }
      return null;
    };
    while (queue.length) {
      const fiber = queue.pop(); if (!fiber || seen.has(fiber)) continue; seen.add(fiber);
      for (const props of [fiber.memoizedProps, fiber.pendingProps]) {
        capacity ||= findCapacity(props);
        capacity ||= findCapacity(fiber.stateNode?.state);
        for (let dependency = fiber.dependencies?.firstContext; dependency && !capacity; dependency = dependency.next) capacity ||= findCapacity(dependency.memoizedValue);
        const rows = props?.logs;
        if (Array.isArray(rows) && rows.length > logs.length && rows.some(row => row && typeof row.date === "string" && typeof row.machineName === "string" && "goodQty" in row)) logs = rows;
      }
      let hook = fiber.memoizedState;
      while (hook) { capacity ||= findCapacity(hook.memoizedState); hook = hook.next; }
      if (fiber.sibling) queue.push(fiber.sibling); if (fiber.child) queue.push(fiber.child);
    }
    return { capacity, logs };
  };
  const targetFor = (log, data) => {
    if (!log) return null;
    if (typeof window.__JRTL_TARGET_FOR_LOG__ === "function") { const result = window.__JRTL_TARGET_FOR_LOG__(log); if (result?.matched && Number.isFinite(result.targetQty)) return result.targetQty; }
    if (!data?.machines?.length) return null;
    const machine = machineKey(log.machineName || log.machineId || log.machine), partValues = [log.partNo, log.partNumber, log.part, log.productNo, log.productCode, log.productName, log.partName, log.itemName].filter(Boolean);
    const parts = new Set(partValues.map(partKey).filter(Boolean)), step = stepKey(log.step);
    if (!parts.size) return null;
    let candidates = [];
    for (const machineData of data.machines) for (const row of machineData.records || []) {
      const names = [row.machineName, machineData.machineName, row.sheetName, machineData.sheetName, machineData.name, machineData.machine, machineData.id, machineData.key].filter(Boolean);
      const rowParts = [row.partNo, row.partNumber, row.part, row.productNo, row.productCode, row.productName, row.partName, row.itemName, row.partNoName, row.product].filter(Boolean).map(partKey);
      if (names.some(name => machineKey(name) === machine) && rowParts.some(key => parts.has(key))) candidates.push(row);
    }
    if (!candidates.length) {
      // Some legacy logs use a different machine label. Cross-sheet fallback remains
      // safe because the rate check below rejects conflicting targets.
      for (const machineData of data.machines) for (const row of machineData.records || []) {
        const rowParts = [row.partNo, row.partNumber, row.part, row.productNo, row.productCode, row.partNoName, row.product].filter(Boolean).map(partKey);
        if (rowParts.some(key => parts.has(key))) candidates.push(row);
      }
    }
    if (!candidates.length) return null;
    if (step) {
      const tokens = value => {
        const raw = String(value ?? "").trim();
        const pairs = raw.match(/\d+\s*\/\s*\d+/g) || [];
        return pairs.length > 1 ? pairs.map(stepKey) : [stepKey(raw)].filter(Boolean);
      };
      const exact = candidates.filter(row => tokens(row.step).includes(step));
      if (exact.length) candidates = exact;
      else if (!candidates.every(row => !stepKey(row.step))) {
        const ordinal = step.match(/^(\d+)(?:\/\d+)?$/)?.[1];
        const compatible = ordinal ? candidates.filter(row => tokens(row.step).some(value => {
          const match = value.match(/^(\d+)(?:\/\d+)?$/);
          return match && match[1] === ordinal && (!step.includes("/") || !value.includes("/"));
        })) : [];
        if (!compatible.length) return null;
        candidates = compatible;
      }
    } else if (new Set(candidates.map(row => stepKey(row.step))).size > 1) return null;
    if (!candidates.length) return null;
    const rates = candidates.map(row => {
      const positive = value => Number.isFinite(Number(value)) && Number(value) > 0;
      if (positive(row.target8h)) return Number(row.target8h) / 480;
      if (positive(row.kpi85PerMinute)) return Number(row.kpi85PerMinute);
      if (positive(row.kpi100PerMinute)) return Number(row.kpi100PerMinute) * .85;
      if (positive(row.target8h100)) return Number(row.target8h100) / 480 * .85;
      return null;
    });
    if (rates.some(rate => rate === null) || rates.some(rate => Math.abs(rate - rates[0]) > 1e-8)) return null;
    const downtimeKeys = ["changeoverMinutes", "inspectionMinutes", "equipmentRepairMinutes", "moldRepairMinutes", "materialChangeMinutes", "emergencyStopMinutes", "meetingMinutes", "plannedStopMinutes", "newModelMinutes"];
    const manualMeeting = String(log.buttonDetails || "").includes(" H ") || String(log.buttonDetails || "").includes("ประชุม/5S") || String(log.buttonDetails || "").includes("Meeting");
    const downtime = downtimeKeys.reduce((sum, key) => {
      let value = Number(log[key] || 0);
      if (key === "meetingMinutes" && !manualMeeting) value = Math.max(value - 130, 0);
      return sum + value;
    }, 0);
    const minutes = Number(log.workMinutes || 0) || Number(log.normalMinutes || 0) + downtime;
    return minutes > 0 ? rates[0] * minutes : null;
  };
  const format = value => Math.round(value).toLocaleString("en-US");
  const short = value => value >= 1e6 ? (value / 1e6).toFixed(1) + "M" : value >= 1e3 ? (value / 1e3).toFixed(0) + "K" : format(value);
  const monthRange = end => Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(Number(end.slice(0,4)), Number(end.slice(5,7)) - 1 - (11 - index), 1));
    return date.toISOString().slice(0,7);
  });
  const svgFor = entries => {
    const W=1120,H=390,L=76,R=76,T=42,B=64,PH=H-T-B,PW=W-L-R;
    const max=Math.max(1,...entries.flatMap(e=>[e.output,e.targetComplete?e.target:0]));
    const y=v=>T+PH-(v/max)*PH, oy=p=>T+PH-(Math.max(0,Math.min(100,p))/100)*PH, group=PW/entries.length, bw=Math.min(30,group*.34);
    let out='<svg class="moc-svg" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="กราฟผลผลิตรายเดือนและ OEE โดยแยกสีตามเป้าหมาย">';
    for(let n=0;n<=4;n++){const val=max*n/4, yy=y(val), pct=n*25;out+='<line x1="'+L+'" y1="'+yy+'" x2="'+(W-R)+'" y2="'+yy+'" class="moc-grid"/><text x="'+(L-12)+'" y="'+(yy+4)+'" text-anchor="end" class="moc-axis">'+short(val)+'</text><text x="'+(W-R+12)+'" y="'+(yy+4)+'" text-anchor="start" class="moc-axis moc-right-axis">'+pct+'%</text>';}
    let targetPath="",targetActive=false,oeePath="",oeeActive=false;
    entries.forEach((e,i)=>{const x=L+group*i+group/2;if(e.targetComplete){targetPath+=(targetActive?" L ":"M ")+x+" "+y(e.target);targetActive=true;}else targetActive=false;if(e.oee!==null){oeePath+=(oeeActive?" L ":"M ")+x+" "+oy(e.oee);oeeActive=true;}else oeeActive=false;});
    if(targetPath)out+='<path d="'+targetPath+'" class="moc-target-line"/>';
    if(oeePath)out+='<path d="'+oeePath+'" class="moc-oee-line"/>';
    entries.forEach((e,i)=>{
      const center=L+group*i+group/2, actualX=center-bw/2, barY=y(e.output), barH=Math.max(0,T+PH-barY);
      const color=!e.targetDataAvailable?"#3988d5":e.targetComplete?(e.output>=e.target?"#18a66a":"#f2c230"):"#d92d20";
      const attainment=e.targetComplete&&e.target>0?e.output/e.target*100:null;
      const amountLabel=short(e.output), detail=e.month+" · ผลผลิต "+format(e.output)+" ชิ้น · "+(!e.targetDataAvailable?"ยังโหลดข้อมูลเป้าหมายไม่ได้":e.targetComplete?"เป้าหมาย "+format(e.target)+" · ทำได้ "+attainment.toFixed(1)+"% · ส่วนต่าง "+(e.output-e.target>=0?"+":"")+format(e.output-e.target):"จับคู่เป้าได้ "+e.matched+"/"+e.count+" รายการ"+(Object.keys(e.unmatchedParts).length?" · ยังขาด: "+Object.keys(e.unmatchedParts).join(", "):""))+" · OEE "+(e.oee===null?"ไม่มีข้อมูล":e.oee.toFixed(1)+"%");
      const inside=barH>34;
      out+='<g><title>'+detail+'</title><rect x="'+actualX+'" y="'+barY+'" width="'+bw+'" height="'+barH+'" rx="5" fill="'+color+'"/>';
      if(e.output>0)out+='<text x="'+center+'" y="'+(inside?barY+16:Math.max(T+13,barY-8))+'" text-anchor="middle" class="'+(inside?"moc-value-label moc-value-inside":"moc-value-label")+'">'+amountLabel+'</text>';
      if(e.targetComplete)out+='<circle cx="'+center+'" cy="'+y(e.target)+'" r="4.5" class="moc-target-point"/>';
      if(e.oee!==null)out+='<circle cx="'+center+'" cy="'+oy(e.oee)+'" r="4.5" class="moc-oee-point"/><text x="'+center+'" y="'+Math.max(T+13,oy(e.oee)-10)+'" text-anchor="middle" class="moc-oee-label">'+Math.round(e.oee)+'%</text>';
      out+='<text x="'+center+'" y="'+(H-B+22)+'" text-anchor="middle" class="moc-month">'+e.month.slice(5)+'/'+e.month.slice(2,4)+'</text></g>';
    });
    out+='</svg>';return out;
  };
  const render = report => {
    const controls=report.querySelector(".mr-controls");
    const month=controls?.querySelector('input[type="month"]')?.value || new Date().toISOString().slice(0,7);
    const machine=controls?.querySelector("select")?.value || "";
    const scope=report.querySelector(".mr-scope")?.textContent || "";
    const cutoff=scope.match(/(?:ถึง|through)\s*(\d{4}-\d{2}-\d{2})/)?.[1] || "9999-12-31";
    const {capacity,logs}=findSources(report);
    // Calculate each month's OEE from the full production log history, rather than the six-month display-only trend.
    const oldOee=report.querySelector(".mr-trend");
    if(oldOee){
      const title=[...report.querySelectorAll("h2,h3,h4")].find(el=>/Monthly KPI Trend|แนวโน้ม OEE/i.test(el.textContent||""));
      if(title){let card=title;while(card&&card!==report&&!card.contains(oldOee))card=card.parentElement;if(card&&card!==report)card.hidden=true;}
    }
    const months=monthRange(month), buckets=new Map(months.map(key=>[key,{month:key,output:0,target:0,count:0,matched:0,unmatchedParts:{},good:0,ng:0,run:0,downtime:0}]));
    for(const row of logs){
      if(!row?.date || row.date>cutoff || (machine && row.machineName!==machine)) continue;
      const bucket=buckets.get(row.date.slice(0,7)); if(!bucket) continue;
      const good=Number(row.goodQty)||0, ng=Number(row.ngQty)||0, test=Number(row.testQty)||0;
      const downtimeKeys=["changeoverMinutes","inspectionMinutes","equipmentRepairMinutes","moldRepairMinutes","materialChangeMinutes","emergencyStopMinutes","meetingMinutes","plannedStopMinutes","newModelMinutes"];
      const manualMeeting=String(row.buttonDetails||"").includes("H ")||String(row.buttonDetails||"").includes("ประชุม/5S")||String(row.buttonDetails||"").includes("Meeting");
      const downtime=downtimeKeys.reduce((sum,key)=>{let value=Number(row[key]||0);if(key==="meetingMinutes"&&!manualMeeting)value=Math.max(value-130,0);return sum+value;},0);
      const run=Number(row.normalMinutes)||0;
      bucket.good+=good; bucket.ng+=ng; bucket.run+=run; bucket.downtime+=downtime;
      bucket.output+=good+ng+test; bucket.count++;
      const target=targetFor(row,capacity); if(target!==null){bucket.target+=target;bucket.matched++;}else{const part=String(row.partNo||row.partNumber||row.productNo||row.productCode||row.productName||row.partName||"ไม่ระบุ Part").trim();const key=part||"ไม่ระบุ Part";const item=bucket.unmatchedParts[key]||(bucket.unmatchedParts[key]={count:0,output:0});item.count++;item.output+=good+ng+test;}
    }
    const entries=[...buckets.values()].map(row=>{
      const quality=row.good+row.ng>0?row.good/(row.good+row.ng):null;
      const availability=row.run+row.downtime>0?row.run/(row.run+row.downtime):null;
      const oee=row.count>0&&quality!==null&&availability!==null?quality*availability:null;
      return {...row,oee:oee===null?null:oee*100,targetDataAvailable:Boolean(capacity?.machines?.length),targetComplete:row.count>0&&row.matched===row.count};
    });
    const total=entries.reduce((sum,row)=>sum+row.output,0), active=entries.filter(row=>row.count>0);
    const complete=active.filter(row=>row.targetComplete).length, focus=entries[entries.length-1], previous=entries[entries.length-2];
    const delta=previous.output?((focus.output-previous.output)/previous.output*100):null;
    const label=machine || "ทุกเครื่อง";
    const capacityRows=capacity?.machines?.reduce((sum, machineData) => sum + (machineData.records?.length || 0), 0) ?? 0;
    const signature=[month,machine,cutoff,logs.length,capacity?.machines?.length,capacityRows,total,complete,entries.map(e=>e.oee??"").join(","),window.__JRTL_TARGET_REVISION__||0,typeof window.__JRTL_TARGET_FOR_LOG__==="function"].join("|");
    const container=report.querySelector("#monthly-output-comparison");
    if (container) { container.dataset.capacityMachines = String(capacity?.machines?.length ?? "missing"); container.dataset.capacityRecords = String(capacityRows || "missing"); container.dataset.sampleLogFields = Object.keys(logs[0] || {}).join(","); }
    if(container?.dataset.signature===signature) return;
    const targetDataAvailable=Boolean(capacity?.machines?.length); const outputText=short(total), status=!active.length?"ยังไม่มีข้อมูลผลผลิตในช่วงนี้":!targetDataAvailable?"ยังโหลดข้อมูลเป้าหมายไม่ได้":complete+"/"+active.length+" เดือนเป้าหมายครบ";
    const note=!targetDataAvailable?"โหลดชีตกำลังผลิตไม่สำเร็จ: ยังประเมินเป้าหมายไม่ได้ แท่งสีฟ้าแสดงผลผลิตจริงโดยไม่สรุปว่าไม่มีเป้า":complete<active.length?"บางรายการยังจับคู่เป้าหมายไม่ได้: ตรวจสอบรหัส Part ในตารางด้านล่าง; แท่งสีแดงหมายถึงเป้าไม่ครบ":"เขียว = ถึงเป้า · เหลือง = ต่ำกว่าเป้า";
    const oeeRows=entries.filter(e=>e.oee!==null),avgOee=oeeRows.length?oeeRows.reduce((sum,e)=>sum+e.oee,0)/oeeRows.length:null;
    const rows=entries.map(e=>{const attainment=e.targetComplete&&e.target>0?e.output/e.target*100:null;const missing=Object.entries(e.unmatchedParts).map(([part,item])=>part+" ("+item.count+" รายการ, "+format(item.output)+" ชิ้น)").join(", ");const missingNames=Object.keys(e.unmatchedParts||{}).map(part=>String(part).replace(/^NMS\//i,""));const missingLabel=missingNames.length?"ไม่มีเป้า: "+missingNames.join(", "):"";return '<tr><th>'+e.month+'</th><td>'+format(e.output)+'</td><td>'+(attainment===null?"—":attainment.toFixed(1)+"%")+'</td><td>'+(e.count?(format(e.target)+(e.targetComplete?" (ครบ)":" (จับคู่ได้บางส่วน)")):"—")+'</td><td>'+(e.oee===null?"—":e.oee.toFixed(1)+"%")+'</td><td>'+(!targetDataAvailable?"—":e.targetComplete?((e.output-e.target>=0?"+":"")+format(e.output-e.target)):"—")+'</td><td>'+(e.count?(e.matched+"/"+e.count):"—")+'</td><td>'+(!targetDataAvailable?"รอข้อมูลเป้าหมาย":(missingLabel?missingLabel+" · ":"")+(missing|| (e.count?"ครบ":"—")))+'</td></tr>';}).join("");
    const html='<header class="moc-head"><div><h3>ผลผลิตและประสิทธิภาพรายเดือน / Monthly Output &amp; OEE</h3><p>ย้อนหลัง 12 เดือนสิ้นสุด '+month+' · '+label+' · ผลผลิต = งานดี + งานเสีย + งานทดลอง · เส้น OEE ใช้แกนขวา</p></div><span class="moc-period">'+status+'</span></header><div class="moc-kpis"><div><small>ผลผลิตรวม 12 เดือน</small><strong>'+outputText+' ชิ้น</strong></div><div><small>เดือนที่ถึงเป้าหมาย</small><strong>'+status+'</strong></div><div><small>OEE เฉลี่ยที่มีข้อมูล</small><strong>'+(avgOee===null?"—":avgOee.toFixed(1)+"%")+'</strong></div><div><small>OEE เดือนล่าสุดที่มีข้อมูล</small><strong>'+(oeeRows.length?oeeRows[oeeRows.length-1].oee.toFixed(1)+"%":"—")+'</strong></div></div><div class="moc-legend"><span><i class="moc-dot actual"></i> แท่ง = ผลผลิตจริง (ตัวเลขชิ้นงานบนแท่ง)</span><span><i class="moc-dot target"></i> เส้นเหลือง = เป้าหมาย 85%</span><span><i class="moc-dot met"></i> เขียว = ถึงเป้า</span><span><i class="moc-dot low"></i> เหลือง = ต่ำกว่าเป้า</span><span><i class="moc-dot missing"></i> แดง = รายการผลิตจับคู่เป้าไม่ได้</span><span><i class="moc-dot oee"></i> เส้นส้ม = OEE (%)</span></div><div class="moc-chart">'+svgFor(entries)+'</div><p class="moc-note">'+note+'</p><details class="moc-details"><summary>ดูยอดผลิต เป้าหมาย OEE และจำนวนรายการที่จับคู่เป้าหมาย แยกตามเดือน</summary><div class="moc-table-wrap"><table><thead><tr><th>เดือน</th><th>ผลผลิตจริง (ชิ้น)</th><th>ทำได้เทียบเป้า</th><th>เป้าหมาย 85%</th><th>OEE</th><th>ส่วนต่างจากเป้า</th><th>จับคู่เป้าหมาย / รายการ</th><th>Part ที่ยังไม่มีเป้า</th></tr></thead><tbody>'+rows+'</tbody></table></div></details>';
    let host=container;
    if(!host){host=document.createElement("section");host.id="monthly-output-comparison";host.className="monthly-output-comparison";const anchor=report.querySelector(".mr-kpis")||report.querySelector(".mr-scope")||report.firstElementChild;anchor?.insertAdjacentElement("afterend",host);}
    if(!host)return; host.dataset.signature=signature; host.innerHTML=html;
  };
  const addStyle=()=>{if(document.querySelector("#monthly-output-comparison-style"))return;const style=document.createElement("style");style.id="monthly-output-comparison-style";style.textContent='.monthly-output-comparison{margin:14px 0 20px;padding:20px 22px;border:1px solid #cfe1f4;border-radius:16px;background:linear-gradient(140deg,#fff 0%,#f6faff 100%);box-shadow:0 8px 24px rgba(37,88,136,.08);color:#173b60}.moc-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}.moc-head h3{margin:0;font-size:20px;color:#164879}.moc-head p{margin:5px 0 0;color:#60758b;font-size:13px}.moc-period{padding:7px 11px;border-radius:999px;background:#eaf4ff;color:#205b90;font-weight:700;font-size:12px;white-space:nowrap}.moc-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:16px 0}.moc-kpis>div{padding:12px 14px;border:1px solid #d8e7f5;border-radius:11px;background:#fff}.moc-kpis small{display:block;color:#637990;font-size:12px}.moc-kpis strong{display:block;margin-top:4px;color:#123e68;font-size:20px}.moc-legend{display:flex;flex-wrap:wrap;gap:18px;margin:8px 0;color:#526a82;font-size:12px}.moc-legend span{display:flex;align-items:center;gap:6px}.moc-dot{width:11px;height:11px;border-radius:3px;background:#3988d5}.moc-dot.target{background:#f3a800;border-radius:50%}.moc-dot.met{background:#18a66a}.moc-dot.low{background:#f2c230}.moc-dot.missing{background:#d92d20}.moc-chart{width:100%;overflow-x:auto}.moc-svg{display:block;width:100%;min-width:680px;height:auto}.moc-grid{stroke:#dce8f3;stroke-width:1}.moc-axis,.moc-month{fill:#526b84;font:12px system-ui,sans-serif}.moc-target-line{fill:none;stroke:#f3a800;stroke-width:3;stroke-dasharray:8 5}.moc-target-point{fill:#fff;stroke:#e99a00;stroke-width:3}.moc-oee-line{fill:none;stroke:#ef842b;stroke-width:3}.moc-oee-point{fill:#fff;stroke:#ef842b;stroke-width:3}.moc-oee-label{fill:#b45c10;font:700 12px system-ui,sans-serif}.moc-value-label{fill:#173b60;font:700 11px system-ui,sans-serif}.moc-value-inside{fill:#fff}.moc-right-axis{fill:#c46b1b}.moc-dot.oee{background:#ef842b;border-radius:50%}.moc-note{margin:8px 0;color:#6b7e91;font-size:12px}.moc-details summary{cursor:pointer;color:#205b90;font-weight:650}.moc-table-wrap{overflow:auto;margin-top:10px}.moc-table-wrap table{width:100%;border-collapse:collapse;font-size:12px}.moc-table-wrap th,.moc-table-wrap td{padding:8px 10px;border:1px solid #dce7f1;text-align:right;white-space:nowrap}.moc-table-wrap th:first-child,.moc-table-wrap td:first-child{text-align:left}.moc-table-wrap thead{background:#eaf3fb}@media(max-width:900px){.moc-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:700px){.monthly-output-comparison{padding:15px}.moc-head{display:block}.moc-period{display:inline-block;margin-top:8px}.moc-kpis{grid-template-columns:1fr}.moc-kpis strong{font-size:18px}}@media print{.monthly-output-comparison{break-inside:avoid;box-shadow:none}.moc-svg{min-width:0}}';document.head.appendChild(style);};
  // Re-render at most every 800 ms, and only when a monthly report is on screen; ignore changes made by this chart itself.
  let queued=false,lastRun=0;
  const run=()=>{queued=false;lastRun=Date.now();const reports=document.querySelectorAll(".monthly-report");if(!reports.length)return;addStyle();reports.forEach(render);};
  const schedule=()=>{if(queued)return;queued=true;const wait=Math.max(0,800-(Date.now()-lastRun));setTimeout(()=>requestAnimationFrame(run),wait);};
  const ownChange=record=>{const node=record.target.nodeType===1?record.target:record.target.parentElement;return !!node?.closest?.("#monthly-output-comparison");};
  const observer=new MutationObserver(records=>{if(records.every(ownChange))return;schedule();}); observer.observe(document.documentElement,{childList:true,subtree:true,characterData:true});
  schedule(); window.addEventListener("pageshow",schedule);
})();