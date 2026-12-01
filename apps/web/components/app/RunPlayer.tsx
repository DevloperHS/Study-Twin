"use client";

import { useState, type ReactNode } from "react";
import { ApiError, api, type RunKind } from "@/src/lib/api";
import {
  bandLabel,
  buildAnswer,
  canSubmit,
  confidenceChoices,
  frequencyNote,
  initialNumeric,
  toggleOption,
  type AnswerResult,
  type Confidence,
  type Question,
  type Run,
} from "@/src/lib/assess";
import { useLoad } from "@/src/lib/useLoad";
import { MathText } from "./MathText";
import { ErrorBox, Loading, MainButton, Muted, Screen, SecondaryButton, useOnline } from "./ui";

export type Finished = { body: ReactNode; footer?: ReactNode };

type Props = {
  kind: RunKind;
  runId: string;
  title: string;
  back: string;
  /** Diagnostics let the student skip a question. */
  skippable?: boolean;
  /** What a finished run shows. The run carries the API's own summary. */
  finished: (run: Run) => Finished;
};

/**
 * Plays one assessment run against the API, one question at a time: GET the run, POST each answer
 * (the API grades it and only says passed / almost / not yet), then GET the run again for the next
 * question. When the API says the run is finished, POST …/finish returns it with its summary.
 */
export function RunPlayer({ kind, runId, title, back, skippable = false, finished }: Props) {
  const [tick, setTick] = useState(0);
  const [final, setFinal] = useState<Run>();
  const run = useLoad(() => api.run(kind, runId), [kind, runId, tick]);
  const r = final ?? run.data;

  if (!r)
    return (
      <Screen title={title} back={back}>
        {run.loading && <Loading label="Loading your questions…" />}
        {run.error && <ErrorBox error={run.error} retry={run.reload} />}
      </Screen>
    );

  if (r.status === "finished" || !r.next_question) {
    const f = finished(r);
    return (
      <Screen title={title} back={back} footer={f.footer}>
        {f.body}
      </Screen>
    );
  }

  return (
    <Player
      key={r.next_question.id}
      kind={kind}
      run={r}
      title={title}
      back={back}
      skippable={skippable}
      onNext={(done) => {
        if (!done) return setTick((t) => t + 1);
        return api.finish(kind, r.id).then(setFinal);
      }}
    />
  );
}

const OPTION =
  "relative flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-2xl border-2 border-solid px-4 py-2 text-left font-body text-[15px] text-title focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-brand";

function Player({
  kind,
  run,
  title,
  back,
  skippable,
  onNext,
}: {
  kind: RunKind;
  run: Run;
  title: string;
  back: string;
  skippable: boolean;
  onNext: (finished: boolean) => Promise<unknown> | void;
}) {
  const online = useOnline();
  const q = run.next_question as Question;
  const [selected, setSelected] = useState<string[]>([]);
  const [none, setNone] = useState(false);
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [numeric, setNumeric] = useState(() => initialNumeric(q));
  const [result, setResult] = useState<AnswerResult>();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiError>();
  // The parent keys this by question id, so each question starts clean with its own clock.
  const [shownAt] = useState(() => Date.now());

  const ready = canSubmit({ kind: q.kind, selected, none, confidence, numeric: q.numeric, value: numeric.value }) && online && !busy;
  const position = result ? result.progress.done : run.progress.done + 1;
  const total = result ? result.progress.total : run.progress.total;

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setErr(undefined);
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof ApiError ? e : new ApiError(0, "unknown", "Something went wrong. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  const submit = () =>
    act(async () => {
      if (!confidence) return;
      const body = buildAnswer({
        questionId: q.id,
        selected,
        none,
        confidence,
        responseMs: Date.now() - shownAt,
        numeric: q.numeric ? { value: numeric.value, unit: q.numeric.unit === null ? undefined : numeric.unit } : undefined,
      });
      setResult(await api.answer(kind, run.id, body));
    });

  const skip = () =>
    act(async () => {
      const s = await api.skip(run.id, q.id);
      await onNext(s.finished);
    });

  const footer = result ? (
    <MainButton disabled={busy} onClick={() => act(async () => onNext(result.finished))}>
      {result.finished ? "See your result" : "Next question"}
    </MainButton>
  ) : (
    <div className="flex flex-col gap-2">
      {skippable && (
        <SecondaryButton disabled={busy || !online} onClick={skip}>
          Skip this question
        </SecondaryButton>
      )}
      <MainButton disabled={!ready} onClick={submit}>
        {busy ? "Checking…" : "Submit answer"}
      </MainButton>
    </div>
  );

  return (
    <Screen title={title} back={back} footer={footer}>
      <p className="mb-2 font-body text-xs text-muted" data-testid="run-progress">
        Question {Math.min(position, total)} of {total}
        {q.concept_name ? ` · ${q.concept_name}` : ""}
      </p>
      <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-chip" aria-hidden="true">
        <div className="progress-fill h-full w-full bg-brand" style={{ transform: `scaleX(${(result ? result.progress.done : run.progress.done) / Math.max(1, total)})` }} />
      </div>
      {kind === "topic_test" && frequencyNote(run.question_frequency) && <p className="mb-3 rounded-2xl bg-page px-4 py-3 font-body text-sm text-title">{frequencyNote(run.question_frequency)}</p>}
      {run.notes.map((n) => (
        <p key={n} className="mb-2 font-body text-xs text-muted">{n}</p>
      ))}
      <p className="mb-3 font-body text-[15px] leading-6 whitespace-pre-line text-title">
        <MathText text={q.stem} />
      </p>
      <fieldset className="m-0 border-0 p-0" disabled={!!result}>
        <legend className="mb-2 font-body text-xs text-muted">{q.kind === "msq" ? "Choose every option that is right." : "Choose one option."}</legend>
        <div className="flex flex-col gap-2">
          {q.options.map((o) => {
            const on = selected.includes(o.id);
            return (
              <label key={o.id} className={`${OPTION} ${result ? "" : "press"} ${on ? "border-brand bg-page" : "border-chip bg-white"}`}>
                <input
                  type={q.kind === "msq" ? "checkbox" : "radio"}
                  name={`q-${q.id}`}
                  value={o.id}
                  checked={on}
                  onChange={() => {
                    setNone(false);
                    setSelected((cur) => toggleOption(q.kind, cur, o.id));
                  }}
                  className="size-5 shrink-0 accent-[#0B685F]"
                />
                <span className="min-w-0">
                  <MathText text={o.text} />
                </span>
              </label>
            );
          })}
          {q.kind === "msq" && (
            <label className={`${OPTION} ${result ? "" : "press"} ${none ? "border-brand bg-page" : "border-chip bg-white"}`}>
              <input
                type="checkbox"
                name={`q-${q.id}`}
                checked={none}
                onChange={() => {
                  setNone((n) => !n);
                  setSelected([]);
                }}
                className="size-5 shrink-0 accent-[#0B685F]"
              />
              <span>None of these</span>
            </label>
          )}
        </div>
      </fieldset>

      {q.numeric && (
        <div className="mt-4 flex flex-wrap gap-3">
          <p className="w-full font-body text-sm text-title">
            This question also needs a number{q.numeric.unit ? `, in ${q.numeric.unit} or another unit that fits` : ""}.
          </p>
          <label className="flex min-w-0 flex-1 flex-col gap-1 font-body text-sm text-title">
            Your number
            <input
              inputMode="decimal"
              disabled={!!result}
              value={numeric.value}
              maxLength={40}
              onChange={(e) => setNumeric((n) => ({ ...n, value: e.target.value }))}
              className="min-h-12 w-full rounded-xl border-2 border-chip px-3 text-base"
            />
          </label>
          {q.numeric.unit !== null && (
            <label className="flex min-w-0 flex-1 flex-col gap-1 font-body text-sm text-title">
              Unit
              <input
                disabled={!!result}
                value={numeric.unit}
                maxLength={30}
                onChange={(e) => setNumeric((n) => ({ ...n, unit: e.target.value }))}
                className="min-h-12 w-full rounded-xl border-2 border-chip px-3 text-base"
              />
            </label>
          )}
        </div>
      )}

      {!result && (
        <fieldset className="m-0 mt-4 border-0 p-0">
          <legend className="mb-2 font-display text-sm font-semibold text-title">How sure are you?</legend>
          <div className="flex gap-2">
            {confidenceChoices.map((c) => (
              <label
                key={c.value}
                className={`press relative flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-full border-2 border-solid px-2 text-center font-display text-sm font-medium focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-brand ${
                  confidence === c.value ? "border-brand bg-brand text-white" : "border-chip bg-white text-title"
                }`}
              >
                <input
                  type="radio"
                  name={`confidence-${q.id}`}
                  value={c.value}
                  checked={confidence === c.value}
                  onChange={() => setConfidence(c.value)}
                  className="absolute inset-0 m-0 size-full cursor-pointer opacity-0"
                />
                {c.label}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {result && (
        <div role="status" className={`mt-4 rounded-2xl bg-page px-4 py-3 ${result.band === "passed" ? "motion-pop" : "motion-enter"}`}>
          <p className="font-display text-lg font-semibold text-title" data-testid="answer-result">{bandLabel(result.band)}</p>
          <Muted>{result.finished ? "That was the last question." : "Your answer was saved."}</Muted>
        </div>
      )}
      {!online && (
        <p role="alert" className="mt-4 rounded-2xl bg-page px-4 py-3 font-body text-sm text-title">
          {"You're offline."} Answers are checked by the server, so this needs internet. Your choices stay here until you are back online.
        </p>
      )}
      {err && (
        <div className="mt-4">
          <ErrorBox error={err} />
        </div>
      )}
    </Screen>
  );
}
