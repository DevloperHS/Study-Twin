"use client";
import Link from "next/link";
import { Card } from "./ui";

/** A quick check offered inside the lesson, at the points the student's question setting asks for. It opens the real topic test. */
export function InlineCheck({ conceptId }: { conceptId: string }) {
  return (
    <aside data-testid="inline-check" aria-label="Quick check">
      <Card>
        <p className="m-0 font-display text-[15px] font-semibold text-title">Quick check</p>
        <p className="mt-1 mb-2 font-body text-xs text-muted">A few questions on this topic, one at a time. You can stop and carry on later.</p>
        <Link href={`/test?concept=${conceptId}`} className="inline-flex min-h-11 items-center font-display text-sm font-medium text-brand underline">
          Try a question
        </Link>
      </Card>
    </aside>
  );
}
