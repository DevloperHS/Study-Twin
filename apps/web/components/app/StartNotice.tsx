"use client";
import Link from "next/link";
import type { ApiError } from "@/src/lib/api";
import { Card, Loading, MainButton } from "./ui";

/** Plain messages while a run is being started: offline, not possible, or an error. Never a blank screen. */
export function StartNotice({ what, online, error, starting }: { what: string; online: boolean; error: ApiError | null; starting: boolean }) {
  if (!online)
    return (
      <>
        <div role="alert" data-testid="needs-internet" className="mb-4">
          <Card>
            <p className="m-0 font-display text-base font-semibold text-title">{what} need internet</p>
            <p className="mt-2 mb-0 font-body text-sm text-muted">
              Questions, grading, AI explanations and search all need an internet connection. Lessons you opened and your notes still work offline.
            </p>
          </Card>
        </div>
        <MainButton href="/home">Back to home</MainButton>
      </>
    );
  if (error)
    return (
      <div role="alert">
        <Card>
          <p className="m-0 font-display text-base font-semibold text-title">We could not start it</p>
          <p className="mt-2 mb-0 font-body text-sm text-muted">{error.message}</p>
          <Link href="/home" className="mt-3 inline-flex min-h-11 items-center font-display text-sm font-medium text-brand underline">
            Back to home
          </Link>
        </Card>
      </div>
    );
  return starting ? <Loading label="Getting your questions…" /> : null;
}
