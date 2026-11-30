/**
 * No sign-in screen: on first use the app quietly creates an anonymous Supabase session
 * (`signInAnonymously`). Every API call then carries that session's access token, which the API
 * verifies (apps/api/common/auth.py). The session is kept by supabase-js in this browser only.
 *
 * Needs, in the Supabase project: Authentication → Providers → "Allow anonymous sign-ins" on,
 * and the API's SUPABASE_JWT_SECRET set to this project's JWT secret.
 * Only public values reach the browser: the project URL and the anon key.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * The Supabase project, from NEXT_PUBLIC_SUPABASE_URL. Development builds fall back to the team's dev project
 * (public ref) so `npm run dev` works with only the anon key set. Production builds never guess: without the
 * URL every call fails with `not_configured`, instead of quietly signing students in to some other project.
 */
const DEV_SUPABASE_URL = "https://ewxqfduojkefwbxperjo.supabase.co";
export const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || (process.env.NODE_ENV !== "production" ? DEV_SUPABASE_URL : "")).replace(/\/$/, "");
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

let client: SupabaseClient | null = null;
function supabase(): SupabaseClient {
  if (!SUPABASE_URL) throw new SessionError("not_configured", "This app is not connected to Supabase yet (NEXT_PUBLIC_SUPABASE_URL is missing from this build).");
  if (!ANON_KEY) throw new SessionError("not_configured", "This app is not connected to Supabase yet (NEXT_PUBLIC_SUPABASE_ANON_KEY is missing).");
  client ??= createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "studytwin.auth" },
  });
  return client;
}

export type SessionCode = "not_configured" | "no_session" | "anon_disabled" | "bad_anon_key" | "supabase_unreachable";
export class SessionError extends Error {
  constructor(public code: SessionCode, message: string) {
    super(message);
  }
}

/** Turns a Supabase Auth error into a clear reason. */
function sessionError(message = ""): SessionError {
  const m = message.toLowerCase();
  if (m.includes("anonymous sign-ins are disabled") || m.includes("anonymous_provider_disabled"))
    return new SessionError("anon_disabled", "Anonymous sign-ins are turned off in Supabase. Turn them on in Authentication → Sign In / Providers → \"Allow anonymous sign-ins\".");
  if (m.includes("invalid api key") || m.includes("no api key") || m.includes("invalid jwt"))
    return new SessionError("bad_anon_key", "Supabase did not accept NEXT_PUBLIC_SUPABASE_ANON_KEY. Copy the anon (public) key of the project in NEXT_PUBLIC_SUPABASE_URL again into apps/web/.env.local and restart npm run dev.");
  if (m.includes("failed to fetch") || m.includes("network") || m.includes("load failed"))
    return new SessionError("supabase_unreachable", `Could not reach Supabase at ${SUPABASE_URL}. Check your internet and NEXT_PUBLIC_SUPABASE_URL.`);
  return new SessionError("no_session", message || "Could not start a session.");
}

let pending: Promise<string> | null = null;

/** Access token of the current anonymous session, creating the session on first use. */
export async function accessToken(): Promise<string> {
  pending ??= (async () => {
    try {
      const sb = supabase();
      const { data } = await sb.auth.getSession();
      if (data.session?.access_token) return data.session.access_token;
      let created, error;
      try {
        ({ data: created, error } = await sb.auth.signInAnonymously());
      } catch (e) {
        throw sessionError(String((e as Error)?.message || e));
      }
      if (error || !created?.session) throw sessionError(error?.message);
      return created.session.access_token;
    } finally {
      pending = null;
    }
  })();
  return pending;
}

/** Drop the local session (used after a 401 and after deleting the account). The next call starts a fresh one. */
export async function resetSession(): Promise<void> {
  try {
    await supabase().auth.signOut({ scope: "local" });
  } catch {
    // Not configured or already gone.
  }
}

/** Sign the student out everywhere: Supabase revokes every refresh token of this account, so an old token
 * stops working within its short lifetime. Then the local session is dropped. */
export async function signOutEverywhere(): Promise<void> {
  try {
    await supabase().auth.signOut({ scope: "global" });
  } catch {
    // Offline or not configured: still drop the local session.
  }
  await resetSession();
}
