/**
 * The one typed client for the Study Twin API (apps/api). Types come from the API's own response
 * models (src/lib/api-types.ts, generated from its OpenAPI schema).
 *
 * - The browser calls same-origin `/api/v1/*`; next.config.ts rewrites it to `${NEXT_PUBLIC_API_URL}/api/v1/*`.
 * - Every call sends `Authorization: Bearer <access token>` of the anonymous Supabase session.
 * - Errors use the API's shared shape `{error: {code, message}}` and become `ApiError`.
 * - 401: the local session is dropped and recreated once, then the call is retried.
 * - 403 `consent_required`: listeners (see `onConsentRequired`) send the student to /consent.
 * - Offline: calls fail fast with code `offline` so screens can say "needs internet".
 * No names, email or phone are ever sent: requests carry only ids, choices and the student's own text.
 */
import type { components } from "./api-types";
import { accessToken, resetSession, SessionError } from "./session";

export type S = components["schemas"];
export type SubjectName = "Physics" | "Chemistry" | "Maths" | "Biology";
/** `mode` and `level` have server defaults (explain, standard). */
/** `note`, `source` and `ai_generated` have server defaults ("", manual, false). */
export type NoteBody = Omit<S["NoteIn"], "note" | "source" | "ai_generated"> & Partial<Pick<S["NoteIn"], "note" | "source" | "ai_generated">>;
export type ExplainBody = Omit<S["ExplainRequest"], "mode" | "level"> & Partial<Pick<S["ExplainRequest"], "mode" | "level">>;

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    /** The request that failed, e.g. "GET /api/v1/consent → 500". Shown in development builds only. */
    public request?: string,
    /** How to fix it, for developers (env names, project ref). Shown in development builds only. */
    public detail?: string,
  ) {
    super(message);
  }
}

/** What a student sees when signing in (or the server's check of the sign-in) fails. Developers get `detail`. */
const SIGN_IN_TROUBLE = "Study Twin could not sign you in just now. Please try again in a few minutes.";
const STUDENT_MESSAGE: Record<string, string> = {
  not_configured: SIGN_IN_TROUBLE,
  no_session: SIGN_IN_TROUBLE,
  anon_disabled: SIGN_IN_TROUBLE,
  bad_anon_key: SIGN_IN_TROUBLE,
  token_rejected: SIGN_IN_TROUBLE,
  supabase_unreachable: "Study Twin could not reach its sign-in service. Check your internet connection and try again.",
};

const BASE = "/api/v1";
const consentListeners = new Set<() => void>();
/** Called when the API answers 403 consent_required. Returns an unsubscribe function. */
export function onConsentRequired(fn: () => void): () => void {
  consentListeners.add(fn);
  return () => consentListeners.delete(fn);
}

function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

async function parseError(res: Response): Promise<ApiError> {
  let code = `http_${res.status}`;
  let message = "Something went wrong. Please try again.";
  // The API always answers JSON. A non-JSON 5xx comes from the Next.js proxy (next.config.ts rewrites
  // /api/v1 to NEXT_PUBLIC_API_URL): the API is not running or the URL is wrong.
  if (res.status >= 500 && !(res.headers.get("content-type") || "").includes("json"))
    return new ApiError(
      res.status,
      "api_unreachable",
      "Study Twin could not reach its server just now. Check your internet connection and try again in a moment.",
    );
  try {
    const body = await res.json();
    if (body?.error?.code) {
      code = body.error.code;
      message = body.error.message || message;
    } else if (Array.isArray(body?.detail)) {
      code = "invalid_request";
      message = "Some details were not accepted. Please check and try again.";
    } else if (typeof body?.detail === "string") {
      message = body.detail === "Not Found" ? "Not found." : body.detail;
      if (res.status === 404) code = "not_found";
    }
  } catch {
    // Not JSON.
  }
  return new ApiError(res.status, code, message);
}

type Query = Record<string, string | number | undefined | null>;
function qs(q?: Query): string {
  if (!q) return "";
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

export async function request<T>(method: string, path: string, body?: unknown, query?: Query, retried = false): Promise<T> {
  if (isOffline()) throw new ApiError(0, "offline", "You're offline. This needs internet.");
  let token: string;
  try {
    token = await accessToken();
  } catch (e) {
    if (e instanceof SessionError) throw new ApiError(0, e.code, STUDENT_MESSAGE[e.code] ?? SIGN_IN_TROUBLE, "Supabase anonymous sign-in", e.message);
    throw new ApiError(0, "offline", "Could not reach the server. Check your internet and try again.");
  }
  let res: Response;
  try {
    res = await fetch(BASE + path + qs(query), {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "offline", "Could not reach the server. Check your internet and try again.", `${method} ${BASE}${path}`);
  }
  if (res.status === 401 && !retried) {
    await resetSession();
    return request<T>(method, path, body, query, true);
  }
  if (!res.ok) {
    const err = await parseError(res);
    err.request = `${method} ${BASE}${path} → ${res.status}`;
    if (res.status === 401)
      Object.assign(err, {
        code: "token_rejected",
        message: STUDENT_MESSAGE.token_rejected,
        detail:
          "The API did not accept the Supabase sign-in token. In the repo's .env, either set SUPABASE_JWT_SECRET to the JWT secret of the Supabase project in NEXT_PUBLIC_SUPABASE_URL (legacy HS256), or leave it empty and set SUPABASE_JWKS_URL=<project URL>/auth/v1/.well-known/jwks.json (newer signing keys). Then restart the API.",
      });
    if (res.status === 403 && err.code === "consent_required") consentListeners.forEach((fn) => fn());
    throw err;
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** GET that answers plain text (the Markdown export). Same sign-in, offline and error handling as `request`. */
async function requestText(path: string, query?: Query): Promise<string> {
  if (isOffline()) throw new ApiError(0, "offline", "You're offline. This needs internet.");
  let token: string;
  try {
    token = await accessToken();
  } catch {
    throw new ApiError(0, "offline", "Could not reach the server. Check your internet and try again.");
  }
  let res: Response;
  try {
    res = await fetch(BASE + path + qs(query), { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  } catch {
    throw new ApiError(0, "offline", "Could not reach the server. Check your internet and try again.");
  }
  if (!res.ok) throw await parseError(res);
  return res.text();
}

const get = <T>(p: string, q?: Query) => request<T>("GET", p, undefined, q);
const post = <T>(p: string, b?: unknown) => request<T>("POST", p, b ?? {});
const put = <T>(p: string, b: unknown) => request<T>("PUT", p, b);
const patch = <T>(p: string, b: unknown) => request<T>("PATCH", p, b);
const del = <T>(p: string) => request<T>("DELETE", p);
const enc = encodeURIComponent;

/** The three kinds of assessment run. The API keeps one route group per kind. */
export type RunKind = S["RunOut"]["kind"];
export const RUN_BASE: Record<RunKind, string> = {
  diagnostic: "/assessment/diagnostics",
  topic_test: "/assessment/tests",
  root_check: "/assessment/root-checks",
};

/* ---------------- identity & consent ---------------- */
export const api = {
  consent: () => get<S["ConsentStatusOut"]>("/consent"),
  giveConsent: (policy_version: string) => post<S["ConsentOut"]>("/consent", { policy_version, ai_processing_acknowledged: true }),
  subjects: () => get<S["SubjectsBody"]>("/subjects"),
  setSubjects: (subjects: SubjectName[]) => put<S["SubjectsBody"]>("/subjects", { subjects }),
  preferences: () => get<S["PreferencesOut"]>("/preferences"),
  setPreferences: (question_frequency: S["PreferencesIn"]["question_frequency"]) => put<S["PreferencesOut"]>("/preferences", { question_frequency }),
  exportData: () => get<unknown>("/me/export"),
  deleteMe: () => del<S["DeleteOut"]>("/me"),

  /* ---------------- content ---------------- */
  /** `subjectSlug` is the lowercase slug the content routes use ("maths", "physics", …). */
  chapters: (subjectSlug: string) => get<S["ChapterList"]>(`/subjects/${enc(subjectSlug)}/chapters`),
  chapter: (id: string) => get<S["ChapterOverview"]>(`/chapters/${enc(id)}`),
  graph: (chapterId: string) => get<S["Graph"]>(`/graph/${enc(chapterId)}`),
  concept: (id: string) => get<S["content_topic__router__ConceptDetail"]>(`/concepts/${enc(id)}`),
  lesson: (conceptId: string) => get<S["Lesson"]>(`/concepts/${enc(conceptId)}/lesson`),

  /* ---------------- explain ---------------- */
  explain: (body: ExplainBody) => post<S["ExplainResponse"]>("/explain", body),

  /* ---------------- notes & search ---------------- */
  addNote: (body: NoteBody) => post<S["NoteOut"]>("/notes", body),
  notes: (q?: { chapter_id?: string; concept_id?: string; kind?: S["NoteOut"]["kind"]; status?: "open" | "resolved"; session_id?: string }) => get<S["NoteList"]>("/notes", q),
  note: (id: string) => get<S["NoteOut"]>(`/notes/${enc(id)}`),
  editNote: (id: string, body: S["NotePatch"]) => patch<S["NoteOut"]>(`/notes/${enc(id)}`, body),
  deleteNote: (id: string) => del<void>(`/notes/${enc(id)}`),
  /** One study session's short note, built by the API from that session's events and notes (no AI). */
  shortNote: (sessionId: string) => get<S["ShortNote"]>(`/sessions/${enc(sessionId)}/short-note`),
  /** The same note as Markdown text, for the Export button. */
  shortNoteMarkdown: (sessionId: string) => requestText(`/sessions/${enc(sessionId)}/short-note`, { format: "markdown" }),
  search: (q: { q: string; subject?: string; chapter_id?: string; type?: string; limit?: number }) => get<S["SearchResponse"]>("/search", q),

  /* ---------------- revision ---------------- */
  due: () => get<S["DueList"]>("/revision/due"),
  refreshers: (q?: { concept_id?: string; session_id?: string }) => get<S["RefresherList"]>("/revision/refreshers", q),
  chapterSet: (chapterId: string, subject?: string) => get<S["ChapterSet"]>(`/revision/chapters/${enc(chapterId)}`, { subject }),
  why: (itemId: string) => get<S["Why"]>(`/revision/why/${enc(itemId)}`),
  review: (body: S["ReviewBody"]) => post<S["ReviewOutcome"]>("/revision/review", body),

  /* ---------------- learner model & diagnosis ---------------- */
  learnerMap: (chapterId?: string) => get<S["MapOut"]>("/learner/map", { chapter_id: chapterId }),
  learnerConcept: (id: string) => get<S["learner_model__schemas__ConceptDetail"]>(`/learner/concepts/${enc(id)}`),
  diagnosis: (chapterId?: string) => get<S["DiagnosisOut"]>("/diagnosis", { chapter_id: chapterId }),
  challengeBelief: (id: string, reason: string) => post<S["BeliefItem"]>(`/diagnosis/beliefs/${enc(id)}/challenge`, { reason }),
  rootCause: (conceptId: string) => get<S["WalkView"]>(`/diagnosis/root-cause/${enc(conceptId)}`),
  chooseRootCause: (conceptId: string, choice: S["ChoiceIn"]["choice"]) => post<S["WalkView"]>(`/diagnosis/root-cause/${enc(conceptId)}/choose`, { choice }),

  /* ---------------- assessment: diagnostic, topic test, root check ---------------- */
  /** POST answers 201 for a new run and 200 when the open one is resumed; both return the run. */
  startDiagnostic: (body: S["DiagnosticStartIn"]) => post<S["RunOut"]>("/assessment/diagnostics", body),
  startTest: (body: S["TestStartIn"]) => post<S["RunOut"]>("/assessment/tests", body),
  startRootCheck: (conceptId: string) => post<S["RunOut"]>("/assessment/root-checks", { concept_id: conceptId }),
  run: (kind: RunKind, id: string) => get<S["RunOut"]>(`${RUN_BASE[kind]}/${enc(id)}`),
  answer: (kind: RunKind, id: string, body: S["AnswerIn"]) => post<S["AnswerOut"]>(`${RUN_BASE[kind]}/${enc(id)}/answers`, body),
  /** Only diagnostics can skip a question. */
  skip: (id: string, questionId: string) => post<S["SkipOut"]>(`/assessment/diagnostics/${enc(id)}/skip`, { question_id: questionId }),
  finish: (kind: RunKind, id: string) => post<S["RunOut"]>(`${RUN_BASE[kind]}/${enc(id)}/finish`),
  openRuns: () => get<S["OpenRuns"]>("/assessment/runs/in-progress"),

  /* ---------------- interactive visuals ---------------- */
  visualBlock: (blockId: string) => get<S["InteractiveBlockOut"]>(`/visuals/blocks/${enc(blockId)}`),
  visualPlan: (blockId: string) => get<S["PlanOut"]>(`/visuals/blocks/${enc(blockId)}/plan`),
  conceptMap: (q: { chapter_id?: string; subject?: string }) => get<S["ConceptMapOut"]>("/visuals/concept-map", q),

  /* ---------------- study timer, events, reports ---------------- */
  startSession: (body: S["StartBody"]) => post<S["SessionView"]>("/sessions", body),
  currentSession: () => get<{ session: S["SessionView"] | null }>("/sessions/current"),
  pauseSession: (id: string) => post<S["SessionView"]>(`/sessions/${enc(id)}/pause`),
  resumeSession: (id: string) => post<S["SessionView"]>(`/sessions/${enc(id)}/resume`),
  endSession: (id: string, outcome: "completed" | "interrupted") => post<S["SessionView"]>(`/sessions/${enc(id)}/end`, { outcome }),
  events: (body: S["EventBatch"]) => post<S["BatchResult"]>("/events", body),
  /** One chapter-quiz run (answers with their timing). The server writes the quiz events. */
  quizRun: (body: S["QuizRunIn"]) => post<S["QuizRunOut"]>("/behaviour/quiz-run", body),
  /** Counts and durations of what the student did in one chapter (notes pages and quiz). */
  behaviourProfile: (chapterId: string) => get<S["BehaviourProfile"]>("/behaviour/profile", { chapter_id: chapterId }),
  /** Notes pages opened out of pages in the book, for every chapter (the progress bars). */
  behaviourCoverage: () => get<S["CoverageOut"]>("/behaviour/coverage"),
  /** Hints for one chapter against the student's own pace, with the numbers behind them. */
  behaviourFlags: (chapterId: string) => get<S["FlagsOut"]>("/behaviour/flags", { chapter_id: chapterId }),
  report: (body: S["ReportBody"]) => post<S["ReportFiledOut"]>("/reports", body),
};

/** Learning signals, sent in small batches with an idempotency key. Never blocks the screen. */
let queue: S["EventBatch"]["events"] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
export function sendEvent(ev: S["EventBatch"]["events"][number]): void {
  queue.push({ occurred_at: new Date().toISOString(), ...ev });
  clearTimeout(timer);
  timer = setTimeout(flushEvents, queue.length >= 20 ? 0 : 3000);
}
/** Drops every queued signal and the pending send. Called when the student signs out or deletes their data, so
 * the old account's signals are never sent with the next (new anonymous) session. */
export function clearEvents(): void {
  clearTimeout(timer);
  timer = undefined;
  queue = [];
}
export async function flushEvents(): Promise<void> {
  if (!queue.length || isOffline()) return;
  const events = queue.slice(0, 50);
  queue = queue.slice(50);
  const idempotency_key = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()) + Math.random();
  try {
    await api.events({ idempotency_key, events });
  } catch {
    // Signals are best effort; never bother the student about them.
  }
}
