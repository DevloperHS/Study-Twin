"use client";

import Link from "next/link";
import { ChapterProgress } from "@/components/app/ChapterProgress";
import { HomeLearn } from "@/components/app/HomeLearn";
import { Empty, Screen } from "@/components/app/ui";
import { topicsFor } from "@/lib/topics";
import { useCoverage } from "@/src/behaviour/useCoverage";
import { useCurrentSubject } from "@/src/lib/current";

/**
 * Home: the chapters of the open subject. A notes chapter opens: pick a study time → notes with a timer → quiz.
 * Below them, chapters with API lessons (quick check, lessons, topic tests), when the subject has any.
 */
export default function HomePage() {
  const s = useCurrentSubject();
  const chapters = s ? topicsFor(s.id) : [];
  const coverage = useCoverage();
  return (
    <Screen
      title={s ? s.label : "Study Twin"}
      back="none"
      right={
        <Link href="/settings" aria-label="Settings" className="press flex size-11 shrink-0 items-center justify-center rounded-full text-brand outline-offset-2 focus-visible:outline-3 focus-visible:outline-brand">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
          </svg>
        </Link>
      }
    >
      <h2 className="mb-3 font-display text-xs font-bold tracking-[0.08em] text-brand uppercase">Chapters</h2>
      {s && chapters.length === 0 && <Empty title="Chapters coming soon">Notes for {s.label} are being written.</Empty>}
      <ul className="motion-stagger flex flex-col gap-3">
        {chapters.map((t) =>
          t.notes.status === "reader" ? (
            <li key={t.id}>
              <Link
                href={`/study/${t.id}`}
                className="press flex min-h-16 items-center justify-between gap-3 rounded-3xl border-2 border-chip bg-white p-4 outline-offset-2 focus-visible:outline-3 focus-visible:outline-brand"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-display text-[15px] leading-[22px] font-semibold text-title">{t.title}</span>
                  <span className="mt-0.5 block font-body text-xs leading-4 text-muted">{t.chapter ?`${t.source} · ${t.chapter}` : t.source}</span>
                  <ChapterProgress seen={coverage[t.id]?.pages_seen ?? 0} total={coverage[t.id]?.pages_total ?? 0} />
                </span>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0B685F" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
                  <path d="M9 5l7 7-7 7" />
                </svg>
              </Link>
            </li>
          ) : (
            <li key={t.id} className="flex min-h-16 items-center justify-between gap-3 rounded-3xl border-2 border-chip bg-chip/50 p-4">
              <span className="min-w-0">
                <span className="block font-display text-[15px] leading-[22px] font-semibold text-chip-label">{t.title}</span>
                <span className="mt-0.5 block font-body text-xs leading-4 text-muted">{t.source}</span>
              </span>
              <span className="shrink-0 rounded-full bg-chip px-3 py-1 font-display text-xs font-semibold text-chip-label">Coming soon</span>
            </li>
          ),
        )}
      </ul>
      {s && <HomeLearn subjectSlug={s.slug} />}
    </Screen>
  );
}
