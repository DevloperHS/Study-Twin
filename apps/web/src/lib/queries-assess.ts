"use client";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { pickSessionId } from "@/lib/assess";
import type { components } from "@/lib/api/schema";
import { storedSession } from "@/lib/session-id";

type S = components["schemas"];

export type Diagnosis = S["DiagnosisOut"];
export type BeliefItem = S["BeliefItem"];
export type RefresherList = S["RefresherList"];
export type Why = S["Why"];
export type ChapterSet = S["ChapterSet"];
export type OpenRuns = S["OpenRuns"];

export const useOpenRuns = () =>
  useQuery({ queryKey: ["open-runs"], queryFn: () => apiFetch<OpenRuns>("/api/v1/assessment/runs/in-progress"), staleTime: 0 });

export const useDiagnosis = () => useQuery({ queryKey: ["diagnosis"], queryFn: () => apiFetch<Diagnosis>("/api/v1/diagnosis") });

export const useWhy = (conceptId: string, enabled: boolean) =>
  useQuery({ queryKey: ["why", conceptId], queryFn: () => apiFetch<Why>(`/api/v1/revision/why/${conceptId}`), enabled });

export const useChapterSet = (chapter: string | null, subject: string | null) =>
  useQuery({
    queryKey: ["chapter-set", chapter, subject],
    queryFn: () =>
      apiFetch<ChapterSet>(`/api/v1/revision/chapters/${encodeURIComponent(chapter ?? "")}${subject ? `?subject=${encodeURIComponent(subject)}` : ""}`),
    enabled: !!chapter,
  });

/** The study session refreshers are counted against: the running one, else the last one started on this device. */
export function useSessionId(): { id: string | null; ready: boolean } {
  const current = useQuery({
    queryKey: ["session", "current"],
    queryFn: () => apiFetch<{ session: { id: string } | null }>("/api/v1/sessions/current"),
  });
  const ready = !current.isPending;
  return { id: pickSessionId(current.data?.session?.id ?? null, ready ? storedSession() : null), ready };
}

export const useRefreshers = (conceptId: string | null, sessionId: string | null) =>
  useQuery({
    queryKey: ["refreshers", conceptId, sessionId],
    queryFn: () => apiFetch<RefresherList>(`/api/v1/revision/refreshers?concept_id=${conceptId}&session_id=${sessionId}`),
    enabled: !!conceptId && !!sessionId,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });
