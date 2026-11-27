"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "@/src/lib/api";
import {
  bandLabel,
  buildAnswer,
  canSubmit,
  confidenceChoices,
  frequencyNote,
  initialNumeric,
  numericField,
  type AnswerResult,
  type Confidence,
  type Question,
  type Run,
  type RunKind,
} from "@/src/lib/assess";
import { useLoad } from "@/src/lib/useLoad";
import { MathText } from "./MathText";
import { ErrorBox, Loading, MainButton, SecondaryButton, useOnline } from "./ui";

type Props = {
  kind: RunKind;
  runId: string;
  /** Diagnostics let the student skip one question at a time. */
  skippable?: boolean;
  /** What to show once the run is finished (the run carries its summary). */
  summary: (run: Run) => ReactNode;
  /** Called once when the run is finished. */
  onFinished?: (run: Run) => void;
};

const optionClass = (on: boolean) =>
  `flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl border-2 border-solid px-4 py-2 font-body text-[15px] text-title focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-brand ${on ? "border-brand bg-page" : "border-chip bg-white"}`;

function Options({ q, selected, none, onToggle, onNone }: { q: Question; selected: string[]; none: boolean; onToggle: (id: string) => void; onNone: () => void }) {
  const multi = q.kind === "msq";
  const name = `q-${q.id}`;
  return (
    <div className="flex flex-col gap-2">
      {q.options.map((o) => (
        <label key={o.id} className={optionClass(selected.includes(o.id))}>
          <input type={multi ? "checkbox" : "radio"} name={name} value={o.id} checked={selected.includes(o.id)} onChange={() => onToggle(o.id)} className="size-5 shrink-0 accent-[#0B685F]" />
          <span>
            <MathText text={o.text} />
          </span>
        </label>
      ))}
      {multi ? (
        <label className={optionClass(none)}>
          <input type="checkbox" name={name} checked={none} onChange={onNone} className="size-5 shrink-0 accent-[#0B685F]" />
          <span>None of these</span>
        </label>
      ) : null}
    </div>
  );
}

const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Please try again.");

function Player({ kind, run, skippable, refetch }: { kind: RunKind; run: Run; skippable: boolean; refetch: () => void }) {
  const online = useOnline();
  const q = run.next_question;
  const [selected, setSelected] = useState<string[]>([]);
  const [none, setNone] = useState(false);
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [numeric, setNumeric] = useState(() => (run.next_question ? initialNumeric(run.next_question) : { value: "", unit: "" }));
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The parent keys this component by question id, so every question starts with clean state and a fresh clock.
  const [shownAt] = useState(() => Date.now());

  if (!q) return null;
  const numericAsked = numericField(q);
  const total = run.progress.total;
  const position = result ? result.progress.done : run.progress.done + 1;
  const toggle = (id: string) => {
    setNone(false);
    setSelected((cur) => (q.kind === "mcq" ? [id] : cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };
  const ready = canSubmit({ kind: q.kind, selected, none, confidence }) && online && !busy && (!numericAsked || numeric.value.trim() !== "");

  async function submit() {
    if (!confidence || !ready) return;
    setBusy(true);
    setError(null);
    try {
      const body = buildAnswer({
        questionId: q!.id,
        selected,
        none,
        confidence,
        responseMs: Date.now() - shownAt,
        numeric: numericAsked ? { value: numeric.value, unit: numericAsked.unit === null ? undefined : numeric.unit } : undefined,
      });
      setResult(await api.answer(kind, run.id, body));
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function skip() {
    setBusy(true);
    setError(null);
    try {
      await api.skipQuestion(run.id, q!.id);
      refetch();
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  }

  return (
    <>
      <p className="m-0 font-body text-xs text-muted" data-testid="run-progress">
        Question {position} of {total}
      </p>
      <p className="mt-0 mb-2 font-body text-xs text-muted">{q.concept_name}</p>
      {run.question_frequency === "off" && kind === "topic_test" ? (
        <p className="mt-0 mb-3 font-body text-sm text-title" data-testid="frequency-note">
          {frequencyNote("off")}
        </p>
      ) : null}
      {run.notes.map((n) => (
        <p key={n} className="mt-0 mb-2 font-body text-xs text-muted">
          {n}
        </p>
      ))}

      <div data-testid="question" className="mb-5">
        <p className="mt-0 mb-3 font-serif text-[17px] leading-[1.6] whitespace-pre-line text-title">
          <MathText text={q.stem} />
        </p>
        {result ? (
          <div className="flex flex-col gap-2">
            {q.options.map((o) => (
              <p key={o.id} className={`${optionClass(selected.includes(o.id))} m-0`}>
                <MathText text={o.text} />
              </p>
            ))}
          </div>
        ) : (
          <fieldset className="m-0 border-0 p-0">
            <legend className="sr-only">{q.kind === "msq" ? "Choose the options you think apply" : "Choose one option"}</legend>
            <Options q={q} selected={selected} none={none} onToggle={toggle} onNone={() => (setNone((n) => !n), setSelected([]))} />
          </fieldset>
        )}
      </div>

      {result ? (
        <p data-testid="answer-result" role="status" className="mt-0 mb-4 font-display text-2xl font-bold text-title">
          {bandLabel(result.band)}
        </p>
      ) : (
        <>
          <div role="radiogroup" aria-label="How sure are you?" className="mb-4 flex flex-wrap gap-2">
            <p className="m-0 basis-full font-display text-sm font-medium text-title" aria-hidden="true">
              How sure are you?
            </p>
            {confidenceChoices.map((c) => (
              <label key={c.value} className={`${optionClass(confidence === c.value)} relative flex-1 justify-center px-3 text-center`}>
                <input type="radio" name="confidence" value={c.value} checked={confidence === c.value} onChange={() => setConfidence(c.value)} className="absolute inset-0 m-0 size-full cursor-pointer opacity-0" />
                {c.label}
              </label>
            ))}
          </div>
          {numericAsked ? (
            <div className="mb-4 flex flex-wrap gap-3" data-testid="numeric-answer">
              <p className="m-0 w-full font-body text-sm text-title">
                This question also needs a number{numericAsked.unit ? `, in ${numericAsked.unit} or another unit that fits` : ""}.
              </p>
              <label className="flex flex-col gap-1 font-display text-sm font-medium text-title">
                Your number
                <input inputMode="decimal" value={numeric.value} onChange={(e) => setNumeric((n) => ({ ...n, value: e.target.value }))} className="min-h-12 w-40 rounded-2xl border-2 border-solid border-chip px-3 font-body text-base" />
              </label>
              {numericAsked.unit !== null ? (
                <label className="flex flex-col gap-1 font-display text-sm font-medium text-title">
                  Unit
                  <input value={numeric.unit} onChange={(e) => setNumeric((n) => ({ ...n, unit: e.target.value }))} className="min-h-12 w-32 rounded-2xl border-2 border-solid border-chip px-3 font-body text-base" />
                </label>
              ) : null}
            </div>
          ) : null}
          {skippable ? (
            <div className="mb-4">
              <SecondaryButton onClick={skip} disabled={busy || !online}>
                Skip this question
              </SecondaryButton>
            </div>
          ) : null}
        </>
      )}

      {!online ? (
        <p role="alert" className="mt-0 mb-3 rounded-2xl bg-page px-4 py-3 font-body text-sm text-title" data-testid="needs-internet">
          Grading needs internet. Your choices stay on this screen until you are back online.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-0 mb-3 font-body text-sm text-title">
          {error}
        </p>
      ) : null}

      {result ? (
        <MainButton
          onClick={() => {
            setBusy(true);
            refetch();
          }}
          disabled={busy}
        >
          {busy ? "Loading…" : result.finished ? "See your result" : "Next question"}
        </MainButton>
      ) : (
        <MainButton onClick={submit} disabled={!ready}>
          {busy ? "Checking…" : "Submit answer"}
        </MainButton>
      )}
    </>
  );
}

/** Plays one assessment run (diagnostic, topic test, root check) against the real API, question by question. */
export function RunPlayer({ kind, runId, skippable = false, summary, onFinished }: Props) {
  const load = useLoad(() => api.run(kind, runId), [kind, runId]);
  const done = useRef(false);
  const run = load.data;
  useEffect(() => {
    if (run?.status === "finished" && !done.current) {
      done.current = true;
      onFinished?.(run);
    }
  }, [run, onFinished]);

  if (!run) return load.error ? <ErrorBox error={load.error} retry={load.reload} /> : <Loading label="Getting your questions…" />;
  if (run.status === "finished" || !run.next_question) return <>{summary(run)}</>;
  return (
    <>
      {load.error ? <ErrorBox error={load.error} retry={load.reload} /> : null}
      <Player key={run.next_question.id} kind={kind} run={run} skippable={skippable} refetch={load.reload} />
    </>
  );
}
