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

export function prompt(chapterText: string, selection: string, question: string, history: Turn[]): string {
  const past = history
    .slice(-3)
    .map((h) => `Student: ${h.q}\nTutor: ${h.a}`)
    .join("\n\n");
  return [
    "You are a patient tutor for Indian Class 11/12 students preparing for JEE and NEET.",
    "Answer the student's question using ONLY the chapter text below. Do not use outside facts.",
    "If the chapter text does not contain the answer, say exactly: \"This chapter does not cover that.\" and then, at most, point to the closest idea it does cover.",
    "Write simply and clearly, like explaining to a friend: short paragraphs or a few steps, at most about 150 words.",
    "Write maths in LaTeX between $...$. Mention the page when it helps (\"see page 3\").",
    "The student may write in English or Hinglish; answer in the same style.",
    "",
    "CHAPTER TEXT:",
    chapterText || "(nothing relevant found)",
    "",
    `THE STUDENT SELECTED: "${selection.slice(0, 400)}"`,
    past ? `\nEARLIER IN THIS CONVERSATION:\n${past}` : "",
    "",
    `STUDENT'S QUESTION: ${question}`,
  ].join("\n");
}

/**
 * Gemini settings: apps/web/.env.local first; otherwise the repo's own .env (where the API's GEMINI_API_KEY
 * already lives), reading only the GEMINI_ lines from it. Server only.
 */
export async function geminiConfig(env: Record<string, string | undefined> = process.env, root = process.cwd()): Promise<{ key: string; model: string }> {
  let key = env.GEMINI_API_KEY || "", model = env.GEMINI_MODEL_MAIN || "";
  if (!key) {
    try {
      const text = await readFile(join(root, "..", "..", ".env"), "utf8");
      for (const line of text.split(/\r?\n/)) {
        const m = /^\s*(GEMINI_API_KEY|GEMINI_MODEL_MAIN)\s*=\s*(.*?)\s*$/.exec(line);
        if (!m) continue;
        const v = m[2].replace(/^["']|["']$/g, "");
        if (m[1] === "GEMINI_API_KEY") key = v;
        else if (!model) model = v;
      }
    } catch {}
  }
  return { key, model: model || "gemini-3.8-flash" };
}

/** Very small personal-data guard: an email or a phone number in the question is refused before any AI call. */
export function hasPersonalData(s: string): boolean {
  return /[\w.+-]+@[\w-]+\.[\w.]+/.test(s) || /(?:\+?\d[\s-]?){10,}/.test(s);
}

/** Questions per student: at most `perHour` in any hour and `perDay` per day (kept in this server's memory). */
const usage = new Map<string, number[]>();
export function allow(user: string, now = Date.now(), perHour = 30, perDay = 120): boolean {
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

/** Streams Gemini's answer as plain text chunks. */
export async function streamGemini(text: string, apiKey: string, model: string, fetchFn: typeof fetch = fetch): Promise<ReadableStream<Uint8Array>> {
  const r = await fetchFn(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text }] }],
      generationConfig: { temperature: 0.3, maxOutputTokens: 600 },
    }),
  });
  if (!r.ok || !r.body) throw new Error(`gemini ${r.status}`);
  const enc = new TextEncoder(), dec = new TextDecoder();
  const reader = r.body.getReader();
  let buf = "";
  return new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      const { done, value } = await reader.read();
      if (done) return ctrl.close();
      buf += dec.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith("data:")) continue;
        try {
          const j = JSON.parse(line.slice(5)) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
          const piece = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
          if (piece) ctrl.enqueue(enc.encode(piece));
        } catch {}
      }
    },
    cancel() {
      reader.cancel().catch(() => {});
    },
  });
}
