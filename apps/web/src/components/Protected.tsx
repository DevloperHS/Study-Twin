"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { ApiFailure } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useConsent } from "@/lib/queries";
import { useOnline } from "@/lib/online";

function Message({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <div role="status" className="my-10">
      <h2 className="m-0 text-xl font-semibold">{title}</h2>
      <p className="mt-3 text-muted">{body}</p>
      {children}
    </div>
  );
}

const linkClass = "inline-flex min-h-11 items-center font-semibold underline underline-offset-4";

/** Sign-in first, consent second. Nothing else renders before both are done. */
export function Protected({ children, needConsent = true }: { children: ReactNode; needConsent?: boolean }) {
  const auth = useAuth();
  const router = useRouter();
  const online = useOnline();
  const consent = useConsent();
  const signedIn = auth.status === "signed-in";
  const consented = consent.data?.consented;

  useEffect(() => {
    if (auth.status === "signed-out") router.replace("/signin");
  }, [auth.status, router]);

  useEffect(() => {
    if (needConsent && signedIn && consented === false) router.replace("/welcome");
  }, [needConsent, signedIn, consented, router]);

  if (auth.status === "unconfigured") {
    return (
      <Message
        title="Sign-in is not set up yet"
        body="This copy of the app has no sign-in project connected (NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are empty). The owner needs to create the project and set both values."
      />
    );
  }
  if (auth.status === "loading") return <p role="status" className="my-8 text-muted">Checking your sign-in…</p>;
  if (auth.status === "signed-out") {
    return (
      <Message title="Please sign in" body="You need to sign in to continue.">
        <Link href="/signin" className={linkClass}>
          Sign in
        </Link>
      </Message>
    );
  }
  if (!needConsent) return <>{children}</>;

  if (consent.isPending) return <p role="status" className="my-8 text-muted">Loading…</p>;
  if (consented === false) {
    return (
      <Message title="One thing first" body="Please read and agree to how your data is used.">
        <Link href="/welcome" className={linkClass}>
          Read and agree
        </Link>
      </Message>
    );
  }
  // Offline or server unreachable: opened lessons and saved notes still work. The API enforces consent anyway.
  const failure = consent.error instanceof ApiFailure ? consent.error : null;
  if (failure && failure.code !== "network" && online) {
    if (failure.status === 401) {
      return (
        <Message title="Please sign in again" body="Your sign-in has expired.">
          <Link href="/signin" className={linkClass}>
            Sign in
          </Link>
        </Message>
      );
    }
    return (
      <Message title="We could not reach the server" body={failure.message}>
        <button type="button" onClick={() => consent.refetch()} className={`${linkClass} bg-transparent`}>
          Try again
        </button>
      </Message>
    );
  }
  return <>{children}</>;
}
