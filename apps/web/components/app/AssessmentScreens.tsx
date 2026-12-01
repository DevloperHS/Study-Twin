"use client";

import { api, type RunKind } from "@/src/lib/api";
import { chapterScope, isRunKind, RUN_TITLE } from "@/src/lib/assess";
import { useLoad } from "@/src/lib/useLoad";
import { RunPlayer } from "./RunPlayer";
import { diagnosticResult, rootCheckResult, testResult } from "./RunResults";
import { StartRun } from "./StartRun";
import { Empty, ErrorBox, Loading, Muted, Screen } from "./ui";

/** "Check what you know": 3 quick questions before a chapter (POST /assessment/diagnostics). */
export function DiagnosticScreen({ chapterId }: { chapterId: string }) {
  const chapterHref = `/learn/chapter/${chapterId}`;
  const ch = useLoad(() => api.chapter(chapterId), [chapterId]);
  const map = useLoad(() => api.learnerMap(), []);
  const scope = ch.data && map.data ? chapterScope(ch.data, map.data) : null;
  const error = ch.error || map.error;
  return (
    <StartRun
      kind="diagnostic"
      title={RUN_TITLE.diagnostic}
      back={chapterHref}
      skippable
      startLabel="Start the 3 questions"
      start={() => api.startDiagnostic(scope!)}
      finished={(run) => diagnosticResult(run, chapterHref)}
      intro={
        <>
          <p>
            Three quick questions on what {ch.data ? <strong>{ch.data.title}</strong> : "this chapter"} builds on. They give a first guess of where you
            are. It is not a grade.
          </p>
          <Muted>You can skip any question. Then the app does not know that part yet and learns it from your answers later. If you started before, you carry on where you stopped.</Muted>
        </>
      }
      notReady={
        error ? <ErrorBox error={error} retry={() => (ch.error ? ch.reload() : map.reload())} /> : !scope ? (ch.loading || map.loading ? <Loading /> : <Empty title="No questions yet">This chapter has no topics with questions yet.</Empty>) : undefined
      }
    />
  );
}

/** "Take the topic test": 3 questions per topic, graded by the API, which updates mastery (POST /assessment/tests). */
export function TopicTestScreen({ conceptId }: { conceptId: string }) {
  const c = useLoad(() => api.concept(conceptId), [conceptId]);
  const chapterHref = c.data ? `/learn/chapter/${c.data.chapter_id}` : "/learn";
  return (
    <StartRun
      kind="topic_test"
      title={RUN_TITLE.topic_test}
      back={`/learn/concept/${conceptId}`}
      startLabel="Start the test"
      start={() => api.startTest({ concept_ids: [conceptId] })}
      finished={(run) => testResult(run, chapterHref)}
      intro={
        <>
          <p>
            Three questions on {c.data ? <strong>{c.data.name}</strong> : "this topic"}, one at a time. After each one, say how sure you were.
          </p>
          <Muted>Your answers update where this topic stands. The next topic opens whatever the result. If you started before, you carry on where you stopped.</Muted>
        </>
      }
    />
  );
}

/** "Check earlier topics": short checks on the prerequisites of a topic missed twice (POST /assessment/root-checks). */
export function RootCheckScreen({ conceptId }: { conceptId: string }) {
  const c = useLoad(() => api.learnerConcept(conceptId), [conceptId]);
  return (
    <StartRun
      kind="root_check"
      title={RUN_TITLE.root_check}
      back={`/progress/concept/${conceptId}`}
      startLabel="Start the short checks"
      start={() => api.startRootCheck(conceptId)}
      finished={rootCheckResult}
      intro={
        <>
          <p>
            You may keep missing {c.data ? <strong>{c.data.name}</strong> : "this topic"} because of something it builds on. A few short questions check those
            earlier topics, one at a time.
          </p>
          <Muted>The result is a possibility based on your answers, not a fact.</Muted>
        </>
      }
    />
  );
}

/** Any run by id (from "Carry on" links): resumes it, or shows its result. */
export function RunScreen({ kind, runId }: { kind: string; runId: string }) {
  if (!isRunKind(kind))
    return (
      <Screen title="Quiz" back="/learn">
        <Empty title="Not found">That quiz does not exist.</Empty>
      </Screen>
    );
  const k: RunKind = kind;
  const finished = k === "diagnostic" ? (r: Parameters<typeof diagnosticResult>[0]) => diagnosticResult(r) : k === "topic_test" ? (r: Parameters<typeof testResult>[0]) => testResult(r) : rootCheckResult;
  return <RunPlayer kind={k} runId={runId} title={RUN_TITLE[k]} back="/learn" skippable={k === "diagnostic"} finished={finished} />;
}
