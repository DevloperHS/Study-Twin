"use client";

import { readerEntries } from "@/lib/topics";
import { describeChapter, INTRO, NEVER_RECORDED, QUIZ_USE, usualPace } from "@/src/behaviour/learning-style";
import { ApiError, api, type S } from "@/src/lib/api";
import { useLoad } from "@/src/lib/useLoad";
import { Card, Empty, ErrorBox, Loading, Muted, OfflineNote, Screen, Section } from "./ui";

/** Loads every chapter's profile. A chapter that fails is left out; the screen fails only when none could be had. */
async function loadAll(): Promise<{ title: string; profile: S["BehaviourProfile"] }[]> {
  const chapters = readerEntries().map((e) => ({ id: e.topic.id, title: e.topic.title }));
  const got = await Promise.allSettled(chapters.map((c) => api.behaviourProfile(c.id)));
  const ok = got.flatMap((r, i) => (r.status === "fulfilled" ? [{ title: chapters[i].title, profile: r.value }] : []));
  if (ok.length === 0 && got.length > 0) {
    const first = got.find((r): r is PromiseRejectedResult => r.status === "rejected");
    throw first?.reason instanceof ApiError ? first.reason : new ApiError(0, "unknown", "That did not load. Please try again.");
  }
  return ok;
}

/** What Study Twin has noted about how the student studies, in counts and times. Reads GET /behaviour/profile per chapter. */
export function LearningStyleScreen() {
  const all = useLoad(loadAll);
  const rows = all.data ?? [];
  const summaries = rows.flatMap((r) => describeChapter(r.title, r.profile) ?? []);
  const pace = usualPace(rows.map((r) => r.profile));
  return (
    <Screen title="Your Learning Style" back="/settings">
      <OfflineNote what="Loading this" />
      <Muted>{INTRO}</Muted>
      <div className="mt-4">
        {all.loading && <Loading />}
        {all.error && <ErrorBox error={all.error} retry={all.reload} />}
        {all.data && summaries.length === 0 && <Empty title="Nothing recorded yet">It fills in as you read the notes and take quizzes.</Empty>}
        {all.data && summaries.length > 0 && (
          <>
            {(pace.pageSeconds !== null || pace.answerSeconds !== null) && (
              <Section title="Your usual pace so far">
                <Card>
                  {pace.pageSeconds !== null && (
                    <p className="font-body text-sm leading-5 text-title">
                      Reading: about {pace.pageSeconds} s a page (from {pace.pages} {pace.pages === 1 ? "page" : "pages"}).
                    </p>
                  )}
                  {pace.answerSeconds !== null && (
                    <p className="font-body text-sm leading-5 text-title">
                      Quiz: about {pace.answerSeconds} s an answer (from {pace.answers} {pace.answers === 1 ? "answer" : "answers"}).
                    </p>
                  )}
                </Card>
              </Section>
            )}
            {summaries.map((s) => (
              <Section key={s.chapterId} title={s.title}>
                <Card>
                  {s.notes.length > 0 && <Lines label="Notes" lines={s.notes} />}
                  {s.quiz.length > 0 && <Lines label="Quiz" lines={s.quiz} />}
                </Card>
              </Section>
            ))}
            <Muted>{QUIZ_USE}</Muted>
          </>
        )}
        <div className="mt-3">
          <Muted>{NEVER_RECORDED}</Muted>
          <p className="mt-3 font-body text-sm leading-5 text-muted">You can download or delete everything from Settings, under Your data.</p>
        </div>
      </div>
    </Screen>
  );
}

function Lines({ label, lines }: { label: string; lines: string[] }) {
  return (
    <div className="mb-2 last:mb-0">
      <p className="font-display text-xs font-bold tracking-[0.08em] text-brand uppercase">{label}</p>
      <ul className="mt-1 font-body text-sm leading-5 text-title">
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </div>
  );
}
