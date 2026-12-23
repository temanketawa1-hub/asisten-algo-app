// Asisten Algo service worker (dari ALGO Creative Hub v3)
// Network-first untuk file aplikasi supaya update langsung terpakai; cache hanya dipakai saat offline.
// Tidak pernah meng-cache /api/* (config) maupun request ke Supabase (data harus selalu segar).
const CACHE_NAME = "asisten-algo-v31";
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

// Pop-up notifikasi dari server (web push). Tanpa data pun tetap tampil.
self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = { title: "Asisten Algo", body: event.data ? event.data.text() : "" }; }
  event.waitUntil(self.registration.showNotification(d.title || "Asisten Algo", {
    body: d.body || "", icon: "./icon.svg", badge: "./icon.svg", tag: d.tag || "algo", renotify: true,
    data: { url: d.url || "./" }
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "./";
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ("focus" in c) return c.focus(); }
    return self.clients.openWindow(url);
  }));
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
