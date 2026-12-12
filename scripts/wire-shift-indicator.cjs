const fs = require('node:fs');
const zlib = require('node:zlib');

const asset = 'docs/assets/main-target-reliability-20261110.js.gz.txt';
const htmlFile = 'docs/index.html';
let code = zlib.gunzipSync(Buffer.from(fs.readFileSync(asset, 'utf8').trim(), 'base64')).toString('utf8');
const replaceOnce = (oldText, newText) => {
  if (!code.includes(oldText)) throw new Error(`Bundle marker missing: ${oldText.slice(0, 70)}`);
  code = code.replace(oldText, newText);
};

replaceOnce('isLiveActive:m,latestLog:g', 'isLiveActive:m,currentShiftRecordCount:jrtlCount,latestLog:g');
replaceOnce('className:`machine-icon-card ${m?I:""}`', 'className:`machine-icon-card ${m?I:""} ${jrtlCount>0?"machine-has-shift-record":""}`');
replaceOnce('className:"machine-card-name",children:p.name})]}),m&&', 'className:"machine-card-name",children:p.name}),jrtlCount>0&&(0,o.jsx)("span",{className:"machine-shift-light",title:`บันทึกแล้วในกะนี้ ${jrtlCount} รายการ`,"aria-label":`บันทึกแล้วในกะนี้ ${jrtlCount} รายการ`})]}),m&&');

const clock = `jrtlParts=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:"Asia/Bangkok",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",hourCycle:"h23"}).formatToParts(an).map(c=>[c.type,c.value])),jrtlHour=Number(jrtlParts.hour),jrtlToday=[jrtlParts.year,jrtlParts.month,jrtlParts.day].join("-"),jrtlDay=jrtlHour<8?new Date(Date.parse(jrtlToday+"T00:00:00Z")-86400000).toISOString().slice(0,10):jrtlToday,jrtlShift=jrtlHour<8||jrtlHour>=20?"night":"day",jrtlKey=jrtlDay+"|"+jrtlShift,jrtlCounts=(0,P.useMemo)(()=>{let c=new Map;for(let l of ct)l.date===jrtlDay&&B8(l.shift)===jrtlShift&&c.set(l.machineId,(c.get(l.machineId)??0)+1);return c},[ct,jrtlKey]),`;
replaceOnce('Ff=(0,P.useMemo)(()=>be.map(c=>', clock+'Ff=(0,P.useMemo)(()=>be.map(c=>');
replaceOnce('isLiveActive:!!l,localDraft:Q', 'isLiveActive:!!l,currentShiftRecordCount:jrtlCounts.get(c.id)??0,localDraft:Q');
replaceOnce('[H.machineId,RM,sp,DM,GM,be,OM]),Vt=', '[H.machineId,RM,sp,DM,GM,be,OM,jrtlCounts]),Vt=');
fs.writeFileSync(asset, zlib.gzipSync(Buffer.from(code), { level: 9 }).toString('base64'));

let html = fs.readFileSync(htmlFile, 'utf8');
html = html.replaceAll('daily-oee-output-20261209-job-row-split', 'machine-shift-light-20261212a');
html = html.replace('</head>', '<style>.machine-has-shift-record{border-color:#22c55e}.machine-shift-light{width:15px;height:15px;flex:0 0 15px;border-radius:50%;background:#16a34a;box-shadow:0 0 0 3px #dcfce7,0 0 12px #22c55e;animation:machine-shift-light-pulse 1.4s ease-in-out infinite}@keyframes machine-shift-light-pulse{50%{opacity:.35;box-shadow:0 0 0 3px #dcfce7,0 0 2px #22c55e}}@media(prefers-reduced-motion:reduce){.machine-shift-light{animation:none}}</style></head>');
fs.writeFileSync(htmlFile, html);
