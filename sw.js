/* Keeps the whole app on the phone so it works with no internet.
 * It stores only the app's own files (screens, the forms engine and the blank forms). It never sees anyone's
 * answers: those are locked in the app's storage, not in this cache. The list of files is written by build.py.
 */
const VERSION = "b2abe567311f";
const FILES = [
"./",
"app.css",
"app.js",
"bills.js",
"crypto.js",
"data/changes.json",
"data/samples.json",
"fonts/rhd-500.woff2",
"fonts/rhd-600.woff2",
"fonts/rhd-800.woff2",
"forms/CMS-40B.pdf",
"forms/CMS-L564.pdf",
"forms/DOR-63-0036.pdf",
"forms/DOR-64-0002.pdf",
"forms/DSHS-11-022.pdf",
"forms/DSHS-14-001.pdf",
"forms/DSHS-14-012.pdf",
"forms/DSHS-14-151.pdf",
"forms/FCC-5629.pdf",
"forms/GL-RELIEF.pdf",
"forms/HCA-18-001P.pdf",
"forms/HCA-18-005.pdf",
"forms/SSA-1-BK.pdf",
"forms/SSA-10.pdf",
"forms/SSA-16.pdf",
"forms/SSA-2-BK.pdf",
"forms/SSA-3288.pdf",
"forms/SSA-3368.pdf",
"forms/SSA-3373.pdf",
"forms/SSA-3820.pdf",
"forms/SSA-827.pdf",
"icons/icon-192.png",
"icons/icon-512.png",
"icons/icon-maskable-512.png",
"icons/icon.svg",
"index.html",
"manifest.webmanifest",
"ocr/core.wasm.js",
"ocr/eng.traineddata",
"ocr/tesseract.min.js",
"ocr/worker.min.js",
"plain.js",
"py/pypdf.whl",
"py/reportlab.whl",
"py/tool.zip",
"pyodide/pyodide-lock.json",
"pyodide/pyodide.asm.js",
"pyodide/pyodide.asm.wasm",
"pyodide/pyodide.js",
"pyodide/python_stdlib.zip",
"scan.js",
"store.js",
"typing.js",
"vendor/scrypt.js",
"words.js",
"worker.js"
];
const CACHE = "benefits-helper-" + VERSION;

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("benefits-helper-") && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  // The public list of rule changes: try the internet first, so it stays current; fall back to the saved copy.
  if (url.pathname.endsWith("/data/changes.json")) {
    e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true })));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});
