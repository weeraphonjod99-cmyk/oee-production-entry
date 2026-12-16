// Service worker for the spare parts app (spare-parts.html), registered with scope ./spare-parts
// so it never touches the main JRTL-PS app. Keeps the page, script, style and icons for offline
// opening (network first, cached copy when offline). The parts data itself is cached by
// spare-parts.js in localStorage; saving a move still needs the network.
const CACHE = "jrtl-spare-parts-app-v3";
const SHELL = ["./spare-parts.html?app=1", "./spare-parts.css?v=sp-20261216f", "./spare-parts.js?v=sp-20261216f", "./spare-parts-icon-192.png", "./spare-parts-icon-512.png", "./spare-parts.webmanifest"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("jrtl-spare-parts-app-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: url.pathname.endsWith(".html") }).then((hit) => hit || caches.match("./spare-parts.html?app=1")))
  );
});
