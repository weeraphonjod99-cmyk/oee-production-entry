(()=>{"use strict";
const pressId="jrtl-press-monthly-output-oee";
const card=(label,cls)=>{const c=document.createElement("section");c.className="mr-period-plot "+cls;const h=document.createElement("h4");h.textContent=label;c.append(h);return c};
function render(){
 const press=document.getElementById(pressId);
 const monthPlot=press?.querySelector(".mr-monthly-chart-wrap");
 const monthly=press?.querySelector(".mr-monthly-output-oee")||monthPlot?.closest(".mr-monthly-output-oee")||monthPlot?.parentElement;
 if(!monthly||!monthPlot||!press)return;
 let row=monthly.querySelector(":scope > .mr-period-charts-horizontal");
 if(!row){
  row=document.createElement("div");row.className="mr-period-charts-horizontal";
  const kpis=monthly.querySelector(":scope > .mr-monthly-output-kpis");
  if(kpis)kpis.insertAdjacentElement("afterend",row);else monthly.append(row);
 }
 let monthCard=row.querySelector(":scope > .mr-period-month");
 let weekCard=row.querySelector(":scope > .mr-period-week");
 let dayCard=row.querySelector(":scope > .mr-period-day");
 if(!monthCard)monthCard=card("รายเดือน","mr-period-month");
 if(!weekCard)weekCard=card("รายสัปดาห์","mr-period-week");
 if(!dayCard)dayCard=card("รายวัน","mr-period-day");
 row.append(monthCard,weekCard,dayCard);
 const monthLegend=monthly.querySelector(":scope > .mr-monthly-legend");
 const scopedMonthPlot=monthly.querySelector(".mr-monthly-chart-wrap")||monthPlot;
 if(monthLegend&&monthLegend.parentElement!==monthCard)monthCard.append(monthLegend);
 if(scopedMonthPlot&&scopedMonthPlot.parentElement!==monthCard)monthCard.append(scopedMonthPlot);
 const report=press.querySelector(".mr-weekly-production-report");
 if(!report)return;
 const weekSvg=report.querySelector('svg[aria-label*="รายสัปดาห์"]');
 const weekWrap=weekSvg?.parentElement;
 if(weekWrap&&weekWrap!==weekCard){
  const caption=[...report.children].find(el=>el.tagName==="P");
  if(caption&&caption.parentElement!==weekCard)weekCard.append(caption);
  const legend=weekWrap.previousElementSibling;
  if(legend?.tagName==="DIV"&&legend.parentElement===report&&legend.parentElement!==weekCard)weekCard.append(legend);
  if(weekWrap.parentElement!==weekCard)weekCard.append(weekWrap);
 }
 const dailySvg=report.querySelector('svg[aria-label*="รายวัน"]');
 const daily=dailySvg?.closest("section");
 if(daily){
  daily.classList.add("mr-period-daily-content");
  if(daily.parentElement!==dayCard)dayCard.append(daily);
 }
}
let queued=false;
const schedule=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;render()})};
function start(){render();new MutationObserver(schedule).observe(document.getElementById("root")||document.body,{childList:true,subtree:true});setInterval(render,1500)}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();