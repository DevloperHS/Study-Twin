/* Study Twin service worker (hand written, PRD 4.4 and 4.9).
 *
 * Caches: the app shell (pages and static files) and OPENED lessons and chapters.
 * Never caches: answer keys, graded responses, tests, explanations, search, sign-in tokens
 * (see sw-rules.js, which the unit tests cover).
 */
importScripts("/sw-rules.js");

var SHELL = "shell-v1";
var STATIC = "static-v1";
var LESSONS = "lessons-v1";
var KEEP = [SHELL, STATIC, LESSONS];

self.addEventListener("install", function () {
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (names) {
        return Promise.all(
          names
            .filter(function (n) { return KEEP.indexOf(n) === -1; })
            .map(function (n) { return caches.delete(n); })
        );
      })
      .then(function () { return self.clients.claim(); })
  );
});

function classify(request) {
  return self.swRules.classify({
    url: request.url,
    method: request.method,
    hasAuth: request.headers.has("authorization"),
    origin: self.location.origin,
  });
}

// A page is stored once per path, so /lesson?c=1 and /lesson?c=2 share one shell.
function pageKey(urlString) {
  var u = new URL(urlString);
  return u.origin + u.pathname;
}

function networkFirst(request, cacheName, key) {
  return fetch(request)
    .then(function (response) {
      if (response && response.ok) {
        var copy = response.clone();
        caches.open(cacheName).then(function (c) { return c.put(key, copy); });
      }
      return response;
    })
    .catch(function () {
      return caches.match(key, { cacheName: cacheName }).then(function (hit) {
        return hit || Response.error();
      });
    });
}

function cacheFirst(request) {
  return caches.match(request, { cacheName: STATIC }).then(function (hit) {
    if (hit) return hit;
    return fetch(request).then(function (response) {
      if (response && response.ok) {
        var copy = response.clone();
        caches.open(STATIC).then(function (c) { return c.put(request, copy); });
      }
      return response;
    });
  });
}

self.addEventListener("fetch", function (event) {
  var request = event.request;
  var kind = classify(request);
  if (kind === "never") return; // the browser handles it, nothing is stored

  if (kind === "static") {
    event.respondWith(cacheFirst(request));
  } else if (kind === "api-read") {
    // The URL is the key. The Authorization header goes to the network but is never stored.
    event.respondWith(networkFirst(request, LESSONS, request.url));
  } else if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, SHELL, pageKey(request.url)));
  }
  // Anything else (Next.js data requests) goes straight to the network.
});

// The page tells us what it already loaded before this worker took control, plus the main routes,
// so the shell works offline even for files fetched before the first activation. Each page's script and
// style files are cached too, otherwise a page nobody opened yet would show its HTML but never start.
var ASSET = /\/_next\/static\/[A-Za-z0-9_\-.\/%~]+\.(?:js|css)/g;

function cacheStatic(url) {
  var request = new Request(url);
  return caches.open(STATIC).then(function (c) {
    return c.match(request).then(function (hit) {
      if (hit) return;
      return fetch(request).then(function (r) { if (r.ok) return c.put(request, r); });
    });
  });
}

function precachePage(url) {
  var request = new Request(url, { headers: { Accept: 'text/html' } });
  return fetch(request).then(function (r) {
    if (!r.ok) return;
    var copy = r.clone();
    return caches.open(SHELL).then(function (c) { return c.put(pageKey(request.url), copy); }).then(function () {
      return r.text();
    }).then(function (html) {
      var found = html.match(ASSET) || [];
      var unique = found.filter(function (u, i) { return found.indexOf(u) === i; });
      return Promise.all(unique.map(function (u) { return cacheStatic(self.location.origin + u); }));
    });
  });
}

self.addEventListener('message', function (event) {
  if (!event.data || event.data.type !== 'precache') return;
  var urls = event.data.urls || [];
  event.waitUntil(
    Promise.all(
      urls.map(function (url) {
        var path = new URL(url, self.location.origin).pathname;
        if (path.indexOf('/_next/static/') === 0) return cacheStatic(url);
        if (!/\.[a-z0-9]+$/i.test(path)) return precachePage(url);
      })
    ).catch(function () { /* offline: nothing to do */ })
  );
});
