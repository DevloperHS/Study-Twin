"use client";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import type { components } from "@/lib/api/schema";

type S = components["schemas"];
export type SearchResponse = S["SearchResponse"];
export type SearchResult = S["SearchResult"];
type ResultType = SearchResult["type"];

export const TYPE_LABEL: Record<ResultType, string> = {
  note: "Your note",
  concept: "Topic",
  explanation: "Lesson text",
  mistake: "Your mistake",
};

/** A search needs at least two characters; shorter text is not sent. */
export function cleanQuery(raw: string): string | null {
  const q = raw.trim();
  return q.length >= 2 ? q : null;
}

/** Where a result opens. Notes open the notes list; everything else opens its lesson or chapter. */
export function resultHref(r: { type: ResultType; link: SearchResult["link"] }): string | null {
  if (r.type === "note") return "/notes";
  if (r.link.concept_id) return `/lesson?c=${r.link.concept_id}`;
  if (r.link.chapter_id) return `/chapter?id=${r.link.chapter_id}`;
  return null;
}

export const useSearch = (q: string | null) =>
  useQuery({
    queryKey: ["search", q],
    enabled: q !== null,
    staleTime: 0,
    queryFn: () => apiFetch<SearchResponse>(`/api/v1/search?q=${encodeURIComponent(q ?? "")}&limit=20`),
  });
