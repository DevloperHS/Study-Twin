/**
 * POST /api/lens: the notes Lens "Ask" box. Gemini answers a question about the text the student selected,
 * grounded only in that chapter's own text (src/lib/lens-server.ts). The Gemini key stays on this server
 * (GEMINI_API_KEY in apps/web/.env.local, never NEXT_PUBLIC_). The student must be signed in (their anonymous
 * Supabase session); questions are limited per student; personal data is refused before any AI call.
 * The answer streams back as plain text and is labelled "AI explanation" in the Lens.
 */
import { allow, context, hasPersonalData, loadRules, prompt, streamGemini, verifyUser, type Turn } from "@/src/lib/lens-server";

const json = (status: number, code: string, message: string) => Response.json({ error: { code, message } }, { status });

export async function POST(req: Request): Promise<Response> {
  const key = process.env.GEMINI_API_KEY || "";
  if (!key) return json(503, "ai_not_configured", "AI answers are not set up on this server yet (GEMINI_API_KEY).");

  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const user = await verifyUser(
    token,
    (process.env.NEXT_PUBLIC_SUPABASE_URL || "https://ewxqfduojkefwbxperjo.supabase.co").replace(/\/$/, ""),
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "",
  );
  if (!user) return json(401, "not_signed_in", "Open Study Twin first so you are signed in, then ask again.");

  let body: { book?: string; blockId?: number | null; selection?: string; question?: string; history?: Turn[] };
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
  try {
    const stream = await streamGemini(prompt(ctx.text, selection, question, history), key, process.env.GEMINI_MODEL_MAIN || "gemini-3.8-flash");
    return new Response(stream, {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Lens-Pages": ctx.pages.join(",") },
    });
  } catch {
    return json(502, "ai_unavailable", "The AI could not answer right now. Please try again.");
  }
}
