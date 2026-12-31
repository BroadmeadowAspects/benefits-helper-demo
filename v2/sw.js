/* Keeps Version 2 on the phone so it works with no internet. Cache names start with bh2- because Version 1 deletes names that start with benefits-helper-.
   The big shared parts (the form filler, the picture reader and the blank forms) come from the folder above and are saved the first time they're used. */
const VERSION = "2358d7494d04";
const FILES = ["./", "index.html", "app.css", "app.js", "art.js", "bills.js", "services.js", "scan.js", "typing.js", "worker.js", "manifest.webmanifest", "fonts/np-500.woff2", "fonts/np-700.woff2", "fonts/np-800.woff2", "icons/icon.svg", "icons/icon-192.png", "icons/icon-512.png", "samples/id.jpg", "samples/medicare.jpg", "samples/letter.jpg", "samples/yes.jpg", "samples/more.jpg", "samples/no.jpg"];
const OWN = "bh2-app-" + VERSION, BIG = "bh2-shared-4fecaac6df1d";
self.addEventListener("install", (e) => e.waitUntil(caches.open(OWN).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("bh2-") && k !== OWN && k !== BIG).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url); if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  const shared = /\/(pyodide|py|ocr|forms)\//.test(url.pathname);
  e.respondWith(caches.open(shared ? BIG : OWN).then(async (c) => {
    const hit = await c.match(e.request, { ignoreSearch: true }); if (hit) return hit;
    const r = await fetch(e.request); if (shared && r.ok) c.put(e.request, r.clone()); return r;
  }));
});
self.addEventListener("notificationclick", (e) => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: "window" }).then((w) => (w[0] ? w[0].focus() : self.clients.openWindow("./")))); });
