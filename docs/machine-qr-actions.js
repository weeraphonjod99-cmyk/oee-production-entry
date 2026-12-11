(() => {
  const install = () => {
    if (!document.getElementById("machine-qr-actions-style")) {
      const style=document.createElement("style");style.id="machine-qr-actions-style";
      style.textContent=".machine-icon-card{position:relative!important;padding-bottom:48px!important}.machine-qr-action{position:absolute;right:8px;bottom:8px;z-index:5;border:1px solid #b9d7f1;border-radius:8px;background:#eef7ff;color:#0d5fa8;padding:6px 9px;font:700 11px/1.2 system-ui,-apple-system,sans-serif;cursor:pointer;box-shadow:0 1px 3px #12345a18}.machine-qr-action:hover{background:#dceeff}.machine-qr-action:focus-visible{outline:3px solid #f4ae24;outline-offset:2px}";
      document.head.appendChild(style);
    }
    document.querySelectorAll("button.machine-icon-card").forEach(card=>{
      if(card.querySelector(":scope > .machine-qr-action"))return;
      const label=(card.querySelector(".machine-card-name")?.textContent||"").trim();
      if(!label)return;
      const action=document.createElement("button");action.type="button";action.className="machine-qr-action";action.textContent="QR / ดาวน์โหลด";
      action.setAttribute("aria-label","สร้างหรือดาวน์โหลด QR สำหรับ "+label);
      action.addEventListener("click",event=>{
        event.preventDefault();event.stopPropagation();
        const url=new URL("./machine-qr-print.html",location.href);url.searchParams.set("name",label);
        window.open(url.href,"_blank","noopener");
      });
      action.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();event.stopPropagation();action.click()}});
      card.appendChild(action);
    });
  };
  let scheduled=false;
  const schedule=()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;install()})};
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",()=>{install();new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true})},{once:true});
  else {install();new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true})}
})();