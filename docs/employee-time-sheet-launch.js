(() => {
  // Machine cards remain in the existing app; the per-machine paper-style form opens on selection.
  document.addEventListener("click", event => {
    if (!(event.target instanceof Element)) return;
    if (event.target.closest(".machine-qr-action, .machine-card-reset")) return;
    const card = event.target.closest(".machine-icon-card");
    if (!card) return;
    const name = (card.querySelector(".machine-card-name")?.textContent || "").trim();
    if (!name) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const url = new URL("./machine-time-sheet.html", location.href);
    url.searchParams.set("name", name);
    location.assign(url.href);
  }, true);
})();
