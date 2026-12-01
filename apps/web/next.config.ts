import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";
const isProd = process.env.NODE_ENV === "production";

/** The Supabase project the browser signs in with (src/lib/session.ts uses the same URL; dev has a fallback). */
function supabaseOrigin(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || (isProd ? "" : "https://ewxqfduojkefwbxperjo.supabase.co");
  try {
    return url ? new URL(url).origin : "";
  } catch {
    return "";
  }
}

const csp = (rules: string[]) => rules.join("; ");

/**
 * Content Security Policy, without nonces (node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md,
 * "Without Nonces"). Why it is not stricter:
 * - script-src needs 'unsafe-inline': nonces need every page rendered per request, which would turn off the
 *   prerendered pages of cacheComponents and the offline shell; Next.js inlines its bootstrap scripts.
 * - style-src needs 'unsafe-inline': KaTeX and React set inline style attributes.
 * It still blocks scripts, frames, plugins and connections to any other origin, <base> hijacking and
 * cross-site form posts. The API is reached through the same-origin /api/v1 proxy, so connect-src only adds Supabase.
 */
const APP_CSP = csp([
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self' ${supabaseOrigin()}`.trim(),
  "frame-src 'self'",
  "media-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
]);

/**
 * The static notes books in public/notes/*.html: three.js from cdnjs and Google Fonts, inline scripts and
 * handlers, and the Lens (same-origin /api/lens). They may be framed only by this site (the reader).
 */
const NOTES_CSP = csp([
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "media-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
]);

/** Features the app never uses are turned off for it and anything it frames. */
const PERMISSIONS = "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=(), bluetooth=(), hid=(), browsing-topics=()";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // The proxy to the API waits up to a minute (the default is 30 s), so a slow database call is not turned into an error.
  experimental: { proxyTimeout: 60_000 },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // The browser calls same-origin /api/v1/*; this forwards it to the API, so the API needs no CORS change.
  async rewrites() {
    const api = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");
    return [{ source: "/api/v1/:path*", destination: `${api}/api/v1/:path*` }];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: PERMISSIONS },
          { key: "Content-Security-Policy", value: APP_CSP },
          // HTTPS only, for a year, in production builds (browsers ignore it on plain-http localhost).
          ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
        ],
      },
      {
        // In-app notes are shown in an iframe by the reader on this same site, and nowhere else.
        // Listed after the rule above, so these values win for /notes/*.
        source: "/notes/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: NOTES_CSP },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;
