/* Kashkoul service worker.
   Install precaches the home page, the entry pages linked from it and the shell,
   so an offline open shows real notes instead of a dead end. Pages stay
   network-first: a new entry appears as soon as there is a connection, and the
   cache is only the answer when the network is not. Hashed build assets and
   icons are cache-first because their names change when they do. */

const VERSION = "kashkoul-v2";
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
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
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
