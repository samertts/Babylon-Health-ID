/* PWA shell + Firebase background messaging. API and private responses are never cached. */
/* Register click handling before Firebase imports, as required by the FCM web SDK. */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin).href;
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

importScripts(
  "https://www.gstatic.com/firebasejs/13.0.0/firebase-app-compat.js",
  "https://www.gstatic.com/firebasejs/13.0.0/firebase-messaging-compat.js"
);

const CACHE_NAME = "babylon-health-id-shell-v2";
const SHELL = ["/", "/index.html", "/app.js", "/push.js", "/manifest.webmanifest", "/icons/icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL)),
      initializeMessaging()
    ]).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put("/index.html", copy));
        }
        return response;
      }).catch(async () => (await caches.match("/index.html")) || Response.error())
    );
    return;
  }

  if (SHELL.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const update = fetch(request).then((response) => {
          if (response.ok) caches.open(CACHE_NAME).then((cache) => cache.put(request, response.clone()));
          return response;
        });
        return cached || update;
      })
    );
  }
});

let messagingReady = null;
async function initializeMessaging() {
  if (messagingReady) return messagingReady;
  messagingReady = (async () => {
    try {
      const response = await fetch("/api/public/push-config", { cache: "no-store" });
      if (!response.ok) return null;
      const config = await response.json();
      if (!config.enabled || !config.firebase) return null;
      if (!firebase.apps.length) firebase.initializeApp(config.firebase);
      const messaging = firebase.messaging();
      messaging.onBackgroundMessage((payload) => {
        const title = payload.data?.title || payload.notification?.title || "منصة الهويات الوظيفية";
        const options = {
          body: payload.data?.body || payload.notification?.body || "لديك تحديث جديد في طلب الباج.",
          icon: "/icons/icon.svg",
          badge: "/icons/icon.svg",
          data: { url: payload.data?.url || "/" },
          dir: "rtl",
          lang: "ar"
        };
        return self.registration.showNotification(title, options);
      });
      return messaging;
    } catch {
      return null;
    }
  })();
  const ready = await messagingReady;
  if (!ready) messagingReady = null;
  return ready;
}

self.addEventListener("message", (event) => {
  if (event.data?.type === "INIT_FCM") event.waitUntil(initializeMessaging());
});

self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    const messaging = await initializeMessaging();
    if (messaging || !event.data) return;
    try {
      const payload = event.data.json();
      const title = payload.notification?.title || payload.data?.title || "منصة الهويات الوظيفية";
      const body = payload.notification?.body || payload.data?.body || "لديك تحديث جديد في طلب الباج.";
      await self.registration.showNotification(title, {
        body, icon: "/icons/icon.svg", badge: "/icons/icon.svg",
        data: { url: payload.data?.url || "/" }, dir: "rtl", lang: "ar"
      });
    } catch {}
  })());
});

