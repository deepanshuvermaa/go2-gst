const CACHE_NAME = "go2gst-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", () => self.clients.claim());

self.addEventListener("fetch", (event) => {
  // Only handle http/https requests
  if (!event.request.url.startsWith("http")) return;
  event.respondWith(
    fetch(event.request).catch(() => caches.match(event.request))
  );
});
