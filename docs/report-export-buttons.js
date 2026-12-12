(() => {
  const rootSelector = '.production-report';
  const esc = value => String(value ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
  const normalizeMachine=value=>String(value??'').replace(/\s+/g,' ').trim().toLocaleLowerCase();
  const column = index => { let n=index+1, name=''; while(n){const r=(n-1)%26;name=String.fromCharCode(65+r)+name;n=Math.floor((n-1)/26);}return name; };
  const crc32 = bytes => { let crc=-1; for(const byte of bytes){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^-1)>>>0; };
  const join = parts => { const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const part of parts){out.set(part,at);at+=part.length;}return out; };
  function makeZip(files) {
    const encoder=new TextEncoder(), local=[], central=[];let offset=0;
    for(const [name,content] of Object.entries(files)){
      const filename=encoder.encode(name), data=encoder.encode(content), crc=crc32(data);
      const header=new Uint8Array(30+filename.length), view=new DataView(header.buffer);
      view.setUint32(0,0x04034b50,true);view.setUint16(4,20,true);view.setUint16(6,0,true);view.setUint16(8,0,true);view.setUint16(10,0,true);view.setUint16(12,0x21,true);view.setUint32(14,crc,true);view.setUint32(18,data.length,true);view.setUint32(22,data.length,true);view.setUint16(26,filename.length,true);view.setUint16(28,0,true);header.set(filename,30);
      local.push(header,data);
      const directory=new Uint8Array(46+filename.length), cv=new DataView(directory.buffer);
      cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0,true);cv.setUint16(10,0,true);cv.setUint16(12,0,true);cv.setUint16(14,0x21,true);cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,filename.length,true);cv.setUint16(30,0,true);cv.setUint16(32,0,true);cv.setUint16(34,0,true);cv.setUint16(36,0,true);cv.setUint32(38,0,true);cv.setUint32(42,offset,true);directory.set(filename,46);central.push(directory);offset+=header.length+data.length;
    }
    const centralBytes=join(central), end=new Uint8Array(22), view=new DataView(end.buffer);
    view.setUint32(0,0x06054b50,true);view.setUint16(4,0,true);view.setUint16(6,0,true);view.setUint16(8,central.length,true);view.setUint16(10,central.length,true);view.setUint32(12,centralBytes.length,true);view.setUint32(16,offset,true);view.setUint16(20,0,true);
    return join([...local,centralBytes,end]);
  }
  function buildSummary(rows) {
    const heading=rows[0]||[];
    const find=term=>heading.findIndex(value=>String(value).toLowerCase().includes(term.toLowerCase()));
    const outputAt=find('Output'), targetAt=find('Target'), statusAt=find('Status and Completeness');
    const body=rows.slice(1);
    const numeric=value=>{const text=String(value??'').trim();if(!text||text==='—'||text==='-'||text==='–')return null;const parsed=Number(text.replace(/[^\d.-]/g,''));return Number.isFinite(parsed)?parsed:null;};
    let outputTotal=0,targetTotal=0,matchedOutput=0,met=0,below=0,missing=0,matched=0;
    for(const row of body){
      const output=outputAt>=0?numeric(row[outputAt]):null;
      const target=targetAt>=0?numeric(row[targetAt]):null;
      const state=String(statusAt>=0?row[statusAt]:'');
      if(output!==null)outputTotal+=output;
      if(target!==null){targetTotal+=target;matched++;if(output!==null)matchedOutput+=output;}
      if(/ต่ำกว่าเป้า/.test(state))below++;
      else if(/ถึงเป้า|เกินเป้า/.test(state))met++;
      else if(target===null)missing++;
    }
    const gap=matched?matchedOutput-targetTotal:null;
    const kpi=targetTotal>0?matchedOutput/targetTotal*100:null;
    return [
      ['สรุปผลรายงาน / Production Summary'],
      ['รายการสรุป / Summary','ค่า / Value'],
      ['จำนวนกลุ่มข้อมูล / Groups',body.length],
      ['ยอดผลิตรวมตามไฟล์ / Actual Output',outputTotal],
      ['เป้าหมายรวมจาก Capacity / Total Target',matched?targetTotal:'—'],
      ['ยอดผลิตเฉพาะกลุ่มที่มีเป้า / Actual With Target',matched?matchedOutput:'—'],
      ['ส่วนต่างของกลุ่มที่มีเป้า / Gap',gap===null?'—':gap],
      ['KPI ของกลุ่มที่มีเป้า / KPI %',kpi===null?'—':kpi.toFixed(1)+'%'],
      ['ถึงเป้า / Met Target',met],
      ['ต่ำกว่าเป้า / Below Target',below],
      ['ไม่มีเป้าหมายหรือข้อมูลไม่ครบ / Missing Target',missing]
    ];
  }
  function xlsx(rows, chartRows, summaryRows) {
    const values=chartRows||[];
    const last=values.length;
    const makeSheet = (data, withChart=false) => {
      const statusColumn=data[0]?.findIndex(value=>String(value).toLowerCase().includes('status'))??-1;
      const sheetRows=data.map((row,ri)=>`<row r="${ri+1}" ht="${ri===0?34:24}" customHeight="1">${row.map((value,ci)=>{
        const style=ri===0?1:ci===statusColumn?(/ต่ำกว่าเป้า/.test(String(value))?4:/ถึงเป้า|เกินเป้า/.test(String(value))?3:/ไม่มีเป้า|ไม่ครบ|ขาดเป้า|ไม่พบเป้า|จับคู่ไม่ได้/.test(String(value))?2:0):0;
        const cell=typeof value==='number'&&Number.isFinite(value)?`<c r="${column(ci)}${ri+1}" s="${style}" t="n"><v>${value}</v></c>`:`<c r="${column(ci)}${ri+1}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
        return cell;
      }).join('')}</row>`).join('');
      const lastColumn=column(Math.max(0,(data[0]?.length||1)-1)), lastRow=data.length;
      const columns=(data[0]||[]).map((_,index)=>{const width=index===0?32:index===1?15:20;return `<col min="${index+1}" max="${index+1}" width="${width}" customWidth="1"/>`;}).join('');
      return `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${columns}</cols><sheetData>${sheetRows}</sheetData><autoFilter ref="A1:${lastColumn}${lastRow}"/>${withChart&&last>1?'<drawing r:id="rId1"/>':''}</worksheet>`;
    };
    const chartEnd=Math.max(2,last);
    const chartXml=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:chart><c:plotArea><c:layout/><c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/><c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:strRef><c:f>'Production Chart'!$C$1</c:f></c:strRef></c:tx><c:cat><c:strRef><c:f>'Production Chart'!$A$2:$A$${chartEnd}</c:f></c:strRef></c:cat><c:val><c:numRef><c:f>'Production Chart'!$C$2:$C$${chartEnd}</c:f></c:numRef></c:val></c:ser><c:ser><c:idx val="1"/><c:order val="1"/><c:tx><c:strRef><c:f>'Production Chart'!$D$1</c:f></c:strRef></c:tx><c:cat><c:strRef><c:f>'Production Chart'!$A$2:$A$${chartEnd}</c:f></c:strRef></c:cat><c:val><c:numRef><c:f>'Production Chart'!$D$2:$D$${chartEnd}</c:f></c:numRef></c:val></c:ser><c:overlap val="0"/><c:axId val="10"/><c:axId val="20"/></c:barChart><c:catAx><c:axId val="10"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:tickLblPos val="nextTo"/><c:crossAx val="20"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/></c:catAx><c:valAx><c:axId val="20"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="l"/><c:majorGridlines/><c:numFmt formatCode="#,##0" sourceLinked="1"/><c:tickLblPos val="nextTo"/><c:crossAx val="10"/><c:crosses val="autoZero"/><c:crossesAt val="0"/></c:valAx></c:plotArea><c:legend><c:legendPos val="b"/><c:layout/></c:legend><c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart></c:chartSpace>`;
    const drawing=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><xdr:twoCellAnchor><xdr:from><xdr:col>8</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>1</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>21</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>23</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="2" name="Actual vs Target Chart"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart r:id="rId1"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>`;
    const files={
      '[Content_Types].xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/><Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>',
      '_rels/.rels':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      'xl/workbook.xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Production Report" sheetId="1" r:id="rId1"/><sheet name="Production Chart" sheetId="2" r:id="rId2"/><sheet name="Summary" sheetId="3" r:id="rId3"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
      'xl/styles.xml':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF174A73"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFE2E2"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE2F0D9"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF2CC"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFD9E2F3"/></left><right style="thin"><color rgb="FFD9E2F3"/></right><top/><bottom style="thin"><color rgb="FFD9E2F3"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="3" borderId="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="4" borderId="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="5" borderId="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
      'xl/worksheets/sheet1.xml':makeSheet(rows),
      'xl/worksheets/sheet2.xml':makeSheet(values,true),
      'xl/worksheets/sheet3.xml':makeSheet(summaryRows||[]),
      'xl/worksheets/_rels/sheet2.xml.rels':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>',
      'xl/drawings/drawing1.xml':drawing,
      'xl/drawings/_rels/drawing1.xml.rels':'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart1.xml"/></Relationships>',
      'xl/charts/chart1.xml':chartXml
    };
    return makeZip(files);
  }
  function readChart(report, tableRows) {
    const heading=['Machine / เครื่อง','งาน / Items','Actual / ผลิตได้','Target / เป้าหมาย','KPI %','สถานะ / Target Status','กราฟแท่ง Actual'];
    let rows=[...report.querySelectorAll('.pr-machine-bar-row')].map(row=>{
      const label=text(row.querySelector('.pr-machine-label b'));
      const count=Number((text(row.querySelector('.pr-machine-label span')).match(/[\d,]+/)||['0'])[0].replaceAll(',',''));
      const values=text(row.querySelector('.pr-machine-values')).split('/');
      const actual=Number((values[0]||'').replace(/[^\d.-]/g,''));
      const target=Number((values[1]||'').replace(/[^\d.-]/g,''));
      const kpi=target>0?actual/target*100:null;
      return [label,count,actual,Number.isFinite(target)&&target>0?target:'—',kpi===null?'—':kpi.toFixed(1)+'%',kpi===null?'ไม่มีเป้าหมาย':kpi<100?'ต่ำกว่าเป้า':'ถึงเป้า','█'.repeat(Math.max(1,Math.round(actual/(Math.max(actual,target)||1)*24)))];
    });
    if(!rows.length&&tableRows?.length>1){
      const headers=tableRows[0].map(value=>String(value||''));
      const indexOf=term=>headers.findIndex(value=>value.toLowerCase().includes(term.toLowerCase()));
      const machine=indexOf('Machine'), part=indexOf('Part / Step'), date=indexOf('Date'), shift=indexOf('Shift'), items=indexOf('Items'), actual=indexOf('Output'), target=indexOf('Target'), status=indexOf('Status and Completeness');
      if(machine>=0&&actual>=0){
        rows=tableRows.slice(1).map(row=>{
          const numberAt=index=>Number(String(row[index]??'').replace(/[^\d.-]/g,''));
          const output=numberAt(actual), goal=target>=0?numberAt(target):NaN;
          const label=[date>=0?row[date]:'',shift>=0?row[shift]:'',row[machine],part>=0?row[part]:''].filter(Boolean).join(' · ');
          const kpi=goal>0?output/goal*100:null;
          return [label,items>=0?row[items]:'',output,Number.isFinite(goal)&&goal>0?goal:'—',kpi===null?'—':kpi.toFixed(1)+'%',status>=0?row[status]:kpi===null?'ไม่มีเป้าหมาย':kpi<100?'ต่ำกว่าเป้า':'ถึงเป้า','█'.repeat(Math.max(1,Math.round(output/(Math.max(output,goal)||1)*24)))];
        });
      }
    }
    return [heading,...rows];
  }
  window.JRTLReportExcel = { create: xlsx };
  const text=node=>(node?.innerText||node?.textContent||'').replace(/\s+/g,' ').trim();
  const readPage=report=>{const table=report.querySelector('.pr-scroll table');if(!table)return[];return [...table.querySelectorAll('tr')].map(row=>[...row.children].map(text));};
  const wait=()=>new Promise(resolve=>setTimeout(resolve,80));
  async function allRows(report){
    const heading=readPage(report);if(!heading.length)return[];
    const pager=()=>{const match=text(report.querySelector('.pr-pagination span')).match(/หน้า\s*(\d+)\s*\/\s*(\d+)/);return {current:Number(match?.[1]||1),total:Number(match?.[2]||1)};};
    const start=pager().current;
    while(pager().current>1){const previous=[...report.querySelectorAll('.pr-pagination button')].find(button=>text(button).includes('ก่อนหน้า'));if(!previous||previous.disabled)break;previous.click();await wait();}
    const totalPages=pager().total;
    const rows=[...heading];
    for(let page=1;page<totalPages;page++){
      const next=[...report.querySelectorAll('.pr-pagination button')].find(button=>text(button).includes('ถัดไป'));
      if(!next||next.disabled)break;
      next.click();await wait();rows.push(...readPage(report).slice(1));
    }
    while(pager().current>start){const previous=[...report.querySelectorAll('.pr-pagination button')].find(button=>text(button).includes('ก่อนหน้า'));if(!previous||previous.disabled)break;previous.click();await wait();}
    return rows;
  }
  function downloadBlob(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);}
  function printReport(){const report=document.querySelector(rootSelector);if(!report)return;document.body.classList.add('report-export-print');const cleanup=()=>document.body.classList.remove('report-export-print');window.addEventListener('afterprint',cleanup,{once:true});window.print();setTimeout(cleanup,60000);}
  function buildH9Report(rows,report,machineFilter='*'){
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
    const dateLabel=dateInputs.length>1&&dateInputs[0]!==dateInputs[1]?dateInputs[0]+' to '+dateInputs[1]:(dateInputs[0]||'Selected report dates');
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
    const css='@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font-family:Arial,"Noto Sans",sans-serif;color:#17233d;font-size:10px;margin:0;background:#fff}.toolbar{padding:10px;text-align:right;background:#eef4ff;border-bottom:1px solid #ccd8f0}.toolbar button{border:0;border-radius:6px;background:#236eb0;color:white;font-weight:bold;padding:9px 14px;cursor:pointer}.page{max-width:210mm;margin:0 auto;padding:10mm}.top{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #2b83c5;padding-bottom:10px}.brand{color:#123d67;font-size:24px;font-weight:800}.sub{color:#60718a;font-size:11px;margin-top:3px}.issued{text-align:right;color:#64748b}.filters{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:10px 0}.filters div{padding:7px;background:#f5f8fc;border:1px solid #dce4ef;border-radius:4px}.judgment{padding:8px;background:#eff7ff;border:1px solid #b9d8f0;border-radius:4px;margin:8px 0 12px}.judgment .met{color:#087c55}.judgment .close{color:#bb6a00}.judgment .below{color:#d12745}.h2{color:#123d67;font-size:15px;font-weight:800;border-bottom:2px solid #318bd0;padding-bottom:4px;margin:14px 0 8px}.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin:8px 0}.kpis.three{grid-template-columns:repeat(3,1fr)}.kpis>div{border:1px solid #d8e0ed;padding:8px;text-align:center;min-height:67px}.kpis small,.kpis span{display:block;color:#66758a;font-size:8px}.kpis b{display:block;font-size:19px;color:#1769aa;margin:4px 0}.kpis .met b{color:#07845b}.kpis .close b{color:#c36b00}.kpis .below b{color:#d12745}.kpis .unknown b{color:#64748b}.barrow{display:grid;grid-template-columns:105px 1fr 75px;align-items:center;gap:6px;margin:5px 0}.barrow b{overflow-wrap:anywhere}.track{height:9px;background:#e6edf7;border-radius:6px;overflow:hidden}.track i{display:block;height:100%;background:#318bd0;border-radius:6px}.barrow strong{text-align:right}.table-wrap{margin:5px 0 10px}table{border-collapse:collapse;width:100%;font-size:8px;table-layout:auto}th,td{border:1px solid #d8e0ed;padding:5px 4px;text-align:left;vertical-align:top;overflow-wrap:anywhere}th{background:#eaf4fb;color:#123d67;font-weight:700}tbody tr:nth-child(even){background:#f8fafc}.num{text-align:right;white-space:nowrap}.note{font-size:8px;color:#64748b;line-height:1.45;margin:6px 0}.section{break-inside:auto}.barrow,tr,.kpis>div{break-inside:avoid;page-break-inside:avoid}footer{margin-top:12px;border-top:1px solid #d8e0ed;padding-top:5px;color:#64748b;font-size:8px}@media print{.toolbar{display:none}.page{padding:0;max-width:none}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}';
    return '<!doctype html><html><head><meta charset="utf-8"><title>Product Report - '+esc(dateLabel)+'</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css+'</style></head><body><div class="toolbar"><button onclick="window.print()">พิมพ์ / บันทึกเป็น PDF</button></div><main class="page"><header class="top"><div><div class="brand">Product Report</div><div class="sub">รายงานการผลิต / Production performance report · JRTL-PMS</div></div><div class="issued">Report issued<br><b>'+esc(issued)+'</b></div></header><div class="filters"><div><b>วันที่ผลิต / Production dates</b><br>'+esc(dateLabel)+'</div><div><b>Filters</b><br>'+esc(filterLabel)+'</div><div><b>Source</b><br>JRTL-PMS · Production Report records</div></div><div class="judgment"><b>Judging criteria:</b> Production vs target — <span class="met">Target reached (85% or more)</span> · <span class="close">Close to target (80-85%)</span> · <span class="below">Below target (less than 80%)</span><br><small>Efficiency compares actual output with available targets. It is not OEE.</small></div><div class="h2">1. Summary of main indicators (KPI Summary)</div>'+summary+timeSummary+'<p class="note">Recorded run and downtime hours are shown from available minute values. Regular and overtime split is not recorded by this data source.</p>'+'<section class="section"><div class="h2">2. Production by machine and model</div>'+machineBars+'<table><thead><tr><th>Machine</th><th class="num">Actual (pcs)</th><th class="num">Target (pcs)</th><th class="num">Efficiency</th><th class="num">Run time</th><th class="num">Downtime</th></tr></thead><tbody>'+machineTable+'</tbody></table><p class="note">Production is grouped by machine using available records and capacity targets. Missing targets are shown as — and are excluded from the target percentage.</p></section><section class="section"><div class="h2">3. Recorded downtime by cause</div><table><thead><tr><th>Downtime cause</th><th class="num">Minutes</th><th class="num">Hours</th></tr></thead><tbody>'+lossTable+'</tbody></table><p class="note">Only causes recorded in the production report are listed. Unclassified stop time remains in the downtime KPI when available.</p></section><section class="section"><div class="h2">4. Production record details</div><table><thead><tr><th>Date</th><th>Shift</th><th>Machine</th><th>Product / Part / Step</th><th class="num">Items</th><th class="num">Actual</th><th class="num">Target</th><th class="num">Run time</th><th class="num">Downtime</th><th>Status</th><th>Recorded by</th></tr></thead><tbody>'+detailTable+'</tbody></table></section><footer>Generated from current Production Report filters · Issued '+esc(issued)+' · Hourly scan history and barcode-event details are not present in the source system, so this report uses recorded production rows.</footer></main></body></html>';
  }
  function showMachineChooser(rows,report,popup){
    const headers=rows[0]||[];
    const machineAt=headers.findIndex(value=>/machine|เครื่อง/i.test(String(value||'')));
    if(machineAt<0)throw Error('ไม่พบคอลัมน์เครื่องจักรในรายงาน');
    const machines=[...new Set(rows.slice(1).map(row=>String(row[machineAt]||'').replace(/\s+/g,' ').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'th'));
    if(!machines.length)throw Error('ไม่พบรายชื่อเครื่องจักรในช่วงรายงานนี้');
    const options='<option value="*">ทุกเครื่อง / All machines</option>'+machines.map(name=>'<option value="'+esc(name)+'">'+esc(name)+'</option>').join('');
    const dateInputs=[...report.querySelectorAll('input[type="date"]')].map(input=>input.value).filter(Boolean);
    const dateLabel=dateInputs.length>1&&dateInputs[0]!==dateInputs[1]?dateInputs[0]+' ถึง '+dateInputs[1]:(dateInputs[0]||'ใช้ตัวกรองวันที่ในหน้ารายงาน');
    const css='*{box-sizing:border-box}body{margin:0;background:#edf5fb;color:#123d67;font:15px Arial,"Noto Sans",sans-serif}.wrap{max-width:720px;margin:8vh auto;padding:28px}.card{background:#fff;border:1px solid #b9d8f0;border-radius:18px;box-shadow:0 16px 40px #174b701a;padding:30px}.brand{font-size:13px;font-weight:700;color:#236eb0}.tag{display:inline-block;margin-top:20px;padding:5px 10px;background:#eff7ff;border:1px solid #c8e0f3;border-radius:999px;color:#236eb0;font-size:12px}h1{font-size:30px;margin:10px 0 6px;color:#123d67}p{line-height:1.55;color:#526e86}.field{margin:24px 0 14px}label{display:block;font-weight:700;margin-bottom:8px}select{width:100%;min-height:48px;padding:10px 12px;border:1px solid #9dc5e3;border-radius:10px;background:#fff;color:#123d67;font:inherit}button{border:0;border-radius:9px;background:#236eb0;color:#fff;font:700 15px Arial,sans-serif;padding:13px 18px;cursor:pointer}.meta{font-size:13px;color:#607f98;margin:10px 0 20px}.foot{border-top:1px solid #e2edf5;margin-top:24px;padding-top:14px;font-size:12px;color:#6b8295}@media(max-width:600px){.wrap{margin:0 auto;padding:12px}.card{padding:20px}h1{font-size:24px}}';
    popup.document.open();
    popup.document.write('<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Product Report</title><style>'+css+'</style></head><body><main class="wrap"><section class="card"><div class="brand">JRTL Production Management System</div><span class="tag">PRODUCT REPORT</span><h1>รายงานการผลิต / Product Report</h1><p>เลือกเครื่องจักรที่ต้องการสรุป จากข้อมูลและตัวกรองในหน้า Production Report</p><div class="meta">วันที่: '+esc(dateLabel)+' · '+(rows.length-1)+' รายการ · '+machines.length+' เครื่อง</div><div class="field"><label for="product-report-machine">เครื่องจักร / Machine</label><select id="product-report-machine">'+options+'</select></div><button id="product-report-generate" type="button">สร้างรายงาน / Generate Report</button><div class="foot">ระบบ JRTL-PMS · รายงานสร้างจากข้อมูลการผลิตที่บันทึกในระบบ</div></section></main></body></html>');
    popup.document.close();
    popup.document.getElementById('product-report-generate').addEventListener('click',()=>{
      const choice=popup.document.getElementById('product-report-machine').value;
      const selectedRows=choice==='*'?rows:[rows[0],...rows.slice(1).filter(row=>normalizeMachine(row[machineAt])===normalizeMachine(choice))];
      const output=buildH9Report(selectedRows,report,choice);
      popup.document.open();popup.document.write(output);popup.document.close();
      setTimeout(()=>{try{popup.focus();popup.print();}catch{}},900);
    });
  }

  function mount(){const report=document.querySelector(rootSelector),heading=report?.querySelector('.pr-table-heading');if(!heading||heading.querySelector('.report-export-actions'))return;
    const actions=document.createElement('div');actions.className='report-export-actions';
    const button=(label,handler)=>{const b=document.createElement('button');b.type='button';b.className='ghost-button';b.textContent=label;b.addEventListener('click',handler);actions.append(b);return b;};
    button('ดาวน์โหลด CSV',()=>report.querySelector('.pr-header button')?.click());
    button('ดาวน์โหลด PDF',printReport);
    button('Product Report / PDF',async event=>{const b=event.currentTarget;if(b.disabled)return;const popup=window.open('about:blank','_blank');if(!popup){alert('เบราว์เซอร์บล็อกหน้าต่างรายงาน กรุณาอนุญาต Pop-ups แล้วลองอีกครั้ง');return;}b.disabled=true;b.textContent='กำลังเตรียม Product Report…';try{const rows=await allRows(report);if(!rows.length)throw Error('ไม่พบข้อมูลการผลิตในรายงาน');showMachineChooser(rows,report,popup);}catch(error){popup.close();alert(error instanceof Error?error.message:'สร้าง Product Report ไม่สำเร็จ');}finally{b.disabled=false;b.textContent='Product Report / PDF';}});
    button('ดาวน์โหลด Excel',async event=>{const excel=event.currentTarget;if(excel.disabled)return;excel.disabled=true;excel.textContent='กำลังเตรียม Excel…';try{const rows=await allRows(report);if(rows.length<2)throw Error('ไม่มีข้อมูลในตาราง');const chartRows=readChart(report,rows);downloadBlob(new Blob([xlsx(rows,chartRows,buildSummary(rows))],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}),'production-report.xlsx');}catch(error){alert(error instanceof Error?error.message:'สร้าง Excel ไม่สำเร็จ');}finally{excel.disabled=false;excel.textContent='ดาวน์โหลด Excel';}});
    heading.append(actions);
  }
  const style=document.createElement('style');style.textContent='.report-export-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.report-export-actions button{white-space:nowrap;padding:8px 12px;border:1px solid #b8d1e6;border-radius:7px;background:#f1f7fc;color:#164f7e;cursor:pointer;font:inherit}.report-export-actions button:disabled{opacity:.55;cursor:wait}@media print{body.report-export-print *{visibility:hidden!important}body.report-export-print .production-report,body.report-export-print .production-report *{visibility:visible!important}body.report-export-print .production-report{position:absolute!important;left:0!important;top:0!important;width:100%!important;max-width:none!important;padding:8px!important;overflow:visible!important;background:white!important}body.report-export-print .production-report button,body.report-export-print .production-report select,body.report-export-print .production-report input,body.report-export-print .production-report .report-export-actions,body.report-export-print .pr-tabs,body.report-export-print .pr-scroll{max-height:none!important}body.report-export-print .production-report button,body.report-export-print .production-report select,body.report-export-print .production-report input,body.report-export-print .production-report .report-export-actions{display:none!important}body.report-export-print .pr-scroll{overflow:visible!important}body.report-export-print .pr-machine-chart,body.report-export-print .pr-machine-bar-row{break-inside:avoid;page-break-inside:avoid}body.report-export-print .pr-machine-chart{print-color-adjust:exact;-webkit-print-color-adjust:exact}body.report-export-print .pr-scroll table{min-width:0!important;width:100%!important;font-size:7px!important}body.report-export-print .pr-scroll td,body.report-export-print .pr-scroll th{padding:3px!important;white-space:normal!important}}';document.head.append(style);
  new MutationObserver(mount).observe(document.documentElement,{childList:true,subtree:true});mount();
})();

