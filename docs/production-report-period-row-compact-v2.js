(()=>{"use strict";
const pressId="jrtl-press-monthly-output-oee";
const card=(label,cls)=>{const c=document.createElement("section");c.className="mr-period-plot "+cls;const h=document.createElement("h4");h.textContent=label;c.append(h);return c};
function render(){
 const press=document.getElementById(pressId);if(!press)return;
 const monthSvg=press.querySelector('svg[aria-label*="รวมเครื่องปั๊ม 1 ถึง 13"]');
 if(!monthSvg)return;
 let row=press.querySelector(":scope > .mr-period-charts-horizontal");
 if(!row){
  row=document.createElement("div");row.className="mr-period-charts-horizontal";
  const kpis=[...press.children].find(el=>el.tagName==="DIV"&&el.querySelector("small")&&el.querySelector("strong"));
  const subtitle=[...press.children].find(el=>el.tagName==="P");
  (kpis||subtitle||press.lastElementChild)?.insertAdjacentElement(kpis?"afterend":"afterend",row);
  if(!row.isConnected)press.append(row);
 }
 let monthCard=row.querySelector(":scope > .mr-period-month"),weekCard=row.querySelector(":scope > .mr-period-week"),dayCard=row.querySelector(":scope > .mr-period-day");
 if(!monthCard)monthCard=card("รายเดือน","mr-period-month");
 if(!weekCard)weekCard=card("รายสัปดาห์","mr-period-week");
 if(!dayCard)dayCard=card("รายวัน","mr-period-day");
 row.append(monthCard,weekCard,dayCard);
 const monthPlot=monthSvg.parentElement;
 const monthLegend=[...press.children].find(el=>el!==row&&el.tagName==="DIV"&&/ผลผลิตจริง/.test(el.textContent)&&/OEE/.test(el.textContent));
 if(monthLegend&&monthLegend.parentElement!==monthCard)monthCard.append(monthLegend);
 if(monthPlot&&monthPlot.parentElement!==monthCard)monthCard.append(monthPlot);
 const report=press.querySelector(".mr-weekly-production-report");if(!report)return;
 const weekSvg=report.querySelector('svg[aria-label*="กราฟแท่งผลผลิตรายสัปดาห์"]'),weekWrap=weekSvg?.parentElement;
 if(weekWrap){
  const caption=[...report.children].find(el=>el.tagName==="P");
  if(caption&&caption.parentElement!==weekCard)weekCard.append(caption);
  const legend=weekWrap.previousElementSibling;
  if(legend?.tagName==="DIV"&&legend.parentElement===report&&legend.parentElement!==weekCard)weekCard.append(legend);
  if(weekWrap.parentElement!==weekCard)weekCard.append(weekWrap);
 }
 const daily=report.querySelector(":scope > section");
 if(daily){
  const dailyCaption=[...daily.children].find(el=>el.tagName==="P");
  if(dailyCaption&&dailyCaption.parentElement!==dayCard)dayCard.append(dailyCaption);
  const dailySvg=daily.querySelector('svg[aria-label*="กราฟแท่งผลผลิตรายวัน"]');
  const dailyWrap=dailySvg?.parentElement;
  if(dailyWrap){
   const legend=dailyWrap.previousElementSibling;
   if(legend?.tagName==="DIV"&&legend.parentElement===daily&&legend.parentElement!==dayCard)dayCard.append(legend);
   if(dailyWrap.parentElement!==dayCard)dayCard.append(dailyWrap);
  }else{
   const empty=[...daily.children].find(el=>el.tagName==="P"&&el!==dailyCaption);
   if(empty&&empty.parentElement!==dayCard)dayCard.append(empty);
  }
 }
}
let queued=false;const schedule=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;render()})};
function start(){render();new MutationObserver(schedule).observe(document.getElementById("root")||document.body,{childList:true,subtree:true});setInterval(render,1500)}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();