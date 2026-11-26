"use client";
// Opened lessons must open offline even when the page was first loaded before the service worker took control.
// So the page also stores the read-only responses the worker's rules allow (lessons, chapters, concepts).
// The rules come from one file, public/sw-rules.js, shared with the worker and its unit tests.
import { apiBaseUrl, apiFetch } from "@/lib/api";
import { classify } from "../../public/sw-rules.js";

const LESSONS = "lessons-v1";

export async function readFetch<T>(path: string): Promise<T> {
  const data = await apiFetch<T>(path);
  try {
    const url = new URL(apiBaseUrl() + path, location.origin).href;
    if (classify({ url, method: "GET", hasAuth: true, origin: location.origin }) === "api-read" && "caches" in window) {
      const cache = await caches.open(LESSONS);
      await cache.put(url, new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json" } }));
    }
  } catch {
    /* storage full or private mode: the lesson just will not be available offline */
  }
  return data;
}
