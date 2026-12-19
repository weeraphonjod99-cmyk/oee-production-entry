// Service worker of the main app, for notifications only: it shows "output sent" notifications on the phone /
// computer and opens the app when one is tapped. It has no fetch handler, so pages and data load as before.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    const app = list.find((c) => new URL(c.url).pathname.replace(/index\.html$/, "") === new URL("./", self.registration.scope).pathname);
    return app ? app.focus() : self.clients.openWindow("./");
  }));
});
