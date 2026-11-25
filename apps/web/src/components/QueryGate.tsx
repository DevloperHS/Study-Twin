"use client";
import Link from "next/link";
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ApiFailure } from "@/lib/api";
import { useOnline } from "@/lib/online";

type Props<T> = {
  query: UseQueryResult<T>;
  /** What is being loaded, for the messages: "the lesson". */
  what: string;
  children: (data: T) => ReactNode;
};

function Notice({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <div role="alert" className="my-8 rounded-lg border border-line p-5">
      <p className="m-0 font-semibold">{title}</p>
      <p className="mb-0 mt-2 text-muted">{body}</p>
      {children}
    </div>
  );
}

const linkClass = "mt-4 inline-flex min-h-11 items-center font-semibold underline underline-offset-4";

/** Never a blank screen: loading, offline, consent required, signed out, error, or the data. */
export function QueryGate<T>({ query, what, children }: Props<T>) {
  const online = useOnline();

  if (query.data !== undefined) return <>{children(query.data)}</>;

  if (query.isPending) {
    return (
      <p role="status" className="my-8 text-muted">
        Loading {what}…
      </p>
    );
  }

  const err = query.error;
  const failure = err instanceof ApiFailure ? err : null;

  if (failure?.code === "consent_required") {
    return (
      <Notice title="Please agree first" body="Nothing is saved or shown until you have read and agreed to how your data is used.">
        <Link href="/welcome" className={linkClass}>
          Read and agree
        </Link>
      </Notice>
    );
  }
  if (failure && (failure.status === 401 || failure.code === "missing_token" || failure.code === "invalid_token")) {
    return (
      <Notice title="Please sign in" body="Your sign-in is missing or has expired.">
        <Link href="/signin" className={linkClass}>
          Sign in
        </Link>
      </Notice>
    );
  }
  if (!online || failure?.code === "network") {
    return (
      <Notice
        title="You are offline"
        body={`We could not load ${what}. Lessons you have already opened and your saved notes can be read offline. Tests, grading, AI explanations and search need internet.`}
      >
        <button type="button" onClick={() => query.refetch()} className={`${linkClass} bg-transparent`}>
          Try again
        </button>
      </Notice>
    );
  }
  return (
    <Notice title={`We could not load ${what}`} body={failure?.message ?? "Something went wrong. Please try again."}>
      <button type="button" onClick={() => query.refetch()} className={`${linkClass} bg-transparent`}>
        Try again
      </button>
    </Notice>
  );
}
