// Service worker for the spare parts app (spare-parts.html), registered with scope ./spare-parts
// so it never touches the main JRTL-PS app. Keeps the page, script, style and icons for offline
// opening (network first, cached copy when offline). The parts data itself is cached by
// spare-parts.js in localStorage; saving a move still needs the network.
const CACHE = "jrtl-spare-parts-app-v22";
const SHELL = ["./spare-parts.html?app=1", "./spare-parts.css?v=sp-adminonly-20261224", "./spare-parts.js?v=sp-adminonly-20261224", "./spare-parts-icon-192.png", "./spare-parts-icon-512.png", "./spare-parts.webmanifest", "./jr-logo.png", "./spare-parts-guide.png?v=nologin"];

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
    }).catch(async () => {
      // Offline: the exact copy, else the same file under another ?v= version; the page only for page loads.
      const hit = (await caches.match(e.request)) || (await caches.match(e.request, { ignoreSearch: true }));
      if (hit) return hit;
      if (e.request.mode === "navigate") return caches.match("./spare-parts.html?app=1", { ignoreSearch: true });
      return Response.error();
    })
  );
});
