/*
 * Study Twin service worker: keeps the app shell readable offline.
 * Rules (PRD 4.10): never cache API calls, answer keys, graded responses or sign-in tokens.
 * Only same-origin GET requests without an Authorization header are ever cached, and never /api/*.
 */
const VERSION = "v4";
const SHELL_CACHE = `studytwin-shell-${VERSION}`;
const SHELL = ["/", "/subjects", "/subjects/physics", "/home", "/learn", "/notes", "/revision", "/progress", "/timer", "/settings", "/consent", "/hero.webp", "/icons/icon-192.png"];
// Pages opened later (lessons, chapters) are kept too, network first; their text is kept by the app in localStorage.
// At most this many of them, oldest dropped first, so the cache cannot grow without end.
const MAX_PAGES = 40;

function cacheShell() {
  return caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL));
}

self.addEventListener("install", (event) => {
  event.waitUntil(cacheShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// "Sign out of this phone" and "Delete my data" delete every cache (src/lib/wipe.ts), then ask for the shell
// again, so the app keeps opening offline. The shell holds only public pages and files.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "recache-shell") event.waitUntil(cacheShell().catch(() => {}));
});

function cacheable(request) {
  if (request.method !== "GET") return false;
  if (request.headers.has("Authorization")) return false;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false; // fonts, the three.js CDN and Supabase are not ours to keep
  if (url.pathname.startsWith("/api/")) return false; // the API (proxied on this origin) and the Lens route
  return true;
}

/** One cache entry per page: the query (?page=3, ?chapter=…) is read by the app in the browser, not by the server. */
function pageKey(url) {
  return url.origin + url.pathname;
}

async function keepPage(key, res) {
  const c = await caches.open(SHELL_CACHE);
  await c.put(key, res);
  const shell = new Set(SHELL.map((p) => self.location.origin + p));
  // Pages are the entries that are not build files, not files with an extension, and not part of the shell.
  const extra = (await c.keys()).filter((r) => {
    const u = new URL(r.url);
    return !u.pathname.startsWith("/_next/") && !/\.\w+$/.test(u.pathname) && !shell.has(pageKey(u));
  });
  // keys() lists entries in the order they were added, so the first ones are the oldest.
  await Promise.all(extra.slice(0, Math.max(0, extra.length - MAX_PAGES)).map((r) => c.delete(r)));
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (!cacheable(request)) return;
  const url = new URL(request.url);

  // Build output and images never change under the same URL: cache first.
  if (url.pathname.startsWith("/_next/static/") || /\.(webp|png|svg|ico|woff2)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.put(request, copy)));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Pages: network first, cached copy when offline.
  if (request.mode === "navigate") {
    const key = pageKey(url);
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok && !res.redirected) {
            const copy = res.clone();
            event.waitUntil(keepPage(key, copy).catch(() => {}));
          }
          return res;
        })
        .catch(() => caches.match(key).then((hit) => hit || caches.match("/"))),
    );
  }
});
