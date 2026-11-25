"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { ApiFailure, configureApi } from "@/lib/api";
import { getAccessToken } from "@/lib/auth";
import { captureInstallPrompt } from "@/lib/install-event";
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
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            retry: (count, error) => !(error instanceof ApiFailure && error.status !== 0 && error.status < 500) && count < 1,
          },
        },
      }),
  );

  useEffect(() => {
    const stop = captureInstallPrompt();
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js")
        .then(() => navigator.serviceWorker.ready)
        .then((reg) => {
          const loaded = performance
            .getEntriesByType("resource")
            .map((e) => e.name)
            .filter((n) => n.startsWith(location.origin + "/_next/static/"));
          const pages = ["/", "/lesson", "/chapter", "/notes", "/timer", "/settings", "/welcome", "/signin"];
          reg.active?.postMessage({ type: "precache", urls: [...pages.map((p) => location.origin + p), ...loaded] });
        })
        .catch(() => undefined);
    }
    return stop;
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
