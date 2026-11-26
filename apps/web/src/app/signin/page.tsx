"use client";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { MainButton } from "@/components/MainButton";
import { Screen } from "@/components/Screen";
import { supabase, supabaseConfigured } from "@/lib/auth";

export default function SignInPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const sb = supabase();
    if (!sb) return;
    setBusy(true);
    setMessage(null);
    try {
      if (mode === "in") {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) setMessage(error.message);
        else router.replace("/");
      } else {
        const { data, error } = await sb.auth.signUp({ email, password });
        if (error) setMessage(error.message);
        else if (data.session) router.replace("/welcome");
        else setMessage("Check your email to confirm your account, then sign in.");
      }
    } catch {
      setMessage("Cannot reach the sign-in service. Check your internet connection.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title={mode === "in" ? "Sign in" : "Create your account"} needSignIn={false} showNav={false}>
      {!supabaseConfigured ? (
        <div role="alert" className="rounded-lg border border-line p-5">
          <p className="m-0 font-semibold">Sign-in is not set up yet</p>
          <p className="mb-0 mt-2 text-muted">
            This copy of the app has no sign-in project connected. The owner needs to create the project and set
            NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY. Nothing can be saved until then.
          </p>
        </div>
      ) : (
        <>
          <form id="signin-form" onSubmit={submit} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1 font-medium">
              Email
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="min-h-12 rounded-lg border border-black px-3 text-base"
              />
            </label>
            <label className="flex flex-col gap-1 font-medium">
              Password
              <input
                type="password"
                required
                minLength={6}
                autoComplete={mode === "in" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="min-h-12 rounded-lg border border-black px-3 text-base"
              />
            </label>
            {message ? (
              <p role="alert" className="m-0">
                {message}
              </p>
            ) : null}
          </form>
          <button
            type="button"
            onClick={() => setMode(mode === "in" ? "up" : "in")}
            className="mt-4 min-h-11 bg-transparent px-0 font-medium text-muted underline underline-offset-4"
          >
            {mode === "in" ? "New here? Create an account" : "Have an account? Sign in"}
          </button>
          <MainButton type="submit" form="signin-form" busy={busy}>
            {mode === "in" ? "Sign in" : "Create account"}
          </MainButton>
        </>
      )}
    </Screen>
  );
}
