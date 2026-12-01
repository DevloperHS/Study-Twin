"use client";

import Link from "next/link";
import { useState } from "react";
import { ApiError, api, type S } from "@/src/lib/api";
import { useLoad } from "@/src/lib/useLoad";
import { Card, Chip, Empty, ErrorBox, Loading, Muted, OfflineNote, Screen, Section } from "./ui";

/** Revision: what is due today (GET /revision/due), why (GET /revision/why/{id}), a quick self-check
 * (POST /revision/review), and one chapter's revision set (GET /revision/chapters/{chapter}). */
export function RevisionScreen({ chapterId }: { chapterId?: string }) {
  return (
    <Screen title={chapterId ? "Revise this chapter" : "Revision"} back={chapterId ? `/learn/chapter/${chapterId}` : "/home"}>
      <OfflineNote what="Revision" />
      {chapterId ? <ChapterSet chapterId={chapterId} /> : <Due />}
    </Screen>
  );
}

function Due() {
  const due = useLoad(() => api.due(), []);
  return (
    <Section title="Due today">
      {due.loading && <Loading />}
      {due.error && <ErrorBox error={due.error} retry={due.reload} />}
      {due.data && due.data.items.length === 0 && <Empty title="Nothing is due today">Topics come back here when it is a good time to go over them again.</Empty>}
      {due.data?.items.map((it) => <DueCard key={it.concept_id} it={it} />)}
    </Section>
  );
}

const CONF: { v: S["Confidence"]; label: string }[] = [
  { v: "guessing", label: "Guessing" },
  { v: "fairly_sure", label: "Fairly sure" },
  { v: "certain", label: "Certain" },
];

function DueCard({ it }: { it: S["DueItem"] }) {
  const [why, setWhy] = useState<{ data?: S["Why"]; error?: ApiError; busy?: boolean }>();
  const [check, setCheck] = useState(false);
  const [correct, setCorrect] = useState<boolean>();
  const [conf, setConf] = useState<S["Confidence"]>();
  const [out, setOut] = useState<{ data?: S["ReviewOutcome"]; error?: ApiError }>();

  async function loadWhy() {
    if (why?.data) return setWhy(undefined);
    setWhy({ busy: true });
    try {
      setWhy({ data: await api.why(it.concept_id) });
    } catch (error) {
      setWhy({ error: error as ApiError });
    }
  }
  async function send() {
    if (correct === undefined || !conf) return;
    try {
      setOut({ data: await api.review({ concept_id: it.concept_id, correct, confidence: conf }) });
    } catch (error) {
      setOut({ error: error as ApiError });
    }
  }

  return (
    <Card>
      <p className="font-display text-[15px] font-semibold text-title">{it.name}</p>
      <p className="mt-0.5 font-body text-xs text-muted">{it.chapter}</p>
      <p className="mt-2 font-body text-sm leading-5 text-title">{it.reason}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link href={`/learn/concept/${it.concept_id}`} className="press flex min-h-11 items-center rounded-full border-2 border-brand bg-brand px-4 font-display text-sm font-medium text-white">Open lesson</Link>
        <Chip on={!!why?.data} onClick={loadWhy}>Why is this here?</Chip>
        <Chip on={check} onClick={() => setCheck((v) => !v)}>Check myself</Chip>
      </div>
      {why?.busy && <Muted>Loading…</Muted>}
      {why?.error && <div className="mt-2"><ErrorBox error={why.error} /></div>}
      {why?.data && (
        <div className="mt-3 rounded-2xl bg-page p-3 font-body text-sm leading-5 text-title">
          <p>{why.data.reason}</p>
          <p className="mt-1 text-xs text-muted">
            {why.data.evidence.total > 0 ? `${why.data.evidence.wrong} wrong of ${why.data.evidence.total} answers. ` : ""}
            {why.data.evidence.days_since_practice !== null ? `Last practised ${why.data.evidence.days_since_practice} days ago.` : "Not practised yet."}
          </p>
        </div>
      )}
      {check && !out?.data && (
        <div className="mt-3 flex flex-col gap-2">
          <p className="font-body text-sm text-title">Think about {it.name} without looking. Did you remember it?</p>
          <div className="flex flex-wrap gap-2">
            <Chip on={correct === true} onClick={() => setCorrect(true)}>I remembered it</Chip>
            <Chip on={correct === false} onClick={() => setCorrect(false)}>{"I didn't"}</Chip>
          </div>
          <p className="font-body text-sm text-title">How sure are you?</p>
          <div className="flex flex-wrap gap-2">
            {CONF.map((c) => <Chip key={c.v} on={conf === c.v} onClick={() => setConf(c.v)}>{c.label}</Chip>)}
          </div>
          <button type="button" disabled={correct === undefined || !conf} onClick={send} className="press min-h-12 cursor-pointer rounded-[24px] border-0 bg-brand font-display text-base font-medium text-white disabled:opacity-45">Save</button>
          {out?.error && <ErrorBox error={out.error} />}
        </div>
      )}
      {out?.data && <p role="status" className="mt-3 font-body text-sm text-title">Saved. Next review: {new Date(out.data.next_review_at).toLocaleDateString()}.</p>}
    </Card>
  );
}

/** The chapter route takes the chapter's stored name; it is read from the learner record of the chapter's first concept. */
function ChapterSet({ chapterId }: { chapterId: string }) {
  const set = useLoad(async () => {
    const ch = await api.chapter(chapterId);
    const first = ch.concepts[0];
    if (!first) throw new ApiError(404, "not_found", "This chapter has no topics yet.");
    const lc = await api.learnerConcept(first.id);
    return { title: ch.title, set: await api.chapterSet(lc.chapter, lc.subject) };
  }, [chapterId]);
  if (set.loading) return <Loading />;
  if (set.error) return <ErrorBox error={set.error} retry={set.reload} />;
  const d = set.data!.set;
  const empty = !d.missed_questions.length && !d.low_mastery.length && !d.notes.length && !d.repeating_beliefs.length;
  return (
    <>
      <p className="mb-4 font-display text-base font-semibold text-title">{set.data!.title}</p>
      {empty && <Empty title="Nothing to revise here yet">Work through the lessons first.</Empty>}
      {d.low_mastery.length > 0 && (
        <Section title="Topics to go over">
          {d.low_mastery.map((c) => (
            <Link key={c.concept_id} href={`/learn/concept/${c.concept_id}`} className="press block rounded-3xl border-2 border-chip p-4">
              <span className="block font-display text-[15px] font-semibold text-title">{c.name}</span>
              <span className="block font-body text-xs text-muted">{STATE[c.state] || c.state}</span>
            </Link>
          ))}
        </Section>
      )}
      {d.missed_questions.length > 0 && (
        <Section title="Questions you missed">
          {d.missed_questions.map((q) => (
            <Card key={q.question_id}>
              <p className="font-body text-sm text-title">{q.stem}</p>
              <p className="mt-1 font-body text-xs text-muted">{q.concept}</p>
            </Card>
          ))}
        </Section>
      )}
      {d.repeating_beliefs.length > 0 && (
        <Section title="Mistakes that keep coming back">
          {d.repeating_beliefs.map((b, i) => (
            <Card key={i}>
              <p className="font-body text-sm text-title">{b.belief}</p>
              <p className="mt-1 font-body text-xs text-muted">{b.concept} · seen {b.evidence_count} times</p>
            </Card>
          ))}
        </Section>
      )}
      {d.notes.length > 0 && (
        <Section title="Your notes">
          {d.notes.map((n) => (
            <Card key={n.note_id}>
              <p className="font-serif text-sm text-title">“{n.selected_text}”</p>
              <p className="mt-1 font-body text-sm text-title">{n.note_text}</p>
            </Card>
          ))}
        </Section>
      )}
    </>
  );
}

export const STATE: Record<string, string> = { not_seen: "Not seen", shaky: "Shaky", understood: "Understood", solid: "Solid" };
