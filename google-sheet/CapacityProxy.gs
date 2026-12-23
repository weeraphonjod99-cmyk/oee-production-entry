const PUBLIC_CAPACITY_SHEET_ID_="1PvNRR9uekifW7O-cmxh78bOWpYMuYhk3VtK76FGy6BE";
const PUBLIC_CAPACITY_GID_="373536304";
const PUBLIC_CAPACITY_CACHE_KEY_="public_capacity_projection_v1";
function getPublicProductionCapacityData(params){
 // Reading every capacity tab takes about 35 seconds. The last answer is kept for 6 hours; when it is older than 3
 // minutes it is still sent at once to callers with swr=1, marked stale, and one rebuild=1 request reads it again.
 const key=PUBLIC_CAPACITY_CACHE_KEY_+"_gz",p=params||{},cache=CacheService.getScriptCache(),busy=key+"_building";
 if(String(p.force||"")!=="1"){
  const cached=cacheGetLarge_(key);
  if(cached){
   const stale=!(Date.now()-Date.parse(cached.fetchedAt)<180000);
   if(!stale)return cached;
   if(String(p.swr||"")==="1"&&(String(p.rebuild||"")!=="1"||cache.get(busy)))return Object.assign({},cached,{stale:true});
  }
 }
 cache.put(busy,"1",120);
 const book=SpreadsheetApp.openById(PUBLIC_CAPACITY_SHEET_ID_),machines=[],warnings=[];
 book.getSheets().forEach(function(sheet){
  if(sheet.isSheetHidden()||normalizePublicCapacityKey_(sheet.getName())==="CAPACITYKPIFEED")return;
  try{const m=readPublicCapacityMachine_(sheet);if(m){machines.push(m);(m.warnings||[]).forEach(function(w){warnings.push(sheet.getName()+": "+w);});}}
  catch(e){warnings.push(sheet.getName()+": "+String(e&&e.message||e));}
 });
 if(!machines.length)throw new Error("ไม่พบแท็บกำลังผลิตที่มีเป้าหมาย / No usable production-capacity sheets");
 const order=["80T","110T","150T","200T","260T","300T","500T","CNC","BENDING","RW","SW","RIVETING","TAPPING","ASSEMBLY"],groups={};machines.forEach(function(m){groups[m.group]=true;});
 const result={spreadsheetId:PUBLIC_CAPACITY_SHEET_ID_,spreadsheetUrl:"https://docs.google.com/spreadsheets/d/"+PUBLIC_CAPACITY_SHEET_ID_+"/edit?gid="+PUBLIC_CAPACITY_GID_,sourceName:book.getName(),gid:PUBLIC_CAPACITY_GID_,fetchedAt:new Date().toISOString(),groups:Object.keys(groups).sort(function(a,b){return order.indexOf(a)-order.indexOf(b);}),machines:machines,totalRows:machines.reduce(function(n,m){return n+m.rowCount;},0),warnings:warnings};
 cachePutLarge_(key,result,21600);cache.remove(busy);return result;
}
function normalizePublicCapacityKey_(v){return String(v==null?"":v).toLowerCase().replace(/[^a-z0-9]/g,"");}
function readPublicCapacityMachine_(sheet){
 const nr=Math.min(sheet.getLastRow(),1500),nc=Math.min(sheet.getLastColumn(),100);if(nr<3||nc<3)return null;
 const range=sheet.getRange(1,1,nr,nc),values=range.getValues(),display=range.getDisplayValues();let hi=-1;
 for(let i=0;i<Math.min(30,values.length);i++){const h=values[i].map(normalizePublicCapacityKey_);if(h.indexOf("partno")>=0&&h.indexOf("partname")>=0){hi=i;break;}}if(hi<0)return null;
 const h=values[hi],sub=values[hi+1]||[],part=h.findIndex(function(v){return normalizePublicCapacityKey_(v)==="partno";}),name=h.findIndex(function(v){return normalizePublicCapacityKey_(v)==="partname";});let step=h.findIndex(function(v){return normalizePublicCapacityKey_(v)==="step";});
 if(step<0&&!normalizePublicCapacityKey_(h[part+1])){const rr=display.slice(hi+2).filter(function(r){return String(r[part]||"").trim();}),fc=rr.filter(function(r){return /^\d+\s*\/\s*\d+$/.test(String(r[part+1]||"").trim());}).length;if(fc>=Math.min(2,rr.length))step=part+1;}
 const ratio=function(v){const s=String(v==null?"":v).trim().replace(/,/g,"");if(!s)return NaN;const n=Number(s.replace("%",""));return Number.isFinite(n)?(s.indexOf("%")>=0||n>1?n/100:n):NaN;};
 const speed=function(target){for(let i=0;i<h.length;i++)if(Math.abs(ratio(h[i])-target)<1e-8)for(let j=i;j<=Math.min(i+1,sub.length-1);j++)if(normalizePublicCapacityKey_(sub[j])==="speedpcsmin")return j;return -1;};
 const r85=speed(.85),r100=speed(1);if(r85<0||r100<0)return null;
 const targetCol=function(hours,pct){const label="output"+hours+"hrpcs";for(let i=0;i<h.length;i++)if(normalizePublicCapacityKey_(h[i])===label)for(let j=i;j<=Math.min(i+2,sub.length-1);j++)if(Math.abs(ratio(sub[j])-pct)<1e-8)return j;return -1;};
 const ti={target8h:targetCol("8",.85),target8h100:targetCol("8",1),target10_5h:targetCol("105",.85),target10_5h100:targetCol("105",1),target12_5h:targetCol("125",.85),target12_5h100:targetCol("125",1)},type=sub.findIndex(function(v){return normalizePublicCapacityKey_(v)==="mcton";}),mc=sub.findIndex(function(v){return normalizePublicCapacityKey_(v)==="mcno";});
 const num=function(v){if(v==null||v==="")return undefined;const n=typeof v==="number"?v:Number(String(v).replace(/,/g,"").trim());return Number.isFinite(n)&&n>=0?n:undefined;},target=function(row,k,min,rate){const direct=ti[k]>=0?num(row[ti[k]]):undefined,per=num(row[rate]);return direct!==undefined?direct:per===undefined?undefined:per*min;};
 const raw=[];for(let i=hi+2;i<values.length;i++){const row=values[i],shown=display[i],pn=String(shown[part]||"").trim(),nm=String(shown[name]||"").trim();if(!pn||/^#(REF|N\/A|VALUE|ERROR)/i.test(pn))continue;const a=num(row[r85]),b=num(row[r100]);raw.push({rowNumber:i+1,sheetName:sheet.getName(),machineName:sheet.getName(),group:getProductionCapacityGroup(sheet.getName()),productName:nm,partNo:pn,step:step<0?"":String(shown[step]||"").trim(),cycleMinutes:b?1/b:undefined,kpi85PerMinute:a,kpi100PerMinute:b,target8h:target(row,"target8h",480,r85),target8h100:target(row,"target8h100",480,r100),target10_5h:target(row,"target10_5h",630,r85),target10_5h100:target(row,"target10_5h100",630,r100),target12_5h:target(row,"target12_5h",750,r85),target12_5h100:target(row,"target12_5h100",750,r100),machineType:type<0?"":String(sub[type]||""),machineNo:mc<0?"":String(sub[mc]||"")});}
 const uniq={},conf={},fields=["kpi85PerMinute","kpi100PerMinute","target8h","target8h100","target10_5h","target10_5h100","target12_5h","target12_5h100"];let dup=0;
 raw.forEach(function(r){const s=String(r.step||"").replace(/\s+/g,""),m=s.match(/^(\d+)(?:\/\d+)?$/),k=JSON.stringify([normalizePublicCapacityKey_(r.partNo),m?String(Number(m[1])):normalizePublicCapacityKey_(s)]);if(!uniq[k]){uniq[k]=r;return;}dup++;if(fields.some(function(f){return Number(uniq[k][f]==null?-1:uniq[k][f])!==Number(r[f]==null?-1:r[f]);}))conf[k]=true;});
 Object.keys(conf).forEach(function(k){delete uniq[k];});const records=Object.keys(uniq).map(function(k){return uniq[k];});if(!records.length)return null;
 const sum=function(f){return records.reduce(function(n,r){return n+(Number(r[f])||0);},0);},kp=records.map(function(r){return r.kpi85PerMinute;}).filter(function(n){return n!==undefined;}),tg=records.map(function(r){return r.target8h;}).filter(function(n){return n!==undefined;}),parts={};records.forEach(function(r){parts[normalizePublicCapacityKey_(r.partNo)]=true;});
 const ws=[];if(dup)ws.push("ตัดแถว Part No. + Step ซ้ำ "+dup+" แถว / excluded duplicate rows: "+dup);if(Object.keys(conf).length)ws.push("ไม่ใช้เป้าหมายที่ขัดกัน "+Object.keys(conf).length+" ชุด / excluded conflicting target sets: "+Object.keys(conf).length);
 return{sheetName:sheet.getName(),machineName:sheet.getName(),group:getProductionCapacityGroup(sheet.getName()),rowCount:records.length,partCount:Object.keys(parts).length,avgKpi85PerMinute:kp.length?kp.reduce(function(a,b){return a+b;},0)/kp.length:0,avgTarget8h:tg.length?tg.reduce(function(a,b){return a+b;},0)/tg.length:0,maxTarget8h:Math.max.apply(null,[0].concat(tg)),totalTarget8h:sum("target8h"),records:records,warnings:ws};
}