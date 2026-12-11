// Asisten Algo service worker (dari ALGO Creative Hub v3)
// Network-first untuk file aplikasi supaya update langsung terpakai; cache hanya dipakai saat offline.
// Tidak pernah meng-cache /api/* (config) maupun request ke Supabase (data harus selalu segar).
const CACHE_NAME = "asisten-algo-v22";
const APP_FILES = ["./", "./index.html", "./manifest.webmanifest", "./icon.svg", "./banner.jpg", "./ocr.js", "./vendor/supabase-2.119.2.js"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_FILES)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;      // Supabase, font, dll: langsung ke jaringan
  if (url.pathname.startsWith("/api/")) return;          // config & health: jangan di-cache
  event.respondWith(
    fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE_NAME).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || caches.match("./index.html")))
  );
});
