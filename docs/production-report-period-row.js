(()=>{"use strict";
const ids=["jrtl-press-monthly-output-oee","jrtl-other-machines-monthly-output-oee","jrtl-welding-rw-sw-rv-monthly-output-oee","jrtl-cnc-monthly-output-oee"];
const pressId=ids[0];
function card(label,cls){const c=document.createElement("section");c.className="mr-period-plot "+cls;const h=document.createElement("h4");h.textContent=label;c.append(h);return c}
function render(){
 for(const id of ids.slice(1)){document.querySelectorAll("#"+id+" > .mr-period-charts-horizontal").forEach(n=>n.remove())}
 const press=document.getElementById(pressId);if(!press)return;
 let row=press.querySelector(":scope > .mr-period-charts-horizontal");
 if(!row){row=document.createElement("div");row.className="mr-period-charts-horizontal";const anchor=press.querySelector(":scope > .mr-monthly-output-kpis")||press.lastElementChild;if(anchor)anchor.insertAdjacentElement("afterend",row);else press.append(row)}
 let month=row.querySelector(":scope > .mr-period-month"),week=row.querySelector(":scope > .mr-period-week"),day=row.querySelector(":scope > .mr-period-day");
 if(!month)month=card("รายเดือน","mr-period-month");
 if(!week)week=card("รายสัปดาห์","mr-period-week");
 if(!day)day=card("รายวัน","mr-period-day");
 row.append(month,week,day);
 const monthly=document.querySelector(".monthly-report .mr-monthly-output-oee");
 if(monthly&&monthly.parentElement!==month)month.append(monthly);
 let report=press.querySelector(".mr-weekly-production-report")||row.querySelector(".mr-weekly-production-report");
 if(report&&report.parentElement!==week)week.append(report);
 if(report){
  const dailySvg=report.querySelector('svg[aria-label*="รายวัน"]');
  const daily=dailySvg?.closest("section");
  if(daily){for(const old of [...day.querySelectorAll(":scope > .mr-period-daily-content")])if(old!==daily)old.remove();daily.classList.add("mr-period-daily-content");if(daily.parentElement!==day)day.append(daily)}
 }
}
let queued=false;const schedule=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;render()})};
function start(){render();new MutationObserver(schedule).observe(document.getElementById("root")||document.body,{childList:true,subtree:true});setInterval(render,1600)}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();