(() => {
  "use strict";

  // The system was renamed to "JRTL Production System (JRTL-PS)". The compiled app bundle still
  // carries the old name, so swap it in rendered text, tooltips and the tab title.
  const REPLACEMENTS = [
    [/JRTL Production Management System/g, "JRTL Production System"],
    [/ระบบบริหารจัดการการผลิต JRTL/g, "ระบบการผลิต JRTL"],
    [/JRTL-PMS/g, "JRTL-PS"],
  ];
  const OLD = /JRTL Production Management System|ระบบบริหารจัดการการผลิต JRTL|JRTL-PMS/;
  const rename = value => REPLACEMENTS.reduce((text, [pattern, next]) => text.replace(pattern, next), value);

  function fixText(node) {
    if (OLD.test(node.nodeValue)) node.nodeValue = rename(node.nodeValue);
  }

  function fixElement(element) {
    ATTRS.forEach(name => {
      const value = element.getAttribute?.(name);
      if (value && OLD.test(value)) element.setAttribute(name, rename(value));
    });
  }

  const ATTRS = ["title", "alt", "aria-label", "placeholder"];
  const ATTR_SELECTOR = ATTRS.flatMap(name => ["JRTL-PMS", "Management System", "ระบบบริหารจัดการ"].map(text => `[${name}*="${text}"]`)).join(",");

  function scan(root) {
    if (!root) return;
    if (root.nodeType === Node.TEXT_NODE) { fixText(root); return; }
    if (root.nodeType !== Node.ELEMENT_NODE) return;
    if (/^(SCRIPT|STYLE|TEXTAREA)$/.test(root.tagName)) return;
    fixElement(root);
    root.querySelectorAll(ATTR_SELECTOR).forEach(fixElement);
    if (!OLD.test(root.textContent || "")) return; // cheap skip for the many re-renders without the old name
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode: node => /^(SCRIPT|STYLE|TEXTAREA)$/.test(node.parentNode?.nodeName || "") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    });
    for (let node = walker.nextNode(); node; node = walker.nextNode()) fixText(node);
  }

  function fixTitle() {
    if (OLD.test(document.title)) document.title = rename(document.title);
  }

  const observer = new MutationObserver(mutations => {
    for (const mutation of mutations) {
      if (mutation.type === "characterData") fixText(mutation.target);
      else if (mutation.type === "attributes") fixElement(mutation.target);
      else mutation.addedNodes.forEach(scan);
    }
    fixTitle();
  });

  function start() {
    scan(document.body);
    fixTitle();
    observer.observe(document.documentElement, {
      childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: ATTRS,
    });
  }

  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start, { once: true });
})();
