import type { NextConfig } from "next";

// With NEXT_PUBLIC_API_URL set, the browser calls the API directly (the API must allow this origin with CORS).
// With it empty, the browser calls /api/v1/* on this origin and Next forwards it to API_INTERNAL_URL.
const proxyTarget = process.env.NEXT_PUBLIC_API_URL ? null : (process.env.API_INTERNAL_URL ?? "http://127.0.0.1:8000");

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async rewrites() {
    return proxyTarget ? [{ source: "/api/v1/:path*", destination: `${proxyTarget}/api/v1/:path*` }] : [];
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/sw-rules.js",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
    ];
  },
};

export default config;
