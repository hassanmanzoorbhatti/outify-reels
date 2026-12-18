// Reel Maker service worker: app works offline after first visit; code is network-first so updates arrive quickly, big assets cache-first.
const V = "rm-v8";
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(caches.open(V).then((c) => c.addAll(["./", "index.html", "style.css", "manifest.webmanifest", "icons/icon-192.png"]).catch(() => {}))); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const r = e.request; if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  const heavy = /\/(assets|fonts|icons|vendor)\//.test(r.url) || /poster\.jpg$/.test(r.url);
  e.respondWith(heavy
    ? caches.match(r).then((m) => m || fetch(r).then((x) => { const c = x.clone(); caches.open(V).then((ch) => ch.put(r, c)); return x; }))
    : fetch(r, { cache: "no-cache" }).then((x) => { const c = x.clone(); caches.open(V).then((ch) => ch.put(r, c)); return x; }).catch(() => caches.match(r)));
});
self.addEventListener("notificationclick", (e) => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: "window" }).then((cs) => cs.length ? cs[0].focus() : self.clients.openWindow("./"))); });
