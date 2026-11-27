"use client";

import { useEffect } from "react";

/** Registers /sw.js in production builds only, so dev never serves stale pages. */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // Not fatal: the app works online without it.
    });
  }, []);
  return null;
}
