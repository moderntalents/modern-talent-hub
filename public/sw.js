// Small service worker: keeps the icons and an "offline" page on the device. Everything else (pages,
// API calls, Supabase requests) goes to the network, because data must always be fresh. Nothing
// personal is ever stored here.
const CACHE = "mth-shell-v2";
const SHELL_ASSETS = [
  "/manifest.json",
  "/offline.html",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/logo-mark.png",
];

// The website registers /sw.js?pwa=1. The Android app registers plain /sw.js: it has its own offline page.
const OFFLINE_PAGE = new URL(self.location.href).searchParams.get("pwa") === "1";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL_ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
    ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (SHELL_ASSETS.includes(url.pathname) || url.pathname.startsWith("/icons/")) {
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request)));
    return;
  }

  // Opening a page with no connection: show the offline page instead of the browser's error.
  // Sign-in returns, API addresses and file downloads are never touched.
  if (OFFLINE_PAGE && request.mode === "navigate" && !/^\/(auth|api|download)(\/|$)/.test(url.pathname)) {
    event.respondWith(
      fetch(request).catch(() => caches.match("/offline.html").then((page) => page || Response.error())),
    );
  }
});
