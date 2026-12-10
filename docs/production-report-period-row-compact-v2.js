(()=>{"use strict";
const ids=["jrtl-press-monthly-output-oee","jrtl-other-machines-monthly-output-oee","jrtl-welding-rw-sw-rv-monthly-output-oee","jrtl-cnc-monthly-output-oee"];
const makeCard=(label,cls)=>{const card=document.createElement("section");card.className="mr-period-plot "+cls;const title=document.createElement("h4");title.textContent=label;card.append(title);return card};
const child=(parent,sel)=>[...parent.children].find(el=>el.matches(sel));
function renderPanel(panel){
 let row=child(panel,":scope > .mr-period-charts-horizontal")||panel.querySelector(".mr-period-charts-horizontal");
 const report=panel.querySelector(".mr-weekly-production-report");
 if(!row){row=document.createElement("div");row.className="mr-period-charts-horizontal"}
 // Keep the chart row directly inside its panel, before the report that supplies weekly and daily charts.
 if(row.parentElement!==panel)panel.insertBefore(row,report&&report.parentElement===panel?report:null);
 let monthCard=row.querySelector(":scope > .mr-period-month")||panel.querySelector(".mr-period-month")||makeCard("รายเดือน","mr-period-month");
 let weekCard=row.querySelector(":scope > .mr-period-week")||panel.querySelector(".mr-period-week")||makeCard("รายสัปดาห์","mr-period-week");
 let dayCard=row.querySelector(":scope > .mr-period-day")||panel.querySelector(".mr-period-day")||makeCard("รายวัน","mr-period-day");
 const ordered=[monthCard,weekCard,dayCard];
 if(ordered.some((el,i)=>row.children[i]!==el))row.append(...ordered);
 if(row.parentElement!==panel)panel.insertBefore(row,report&&report.parentElement===panel?report:null);
 // If an earlier render nested the row in the report, lift it out before moving report content.
 if(report&&report.contains(row))panel.insertBefore(row,report);
 const monthSvg=[...panel.querySelectorAll("svg")].find(svg=>!svg.closest(".mr-weekly-production-report"));
 if(monthSvg){
   const monthWrap=monthSvg.parentElement;
   const monthLegend=[...panel.children].find(el=>el!==row&&el.tagName==="DIV"&&/ผลผลิตจริง/.test(el.textContent)&&/OEE/.test(el.textContent));
   if(monthLegend&&monthLegend.parentElement!==monthCard)monthCard.append(monthLegend);
   if(monthWrap&&monthWrap!==monthCard&&monthWrap.parentElement!==monthCard)monthCard.append(monthWrap);
   const monthNote=[...panel.children].find(el=>el!==row&&el.tagName==="P"&&(/OEE คำนวณ|ข้อมูลรวมรายเดือน/.test(el.textContent)));
   if(monthNote&&monthNote.parentElement!==monthCard)monthCard.append(monthNote);
   // Summary metrics stay where the report created them; do not mistake the chart row for a KPI block.
   row.classList.remove("mr-period-kpis-below");
 }
 if(!report)return;
 // Extract existing cards from any stale nesting before placing the weekly report.
 if(report.contains(row))panel.insertBefore(row,report);
 if(report.parentElement!==weekCard&&!weekCard.contains(report))weekCard.append(report);
 const daily=report.querySelector(":scope > section");
 if(daily&&daily!==dayCard&&!dayCard.contains(daily))dayCard.append(daily);
}
function render(){if(document.hidden)return;for(const id of ids){const panel=document.getElementById(id);if(panel)renderPanel(panel)}}
let queued=false;const schedule=()=>{if(document.hidden||queued)return;queued=true;requestAnimationFrame(()=>{queued=false;render()})};
function start(){render();new MutationObserver(schedule).observe(document.getElementById("root")||document.body,{childList:true,subtree:true});setInterval(schedule,1500);document.addEventListener("visibilitychange",schedule)}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();