"use client";
import Link from "next/link";

/** A quick check offered inside the lesson, at the points the student's question setting asks for. It opens the real topic test. */
export function InlineCheck({ conceptId }: { conceptId: string }) {
  return (
    <aside data-testid="inline-check" aria-label="Quick check" className="mb-4 rounded-xl border border-line p-4">
      <p className="m-0 font-semibold">Quick check</p>
      <p className="mb-2 mt-1 text-muted">A few questions on this topic, one at a time. You can stop and carry on later.</p>
      <Link href={`/test?concept=${conceptId}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
        Try a question
      </Link>
    </aside>
  );
}
