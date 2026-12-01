import Link from "next/link";
import type { Topic } from "@/src/data/physics-topics";
import { TOPICS_COPY } from "@/lib/copy";
import { readerHref } from "@/lib/topics";

const BUTTON =
  "press flex min-h-11 items-center justify-center gap-2 rounded-[22px] bg-brand px-4 py-2.5 text-center font-display text-sm leading-5 font-medium text-white outline-offset-4 focus-visible:outline-3 focus-visible:outline-brand";

export function TopicCard({ topic }: { topic: Topic }) {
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
      {notes.status === "reader" ? (
        <>
          <Link href={readerHref(topic.id)} aria-describedby={titleId} className={BUTTON}>
            {notes.buttonLabel}
          </Link>
          {notes.sections?.length ? (
            <div className="flex flex-wrap gap-2">
              {notes.sections.map((sec) => (
                <Link
                  key={sec.page}
                  href={readerHref(topic.id, sec.page)}
                  aria-describedby={titleId}
                  className="flex min-h-11 items-center rounded-full border-2 border-brand px-4 font-display text-sm font-medium text-brand outline-offset-2 focus-visible:outline-3 focus-visible:outline-brand"
                >
                  {sec.label}{" "}
                  <span className="sr-only">{`(page ${sec.page})`}</span>
                </Link>
              ))}
            </div>
          ) : null}
        </>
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
