"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { ApiFailure, configureApi } from "@/lib/api";
import { getAccessToken } from "@/lib/auth";
import { useOnline } from "@/lib/online";

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL ?? "", getToken: getAccessToken });

function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className="bg-black px-5 py-2 text-center text-sm text-white">
      You are offline. Opened lessons and saved notes can be read. Tests, grading, AI explanations and search need
      internet.
    </div>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          // Always try the request: when it cannot be made the screen shows its own offline message
          // (the default would pause the query forever and leave "Loading" on screen).
          mutations: { networkMode: "always" },
          queries: {
            networkMode: "always",
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            retry: (count, error) => !(error instanceof ApiFailure && error.status !== 0 && error.status < 500) && count < 1,
          },
        },
      }),
  );

  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
      // Storing the shell for offline use waits until the screen is loaded and quiet, so it never competes with it on a slow link.
      const precache = () =>
        navigator.serviceWorker.ready
          .then((reg) => {
            const loaded = performance
              .getEntriesByType("resource")
              .map((e) => e.name)
              .filter((n) => n.startsWith(location.origin + "/_next/static/"));
            const pages = ["/", "/lesson", "/chapter", "/notes", "/search", "/timer", "/settings", "/welcome", "/signin"];
            reg.active?.postMessage({ type: "precache", urls: [...pages.map((p) => location.origin + p), ...loaded] });
          })
          .catch(() => undefined);
      const later = () => window.setTimeout(precache, 2000);
      if (document.readyState === "complete") later();
      else window.addEventListener("load", later, { once: true });
    }
  }, []);

  return (
    <QueryClientProvider client={client}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:p-3"
      >
        Skip to content
      </a>
      <OfflineBanner />
      {children}
    </QueryClientProvider>
  );
}
