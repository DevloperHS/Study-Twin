"use client";
import Link from "next/link";
import { MainButton } from "@/components/MainButton";
import type { ApiFailure } from "@/lib/api";

/** Plain messages while a run is being started: offline, not possible, or an error. Never a blank screen. */
export function StartNotice({ what, online, error, starting }: { what: string; online: boolean; error: ApiFailure | null; starting: boolean }) {
  if (!online)
    return (
      <>
        <div role="alert" data-testid="needs-internet" className="my-8 rounded-lg border border-line p-5">
          <p className="m-0 font-semibold">{what} need internet</p>
          <p className="mb-0 mt-2 text-muted">
            Questions, grading, AI explanations and search all need an internet connection. Lessons you opened and your notes still work offline.
          </p>
        </div>
        <MainButton href="/">Back to Today</MainButton>
      </>
    );
  if (error)
    return (
      <>
        <div role="alert" className="my-8 rounded-lg border border-line p-5">
          <p className="m-0 font-semibold">We could not start it</p>
          <p className="mb-0 mt-2 text-muted">{error.message}</p>
          <Link href="/" className="mt-4 inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
            Back to Today
          </Link>
        </div>
      </>
    );
  return starting ? (
    <p role="status" className="my-8 text-muted">
      Getting your questions…
    </p>
  ) : null;
}
