// Service worker of the production orders app (production-orders.html), scope ./production-orders, so it never touches
// the main JRTL-PS app. Page files: network first, the saved copy when offline. Kingdee data is on another host and
// is kept by production-orders.js.
const CACHE = "jrtl-orders-app-v1";
const PAGE = "./production-orders.html?app=1";
const SHELL = [PAGE, "./production-orders.webmanifest", "./production-orders-icon-192.png"];

self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("jrtl-orders-app-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(e.request);
      if (res.ok) { const copy = res.clone(); e.waitUntil(cache.put(e.request, copy).catch(() => {})); }
      return res;
    } catch {
      return (await cache.match(e.request)) || (await cache.match(e.request, { ignoreSearch: true })) || (e.request.mode === "navigate" ? await cache.match(PAGE) : null) || Response.error();
    }
  })());
});
