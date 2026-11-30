(()=>{
  const text=(el)=>String(el?.innerText||el?.textContent||'').trim();
  const num=(value)=>{const s=String(value??'').replace(/,/g,'').replace(/[^0-9.\-]/g,'');if(!s)return null;const n=Number(s);return Number.isFinite(n)?n:null;};
  const fmt=(n)=>n==null?'—':new Intl.NumberFormat('th-TH',{maximumFractionDigits:0}).format(n);
  const esc=(s)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function enhance(){
    const report=document.querySelector('.production-report');
    const actions=report?.querySelector('.report-export-actions');
    if(!report||!actions||actions.querySelector('[data-machine-report-pdf]'))return;
    const chooser=document.createElement('label');chooser.className='pr-trend-filter';chooser.style.cssText='min-width:170px;display:inline-grid;gap:3px;vertical-align:middle;margin-right:6px';chooser.innerHTML='<span>เครื่องจักร / Machine</span><select data-machine-report-select aria-label="เลือกเครื่องจักรสำหรับใบรายงาน"><option value="">เลือกเครื่องจักร</option></select>';
    const select=chooser.querySelector('select');
    const dateChooser=document.createElement('label');dateChooser.className='pr-trend-filter';dateChooser.style.cssText='min-width:145px;display:inline-grid;gap:3px;vertical-align:middle;margin-right:6px';dateChooser.innerHTML='<span>วันที่ผลิต / Production Date</span><input type="date" data-machine-report-date aria-label="เลือกวันที่ผลิตสำหรับใบรายงาน">';
    const productionDate=dateChooser.querySelector('input');
    const button=document.createElement('button');button.type='button';button.className='ghost-button';button.dataset.machineReportPdf='1';button.textContent='ใบรายงานเครื่องจักร PDF';button.title='สร้างใบรายงาน A4 แยกตามวันที่ กะ และชิ้นงาน แล้วเลือกบันทึกเป็น PDF';
    actions.prepend(button);actions.prepend(dateChooser);actions.prepend(chooser);
    function refreshMachines(){
      const rows=[...report.querySelectorAll('.pr-machine-label b')];
      const names=[...new Set([...rows.map(text),...[...document.querySelectorAll('.machine-card-name')].map(text)].filter(Boolean))];
      const existing=[...select.options].map(option=>option.value);
      if(existing.length===names.length+1&&existing[0]===''&&existing.slice(1).every((name,index)=>name===names[index]))return;
      const current=select.value;select.replaceChildren(new Option('เลือกจากข้อมูลที่แสดง',''),...names.map(name=>new Option(name,name)));
      if(names.includes(current))select.value=current;
    }
    refreshMachines();
    const singleDay=document.querySelector('input[type="date"][aria-label="เลือกวันที่เดียว"]');
    productionDate.value=singleDay?.value||'';
    const setDate=(input,value)=>{if(!input||input.value===value)return;const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set;setter?.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));};
    const observer=new MutationObserver(refreshMachines);observer.observe(report,{subtree:true,childList:true});
    button.addEventListener('click',async()=>{
      if(!select.value){select.focus();select.reportValidity?.();return;}
      if(!productionDate.value){productionDate.focus();productionDate.reportValidity?.();return;}
      const dateInputs=[...document.querySelectorAll('input[type="date"]')].filter(input=>!input.closest('.production-report')&&!input.closest('[data-production-output-search]'));
      if(dateInputs.length>=3){setDate(dateInputs[0],productionDate.value);setDate(dateInputs[1],productionDate.value);setDate(dateInputs[2],productionDate.value);}
      const dayButton=[...report.querySelectorAll('.pr-tabs button')].find(b=>/By Day|รายวัน/.test(text(b)));
      if(dayButton&&dayButton.getAttribute('aria-pressed')!=='true')dayButton.click();
      else {const mode=report.querySelector('.pr-mode-select select');if(mode&&mode.value!=='day'){mode.value='day';mode.dispatchEvent(new Event('change',{bubbles:true}));}}
      const printable=window.open('about:blank','_blank');
      if(!printable){alert('เบราว์เซอร์บล็อกหน้ารายงาน กรุณาอนุญาตหน้าต่างป๊อปอัปสำหรับเว็บนี้');return;}
      try{
        let table;
        for(let i=0;i<40;i++){await new Promise(resolve=>setTimeout(resolve,200));table=report.querySelector('.pr-scroll table');if(table?.querySelector('tbody tr')&&text(table).includes(productionDate.value))break;}
        const head=[...table.querySelectorAll('thead th')].map(text);
        const index=(word)=>head.findIndex(h=>h.toLocaleLowerCase().includes(word.toLocaleLowerCase()));
        const dateI=index('วันที่'),shiftI=index('กะ'),machineI=index('เครื่อง'),partI=index('ชิ้นงาน'),itemsI=index('รายการ'),goodI=index('งานดี'),ngI=index('งานเสีย'),testI=index('งานทดลอง'),outputI=index('ยอดผลิต'),lossI=index('ปัญหาและเวลาหยุด'),targetI=index('เป้าหมาย / Target'),gapI=index('ส่วนต่าง / Gap'),kpiI=index('ตัวชี้วัด / KPI');
        const raw=[...table.querySelectorAll('tbody tr')].map(tr=>[...tr.children].map(text)).filter(c=>c.length===head.length&&c[dateI]===productionDate.value&&c[machineI]===select.value);
        if(!raw.length){printable.close();alert(`ไม่พบข้อมูลการผลิตของ ${select.value} วันที่ ${productionDate.value} ในระบบ`);return;}
        const rows=raw.map(c=>({date:c[dateI],shift:c[shiftI],machine:c[machineI],part:c[partI],items:num(c[itemsI])||0,good:num(c[goodI])||0,ng:num(c[ngI])||0,test:num(c[testI])||0,output:num(c[outputI])||0,loss:c[lossI],target:num(c[targetI]),gap:num(c[gapI]),kpi:num(c[kpiI])}));
        const total=rows.reduce((a,r)=>{a.items+=r.items;a.good+=r.good;a.ng+=r.ng;a.test+=r.test;a.output+=r.output;if(r.target!=null){a.target+=r.target;a.targetRows++;}return a;},{items:0,good:0,ng:0,test:0,output:0,target:0,targetRows:0});
        const pct=total.targetRows?total.output/total.target*100:null;const gap=total.targetRows?total.output-total.target:null;
        const products=new Map();for(const r of rows){const key=r.part||'ไม่ระบุชิ้นงาน';const p=products.get(key)||{name:key,items:0,good:0,ng:0,test:0,output:0,target:0,targetRows:0};for(const k of ['items','good','ng','test','output'])p[k]+=r[k];if(r.target!=null){p.target+=r.target;p.targetRows++;}products.set(key,p);}
        const first=rows.map(r=>r.date).filter(Boolean).sort()[0]||'—',last=rows.map(r=>r.date).filter(Boolean).sort().at(-1)||'—';
        const detail=rows.map(r=>`<tr><td>${esc(r.date)}</td><td>${esc(r.shift)}</td><td>${esc(r.part||'—')}</td><td class="n">${fmt(r.items)}</td><td class="n">${fmt(r.target)}</td><td class="n">${fmt(r.good)}</td><td class="n">${fmt(r.ng)}</td><td class="n">${fmt(r.test)}</td><td class="n"><b>${fmt(r.output)}</b></td><td class="n">${fmt(r.gap)}</td><td class="n">${r.kpi==null?'—':fmt(r.kpi)+'%'}</td><td>${esc(r.loss||'—')}</td></tr>`).join('');
        const productRows=[...products.values()].sort((a,b)=>b.output-a.output).map(p=>`<tr><td>${esc(p.name)}</td><td class="n">${fmt(p.items)}</td><td class="n">${fmt(p.targetRows?p.target:null)}</td><td class="n">${fmt(p.good)}</td><td class="n">${fmt(p.ng)}</td><td class="n">${fmt(p.test)}</td><td class="n"><b>${fmt(p.output)}</b></td><td class="n">${p.targetRows?fmt(p.output-p.target):'—'}</td><td class="n">${p.targetRows?fmt(p.output/p.target*100)+'%':'—'}</td></tr>`).join('');
        printable.document.open();printable.document.write(`<!doctype html><html lang="th"><meta charset="utf-8"><title>Production report ${esc(select.value)} ${esc(productionDate.value)}</title><style>@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font:12px Arial,"Noto Sans Thai",sans-serif;color:#182b3b;margin:0}header{display:flex;justify-content:space-between;align-items:start;border-bottom:3px solid #b32632;padding:0 0 10px;margin-bottom:12px}h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;margin:14px 0 7px;color:#153e61}p{margin:3px 0;color:#526679}.meta{text-align:right;line-height:1.7}.kpis{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin:12px 0}.kpi{border:1px solid #d9e0e8;border-top:3px solid #2472b1;border-radius:6px;padding:9px}.kpi small{display:block;color:#526679}.kpi b{font-size:18px;display:block;margin-top:3px}.kpi.alert{border-top-color:#c53636}table{width:100%;border-collapse:collapse;font-size:9px}th,td{border:1px solid #d7dde5;padding:5px;vertical-align:top}th{background:#edf3f8;text-align:left}.n{text-align:right;white-space:nowrap}.loss{max-width:190px}.note{font-size:9px;margin-top:10px}.no-break{break-inside:avoid}footer{position:fixed;bottom:-6mm;left:0;right:0;text-align:right;color:#657587;font-size:9px}</style><body><header><div><small>JRTL · PRODUCTION MANAGEMENT</small><h1>ใบรายงานการผลิตประจำเครื่องจักร</h1><p>Machine Production Report · สรุปรายวันตามวันที่ผลิต</p></div><div class="meta"><b>เครื่องจักร: ${esc(select.value)}</b><br>วันที่ผลิต: ${esc(productionDate.value)}<br>ข้อมูลเป้าหมายครบ ${total.targetRows}/${rows.length} กลุ่ม<br>พิมพ์เมื่อ ${new Date().toLocaleString('th-TH')}</div></header><section class="kpis"><div class="kpi"><small>ผลผลิตรวม / Total Output</small><b>${fmt(total.output)} ชิ้น</b></div><div class="kpi"><small>เป้าหมายที่มีข้อมูล / Target</small><b>${total.targetRows?fmt(total.target):'—'} ชิ้น</b></div><div class="kpi"><small>งานดี / Good</small><b>${fmt(total.good)} ชิ้น</b></div><div class="kpi"><small>งานเสีย / NG</small><b>${fmt(total.ng)} ชิ้น</b></div><div class="kpi ${pct!=null&&pct<100?'alert':''}"><small>เทียบเป้าหมาย / Output vs Target</small><b>${pct==null?'—':fmt(pct)+'%'}</b><small>ส่วนต่าง ${fmt(gap)} ชิ้น · ทดลอง ${fmt(total.test)} ชิ้น</small></div></section><section class="no-break"><h2>สรุปตามชิ้นงาน / Production by Part</h2><table><thead><tr><th>ชิ้นงาน / Part · Step</th><th>รายการ</th><th>เป้าหมาย</th><th>งานดี</th><th>งานเสีย</th><th>ทดลอง</th><th>ผลผลิตรวม</th><th>ส่วนต่าง</th><th>% เป้า</th></tr></thead><tbody>${productRows}</tbody></table></section><h2>รายละเอียดตามกะ / Shift Detail</h2><table><thead><tr><th>วันที่ผลิต</th><th>กะ</th><th>ชิ้นงาน / Part · Step</th><th>รายการ</th><th>เป้าหมาย</th><th>งานดี</th><th>งานเสีย</th><th>ทดลอง</th><th>ผลผลิตรวม</th><th>ส่วนต่าง</th><th>% เป้า</th><th>เวลาหยุด/ปัญหาที่บันทึก</th></tr></thead><tbody>${detail}</tbody></table><p class="note">Target คำนวณจากกำลังผลิตมาตรฐานและเวลาทำงานที่ผ่านการตรวจ · Output = Good + NG + Test · “—” หมายถึงไม่มีข้อมูลเป้าหมายที่ตรวจสอบได้ · อ้างอิงข้อมูลการผลิตของวันที่ ${esc(productionDate.value)} ที่โหลดจากระบบ</p><footer>JRTL Production Management System · ${esc(select.value)} · ${esc(productionDate.value)}</footer><script>window.addEventListener('load',()=>setTimeout(()=>window.print(),500));</script></body></html>`);printable.document.close();
      }catch(error){printable.close();console.error('Machine report PDF failed',error);alert('สร้างรายงานไม่สำเร็จ กรุณาลองอีกครั้ง');}
    });
  }
  const observer=new MutationObserver(enhance);observer.observe(document.documentElement,{childList:true,subtree:true});enhance();
})();

