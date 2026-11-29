/**
 * Server side of the notes Lens "Ask" box (used only by app/api/lens/route.ts; never shipped to the browser).
 * Gemini answers a student's question about a notes chapter, grounded only in that chapter's own text: the
 * rule data each book carries (<script id="rules">, built by notes-src/book/rules.mjs).
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export type Block = { p: number; s: string; t: string; k: string };
export type Rules = {
  blocks: Block[];
  terms: { n: string; d: number[] }[];
  formulas: { b: number; tex: string; no: string | null; intro: number }[];
  doubts: { b: number; q: string }[];
};
export type Turn = { q: string; a: string };

const BOOK = /^[a-z][a-z0-9-]{1,40}$/;
const rulesCache = new Map<string, Rules | null>();

/** The rule data of a book in public/notes, or null when there is no such book. */
export async function loadRules(book: string, root = process.cwd()): Promise<Rules | null> {
  if (!BOOK.test(book)) return null;
  if (rulesCache.has(book)) return rulesCache.get(book)!;
  let rules: Rules | null = null;
  try {
    const html = await readFile(join(root, "public", "notes", `${book}.html`), "utf8");
    const m = html.match(/<script type="application\/json" id="rules">([\s\S]*?)<\/script>/);
    rules = m ? (JSON.parse(m[1]) as Rules) : null;
  } catch {
    rules = null;
  }
  rulesCache.set(book, rules);
  return rules;
}

const STOP = new Set(
  "the a an of to and or is are in on at by for from with it its this that as be so we what why how does do did can could would should explain tell me about mean means meaning define kya hai hain kyu kyon kaise kaisa matlab batao samjhao ka ki ke ko se mein me ye yeh wo".split(" "),
);
export const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/\$[^$]*\$/g, " ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
const stem = (w: string) => w.slice(0, 6);

/**
 * The chapter text Gemini may use: the selected block, its neighbours, and the blocks that best match the
 * question and selection (keyword overlap, weighted by rarity), with formulas near them. Capped in size.
 */
export function context(rules: Rules, question: string, selection: string, blockId: number | null, maxChars = 3500): { text: string; pages: number[] } {
  const B = rules.blocks;
  const q = new Set(words(question).map(stem));
  const sel = new Set(words(selection).map(stem));
  const df = new Map<string, number>();
  B.forEach((b) => new Set(words(b.t).map(stem)).forEach((w) => df.set(w, (df.get(w) || 0) + 1)));
  const idf = (w: string) => Math.log(1 + B.length / (1 + (df.get(w) || 0)));
  const sel0 = blockId != null ? B[blockId] : undefined;
  const scored = B.map((b, i) => {
    if (!b.t) return [i, 0] as const;
    const bw = new Set(words(b.t).map(stem));
    let s = 0;
    q.forEach((w) => bw.has(w) && (s += idf(w) * 2));
    sel.forEach((w) => bw.has(w) && (s += idf(w)));
    if (sel0 && b.p === sel0.p) s += 0.6;
    if (b.k === "note" || b.k === "how") s += 0.3;
    return [i, s] as const;
  });
  const pick = new Set<number>();
  if (blockId != null && B[blockId]) [blockId - 1, blockId, blockId + 1].forEach((i) => B[i]?.t && pick.add(i));
  scored
    .filter(([, s]) => s > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .forEach(([i]) => pick.add(i));
  const lines: string[] = [];
  let size = 0;
  const pages = new Set<number>();
  for (const i of [...pick].sort((a, b) => a - b)) {
    const b = B[i];
    const f = rules.formulas.filter((x) => x.intro === i || x.b === i + 1).map((x) => `$$${x.tex}$$${x.no ? ` (${x.no})` : ""}`);
    const line = `[page ${b.p}${b.s ? ` · ${b.s}` : ""}] ${b.t}${f.length ? `\n${f.join("\n")}` : ""}`;
    if (size + line.length > maxChars) break;
    lines.push(line);
    size += line.length;
    pages.add(b.p);
  }
  return { text: lines.join("\n\n"), pages: [...pages] };
}

/** The question the Lens sends by itself when it opens: explain the selection. */
export const AUTO_EXPLAIN = "Explain the selected text simply, in this chapter's context.";

export function prompt(chapterText: string, selection: string, question: string, history: Turn[]): string {
  const auto = question === AUTO_EXPLAIN;
  const past = history
    .slice(-3)
    .map((h) => `Student: ${h.q}\nTutor: ${h.a}`)
    .join("\n\n");
  return [
    "You are a clear, patient tutor for Indian Class 11/12 students preparing for JEE and NEET.",
    "Answer using ONLY the chapter text below. Do not use outside facts.",
    "If the chapter text does not contain the answer, say exactly: \"This chapter does not cover that.\" and then, at most, point to the closest idea it does cover.",
    "Start directly with the explanation. No greeting, no filler, no opening like \"Sure\", \"Okay\", \"Arre\", \"Dekho\", \"friend\" or \"let's break it down\". Do not address the student by any name or nickname.",
    auto
      ? "Write in plain, neutral English."
      : "Match the student's own language and tone: if their question is in English, answer in plain English; only if they write in Hinglish or casually, answer the same way.",
    "Keep it short: two or three short paragraphs, or a numbered list of steps (\"1. ...\" on separate lines), at most about 150 words. Use **bold** only for a key term.",
    "Write maths in LaTeX between $...$. Mention the page when it helps (\"see page 3\").",
    "",
    "CHAPTER TEXT:",
    chapterText || "(nothing relevant found)",
    "",
    `THE STUDENT SELECTED: "${selection.slice(0, 400)}"`,
    past ? `\nEARLIER IN THIS CONVERSATION:\n${past}` : "",
    "",
    auto ? "TASK: Explain the selected text simply, in this chapter's context." : `STUDENT'S QUESTION: ${question}`,
  ].join("\n");
}

/**
 * Gemini settings: apps/web/.env.local first; otherwise the repo's own .env (where the API's GEMINI_API_KEY
 * already lives), reading only the GEMINI_ lines from it. Server only.
 */
export async function geminiConfig(env: Record<string, string | undefined> = process.env, root = process.cwd()): Promise<{ key: string; model: string; small: string }> {
  let key = env.GEMINI_API_KEY || "", model = env.GEMINI_MODEL_MAIN || "", small = env.GEMINI_MODEL_SMALL || "";
  if (!key) {
    try {
      const text = await readFile(join(root, "..", "..", ".env"), "utf8");
      for (const line of text.split(/\r?\n/)) {
        const m = /^\s*(GEMINI_API_KEY|GEMINI_MODEL_MAIN|GEMINI_MODEL_SMALL)\s*=\s*(.*?)\s*$/.exec(line);
        if (!m) continue;
        const v = m[2].replace(/^["']|["']$/g, "");
        if (m[1] === "GEMINI_API_KEY") key = v;
        else if (m[1] === "GEMINI_MODEL_MAIN") model ||= v;
        else small ||= v;
      }
    } catch {}
  }
  return { key, model: model || "gemini-3.8-flash", small };
}

/** Very small personal-data guard: an email or a phone number in the question is refused before any AI call. */
export function hasPersonalData(s: string): boolean {
  return /[\w.+-]+@[\w-]+\.[\w.]+/.test(s) || /(?:\+?\d[\s-]?){10,}/.test(s);
}

/** Questions per student: at most `perHour` in any hour and `perDay` per day (kept in this server's memory). */
const usage = new Map<string, number[]>();
export function allow(user: string, now = Date.now(), perHour = 60, perDay = 240): boolean {
  const day = 24 * 3600e3;
  const t = (usage.get(user) || []).filter((x) => now - x < day);
  if (t.length >= perDay || t.filter((x) => now - x < 3600e3).length >= perHour) {
    usage.set(user, t);
    return false;
  }
  t.push(now);
  usage.set(user, t);
  return true;
}

/** The Supabase user id of an access token, checked by Supabase itself (no secret needed). Cached for 5 minutes. */
const userCache = new Map<string, { id: string; until: number }>();
export async function verifyUser(token: string, supabaseUrl: string, anonKey: string, fetchFn: typeof fetch = fetch): Promise<string | null> {
  if (!token || !anonKey) return null;
  const c = userCache.get(token);
  if (c && c.until > Date.now()) return c.id;
  try {
    const r = await fetchFn(`${supabaseUrl}/auth/v1/user`, { headers: { apikey: anonKey, Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (!r.ok) return null;
    const u = (await r.json()) as { id?: string };
    if (!u.id) return null;
    userCache.set(token, { id: u.id, until: Date.now() + 5 * 60e3 });
    return u.id;
  } catch {
    return null;
  }
}

/** A failed Gemini call, with Google's own status and reason (never the key). */
export class GeminiError extends Error {
  constructor(public status: number, public reason: string, message: string) {
    super(message);
  }
}

/** What to tell the student (and the person running the server) for each Gemini failure. */
export function explainGeminiError(e: GeminiError): { status: number; code: string; message: string } {
  const r = `${e.reason} ${e.message}`.toLowerCase();
  if (e.status === 400 && /api.?key|api_key_invalid|key not valid/.test(r))
    return { status: 502, code: "ai_key_invalid", message: "The Gemini key on the server was not accepted. Check GEMINI_API_KEY." };
  if (e.status === 403) return { status: 502, code: "ai_key_forbidden", message: "This Gemini key is not allowed to use the Gemini API. Check the key's project in Google AI Studio." };
  if (e.status === 404) return { status: 502, code: "ai_model_not_found", message: "The Gemini model was not found for this key. Set GEMINI_MODEL_MAIN to a model your key can use." };
  if (e.status === 429) return { status: 429, code: "ai_quota", message: "Gemini's free limit is used up for now. Please try again in a minute." };
  if (e.status === 504) return { status: 504, code: "ai_timeout", message: "Gemini is taking too long to answer right now. Please try again in a moment." };
  if (e.status >= 500) return { status: 502, code: "ai_unavailable", message: `Gemini is busy right now (HTTP ${e.status}${e.reason ? `, ${e.reason}` : ""}). Please try again in a moment.` };
  return { status: 502, code: "ai_unavailable", message: `Gemini could not answer (HTTP ${e.status}). Please try again.` };
}

const GEMINI_BASE = () => (process.env.GEMINI_API_BASE || "https://generativelanguage.googleapis.com").replace(/\/$/, "");

type GeminiChunk = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
};

/**
 * Streams Gemini's answer as plain text chunks. Throws GeminiError before the first byte when Gemini refuses.
 * When Gemini returns nothing (blocked or empty), the stream says so instead of ending silently.
 */
export async function streamGemini(text: string, apiKey: string, model: string, fetchFn: typeof fetch = fetch, startTimeoutMs = 20_000): Promise<ReadableStream<Uint8Array>> {
  // Gemini must start answering within startTimeoutMs; after that the attempt counts as busy (504).
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), startTimeoutMs);
  let r: Response;
  try {
    r = await fetchFn(`${GEMINI_BASE()}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 800 },
      }),
      signal: abort.signal,
    });
  } catch (e) {
    if (abort.signal.aborted) throw new GeminiError(504, "TIMEOUT", `Gemini did not start answering within ${Math.round(startTimeoutMs / 1000)} s`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
  if (!r.ok || !r.body) {
    let reason = "", message = "";
    try {
      const j = (await r.json()) as { error?: { status?: string; message?: string; details?: { reason?: string }[] } };
      reason = j.error?.details?.find((d) => d.reason)?.reason || j.error?.status || "";
      message = j.error?.message || "";
    } catch {}
    throw new GeminiError(r.status, reason, message || `HTTP ${r.status}`);
  }
  const enc = new TextEncoder(), dec = new TextDecoder();
  const reader = r.body.getReader();
  let buf = "", sent = false, finish = "", blocked = "";
  const handle = (line: string, ctrl: ReadableStreamDefaultController<Uint8Array>) => {
    line = line.trim();
    if (!line.startsWith("data:")) return;
    try {
      const j = JSON.parse(line.slice(5)) as GeminiChunk;
      const c = j.candidates?.[0];
      const piece = (c?.content?.parts || []).map((p) => p.text || "").join("");
      if (c?.finishReason) finish = c.finishReason;
      if (j.promptFeedback?.blockReason) blocked = j.promptFeedback.blockReason;
      if (piece) {
        ctrl.enqueue(enc.encode(piece));
        sent = true;
      }
    } catch {}
  };
  return new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          if (buf) handle(buf, ctrl); // the last event may come without a trailing newline
          if (!sent)
            ctrl.enqueue(enc.encode(blocked || finish === "SAFETY" ? "Gemini did not answer this question. Try asking it in other words." : "Gemini gave an empty answer. Please ask again."));
          return ctrl.close();
        }
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          handle(buf.slice(0, nl), ctrl);
          buf = buf.slice(nl + 1);
        }
        if (sent) return; // text is waiting: let the reader take it
      }
    },
    cancel() {
      reader.cancel().catch(() => {});
    },
  });
}

/** Tries the configured model first, then fallbacks when Gemini says a model does not exist for this key. */
let workingModel = "";
export async function streamGeminiWithFallback(
  text: string,
  apiKey: string,
  models: string[],
  fetchFn: typeof fetch = fetch,
  opts: { startTimeoutMs?: number; deadlineMs?: number } = {},
): Promise<ReadableStream<Uint8Array>> {
  const startTimeoutMs = opts.startTimeoutMs ?? 20_000, deadline = Date.now() + (opts.deadlineMs ?? 40_000);
  const left = () => Math.min(startTimeoutMs, deadline - Date.now());
  // The model that worked last time goes first, so a missing model costs one extra call once, not every time.
  // A busy model gets one quick second try before the next model.
  const list = [...new Set([workingModel, ...models].filter((m) => m && models.includes(m)))];
  let last: unknown;
  for (const m of list) {
    try {
      if (left() < 1500) break; // out of time: report the last failure
      let s: ReadableStream<Uint8Array>;
      try {
        s = await streamGemini(text, apiKey, m, fetchFn, left());
      } catch (e) {
        // Only the first model gets a quick second try, and only when it answered busy (not after a timeout).
        if (!(e instanceof GeminiError) || e.status < 500 || e.status === 504 || m !== list[0] || deadline - Date.now() < 3000) throw e;
        await new Promise((r) => setTimeout(r, 700));
        s = await streamGemini(text, apiKey, m, fetchFn, left());
      }
      workingModel = m;
      return s;
    } catch (e) {
      last = e;
      // A missing model, or a busy/overloaded one (5xx): try the next model. Anything else is final.
      if (!(e instanceof GeminiError) || !(e.status === 404 || e.status >= 500)) throw e;
    }
  }
  throw last ?? new GeminiError(504, "TIMEOUT", "No time left to try another model");
}
