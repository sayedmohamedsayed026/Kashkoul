/* Kashkoul service worker.
   Install precaches the home page, the entry pages linked from it and the shell,
   so an offline open shows real notes instead of a dead end. Pages stay
   network-first: a new entry appears as soon as there is a connection, and the
   cache is only the answer when the network is not. Hashed build assets and
   icons are cache-first because their names change when they do.
   It is also the thing a push notification arrives at: the browser hands the
   payload here, and this worker shows it. */

const VERSION = "kashkoul-v3";
/* Not part of the version rotation: the last notification received survives an
   update, so the notifications page can still say what arrived. */
const PUSH_CACHE = "kashkoul-push";
const LAST_PUSH = "/__last-push";
const SHELL = [
  "/",
  "/about",
  "/offline",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
];
const MAX_ENTRIES = 40;

async function put(cache, url) {
  try {
    const response = await fetch(url, { cache: "reload" });
    if (response.ok) await cache.put(url, response);
    return response.ok;
  } catch {
    return false;
  }
}

/* The worker is static, so the entry list comes from the home page itself. */
async function precacheEntries(cache) {
  try {
    const response = await fetch("/", { cache: "reload" });
    if (!response.ok) return 0;
    const html = await response.clone().text();
    await cache.put("/", response);

    const hrefs = [...html.matchAll(/href="(\/n\/[^"#?]+)"/g)].map((match) => match[1]);
    const unique = [...new Set(hrefs)].slice(0, MAX_ENTRIES);
    const done = await Promise.all(unique.map((href) => put(cache, href)));
    return done.filter(Boolean).length;
  } catch {
    return 0;
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(VERSION);
      // One URL failing must not fail the whole install.
      await Promise.all(SHELL.map((url) => put(cache, url)));
      await precacheEntries(cache);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== VERSION && key !== PUSH_CACHE).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          // Never keep an error page as the offline copy of a page.
          if (response.ok) {
            const copy = response.clone();
            const cache = await caches.open(VERSION);
            await cache.put(request, copy);
          }
          return response;
        } catch {
          const cached = await caches.match(request);
          if (cached) return cached;
          return (await caches.match("/offline")) || Response.error();
        }
      })(),
    );
    return;
  }

  const cacheFirst =
    url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/");

  if (cacheFirst) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(VERSION).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
  }
});


/* ---------- push notifications ---------- */

/* Remember what arrived, then show it. The remember step is what lets the
   notifications page say "the last one reached this device", which is the
   difference between "it was sent" and "it arrived". */
async function remember(payload) {
  try {
    const cache = await caches.open(PUSH_CACHE);
    const body = JSON.stringify({ ...payload, at: new Date().toISOString() });
    await cache.put(LAST_PUSH, new Response(body, { headers: { "content-type": "application/json" } }));
  } catch {
    // A full or unavailable cache must never swallow the notification itself.
  }
}

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : "" };
  }

  const title = payload.title || "كشكول";
  const options = {
    body: payload.body || "",
    icon: "/icons/icon-192.png",
    badge: "/icons/icon-192.png",
    lang: "ar",
    dir: "rtl",
    tag: payload.tag || "kashkoul",
    renotify: false,
    data: { url: payload.url || "/" },
  };

  event.waitUntil(
    (async () => {
      await remember(payload);
      await self.registration.showNotification(title, options);
    })(),
  );
});

/* A tap opens the page the notification is about, in a tab that already exists
   when there is one, instead of stacking a second copy of the site. */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "/";

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        await client.focus();
        if ("navigate" in client) {
          try {
            await client.navigate(target);
          } catch {
            // A client that refuses to navigate still got focus, which is enough.
          }
        }
        return;
      }
      await self.clients.openWindow(target);
    })(),
  );
});
