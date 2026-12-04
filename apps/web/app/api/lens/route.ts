/**
 * POST /api/lens: the notes Lens "Ask" box. Gemini answers a question about the text the student selected,
 * grounded only in that chapter's own text (src/lib/lens-server.ts). The Gemini key stays on this server
 * (GEMINI_API_KEY in apps/web/.env.local or the repo's .env, never NEXT_PUBLIC_). The student must be signed in (their anonymous
 * Supabase session); questions are limited per student; personal data is refused before any AI call.
 * The answer streams back as plain text and is labelled "AI explanation" in the Lens.
 */
import {
  allow,
  context,
  explainGeminiError,
  GeminiError,
  geminiConfig,
  hasPersonalData,
  loadRules,
  prompt,
  streamGeminiWithFallback,
  verifyUser,
  type Turn,
} from "@/src/lib/lens-server";

/** First character of every answer (sent at once) and the marker of a failure line inside the answer. */
const LENS_START = "\u200b";
const LENS_ERR = "\u0000ERR:";
/** Sent after the last piece of a complete answer: the Lens knows it is finished even if a proxy keeps the
 * connection open. */
const LENS_END = "\u0000END";

/** Models tried after the configured ones when Gemini says a model does not exist for this key. */
const FALLBACK_MODELS = ["gemini-flash-latest", "gemini-2.5-flash"];

const json = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });

export async function POST(req: Request): Promise<Response> {
  try {
    return await answer(req);
  } catch (e) {
    // Never an HTML error page: the Lens always gets a reason it can show.
    console.error("lens route failed:", e instanceof Error ? e.message : e);
    return json(500, "server_error", "Something went wrong on the server. Please try again.");
  }
}

async function answer(req: Request): Promise<Response> {
  const { key, model, small } = await geminiConfig();
  if (!key) return json(503, "ai_not_configured", "AI answers are not set up on this server yet (GEMINI_API_KEY).");

  // Same rule as src/lib/session.ts: only development falls back to the team's dev project.
  const supabaseUrl = (
    process.env.LENS_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    (process.env.NODE_ENV !== "production" ? "https://ewxqfduojkefwbxperjo.supabase.co" : "")
  ).replace(/\/$/, "");
  if (!supabaseUrl) return json(503, "not_configured", "Sign-in is not set up on this server yet.");
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const user = await verifyUser(token, supabaseUrl, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "");
  if (!user) return json(401, "not_signed_in", "Open Study Twin first so you are signed in, then ask again.");

  let body: { book?: string; blockId?: number | null; selection?: string; question?: string; history?: Turn[]; full?: boolean };
  try {
    body = await req.json();
  } catch {
    return json(400, "invalid_request", "The question could not be read.");
  }
  const question = String(body.question || "").trim().slice(0, 500);
  const selection = String(body.selection || "").trim().slice(0, 600);
  if (question.length < 2) return json(400, "invalid_request", "Type a question first.");
  if (hasPersonalData(question)) return json(400, "personal_data", "Please do not write your email or phone number.");
  const rules = await loadRules(String(body.book || ""));
  if (!rules) return json(404, "unknown_book", "That chapter was not found.");
  if (!allow(user)) return json(429, "limit", "You have asked a lot for now. Please try again a little later.");

  const history = (Array.isArray(body.history) ? body.history : [])
    .slice(-3)
    .map((h) => ({ q: String(h?.q || "").slice(0, 500), a: String(h?.a || "").slice(0, 1200) }));
  const blockId = Number.isInteger(body.blockId) ? (body.blockId as number) : null;
  const ctx = context(rules, question, selection, blockId);
  // The reply starts at once (one invisible character), so gateways such as the Codespaces port forward never
  // time out while Gemini is slow. Gemini's text follows; a failure is sent as one ERR line the Lens shows.
  const enc = new TextEncoder();
  const text = prompt(ctx.text, selection, question, history);
  const opts = {
    startTimeoutMs: Number(process.env.LENS_GEMINI_START_MS) || 20_000,
    deadlineMs: Number(process.env.LENS_GEMINI_DEADLINE_MS) || 40_000,
  };
  const failure = (e: unknown) => {
    if (e instanceof GeminiError) {
      console.error(`lens: Gemini ${e.status} ${e.reason}`);
      const x = explainGeminiError(e);
      return { status: x.status, code: x.code, message: x.message };
    }
    console.error("lens: Gemini request failed:", e instanceof Error ? e.message : e);
    return { status: 502, code: "ai_unreachable", message: "The server could not reach Gemini. Check its internet connection." };
  };

  // Full mode (the Lens's retry when a proxy broke the stream): wait for the whole answer, send it as JSON.
  if (body.full === true) {
    try {
      const stream = await streamGeminiWithFallback(text, key, [model, small, ...FALLBACK_MODELS], fetch, opts);
      const answer = await new Response(stream).text();
      return Response.json({ text: answer, pages: ctx.pages }, { headers: { "Cache-Control": "no-store" } });
    } catch (e) {
      const f = failure(e);
      return json(f.status, f.code, f.message);
    }
  }

  // A student can close the Lens (or select again) while Gemini is still answering: the client then drops the
  // connection. Stop reading Gemini at once and never write to a closed stream.
  let gone = false;
  let upstream: ReadableStreamDefaultReader<Uint8Array> | undefined;
  const out = new ReadableStream<Uint8Array>({
    async start(ctrl) {
      const put = (b: Uint8Array) => {
        if (gone) return;
        try {
          ctrl.enqueue(b);
        } catch {
          gone = true;
        }
      };
      put(enc.encode(LENS_START));
      try {
        const stream = await streamGeminiWithFallback(text, key, [model, small, ...FALLBACK_MODELS], fetch, opts);
        upstream = stream.getReader();
        if (gone) await upstream.cancel().catch(() => {});
        for (; !gone; ) {
          const { done, value } = await upstream.read();
          if (done) break;
          put(value);
        }
        put(enc.encode(LENS_END));
      } catch (e) {
        if (!gone) {
          const f = failure(e);
          put(enc.encode(LENS_ERR + JSON.stringify({ code: f.code, message: f.message })));
        }
      }
      if (!gone) {
        try {
          ctrl.close();
        } catch {}
      }
    },
    cancel() {
      gone = true;
      upstream?.cancel().catch(() => {});
    },
  });
  return new Response(out, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no", "X-Lens-Pages": ctx.pages.join(",") },
  });
}
