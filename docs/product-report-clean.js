(() => {
  const rootSelector = '.production-report';
  const esc = value => String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
  const normalizeMachine=value=>String(value??'').replace(/\s+/g,' ').trim().toLocaleLowerCase();
  const text=node=>(node?.innerText||node?.textContent||'').replace(/\s+/g,' ').trim();
  const readPage=report=>{const table=report.querySelector('.pr-scroll table');if(!table)return[];return Array.from(table.rows,row=>Array.from(row.cells,cell=>text(cell)));};
  const wait=()=>new Promise(resolve=>setTimeout(resolve,80));
  async function allRows(report){
    const live=()=>document.querySelector(rootSelector)||report;
    const readCurrent=()=>readPage(live());
    const pager=()=>{const match=text(live().querySelector('.pr-pagination span')).match(/หน้า\s*(\d+)\s*\/\s*(\d+)/);return {current:Number(match?.[1]||1),total:Number(match?.[2]||1)};};
    let pageState=pager();
    while(pageState.current>1){const previous=[...live().querySelectorAll('.pr-pagination button')].find(button=>text(button).includes('ก่อนหน้า'));if(!previous||previous.disabled)break;previous.click();await wait();pageState=pager();}
    const firstPage=readCurrent();if(!firstPage.length)return[];
    const rows=[...firstPage],totalPages=pager().total;
    for(let page=1;page<totalPages;page++){
      const next=[...live().querySelectorAll('.pr-pagination button')].find(button=>text(button).includes('ถัดไป'));
      if(!next||next.disabled)break;
      next.click();await wait();rows.push(...readCurrent().slice(1));
    }
    while(pager().current>1){const previous=[...live().querySelectorAll('.pr-pagination button')].find(button=>text(button).includes('ก่อนหน้า'));if(!previous||previous.disabled)break;previous.click();await wait();}
    return rows;
  }

  function buildH9Report(rows,report,machineFilter='*',selectedDate=''){
    const headers=rows[0]||[];
    const index=pattern=>headers.findIndex(value=>pattern.test(String(value||'')));
    const dateAt=index(/date|วันที่/i),shiftAt=index(/shift|กะ/i),machineAt=index(/machine|เครื่อง/i),partAt=index(/part/i),itemsAt=index(/items/i),outputAt=index(/output|ยอดผลิต/i),targetAt=headers.findIndex(value=>/^(?:เป้าหมาย\s*\/\s*target|target\s*\/\s*เป้าหมาย|target|เป้าหมาย)$/i.test(String(value||'').trim())),timeAt=index(/total time|work time|เวลารวม/i),lossAt=index(/recorded losses|สาเหตุ.*หยุด/i),statusAt=index(/status|สถานะ/i),recorderAt=index(/recorded by|ผู้บันทึก/i);
    if(machineAt<0||outputAt<0)throw Error('ไม่พบคอลัมน์เครื่องหรือยอดผลิตในรายงาน');
    const numeric=value=>{const raw=String(value??'').trim();if(!raw||/^(—|-|–)$/.test(raw))return null;const n=Number(raw.replace(/[^\d.-]/g,''));return Number.isFinite(n)?n:null;};
    const records=rows.slice(1).map(row=>{
      const time=String(row[timeAt]||''),runMatch=time.match(/(?:เดิน|run)\s*([\d,.]+)/i),stopMatch=time.match(/(?:หยุด|stop)\s*([\d,.]+)/i);
      const lossText=String(row[lossAt]||''),losses=[...lossText.matchAll(/([^:·]+?)\s*:\s*([\d,.]+)\s*นาที/g)].map(match=>({label:match[1].trim(),minutes:numeric(match[2])||0}));
      return {date:String(row[dateAt]||''),shift:String(row[shiftAt]||''),machine:String(row[machineAt]||''),part:String(row[partAt]||''),items:numeric(row[itemsAt]),output:numeric(row[outputAt]),target:numeric(row[targetAt]),run:runMatch?numeric(runMatch[1]):null,stop:stopMatch?numeric(stopMatch[1]):null,losses,status:String(row[statusAt]||''),recorder:String(row[recorderAt]||'')};
    }).filter(row=>row.machine&&row.output!==null&&(machineFilter==='*'||normalizeMachine(row.machine)===normalizeMachine(machineFilter)));
    if(!records.length)throw Error('ไม่มีรายการผลิตในช่วงวันที่ที่เลือก');
    const fmt=value=>Number(value||0).toLocaleString('en-US',{maximumFractionDigits:1});
    const hours=value=>value===null?'—':(value/60).toLocaleString('en-US',{minimumFractionDigits:1,maximumFractionDigits:2})+' h';
    const actual=records.reduce((sum,row)=>sum+row.output,0),targetRows=records.filter(row=>row.target!==null&&row.target>0);
    const matchedActual=targetRows.reduce((sum,row)=>sum+row.output,0),target=targetRows.reduce((sum,row)=>sum+row.target,0);
    const attainment=target>0?matchedActual/target*100:null;
    const running=records.reduce((sum,row)=>sum+(row.run||0),0),downtime=records.reduce((sum,row)=>sum+(row.stop??row.losses.reduce((n,loss)=>n+loss.minutes,0)),0);
    const rate=running>0?actual/running*60:null;
    const machineMap=new Map(),modelSet=new Set(),lossMap=new Map();
    for(const row of records){
      const machine=machineMap.get(row.machine)||{name:row.machine,actual:0,targetActual:0,target:0,targetRows:0,run:0,stop:0,hasRun:false,hasStop:false};
      machine.actual+=row.output;if(row.target!==null&&row.target>0){machine.targetActual+=row.output;machine.target+=row.target;machine.targetRows++}
      if(row.run!==null){machine.run+=row.run;machine.hasRun=true}
      const stop=row.stop??(row.losses.length?row.losses.reduce((n,loss)=>n+loss.minutes,0):null);
      if(stop!==null){machine.stop+=stop;machine.hasStop=true}
      machineMap.set(row.machine,machine);
      if(row.part)modelSet.add(row.part);
      for(const loss of row.losses)lossMap.set(loss.label,(lossMap.get(loss.label)||0)+loss.minutes);
    }
    const machines=[...machineMap.values()].sort((a,b)=>b.actual-a.actual);
    const maxOutput=Math.max(1,...machines.map(machine=>machine.actual));
    const machineBars=machines.slice(0,18).map(machine=>'<div class="barrow"><b>'+esc(machine.name)+'</b><span class="track"><i style="width:'+Math.max(1,machine.actual/maxOutput*100)+'%"></i></span><strong>'+fmt(machine.actual)+' pcs</strong></div>').join('');
    const machineTable=machines.map(machine=>{const pct=machine.target>0?machine.targetActual/machine.target*100:null;return '<tr><td>'+esc(machine.name)+'</td><td class="num">'+fmt(machine.actual)+'</td><td class="num">'+(machine.targetRows?fmt(machine.target):'—')+'</td><td class="num">'+(pct===null?'—':pct.toFixed(1)+'%')+'</td><td class="num">'+hours(machine.hasRun?machine.run:null)+'</td><td class="num">'+hours(machine.hasStop?machine.stop:null)+'</td></tr>'}).join('');
    const lossTable=[...lossMap.entries()].sort((a,b)=>b[1]-a[1]).map(([name,minutes])=>'<tr><td>'+esc(name)+'</td><td class="num">'+fmt(minutes)+' min</td><td class="num">'+hours(minutes)+'</td></tr>').join('')||'<tr><td colspan="3">ไม่มีรายการเวลาหยุดที่ระบุ</td></tr>';
    const detailTable=records.map(row=>'<tr><td>'+esc(row.date||'—')+'</td><td>'+esc(row.shift||'—')+'</td><td>'+esc(row.machine)+'</td><td>'+esc(row.part||'—')+'</td><td class="num">'+(row.items===null?'—':fmt(row.items))+'</td><td class="num">'+fmt(row.output)+'</td><td class="num">'+(row.target===null?'—':fmt(row.target))+'</td><td class="num">'+hours(row.run)+'</td><td class="num">'+hours(row.stop)+'</td><td>'+esc(row.status||'—')+'</td><td>'+esc(row.recorder||'—')+'</td></tr>').join('');
    const dateInputs=[...report.querySelectorAll('input[type="date"]')].map(input=>input.value).filter(Boolean);
    const dateLabel=selectedDate||(dateInputs.length>1&&dateInputs[0]!==dateInputs[1]?dateInputs[0]+' to '+dateInputs[1]:(dateInputs[0]||'Selected report dates'));
    const selected=select=>select?.selectedOptions?.[0]?.textContent?.trim()||'All';
    const machineSelect=report.querySelector('[data-machine-report-select]');
    const selectValues=[...report.querySelectorAll('select')].map(selected).filter(value=>value&&value!=='All'&&!/all|ทั้งหมด/i.test(value));
    const machineLabel=machineFilter==='*'?'ทุกเครื่อง / All machines':machineFilter;
    const filterLabel='เครื่อง / Machine: '+machineLabel+(selectValues.length?' · '+selectValues.join(' · '):'');
    const issued=new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Bangkok'}).format(new Date());
    const state=attainment===null?'unknown':attainment>=85?'met':attainment>=80?'close':'below';
    const rateValue=rate===null?'—':fmt(rate)+' pcs/h';
    const summary='<div class="kpis"><div><small>Cumulative production</small><b>'+fmt(actual)+'</b><span>pieces</span></div><div><small>Average output rate</small><b>'+rateValue+'</b><span>based on recorded run time</span></div><div><small>Product models / parts</small><b>'+fmt(modelSet.size)+'</b><span>unique part descriptions</span></div><div class="'+state+'"><small>Production vs target</small><b>'+(attainment===null?'—':attainment.toFixed(1)+'%')+'</b><span>'+fmt(matchedActual)+' pcs / '+fmt(target)+' target · '+fmt(targetRows.length)+' of '+fmt(records.length)+' rows have a target</span></div></div>';
    const timeSummary='<div class="kpis three"><div><small>Recorded running time</small><b>'+hours(running)+'</b><span>run time total</span></div><div><small>Recorded downtime</small><b>'+hours(downtime)+'</b><span>time column / logged loss causes</span></div><div><small>Production rows</small><b>'+fmt(records.length)+'</b><span>machines: '+fmt(machines.length)+'</span></div></div>';
    const css='@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font-family:Arial,"Noto Sans",sans-serif;color:#17233d;font-size:10px;margin:0;background:#fff}.toolbar{padding:10px;text-align:right;background:#eef4ff;border-bottom:1px solid #ccd8f0}.toolbar button{border:0;border-radius:6px;background:#236eb0;color:white;font-weight:bold;padding:9px 14px;cursor:pointer}.page{max-width:210mm;margin:0 auto;padding:10mm}.top{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #2b83c5;padding-bottom:10px}.brand{color:#123d67;font-size:24px;font-weight:800}.sub{color:#60718a;font-size:11px;margin-top:3px}.issued{text-align:right;color:#64748b}.filters{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:10px 0}.filters div{padding:7px;background:#f5f8fc;border:1px solid #dce4ef;border-radius:4px}.judgment{padding:8px;background:#eff7ff;border:1px solid #b9d8f0;border-radius:4px;margin:8px 0 12px}.judgment .met{color:#087c55}.judgment .close{color:#bb6a00}.judgment .below{color:#d12745}.h2{color:#123d67;font-size:15px;font-weight:800;border-bottom:2px solid #318bd0;padding-bottom:4px;margin:14px 0 8px}.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin:8px 0}.kpis.three{grid-template-columns:repeat(3,1fr)}.kpis>div{border:1px solid #d8e0ed;padding:8px;text-align:center;min-height:67px}.kpis small,.kpis span{display:block;color:#66758a;font-size:8px}.kpis b{display:block;font-size:19px;color:#1769aa;margin:4px 0}.kpis .met b{color:#07845b}.kpis .close b{color:#c36b00}.kpis .below b{color:#d12745}.kpis .unknown b{color:#64748b}.barrow{display:grid;grid-template-columns:105px 1fr 75px;align-items:center;gap:6px;margin:5px 0}.barrow b{overflow-wrap:anywhere}.track{height:9px;background:#e6edf7;border-radius:6px;overflow:hidden}.track i{display:block;height:100%;background:#6256ed;border-radius:6px}.barrow strong{text-align:right}.table-wrap{margin:5px 0 10px}table{border-collapse:collapse;width:100%;font-size:8px;table-layout:auto}th,td{border:1px solid #d8e0ed;padding:5px 4px;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{background:#eaf4fb;color:#34317a;font-weight:700}tbody tr:nth-child(even){background:#f8fafc}.num{text-align:right;white-space:nowrap}.note{font-size:8px;color:#64748b;line-height:1.45;margin:6px 0}.section{break-inside:auto}.barrow,tr,.kpis>div{break-inside:avoid;page-break-inside:avoid}footer{margin-top:12px;border-top:1px solid #d8e0ed;padding-top:5px;color:#64748b;font-size:8px}@media print{.toolbar{display:none}.page{padding:0;max-width:none}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}';
    return '<!doctype html><html><head><meta charset="utf-8"><title>Product Report - '+esc(dateLabel)+'</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><div class="toolbar"><button onclick="window.print()">พิมพ์ / บันทึกเป็น PDF</button></div><main class="page"><header class="top"><div><div class="brand">Product Report</div><div class="sub">รายงานการผลิต / Production performance report · JRTL-PMS</div></div><div class="issued">Report issued<br><b>'+esc(issued)+'</b></div></header><div class="filters"><div><b>วันที่ผลิต / Production dates</b><br>'+esc(dateLabel)+'</div><div><b>ตัวกรอง / Filters</b><br>'+esc(filterLabel)+'</div><div><b>แหล่งข้อมูล / Source</b><br>JRTL-PMS · Production Report records</div></div><div class="judgment"><b>Judging criteria:</b> Production vs target — <span class="met">Target reached (85% or more)</span> · <span class="close">Close to target (80-85%)</span> · <span class="below">Below target (less than 80%)</span><br><small>Efficiency compares actual output with available targets. It is not OEE.</small></div><div class="h2">1. Summary of main indicators (KPI Summary)</div>'+summary+timeSummary+'<p class="note">Recorded run and downtime hours are shown from available minute values. Regular and overtime split is not recorded by this data source.</p>'+'<section class="section"><div class="h2">2. Production by machine and model</div>'+machineBars+'<table><thead><tr><th>Machine</th><th class="num">Actual (pcs)</th><th class="num">Target (pcs)</th><th class="num">Efficiency</th><th class="num">Run time</th><th class="num">Downtime</th></tr></thead><tbody>'+machineTable+'</tbody></table><p class="note">Production is grouped by machine using available records and capacity targets. Missing targets are shown as — and are excluded from the target percentage.</p></section><section class="section"><div class="h2">3. Recorded downtime by cause</div><table><thead><tr><th>Downtime cause</th><th class="num">Minutes</th><th class="num">Hours</th></tr></thead><tbody>'+lossTable+'</tbody></table><p class="note">Only causes recorded in the production report are listed. Unclassified stop time remains in the downtime KPI when available.</p></section><section class="section"><div class="h2">4. Production record details</div><table><thead><tr><th>Date</th><th>Shift</th><th>Machine</th><th>Product / Part / Step</th><th class="num">Items</th><th class="num">Actual</th><th class="num">Target</th><th class="num">Run time</th><th class="num">Downtime</th><th>Status</th><th>Recorded by</th></tr></thead><tbody>'+detailTable+'</tbody></table></section><footer>Generated from current Production Report filters · Issued '+esc(issued)+' · Hourly scan history and barcode-event details are not present in the source system, so this report uses recorded production rows.</footer></main></body></html>';
  }

  function showMachineChooser(rows,report,selectedDate=''){
    const headers=rows[0]||[];
    const machineAt=headers.findIndex(value=>/machine|เครื่อง/i.test(String(value||'')));
    if(machineAt<0)throw Error('ไม่พบคอลัมน์เครื่องจักรในรายงาน');
    const machines=[...new Set(rows.slice(1).map(row=>String(row[machineAt]||'').replace(/\s+/g,' ').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'th'));
    if(!machines.length)throw Error('ไม่พบรายชื่อเครื่องจักรในช่วงรายงานนี้');
    const options='<option value="*">ทุกเครื่อง / All machines</option>'+machines.map(name=>'<option value="'+esc(name)+'">'+esc(name)+'</option>').join('');
    const activeSingle=document.querySelector('input[aria-label="เลือกวันที่เดียว"]')?.value||'';
    const globalDates=[...document.querySelectorAll('.dashboard-filter-panel input[type="date"]')].map(input=>input.value).filter(Boolean);
    const dateInputs=globalDates.length?globalDates:[...report.querySelectorAll('input[type="date"]')].map(input=>input.value).filter(Boolean);
    const dateLabel=selectedDate||activeSingle||(dateInputs.length>1&&dateInputs[0]!==dateInputs[1]?dateInputs[0]+' ถึง '+dateInputs[1]:(dateInputs[0]||'ใช้ตัวกรองวันที่ในหน้ารายงาน'));
    let style=document.getElementById('product-report-chooser-style');
    if(!style){style=document.createElement('style');style.id='product-report-chooser-style';style.textContent='.product-report-overlay{position:fixed;inset:0;z-index:99999;background:rgba(12,35,58,.55);display:flex;justify-content:center;align-items:center;padding:18px}.product-report-card{background:#fff;color:#123d67;border:1px solid #b9d8f0;border-radius:16px;box-shadow:0 18px 60px #123d6733;width:min(1080px,100%);max-height:94vh;overflow:auto;padding:22px;font:14px Arial,\"Noto Sans\",sans-serif}.product-report-head{display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #2b83c5;padding-bottom:12px}.product-report-brand{color:#236eb0;font-weight:700;font-size:13px}.product-report-close{background:#f1f7fc!important;color:#164f7e!important;border:1px solid #b8d1e6!important;border-radius:7px!important;padding:7px 11px!important}.product-report-card h2{margin:14px 0 6px;color:#123d67;font-size:24px}.product-report-card p{color:#526e86;line-height:1.5}.product-report-meta{font-size:13px;color:#607f98!important}.product-report-field{display:block;margin:20px 0}.product-report-field span{display:block;font-weight:700;margin-bottom:7px}.product-report-field select{width:100%;min-height:46px;padding:9px 12px;border:1px solid #9dc5e3;border-radius:9px;background:#fff;color:#123d67;font:inherit}.product-report-actions{display:flex;gap:8px;flex-wrap:wrap}.product-report-actions button,.product-report-preview button{border:0;border-radius:8px;background:#236eb0;color:#fff;font-weight:700;padding:11px 15px;cursor:pointer;font:inherit}.product-report-preview{margin-top:20px;border:1px solid #d7e5f0;border-radius:10px;padding:12px}.product-report-preview[hidden]{display:none}.product-report-preview-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px}.product-report-frame{width:100%;height:58vh;border:1px solid #d7e5f0;border-radius:6px;background:#fff}.product-report-foot{border-top:1px solid #e2edf5;margin-top:18px;padding-top:12px;font-size:12px;color:#6b8295}@media(max-width:600px){.product-report-overlay{padding:0;align-items:stretch}.product-report-card{border-radius:0;max-height:100vh;padding:16px}.product-report-card h2{font-size:21px}.product-report-frame{height:52vh}}';document.head.append(style);}
    const modal=document.createElement('div');modal.className='product-report-overlay';modal.dataset.build='20261211c';modal.setAttribute('role','presentation');
    modal.innerHTML='<section class="product-report-card" role="dialog" aria-modal="true" aria-labelledby="product-report-title"><header class="product-report-head"><div class="product-report-brand">JRTL Production Management System</div><button type="button" class="product-report-close" data-close>ปิด / Close</button></header><h2 id="product-report-title">รายงานการผลิต / Product Report</h2><p>เลือกเครื่องจักรที่ต้องการสรุปจากข้อมูลและตัวกรองในหน้า Production Report</p><div class="product-report-meta">วันที่: '+esc(dateLabel)+' · '+(rows.length-1)+' รายการ · '+machines.length+' เครื่อง</div><label class="product-report-field"><span>เครื่องจักร / Machine</span><select data-machine>'+options+'</select></label><div class="product-report-actions"><button type="button" data-generate>ดูตัวอย่างรายงาน / Preview</button></div><section class="product-report-preview" data-preview hidden><div class="product-report-preview-head"><strong>ตัวอย่าง Product Report</strong><button type="button" data-print>พิมพ์ / บันทึกเป็น PDF</button></div><iframe class="product-report-frame" title="Product Report preview"></iframe></section><footer class="product-report-foot">ระบบ JRTL-PMS · รายงานสร้างจากข้อมูลการผลิตที่บันทึกในระบบ</footer></section>';
    const machineSelect=modal.querySelector('[data-machine]');
    const pageMachine=report.querySelector('[data-machine-report-select]')?.value;
    if(pageMachine&&pageMachine!=='__all__'){const matched=machines.find(name=>normalizeMachine(name)===normalizeMachine(pageMachine));if(matched)machineSelect.value=matched;}
    modal.querySelector('[data-close]').addEventListener('click',()=>modal.remove());
    modal.addEventListener('click',event=>{if(event.target===modal)modal.remove();});
    modal.querySelector('[data-generate]').addEventListener('click',()=>{
      const choice=machineSelect.value;
      const selectedRows=choice==='*'?rows:[rows[0],...rows.slice(1).filter(row=>normalizeMachine(row[machineAt])===normalizeMachine(choice))];
      const frame=modal.querySelector('.product-report-frame');
      frame.srcdoc=buildH9Report(selectedRows,report,choice,dateLabel);
      modal.querySelector('[data-preview]').hidden=false;
    });
    modal.querySelector('[data-download]').addEventListener('click',()=>{
      const frame=modal.querySelector('.product-report-frame');
      const html=frame.srcdoc;
      if(!html)return;
      const machine=machineSelect.value==='*'?'all-machines':machineSelect.value;
      const safeName=machine.replace(/[^a-zA-Z0-9_-]+/g,'-').replace(/^-|-$/g,'')||'machine';
      const file=new Blob([html],{type:'text/html;charset=utf-8'});
      const url=URL.createObjectURL(file);
      const link=document.createElement('a');link.href=url;link.download='Product-Report-'+safeName+'-'+(dateLabel.match(/\d{4}-\d{2}-\d{2}/)?.[0]||'report')+'.html';
      document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    });
    modal.querySelector('[data-print]').addEventListener('click',()=>{
      const frame=modal.querySelector('.product-report-frame');
      try{frame.contentWindow.focus();frame.contentWindow.print();}catch(error){alert('ไม่สามารถเปิดหน้าพิมพ์ได้ กรุณาใช้เมนูพิมพ์ของเบราว์เซอร์');}
    });
    document.body.append(modal);
  }

  function mountH9(){
    const report=document.querySelector(rootSelector);
    const heading=report?.querySelector('.pr-table-heading');
    if(!heading)return;
    let actions=heading.querySelector('.report-export-actions');
    if(!actions){actions=document.createElement('div');actions.className='report-export-actions';heading.append(actions);}
    if(actions.querySelector('[data-h9-report-export="1"]'))return;
    [...actions.querySelectorAll('button')].filter(item=>/Product Report/i.test(item.textContent)).forEach(item=>item.remove());
    const button=document.createElement('button');
    button.type='button';
    button.className='ghost-button';
    button.dataset.h9ReportExport='1';
    button.textContent='Product Report / PDF';
    button.addEventListener('click',async event=>{
      const b=event.currentTarget;
      if(b.disabled)return;
      b.disabled=true;b.textContent='กำลังเตรียม Product Report…';
      try{
        const currentReport=document.querySelector(rootSelector)||report;
        const rows=readPage(currentReport);
        if(rows.length<2)throw Error('ไม่พบข้อมูลการผลิตในรายงาน');
        const dateValues=[...document.querySelectorAll('.dashboard-filter-panel input[type="date"]')].map(input=>input.value).filter(Boolean);
        const selectedDate=document.querySelector('input[aria-label="เลือกวันที่เดียว"]')?.value||(dateValues.length>1&&dateValues[0]!==dateValues[1]?dateValues[0]+' ถึง '+dateValues[1]:(dateValues[0]||''));
        showMachineChooser(rows,currentReport,selectedDate);
      }catch(error){
        alert(error instanceof Error?error.message:'สร้าง Product Report ไม่สำเร็จ');
      }finally{
        b.disabled=false;b.textContent='Product Report / PDF';
      }
    });
    actions.append(button);
  }
  new MutationObserver(mountH9).observe(document.documentElement,{childList:true,subtree:true});
  mountH9();
})();
