/* PWA shell + native Push API handling. API and private responses are never cached. */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const requestedTarget = new URL(event.notification.data?.url || "/", self.location.origin);
  // Push payloads are untrusted input; never let a notification navigate users off-origin.
  const target = requestedTarget.origin === self.location.origin
    ? requestedTarget.href
    : self.location.origin + "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const existing = clients.find((client) => client.url.startsWith(self.location.origin));
      if (existing) {
        existing.navigate(target);
        return existing.focus();
      }
      return self.clients.openWindow(target);
    })
  );
});


const CACHE_NAME = "babylon-health-id-shell-v6";
const OCR_CACHE_NAME = "babylon-health-id-ocr-v1";
const OCR_HOSTS = new Set(["cdn.jsdelivr.net", "unpkg.com", "tessdata.projectnaptha.com"]);
function isOcrAsset(url) {
  if (!OCR_HOSTS.has(url.hostname)) return false;
  if (url.hostname === "tessdata.projectnaptha.com") {
    return /(?:ara|eng)\.traineddata(?:\.gz)?$/i.test(url.pathname);
  }
  return /\/npm\/tesseract\.js@5\.1\.1\//i.test(url.pathname) || /\/npm\/tesseract\.js-core@5\.0\.0\//i.test(url.pathname) || /\/tesseract\.js@5\.1\.1\//i.test(url.pathname);
}
const SHELL = ["/", "/index.html", "/app.js", "/image-worker.js", "/push.js", "/analytics.js", "/manifest.webmanifest", "/icons/icon.svg", "/offline.html"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME && key !== OCR_CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET") return;

  // Cache only the pinned OCR runtime and Arabic/English language data from trusted hosts.
  // This lets OCR work offline after the first successful model download.
  if (isOcrAsset(url)) {
    event.respondWith((async () => {
      let cache = null;
      try {
        cache = await caches.open(OCR_CACHE_NAME);
        const cached = await cache.match(request);
        if (cached) return cached;
      } catch {}
      const response = await fetch(request);
      if (cache && response.ok && response.type !== "opaque") {
        try { await cache.put(request, response.clone()); } catch {}
      }
      return response;
    })());
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put("/index.html", copy));
        }
        return response;
      }).catch(async () => (await caches.match("/offline.html")) || Response.error())
    );
    return;
  }

  if (SHELL.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const update = fetch(request).then((response) => {
          if (response.ok) {
            return caches.open(CACHE_NAME)
              .then((cache) => cache.put(request, response.clone()))
              .then(() => response);
          }
          return response;
        }).catch(() => cached || Response.error());
        return cached || update;
      })
    );
  }
});

self.addEventListener("push", (event) => {
  if (!event.data) return;
  event.waitUntil((async () => {
    try {
      const payload = event.data.json();
      const data = payload.data || {};
      const notification = payload.notification || {};
      const title = data.title || notification.title || "قطاع الهاشمية للرعاية الصحية الأولية";
      const body = data.body || notification.body || "لديك تحديث جديد في طلب الباج.";
      await self.registration.showNotification(title, {
        body,
        icon: "/icons/icon.svg",
        badge: "/icons/icon.svg",
        data: { url: data.url || "/" },
        dir: "rtl",
        lang: "ar"
      });
    } catch {}
  })());
});
