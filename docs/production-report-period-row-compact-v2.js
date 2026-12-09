(()=>{"use strict";
const ids=["jrtl-press-monthly-output-oee","jrtl-other-machines-monthly-output-oee","jrtl-welding-rw-sw-rv-monthly-output-oee","jrtl-cnc-monthly-output-oee"];
const pressId=ids[0];
const card=(label,cls)=>{const c=document.createElement("section");c.className="mr-period-plot "+cls;const h=document.createElement("h4");h.textContent=label;c.append(h);return c};
function render(){
 const monthly=document.querySelector(".monthly-report .mr-monthly-output-oee");if(!monthly)return;
 const press=document.getElementById(pressId);
 // Remove the earlier misplaced placeholder rows from the machine group panels.
 for(const id of ids){const p=document.getElementById(id);p?.querySelectorAll(":scope > .mr-period-charts-horizontal").forEach(r=>{if(r!==monthly.closest(".mr-period-charts-horizontal"))r.remove()})}
 // Restore monthly chart section to the report flow, then put only the chart items in a compact row.
 let host=monthly.closest(".mr-blue-chart-row");
 if(host&&monthly.parentElement!==host.parentElement)host.parentElement.insertBefore(monthly,host);
 const misplaced=press?.querySelector(":scope > .mr-period-charts-horizontal");
 if(misplaced&&!monthly.contains(misplaced)){const oldReport=misplaced.querySelector(".mr-weekly-production-report");const oldDaily=misplaced.querySelector(".mr-period-daily-content");if(oldReport){press.insertBefore(oldReport,misplaced);if(oldDaily)oldReport.append(oldDaily)}misplaced.remove()}
 let row=monthly.querySelector(":scope > .mr-period-charts-horizontal");
 if(!row){row=document.createElement("div");row.className="mr-period-charts-horizontal";const kpis=monthly.querySelector(":scope > .mr-monthly-output-kpis");(kpis||monthly.firstElementChild)?.insertAdjacentElement("afterend",row);if(!row.isConnected)monthly.append(row)}
 let monthCard=row.querySelector(":scope > .mr-period-month"),weekCard=row.querySelector(":scope > .mr-period-week"),dayCard=row.querySelector(":scope > .mr-period-day");
 if(!monthCard)monthCard=card("รายเดือน","mr-period-month");
 if(!weekCard)weekCard=card("รายสัปดาห์","mr-period-week");
 if(!dayCard)dayCard=card("รายวัน","mr-period-day");
 row.append(monthCard,weekCard,dayCard);
 const monthLegend=monthly.querySelector(":scope > .mr-monthly-legend"),monthPlot=monthly.querySelector(":scope > .mr-monthly-chart-wrap");
 if(monthLegend&&monthLegend.parentElement!==monthCard)monthCard.append(monthLegend);
 if(monthPlot&&monthPlot.parentElement!==monthCard)monthCard.append(monthPlot);
 let report=press?.querySelector(".mr-weekly-production-report")||row.querySelector(".mr-weekly-production-report");
 if(report){
  const weekSvg=report.querySelector('svg[aria-label*="รายสัปดาห์"]'),weekWrap=weekSvg?.parentElement;
  if(weekWrap){const title=report.querySelector(":scope > h4"),caption=report.querySelector(":scope > p");if(title&&title.parentElement!==weekCard)weekCard.insertBefore(title,weekCard.children[1]||null);if(caption&&caption.parentElement!==weekCard)weekCard.insertBefore(caption,weekCard.children[2]||null);const legend=weekWrap.previousElementSibling;if(legend?.tagName==="DIV"&&legend.parentElement===report)weekCard.append(legend);if(weekWrap.parentElement!==weekCard)weekCard.append(weekWrap)}
  const dailySvg=report.querySelector('svg[aria-label*="รายวัน"]'),daily=dailySvg?.closest("section");
  if(daily){for(const old of [...dayCard.querySelectorAll(":scope > .mr-period-daily-content")])if(old!==daily)old.remove();daily.classList.add("mr-period-daily-content");if(daily.parentElement!==dayCard)dayCard.append(daily)}
 }
}
let queued=false;const schedule=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;render()})};
function start(){render();new MutationObserver(schedule).observe(document.getElementById("root")||document.body,{childList:true,subtree:true});setInterval(render,1500)}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();