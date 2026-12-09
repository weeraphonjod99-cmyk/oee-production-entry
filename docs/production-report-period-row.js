(()=>{"use strict";
const ids=["jrtl-press-monthly-output-oee","jrtl-other-machines-monthly-output-oee","jrtl-welding-rw-sw-rv-monthly-output-oee","jrtl-cnc-monthly-output-oee"];
const mk=(label,cls)=>{const c=document.createElement("section");c.className="mr-period-plot "+cls;const h=document.createElement("h4");h.textContent=label;c.append(h);return c};
function render(){for(const id of ids){const panel=document.getElementById(id);if(!panel)continue;const report=panel.querySelector(":scope > .mr-weekly-production-report");if(!report)continue;
 let row=panel.querySelector(":scope > .mr-period-charts-horizontal");
 if(!row){row=document.createElement("div");row.className="mr-period-charts-horizontal";const kpis=panel.querySelector(":scope > .mr-monthly-output-kpis");(kpis||panel.firstElementChild)?.insertAdjacentElement("afterend",row);if(!row.isConnected)panel.append(row)}
 let m=row.querySelector(".mr-period-month"),w=row.querySelector(".mr-period-week"),d=row.querySelector(".mr-period-day");
 if(!m){m=mk("รายเดือน","mr-period-month");row.append(m)}
 if(!w){w=mk("รายสัปดาห์","mr-period-week");row.append(w)}
 if(!d){d=mk("รายวัน","mr-period-day");row.append(d)}
 row.append(m,w,d);
 const monthlyLegend=panel.querySelector(".mr-monthly-legend"),monthlyWrap=panel.querySelector(".mr-monthly-chart-wrap");
 if(monthlyLegend&&monthlyLegend.parentElement!==m)m.append(monthlyLegend);
 if(monthlyWrap&&monthlyWrap.parentElement!==m)m.append(monthlyWrap);
 const weeklySvg=report.querySelector('svg[aria-label*="รายสัปดาห์"]');
 const weeklyWrap=weeklySvg?.parentElement;
 if(weeklySvg&&weeklyWrap){const title=report.querySelector(":scope > h4"),caption=report.querySelector(":scope > p");if(title&&title.parentElement!==w)w.insertBefore(title,w.children[1]||null);if(caption&&caption.parentElement!==w)w.insertBefore(caption,w.children[2]||null);const legend=weeklyWrap.previousElementSibling;if(legend&&legend.tagName==="DIV"&&legend.parentElement===report)w.append(legend);if(weeklyWrap.parentElement!==w)w.append(weeklyWrap)}
 const dailySvg=report.querySelector('svg[aria-label*="รายวัน"]');const daily=dailySvg?.closest("section");
 if(daily&&daily.parentElement!==d)d.append(daily);
}}
let queued=false;const schedule=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;render()})};
function start(){render();new MutationObserver(schedule).observe(document.getElementById("root")||document.body,{childList:true,subtree:true});setInterval(render,1600)}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();