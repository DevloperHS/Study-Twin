"use client";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { readFetch } from "@/lib/offline-cache";
import type { components } from "@/lib/api/schema";

type S = components["schemas"];

export type ConsentStatus = S["ConsentStatusOut"];
export type ChapterList = S["ChapterList"];
export type ChapterOverview = S["ChapterOverview"];
export type ConceptDetail = S["content_topic__router__ConceptDetail"];
export type Lesson = S["Lesson"];
export type LessonBlock = S["BlockOut"];
export type Preferences = S["PreferencesOut"];
export type SessionView = S["SessionView"];
export type SubjectName = S["SubjectsBody"]["subjects"][number];

export const ALL_SUBJECTS: SubjectName[] = ["Physics", "Chemistry", "Maths", "Biology"];

export const keys = {
  consent: ["consent"] as const,
  subjects: ["subjects"] as const,
  preferences: ["preferences"] as const,
  chapters: (subject: string) => ["chapters", subject] as const,
  chapter: (id: string) => ["chapter", id] as const,
  concept: (id: string) => ["concept", id] as const,
  lesson: (id: string) => ["lesson", id] as const,
  session: ["session", "current"] as const,
};

export const useConsent = () =>
  useQuery({ queryKey: keys.consent, queryFn: () => apiFetch<ConsentStatus>("/api/v1/consent") });

export const useSubjects = () =>
  useQuery({ queryKey: keys.subjects, queryFn: () => apiFetch<S["SubjectsBody"]>("/api/v1/subjects") });

export const usePreferences = () =>
  useQuery({ queryKey: keys.preferences, queryFn: () => apiFetch<Preferences>("/api/v1/preferences") });

// The content tables store the subject in lower case; the student's subject list is capitalised.
export const useChapters = (subject: string) =>
  useQuery({
    queryKey: keys.chapters(subject),
    queryFn: () => readFetch<ChapterList>(`/api/v1/subjects/${encodeURIComponent(subject.toLowerCase())}/chapters`),
  });

export const useChapter = (id: string | null) =>
  useQuery({
    queryKey: keys.chapter(id ?? ""),
    queryFn: () => readFetch<ChapterOverview>(`/api/v1/chapters/${id}`),
    enabled: !!id,
  });

export const useConcept = (id: string | null) =>
  useQuery({
    queryKey: keys.concept(id ?? ""),
    queryFn: () => readFetch<ConceptDetail>(`/api/v1/concepts/${id}`),
    enabled: !!id,
  });

export type DueItem = {
  concept_id: string;
  name: string;
  chapter: string;
  subject: string;
  state: string;
  reason: string;
};

export const useDue = () =>
  useQuery({ queryKey: ["due"], queryFn: () => apiFetch<{ items: DueItem[] }>("/api/v1/revision/due") });

export type ConceptState = "not_seen" | "shaky" | "understood" | "solid";

export const STATE_LABEL: Record<ConceptState, string> = {
  not_seen: "Not seen",
  shaky: "Shaky",
  understood: "Understood",
  solid: "Solid",
};

/** The student's state for one concept (learner model). A concept with no evidence is Not seen. */
export const useConceptState = (id: string) =>
  useQuery({
    queryKey: ["concept-state", id],
    queryFn: () => apiFetch<{ state: ConceptState }>(`/api/v1/learner/concepts/${id}`),
  });

export type MapConcept = S["ConceptStatus"];
export type MapOut = S["MapOut"];

/** Every concept the student has met or could meet, with its state (learner model). */
export const useLearnerMap = () =>
  useQuery({ queryKey: ["learner-map"], queryFn: () => apiFetch<S["MapOut"]>("/api/v1/learner/map") });

export const useLesson = (id: string | null) =>
  useQuery({
    queryKey: keys.lesson(id ?? ""),
    queryFn: () => readFetch<Lesson>(`/api/v1/concepts/${id}/lesson`),
    enabled: !!id,
  });
