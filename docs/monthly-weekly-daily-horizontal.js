(function(){
"use strict";
const ids=["jrtl-press-monthly-output-oee","jrtl-other-machines-monthly-output-oee","jrtl-welding-rw-sw-rv-monthly-output-oee","jrtl-cnc-monthly-output-oee"];
function card(title){const el=document.createElement("section");el.className="mr-period-chart";el.dataset.period=title;const h=document.createElement("h4");h.textContent=title;el.append(h);return el}
function render(){
 for(const id of ids){
  const panel=document.getElementById(id); if(!panel) continue;
  const report=panel.querySelector(":scope > .mr-weekly-production-report"); if(!report) continue;
  let row=panel.querySelector(":scope > .mr-horizontal-period-charts");
  if(!row){row=document.createElement("div");row.className="mr-horizontal-period-charts";report.insertAdjacentElement("afterend",row)}
  const monthlyLegend=panel.querySelector(":scope > .mr-monthly-legend");
  const monthlyWrap=panel.querySelector(":scope > .mr-monthly-chart-wrap");
  const weekSvg=report.querySelector('svg[aria-label*="รายสัปดาห์"]');
  const dailySvg=report.querySelector('svg[aria-label*="รายวัน"]');
  const dailySection=dailySvg?.closest("section");
  if(!monthlyWrap||!weekSvg||!dailySection) continue;
  let monthCard=row.querySelector('[data-period="รายเดือน"]'),weekCard=row.querySelector('[data-period="รายสัปดาห์"]'),dayCard=row.querySelector('[data-period="รายวัน"]');
  if(!monthCard)monthCard=card("รายเดือน");
  if(!weekCard)weekCard=card("รายสัปดาห์");
  if(!dayCard)dayCard=card("รายวัน");
  row.append(monthCard,weekCard,dayCard);
  if(monthlyLegend&&monthlyLegend.parentElement!==monthCard)monthCard.append(monthlyLegend);
  if(monthlyWrap.parentElement!==monthCard)monthCard.append(monthlyWrap);
  const weeklyLegend=weekSvg.previousElementSibling;
  if(weeklyLegend&&weeklyLegend!==report.querySelector(".mr-weekly-report-details")&&weeklyLegend.tagName==="DIV"&&weeklyLegend!==weekCard&&!weeklyLegend.classList.contains("mr-weekly-report-details")&&weeklyLegend.parentElement===report)weekCard.append(weeklyLegend);
  if(weekSvg.parentElement!==weekCard)weekCard.append(weekSvg);
  if(dailySection.parentElement!==dayCard)dayCard.append(dailySection);
 }
}
let scheduled=false;function queue(){if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;render()})}
const start=()=>{render();const mo=new MutationObserver(queue);mo.observe(document.getElementById("root")||document.body,{childList:true,subtree:true});setInterval(render,1800)};
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();