import Link from "next/link";
import { PhoneCard } from "@/components/PhoneCard";
import { TopicCard } from "@/components/TopicCard";
import { TOPICS_COPY } from "@/lib/copy";
import type { Subject } from "@/lib/subjects";
import { topicsFor } from "@/lib/topics";

export function TopicsScreen({ subject }: { subject: Subject }) {
  const topics = topicsFor(subject.id);

  return (
    <PhoneCard>
      <div aria-hidden="true" className="absolute -top-[110px] -left-[110px] size-[200px] rounded-full bg-blob" />
      <div className="relative flex min-h-0 flex-1 flex-col px-4 pt-[max(16px,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <Link
          href="/subjects"
          className="-ml-2 flex min-h-11 w-fit items-center gap-1 rounded-full px-2 font-display text-sm font-medium text-brand outline-offset-2 focus-visible:outline-3 focus-visible:outline-brand"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
            <path d="M15 5l-7 7 7 7" />
          </svg>
          {TOPICS_COPY.back}
        </Link>
        <h1 className="mt-4 text-center font-display text-2xl leading-9 font-bold tracking-[0.01em] text-title">
          {subject.label}
        </h1>
        <p className="mt-2 text-center font-body text-[13px] leading-[18.2px] text-muted">
          {topics.length ? TOPICS_COPY.lead : subject.exams}
        </p>

        {topics.length ? (
          <ul className="mx-auto mt-6 flex w-full max-w-[350px] min-h-0 flex-col gap-4 overflow-y-auto px-3 pt-2 pb-6">
            {topics.map((t) => (
              <TopicCard key={t.id} topic={t} subjectSlug={subject.slug} />
            ))}
          </ul>
        ) : (
          <div className="mx-auto mt-10 flex w-full max-w-[326px] flex-col items-center rounded-3xl bg-chip px-6 py-8 text-center">
            <h2 className="font-display text-lg leading-7 font-semibold text-chip-label">
              {TOPICS_COPY.topicsComingSoon}
            </h2>
            <p className="mt-2 font-body text-[13px] leading-[18.2px] text-muted">{TOPICS_COPY.topicsComingSoonBody}</p>
          </div>
        )}
      </div>
    </PhoneCard>
  );
}
