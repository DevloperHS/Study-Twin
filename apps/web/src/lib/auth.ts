"use client";
// Supabase Auth JS. There is no bypass: when the project is not configured the app says so.
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const supabaseConfigured = URL_.length > 0 && KEY.length > 0;

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient | null {
  if (!supabaseConfigured) return null;
  client ??= createClient(URL_, KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  return client;
}

export async function getAccessToken(): Promise<string | null> {
  const sb = supabase();
  if (!sb) return null;
  try {
    const { data } = await sb.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

export type AuthState =
  | { status: "loading" }
  | { status: "unconfigured" }
  | { status: "signed-out" }
  | { status: "signed-in"; session: Session };

export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>(
    supabaseConfigured ? { status: "loading" } : { status: "unconfigured" },
  );
  useEffect(() => {
    const sb = supabase();
    if (!sb) return;
    let alive = true;
    sb.auth.getSession().then(({ data }) => {
      if (alive) setState(data.session ? { status: "signed-in", session: data.session } : { status: "signed-out" });
    });
    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => {
      setState(session ? { status: "signed-in", session } : { status: "signed-out" });
    });
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);
  return state;
}

export async function signOut(): Promise<void> {
  await supabase()?.auth.signOut();
  if ("caches" in window) {
    // Opened lessons belong to the person who opened them.
    await caches.delete("lessons-v1").catch(() => false);
  }
}
