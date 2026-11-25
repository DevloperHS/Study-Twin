import Link from "next/link";
import type { Topic } from "@/src/data/physics-topics";
import { TOPICS_COPY } from "@/lib/copy";

function ExternalIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M14 4h6v6" />
      <path d="M20 4l-9 9" />
      <path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
    </svg>
  );
}

const BUTTON =
  "flex min-h-11 items-center justify-center gap-2 rounded-[22px] bg-brand px-4 py-2.5 text-center font-display text-sm leading-5 font-medium text-white outline-offset-4 focus-visible:outline-3 focus-visible:outline-brand";

export function TopicCard({ topic, subjectSlug }: { topic: Topic; subjectSlug: string }) {
  const titleId = `topic-${topic.id}`;
  const meta = topic.chapter ? `${topic.source} · ${topic.chapter}` : topic.source;
  const { notes } = topic;

  return (
    <li
      aria-labelledby={titleId}
      className="flex flex-col gap-3 rounded-3xl border-2 border-chip bg-white p-4 shadow-selected"
    >
      <div>
        <h2 id={titleId} className="font-display text-[15px] leading-[22px] font-semibold text-title">
          {topic.title}
        </h2>
        <p className="mt-0.5 font-body text-xs leading-4 text-muted">{meta}</p>
      </div>
      {notes.status === "in-app" ? (
        <Link href={`/subjects/${subjectSlug}/${topic.id}`} aria-describedby={titleId} className={BUTTON}>
          {notes.buttonLabel}
        </Link>
      ) : notes.status === "external" ? (
        <a
          href={notes.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-describedby={titleId}
          className={BUTTON}
        >
          {notes.buttonLabel}{" "}
          <span className="sr-only">{TOPICS_COPY.newTab}</span>
          <ExternalIcon />
        </a>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <p className="font-body text-xs leading-4 text-muted">{notes.what}</p>
          <span className="shrink-0 rounded-full bg-chip px-3 py-1.5 font-display text-xs leading-4 font-semibold text-chip-label">
            {TOPICS_COPY.comingSoon}
          </span>
        </div>
      )}
    </li>
  );
}
