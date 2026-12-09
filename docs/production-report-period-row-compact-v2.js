(()=>{"use strict";
const ids=["jrtl-press-monthly-output-oee","jrtl-other-machines-monthly-output-oee","jrtl-welding-rw-sw-rv-monthly-output-oee","jrtl-cnc-monthly-output-oee"];
const makeCard=(label,cls)=>{const card=document.createElement("section");card.className="mr-period-plot "+cls;const title=document.createElement("h4");title.textContent=label;card.append(title);return card};
function renderPanel(panel){
 const monthSvg=[...panel.querySelectorAll("svg")].find(svg=>!svg.closest(".mr-weekly-production-report"));
 if(!monthSvg)return;
 let row=panel.querySelector(":scope > .mr-period-charts-horizontal");
 if(!row){row=document.createElement("div");row.className="mr-period-charts-horizontal";const kpis=[...panel.children].find(el=>el.tagName==="DIV"&&el.querySelector("small")&&el.querySelector("strong"));const subtitle=[...panel.children].find(el=>el.tagName==="P");(kpis||subtitle||panel.lastElementChild)?.insertAdjacentElement("afterend",row);if(!row.isConnected)panel.append(row)}
 const kpis=[...panel.children].find(el=>el.tagName==="DIV"&&el.querySelector("small")&&el.querySelector("strong"))||panel.querySelector(".mr-period-kpis-below");
 let monthCard=row.querySelector(":scope > .mr-period-month"),weekCard=row.querySelector(":scope > .mr-period-week"),dayCard=row.querySelector(":scope > .mr-period-day");
 if(!monthCard)monthCard=makeCard("รายเดือน","mr-period-month");if(!weekCard)weekCard=makeCard("รายสัปดาห์","mr-period-week");if(!dayCard)dayCard=makeCard("รายวัน","mr-period-day");row.append(monthCard,weekCard,dayCard);
 const monthWrap=monthSvg.parentElement;
 const monthLegend=[...panel.children].find(el=>el!==row&&el.tagName==="DIV"&&/ผลผลิตจริง/.test(el.textContent)&&/OEE/.test(el.textContent))||monthCard.querySelector(":scope > div");
 if(monthLegend&&monthLegend.parentElement!==monthCard)monthCard.append(monthLegend);
 if(monthWrap&&monthWrap!==monthCard&&monthWrap.parentElement!==monthCard)monthCard.append(monthWrap);
 const monthNote=[...panel.children].find(el=>el!==row&&el.tagName==="P"&&(/OEE คำนวณ|ข้อมูลรวมรายเดือน/.test(el.textContent)));
 if(monthNote&&monthNote.parentElement!==monthCard)monthCard.append(monthNote);
 if(["jrtl-press-monthly-output-oee","jrtl-other-machines-monthly-output-oee"].includes(panel.id)&&kpis){kpis.classList.add("mr-period-kpis-below");if(monthNote&&monthNote.parentElement===monthCard){if(kpis.parentElement!==monthCard||kpis.previousElementSibling!==monthNote)monthNote.insertAdjacentElement("afterend",kpis)}else if(kpis.parentElement!==monthCard)monthCard.append(kpis)}
 const report=panel.querySelector(".mr-weekly-production-report");if(!report)return;
 if(report.parentElement!==weekCard)weekCard.append(report);
 const daily=report.querySelector(":scope > section")||dayCard.querySelector(":scope > section");
 if(daily&&daily.parentElement!==dayCard)dayCard.append(daily);
}
function render(){for(const id of ids){const panel=document.getElementById(id);if(panel)renderPanel(panel)}}
let queued=false;const schedule=()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;render()})};
function start(){render();new MutationObserver(schedule).observe(document.getElementById("root")||document.body,{childList:true,subtree:true});setInterval(render,1500)}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();