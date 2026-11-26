// Cache rules shared by the service worker (importScripts) and the unit tests.
// PRD 4.9: never cache answer keys, graded responses, sign-in tokens, tests, explanations or search.
(function (root) {
  var API_READ = [
    /^\/api\/v1\/concepts\/[^/]+\/lesson$/,
    /^\/api\/v1\/concepts\/[^/]+$/,
    /^\/api\/v1\/chapters\/[^/]+$/,
    /^\/api\/v1\/subjects\/[^/]+\/chapters$/,
  ];

  /**
   * Returns "never" | "api-read" | "static" | "shell".
   * input: { url, method, hasAuth, origin }
   */
  function classify(input) {
    if (input.method !== "GET") return "never";
    var url = new URL(input.url);
    if (url.pathname.indexOf("/api/") === 0) {
      for (var i = 0; i < API_READ.length; i++) if (API_READ[i].test(url.pathname)) return "api-read";
      return "never";
    }
    if (url.origin !== input.origin) return "never";
    if (url.pathname.indexOf("/_next/static/") === 0) return "static";
    if (/^\/icons\//.test(url.pathname) || url.pathname === "/manifest.webmanifest") return "static";
    if (url.pathname === "/sw.js" || url.pathname === "/sw-rules.js") return "never";
    return "shell";
  }

  var api = { classify: classify };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.swRules = api;
})(typeof self !== "undefined" ? self : this);
