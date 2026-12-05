(()=>{
  const text=node=>String(node?.innerText||node?.textContent||'').trim();
  const number=value=>{const s=String(value??'').trim();if(!s||/^(?:—|–|-)$/.test(s))return null;const n=Number(s.replace(/,/g,'').replace(/[^0-9.\-]/g,''));return Number.isFinite(n)?n:null;};
  const fmt=value=>value==null?'—':new Intl.NumberFormat('th-TH',{maximumFractionDigits:0}).format(value);
  const pct=value=>value==null?'—':`${value.toLocaleString('th-TH',{maximumFractionDigits:1})}%`;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const datePattern=/\b\d{4}-\d{2}-\d{2}\b/;
  function enhance(){
    const report=document.querySelector('.production-report');
    const actions=report?.querySelector('.report-export-actions');
    if(!report||!actions||actions.querySelector('[data-machine-report-pdf]'))return;
    const machineLabel=document.createElement('label');machineLabel.className='pr-trend-filter';machineLabel.style.cssText='min-width:175px;display:inline-grid;gap:3px;vertical-align:middle;margin-right:6px';
    machineLabel.innerHTML='<span>เครื่องจักร / Machine</span><select data-machine-report-select aria-label="เลือกเครื่องจักรสำหรับรายงาน"><option value="__all__">ทุกเครื่อง / All machines</option></select>';
    const select=machineLabel.querySelector('select');
    const dayLabel=document.createElement('label');dayLabel.className='pr-trend-filter';dayLabel.style.cssText='min-width:150px;display:inline-grid;gap:3px;vertical-align:middle;margin-right:6px';
    dayLabel.innerHTML='<span>วันที่ผลิต / Production Date</span><input type="date" data-machine-report-date aria-label="เลือกวันที่ผลิตสำหรับรายงาน">';
    const day=dayLabel.querySelector('input');
    const button=document.createElement('button');button.type='button';button.className='ghost-button';button.dataset.machineReportPdf='1';button.textContent='ใบรายงานผลิตประจำวัน PDF';button.title='รายงานรายวันแยกตามเครื่องจักรและชิ้นงาน อ้างอิงข้อมูลที่บันทึกในระบบ';
    actions.prepend(button);actions.prepend(dayLabel);actions.prepend(machineLabel);
    function refreshMachines(){
      const machineNames=[...report.querySelectorAll('.pr-machine-label b')].map(text);
      // The dashboard registry is the authoritative full list; report rows may still be loading.
      const catalogNames=[...document.querySelectorAll('.machine-multi-options .machine-multi-option span')]
        .map(text).filter(Boolean);
      const cardNames=[...document.querySelectorAll('.machine-card-name')].map(text);
      const names=[...new Set([...catalogNames,...machineNames,...cardNames].filter(Boolean))];
      const existing=[...select.options].slice(1).map(option=>option.value);
      if(existing.length===names.length&&existing.every((name,index)=>name===names[index]))return;
      const current=select.value;select.replaceChildren(new Option('ทุกเครื่อง / All machines','__all__'),...names.map(name=>new Option(name,name)));
      select.value=current==='__all__'||names.includes(current)?current:'__all__';
    }
    refreshMachines();
    const singleDay=document.querySelector('input[type="date"][aria-label="เลือกวันที่เดียว"]');
    day.value=singleDay?.value||'';
    const observer=new MutationObserver(refreshMachines);observer.observe(document.body,{subtree:true,childList:true});
    const setDate=(input,value)=>{if(!input||input.value===value)return;const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set;setter?.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));};
    const syncReportDates=()=>{
      const outsideDates=[...document.querySelectorAll('input[type="date"]')].filter(input=>!input.closest('.production-report'));
      outsideDates.forEach(input=>setDate(input,day.value));
      const reportDates=[...report.querySelectorAll('input[type="date"]')].filter(input=>input!==day&&!input.closest('.production-output-search'));
      reportDates.forEach(input=>setDate(input,day.value));
      report.querySelector('.production-output-search')?.querySelectorAll('input[type="date"]').forEach(input=>setDate(input,day.value));
    };
    day.addEventListener('change',syncReportDates);
    button.addEventListener('click',async()=>{
      if(!day.value){day.focus();day.reportValidity();return;}
      const overlay=document.createElement('div');overlay.style.cssText='position:fixed;inset:0;z-index:2147483647;background:rgba(15,23,42,.72);padding:2vh 2vw;display:flex;flex-direction:column;gap:8px';
      const toolbar=document.createElement('div');toolbar.style.cssText='display:flex;justify-content:flex-end;gap:8px;background:#fff;padding:10px;border-radius:8px';
      const printButton=document.createElement('button');printButton.type='button';printButton.textContent='พิมพ์ / บันทึก PDF';printButton.style.cssText='padding:9px 16px;border:0;border-radius:6px;background:#1468c8;color:#fff;font-weight:700;cursor:pointer';
      const closeButton=document.createElement('button');closeButton.type='button';closeButton.textContent='ปิดรายงาน';closeButton.style.cssText='padding:9px 16px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;cursor:pointer';
      const frame=document.createElement('iframe');frame.title='รายงานการผลิตประจำวัน';frame.style.cssText='flex:1;width:100%;border:0;border-radius:8px;background:#fff';
      toolbar.append(printButton,closeButton);overlay.append(toolbar,frame);document.body.append(overlay);
      closeButton.addEventListener('click',()=>overlay.remove());
      printButton.addEventListener('click',()=>frame.contentWindow?.print());
      const popup={document:{open(){},write(html){frame.srcdoc=html;},close(){}},close(){overlay.remove();}};const showError=message=>{frame.srcdoc=`<!doctype html><meta charset="utf-8"><style>body{font:16px Arial,sans-serif;color:#1e293b;padding:32px}h2{color:#b42318}p{line-height:1.6}</style><h2>สร้างรายงานไม่สำเร็จ</h2><p>${esc(message)}</p><p>ตรวจสอบว่าวันที่และเครื่องมีรายการผลิตในรายงาน แล้วลองใหม่อีกครั้ง</p>`;};
      try{
        // Sync again before rendering to cover browsers that commit date input after change.
        syncReportDates();
        const dayTab=[...report.querySelectorAll('.pr-tabs button')].find(item=>/By Day|รายวัน/.test(text(item)));
        if(dayTab&&dayTab.getAttribute('aria-pressed')!=='true')dayTab.click();
        let table;
        for(let attempt=0;attempt<50;attempt++){
          await new Promise(resolve=>setTimeout(resolve,200));table=report.querySelector('.pr-scroll table');
          if(table&&[...table.querySelectorAll('tbody tr')].some(row=>text(row.querySelector('td:first-child,th:first-child'))===day.value))break;
        }
        const headers=[...table.querySelectorAll('thead th')].map(text);
        const col=pattern=>headers.findIndex(header=>pattern.test(header));
        const dateCol=col(/DATE|วันที่/i),shiftCol=col(/SHIFT|กะ/i),machineCol=col(/MACHINE|เครื่อง/i),partCol=col(/PART|ชิ้นงาน/i),itemCol=col(/ITEMS|รายการ/i),goodCol=col(/GOOD|งานดี/i),ngCol=col(/NG|งานเสีย/i),testCol=col(/TEST|ทดลอง/i),outputCol=col(/OUTPUT|ยอดผลิต/i),timeCol=col(/TOTAL TIME|เวลารวม/i),lossCol=col(/RECORDED LOSSES|ปัญหาและเวลาหยุด/i),targetCol=headers.findIndex(header=>/เป้าหมาย\s*\/\s*TARGET/i.test(header))>=0?headers.findIndex(header=>/เป้าหมาย\s*\/\s*TARGET/i.test(header)):headers.findIndex(header=>/^TARGET$/i.test(header.trim())),gapCol=col(/GAP|ส่วนต่าง/i),kpiCol=col(/KPI|ตัวชี้วัด/i);
        if(!table)throw new Error('ไม่พบตารางสรุปรายวัน');if([dateCol,shiftCol,machineCol,partCol,goodCol,ngCol,outputCol].some(index=>index<0))throw new Error('หัวคอลัมน์ในตารางรายวันไม่ครบ');
        const dayRows=[...table.querySelectorAll('tbody tr')].map(tr=>[...tr.children].map(text)).filter(c=>c.length===headers.length&&c[dateCol]===day.value);
        const selectedRows=dayRows.filter(c=>select.value==='__all__'||c[machineCol]===select.value);
        if(!selectedRows.length){
          const machineNames=[...new Set(dayRows.map(c=>c[machineCol]).filter(Boolean))];
          const detail=machineNames.length
            ? `วันที่ ${day.value} มีข้อมูล ${machineNames.length} เครื่อง แต่ไม่มีรายการของ ${select.value} · เครื่องที่มีรายการ: ${machineNames.slice(0,12).join(', ')}${machineNames.length>12?' …':''} · เลือก “ทุกเครื่อง” หรือเครื่องที่มีรายการเพื่อออกรายงาน`
            : `ไม่พบข้อมูลการผลิตวันที่ ${day.value} ในช่วงวันที่ที่โหลดอยู่ · ลองเลือกวันที่มีรายการผลิต หรือเลือกทุกเครื่อง`;
          showError(detail);return;
        }
        const rows=selectedRows.map(c=>{
          const timeText=c[timeCol]||'';const runMatch=timeText.match(/(?:เดิน|run)\s*([\d,.]+)/i),stopMatch=timeText.match(/(?:หยุด|stop)\s*([\d,.]+)/i);
          return {date:c[dateCol],shift:c[shiftCol],machine:c[machineCol],part:c[partCol].replace(/\s+/g,' ').trim(),items:number(c[itemCol])||0,good:number(c[goodCol])||0,ng:number(c[ngCol])||0,test:number(c[testCol])||0,output:number(c[outputCol])||0,run:runMatch?number(runMatch[1]):null,down:stopMatch?number(stopMatch[1]):null,loss:c[lossCol]||'—',target:number(c[targetCol]),gap:number(c[gapCol]),attainment:number(c[kpiCol])};
        });
        const sum=items=>rows.reduce((total,row)=>total+(Number(row[items])||0),0);
        const total={items:sum('items'),good:sum('good'),ng:sum('ng'),test:sum('test'),output:sum('output'),run:sum('run'),down:sum('down')};
        const targetRows=rows.filter(row=>row.target!=null);total.target=targetRows.reduce((a,row)=>a+row.target,0);total.targetCoverage=targetRows.length;
        const attainment=targetRows.length===rows.length&&rows.length&&total.target?total.output/total.target*100:null;
        const ngRate=total.good+total.ng?total.ng/(total.good+total.ng)*100:null;
        const products=new Map(),machines=new Map(),shifts=new Map();
        for(const row of rows){
          const p=products.get(row.part)||{name:row.part,good:0,ng:0,test:0,output:0,target:0,targetCount:0,rowCount:0};for(const key of ['good','ng','test','output'])p[key]+=row[key];p.rowCount++;if(row.target!=null){p.target+=row.target;p.targetCount++;}products.set(row.part,p);
          const m=machines.get(row.machine)||{name:row.machine,good:0,ng:0,output:0,target:0,targetCount:0,rowCount:0,run:0,down:0,shifts:new Set()};for(const key of ['good','ng','output'])m[key]+=row[key];m.rowCount++;if(row.target!=null){m.target+=row.target;m.targetCount++;}m.run+=row.run||0;m.down+=row.down||0;m.shifts.add(row.shift);machines.set(row.machine,m);
          const s=shifts.get(row.shift)||{name:row.shift,good:0,ng:0,output:0,target:0,targetCount:0};for(const key of ['good','ng','output'])s[key]+=row[key];if(row.target!=null){s.target+=row.target;s.targetCount++;}shifts.set(row.shift,s);
        }
        const productList=[...products.values()].sort((a,b)=>b.output-a.output),machineList=[...machines.values()],shiftList=[...shifts.values()];
        const targetStatus=(matched,total,output,target)=>{if(!matched)return '<span class="target-status target-none">ไม่มีเป้าหมาย</span>';if(matched<total)return '<span class="target-status target-none">เป้าหมายไม่ครบ</span>';return output>=target?'<span class="target-status target-ok">ถึง/เกินเป้า</span>':'<span class="target-status target-below">ต่ำกว่าเป้า</span>';};
        const productRows=productList.map(p=>`<tr><td>${esc(p.name)}</td><td class="n">${fmt(p.targetCount?p.target:null)}</td><td>${targetStatus(p.targetCount,p.rowCount,p.output,p.target)}</td><td class="n">${fmt(p.good)}</td><td class="n">${fmt(p.ng)}</td><td class="n">${pct(p.good+p.ng?p.good/(p.good+p.ng)*100:null)}</td><td class="n">${pct(p.good+p.ng?p.ng/(p.good+p.ng)*100:null)}</td></tr>`).join('');
        const machineRows=machineList.map(m=>`<tr><td>${esc(m.name)}</td><td class="n">${fmt(m.targetCount?m.target:null)}</td><td>${targetStatus(m.targetCount,m.rowCount,m.output,m.target)}</td><td class="n">${fmt(m.good)}</td><td class="n">${fmt(m.ng)}</td><td class="n">${pct(m.targetCount===m.rowCount&&m.rowCount&&m.target?m.output/m.target*100:null)}</td><td class="n">${pct(m.good+m.ng?m.ng/(m.good+m.ng)*100:null)}</td><td>${[...m.shifts].map(esc).join(', ')}</td></tr>`).join('');
        const ngByPart=productList.filter(p=>p.ng>0).sort((a,b)=>b.ng-a.ng),ngRows=ngByPart.map((p,i)=>`<tr><td>${i+1}</td><td>${esc(p.name)}</td><td class="n">${fmt(p.ng)}</td><td class="n">${pct(total.ng?p.ng/total.ng*100:null)}</td></tr>`).join('')||'<tr><td colspan="4">ไม่มีงานเสียที่บันทึก</td></tr>';
        const shiftBars=shiftList.map(s=>`<div class="shift"><b>${esc(s.name)}</b><div class="bar"><i style="width:${total.output?Math.max(2,s.output/total.output*100):0}%"></i></div><span>FG ${fmt(s.good)} · NG ${fmt(s.ng)}</span></div>`).join('');
        const maxMachine=Math.max(1,...machineList.map(m=>m.good));
        const machineBars=machineList.map(m=>`<div class="machine-bar"><span>${esc(m.name)}</span><div class="bar"><i style="width:${m.good/maxMachine*100}%"></i><em style="width:${m.ng/maxMachine*100}%"></em></div><b>${fmt(m.good)}</b><small>NG ${fmt(m.ng)} · ${m.targetCount===m.rowCount&&m.rowCount&&m.target?pct(m.output/m.target*100):'เป้าไม่ครบ'}</small></div>`).join('');
        const colors=['#38a5e8','#fb5d7d','#2ca36a','#f0a412','#8b6ed6','#25a6a1','#697586'];let angle=0;const stops=productList.map((p,i)=>{const start=angle;angle+=total.output?p.output/total.output*360:0;return `${colors[i%colors.length]} ${start}deg ${angle}deg`;}).join(',');
        const legend=productList.map((p,i)=>`<span><i style="background:${colors[i%colors.length]}"></i>${esc(p.name)} · ${fmt(p.output)}</span>`).join('');
        const detail=rows.map(row=>`<tr><td>${esc(row.shift)}</td><td>${esc(row.machine)}</td><td>${esc(row.part)}</td><td class="n">${fmt(row.items)}</td><td class="n">${fmt(row.target)}</td><td>${targetStatus(row.target==null?0:1,1,row.output,row.target)}</td><td class="n">${fmt(row.good)}</td><td class="n">${fmt(row.ng)}</td><td class="n">${fmt(row.test)}</td><td class="n"><b>${fmt(row.output)}</b></td><td class="n">${fmt(row.gap)}</td><td class="n">${pct(row.attainment)}</td><td>${esc(row.loss)}</td></tr>`).join('');
        const machinesTitle=select.value==='__all__'?'ทุกเครื่องจักร / All Machines':esc(select.value);
        const reportLogo=document.querySelector('.brand-logo')?.src||new URL('./jr-logo.png',location.href).href;
        popup.document.open();popup.document.write(`<!doctype html><html lang="th"><meta charset="utf-8"><title>Daily Production ${esc(day.value)}</title><style>
          @page{size:A4 portrait;margin:13mm}*{box-sizing:border-box}body{font:10px Arial,"Noto Sans Thai",sans-serif;color:#252a31;margin:0}header{display:flex;align-items:center;gap:15px;border-bottom:3px solid #cb2434;padding:0 0 12px;margin-bottom:12px}.logo{width:88px;height:72px;flex:0 0 88px;display:flex;align-items:center;justify-content:center;background:linear-gradient(145deg,#fff 0%,#fff7f6 100%);border:1px solid #f1d8d9;border-radius:16px;box-shadow:0 2px 8px #8e253016;padding:7px}.logo img{width:100%;height:100%;object-fit:contain}h1{font-size:20px;margin:0 0 4px;color:#1f2937}h2{font-size:13px;margin:13px 0 6px;border-left:4px solid #cb2434;padding:3px 0 3px 8px}p{margin:3px 0;color:#5d6570}.headmeta{margin-left:auto;text-align:right;line-height:1.7;font-size:9px}.kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;background:#f6f6f8;border:1px solid #ddd;border-radius:6px;padding:10px}.kpi{font-size:10px}.kpi b{font-size:13px}.kpi span{color:#666}.kpi-grid{display:grid;grid-template-columns:1fr 1fr;gap:7px}.chart{border:1px solid #ddd;border-radius:6px;padding:8px;min-height:105px;break-inside:avoid}.chart h3{font-size:10px;margin:0 0 8px}.bar{height:12px;background:#edf0f3;border-radius:2px;overflow:hidden;display:flex}.bar i{height:100%;background:#2c9c62}.bar em{height:100%;background:#cf1f3d}.machine-bar{display:grid;grid-template-columns:112px 1fr 58px;align-items:center;gap:5px;margin:7px 0}.machine-bar>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.machine-bar small{grid-column:2/4;color:#666}.shift{display:grid;grid-template-columns:65px 1fr 100px;align-items:center;gap:5px;margin:8px 0}.donut-wrap{display:flex;align-items:center;gap:12px}.donut{width:100px;height:100px;border-radius:50%;background:${stops?'conic-gradient('+stops+')':'#dce2e8'};position:relative;flex:none}.donut:after{content:"";position:absolute;inset:29px;background:white;border-radius:50%}.legend{display:grid;gap:4px}.legend span{display:flex;align-items:center;gap:5px}.legend i{width:8px;height:8px;border-radius:2px}.table{width:100%;border-collapse:collapse;font-size:8.5px}.table th,.table td{border:1px solid #d9dce1;padding:4px;vertical-align:top}.table th{background:#edf0f4;text-align:left}.n{text-align:right;white-space:nowrap}.muted{color:#68717b}.small{font-size:8px;margin-top:8px}.missing{background:#fff8e5;padding:6px;border-radius:4px;margin-top:8px}.target-status{display:inline-block;border-radius:10px;padding:3px 6px;font-size:7.5px;font-weight:700;white-space:nowrap}.target-ok{color:#176534;background:#e7f7ec;border:1px solid #9bd4aa}.target-none{color:#b42318;background:#fde8e7;border:1px solid #f3aaa5}.target-below{color:#805b00;background:#fff4cc;border:1px solid #f2d06b}.target-legend{display:flex;gap:10px;flex-wrap:wrap;margin:0 0 5px;font-size:8px}.page-break{break-before:page}footer{position:fixed;bottom:-7mm;right:0;color:#747b84;font-size:8px}
          </style><body><header><div class="logo"><img src="${esc(reportLogo)}" alt="JRTL-PMS" /></div><div><h1>รายงานการผลิตประจำวัน แยกตามเครื่องจักร</h1><p>Daily Production Report by Machine · อ้างอิงข้อมูลบันทึกใน JRTL-PMS</p></div><div class="headmeta"><b>วันที่ผลิต ${esc(day.value)}</b><br>${machinesTitle}<br>สร้างเมื่อ ${new Date().toLocaleString('th-TH')}</div></header>
          <h2>KPI Summary</h2><section class="kpis"><div class="kpi"><span>Total FG / งานดี</span><br><b>${fmt(total.good)}</b></div><div class="kpi"><span>Plan / เป้าหมาย</span><br><b>${total.targetCoverage===rows.length?fmt(total.target):'ไม่ครบ '+total.targetCoverage+'/'+rows.length+' รายการ'}</b></div><div class="kpi"><span>NG Rate</span><br><b>${pct(ngRate)}</b> (${fmt(total.ng)})</div><div class="kpi"><span>Output vs Plan</span><br><b>${pct(attainment)}</b></div><div class="kpi"><span>เวลาผลิตที่บันทึก / Run</span><br><b>${fmt(total.run)} นาที</b></div><div class="kpi"><span>เวลาหยุดที่บันทึก / Downtime</span><br><b>${fmt(total.down)} นาที</b></div></section>
          <div class="target-legend"><b>ผลเทียบเป้า:</b><span class="target-status target-ok">ถึง/เกินเป้า</span><span class="target-status target-none">ต่ำกว่าเป้า / ไม่มีเป้า / เป้าไม่ครบ</span></div><h2>Production report by product</h2><table class="table"><thead><tr><th>Product / Part · Step</th><th class="n">Plan</th><th>ผลเทียบเป้า</th><th class="n">FG</th><th class="n">NG</th><th class="n">%Yield</th><th class="n">%NG</th></tr></thead><tbody>${productRows}</tbody></table>
          <h2>Production report by machine</h2><table class="table"><thead><tr><th>Machine</th><th class="n">Plan</th><th>ผลเทียบเป้า</th><th class="n">FG</th><th class="n">NG</th><th class="n">Output/Plan</th><th class="n">%NG</th><th>Shift</th></tr></thead><tbody>${machineRows}</tbody></table>
          <h2>NG breakdown by product / งานเสียแยกตามชิ้นงาน</h2><table class="table"><thead><tr><th>#</th><th>Product / Part · Step</th><th class="n">NG</th><th class="n">%</th></tr></thead><tbody>${ngRows}</tbody></table>
          <div class="page-break"></div><h2>Charts</h2><section class="kpi-grid"><div class="chart"><h3>Output by machine · FG (เขียว) / NG (แดง)</h3>${machineBars}</div><div class="chart"><h3>Product mix · สัดส่วนยอดผลิต</h3><div class="donut-wrap"><div class="donut"></div><div class="legend">${legend}</div></div></div><div class="chart"><h3>Shift breakdown · ผลผลิตแยกกะ</h3>${shiftBars}</div><div class="chart"><h3>Production on ${esc(day.value)}</h3><p>Output ${fmt(total.output)} ชิ้น · Plan ${total.targetCoverage===rows.length?fmt(total.target):'ข้อมูลเป้าไม่ครบ'}</p><div class="bar"><i style="width:${attainment==null?0:Math.min(100,attainment)}%"></i></div><p class="muted">${pct(attainment)} ของเป้าหมายในรายการที่มีข้อมูลเป้าหมาย</p></div></section>
          <h2>Production detail by machine, shift &amp; product</h2><table class="table"><thead><tr><th>Shift</th><th>Machine</th><th>Product / Part · Step</th><th>Items</th><th>Plan</th><th>ผลเทียบเป้า</th><th>FG</th><th>NG</th><th>Test</th><th>Output</th><th>Gap</th><th>%Plan</th><th>Recorded loss / Downtime</th></tr></thead><tbody>${detail}</tbody></table>
          <p class="missing small"><b>ขอบเขตข้อมูล:</b> รายงานนี้แสดงเฉพาะข้อมูลผลิตที่บันทึกในระบบตามวันที่เลือก · Output = FG + NG + Test · “—” หมายถึงไม่มีข้อมูลเป้าหมายที่ตรวจสอบได้ · ไม่มีการอนุมาน OEE, Job Order, จำนวนพนักงาน หรือสถานะใบซ่อมจากข้อมูลที่ไม่ปรากฏในรายงานการผลิต</p><footer>JRTL Production Management System · ${esc(day.value)}</footer></body></html>`);
        popup.document.close();
      }catch(error){console.error('Daily machine report failed',error);showError(error?.message||'กรุณาลองอีกครั้ง');}
    });
  }
  const observer=new MutationObserver(enhance);observer.observe(document.documentElement,{childList:true,subtree:true});enhance();
})();

