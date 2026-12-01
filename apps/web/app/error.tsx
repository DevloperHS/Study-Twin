"use client"; // Error boundaries must be Client Components.

import Link from "next/link";
import { useEffect } from "react";
import { PHONE } from "@/components/app/phone";

/** A screen that failed to render: a plain message, Try again (re-renders the segment) and a way Home. */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className={PHONE}>
      <main className="motion-enter flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
        <h1 tabIndex={-1} className="font-display text-xl font-bold text-title focus:outline-none">Something went wrong</h1>
        <p className="font-body text-sm leading-5 text-muted">This screen could not open. Your notes and progress are safe.</p>
        <div className="mt-3 flex w-full flex-col gap-2">
          <button
            type="button"
            onClick={() => retry()}
            className="press flex min-h-12 w-full cursor-pointer items-center justify-center rounded-[24px] border-0 bg-brand px-5 font-display text-base font-medium text-white outline-offset-4 focus-visible:outline-3 focus-visible:outline-brand"
          >
            Try again
          </button>
          <Link
            href="/home"
            className="press flex min-h-12 w-full items-center justify-center rounded-[24px] border-2 border-solid border-brand bg-white px-5 font-display text-base font-medium text-brand outline-offset-4 focus-visible:outline-3 focus-visible:outline-brand"
          >
            Go to Home
          </Link>
        </div>
      </main>
    </div>
  );
}
