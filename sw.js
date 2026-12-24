const CACHE = "whole-v3";
const ASSETS = [
  "/",
  "/index.html",
  "/offline.html",
  "/manifest.webmanifest",
  "/assets/icons/favicon.svg",
  "/assets/icons/icon-192.png",
  "/assets/icons/icon-512.png",
  "/assets/icons/icon-512-maskable.png",
  "/assets/icons/apple-touch-icon.png",
  "/assets/css/fonts.css",
  "/assets/css/tokens.css",
  "/assets/css/base.css",
  "/assets/css/components.css",
  "/assets/css/layout.css",
  "/assets/css/screens.css",
  "/assets/fonts/ibm-plex-sans-arabic-400.woff2",
  "/assets/fonts/ibm-plex-sans-arabic-600.woff2",
  "/assets/fonts/ibm-plex-sans-arabic-700.woff2",
  "/assets/fonts/ibm-plex-sans-400.woff2",
  "/assets/fonts/ibm-plex-sans-600.woff2",
  "/assets/js/config.js",
  "/assets/js/i18n.js",
  "/assets/js/router.js",
  "/assets/js/store.js",
  "/assets/js/api.js",
  "/assets/js/auth.js",
  "/assets/js/push.js",
  "/assets/js/ui.js",
  "/assets/js/main.js",
  "/assets/js/views/shell.js",
  "/assets/js/views/landing.js",
  "/assets/js/views/auth.js",
  "/assets/js/views/onboarding.js",
  "/assets/js/views/home.js",
  "/assets/js/views/journey.js",
  "/assets/js/views/learn.js",
  "/assets/js/views/lesson.js",
  "/assets/js/views/train.js",
  "/assets/js/views/tools.js",
  "/assets/js/views/progress.js",
  "/assets/js/views/worksheets.js",
  "/assets/js/views/worksheet.js",
  "/assets/js/views/sessions.js",
  "/assets/js/views/coaching.js",
  "/assets/js/views/pay.js",
  "/assets/js/views/profile.js",
  "/assets/js/views/legal.js",
  "/assets/js/views/privacy.js",
  "/assets/js/views/coach/dashboard.js",
  "/assets/js/views/coach/client.js",
  "/assets/js/views/coach/payments.js",
  "/assets/js/views/coach/content.js",
  "/assets/js/views/coach/reports.js",
  "/assets/js/views/coach/notifications.js",
  "/assets/js/views/coach/settings.js",
  "/assets/js/views/coach/security.js",
  "/assets/js/views/coach/availability.js",
  "/assets/js/views/coach/sessions.js",
  "/assets/js/views/coach/export.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => Promise.allSettled(ASSETS.map((u) => c.add(u))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function isUncacheable(url) {
  const path = url.pathname;
  if (
    path.includes("/rest/") ||
    path.includes("/auth/") ||
    path.includes("/storage/") ||
    path.includes("/functions/")
  ) {
    return true;
  }
  const qs = url.search.toLowerCase();
  if (qs.includes("token") || qs.includes("sig=") || qs.includes("apikey")) return true;
  return false;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (isUncacheable(url)) return;

  // Navigation: network first, cache only as offline fallback, then offline.html
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put("/index.html", copy));
          }
          return res;
        })
        .catch(async () => {
          const cached = await caches.match("/index.html");
          return cached || (await caches.match("/offline.html"));
        }),
    );
    return;
  }

  // Scripts and styles: stale-while-revalidate
  if (url.pathname.endsWith(".js") || url.pathname.endsWith(".css")) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        const netPromise = fetch(req)
          .then((res) => {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => null);
        return cached || (await netPromise);
      }),
    );
    return;
  }

  // Everything else (fonts, icons, manifest): cache first
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      });
    }),
  );
});

self.addEventListener("push", (event) => {
  let payload = {
    title: { ar: "WHOLE", en: "WHOLE" },
    body: { ar: "", en: "" },
    url: "/app",
    tag: "whole",
  };
  try {
    payload = { ...payload, ...event.data.json() };
  } catch (_) {
    /* keep defaults */
  }

  const lang = (self.navigator?.language || "ar").toLowerCase().startsWith("ar") ? "ar" : "en";
  const pick = (v) => (typeof v === "string" ? v : v?.[lang] || v?.en || "");

  event.waitUntil(
    self.registration.showNotification(pick(payload.title), {
      body: pick(payload.body),
      icon: "/assets/icons/icon-192.png",
      badge: "/assets/icons/icon-192.png",
      tag: payload.tag || "whole",
      renotify: true,
      data: { url: payload.url || "/app" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  const target = event.notification?.data?.url || "/app";
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ("focus" in client) {
          client.navigate(target).catch(() => {});
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
