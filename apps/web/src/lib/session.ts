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

/** Project ref ewxqfduojkefwbxperjo (public). Override with NEXT_PUBLIC_SUPABASE_URL. */
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://ewxqfduojkefwbxperjo.supabase.co";
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

let client: SupabaseClient | null = null;
function supabase(): SupabaseClient {
  if (!ANON_KEY) throw new SessionError("not_configured", "This app is not connected to Supabase yet (NEXT_PUBLIC_SUPABASE_ANON_KEY is missing).");
  client ??= createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "studytwin.auth" },
  });
  return client;
}

export class SessionError extends Error {
  constructor(public code: "not_configured" | "no_session", message: string) {
    super(message);
  }
}

let pending: Promise<string> | null = null;

/** Access token of the current anonymous session, creating the session on first use. */
export async function accessToken(): Promise<string> {
  pending ??= (async () => {
    try {
      const sb = supabase();
      const { data } = await sb.auth.getSession();
      if (data.session?.access_token) return data.session.access_token;
      const { data: created, error } = await sb.auth.signInAnonymously();
      if (error || !created.session) throw new SessionError("no_session", error?.message || "Could not start a session.");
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
