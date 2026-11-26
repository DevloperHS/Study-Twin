/*
 * Study Twin service worker: keeps the app shell readable offline.
 * Rules (PRD 4.10): never cache API calls, answer keys, graded responses or sign-in tokens.
 * Only same-origin GET requests without an Authorization header are ever cached.
 */
const VERSION = "v3";
const SHELL_CACHE = `studytwin-shell-${VERSION}`;
const SHELL = ["/", "/subjects", "/subjects/physics", "/home", "/learn", "/notes", "/revision", "/progress", "/timer", "/settings", "/consent", "/hero.webp", "/icons/icon-192.png"];
// Lesson pages are kept when opened (network first); their text is kept by the app in localStorage.

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function cacheable(request) {
  if (request.method !== "GET") return false;
  if (request.headers.has("Authorization")) return false;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false; // the API lives on another origin
  if (url.pathname.startsWith("/api/")) return false;
  return true;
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
            if (res.ok) caches.open(SHELL_CACHE).then((c) => c.put(request, res.clone()));
            return res;
          }),
      ),
    );
    return;
  }

  // Pages: network first, cached copy when offline.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((c) => c.put(request, copy));
          }
          return res;
        })
        .catch(() => caches.match(request).then((hit) => hit || caches.match("/"))),
    );
  }
});
