"use client";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { MainButton } from "@/components/MainButton";
import { MathText } from "@/components/MathText";
import { QueryGate } from "@/components/QueryGate";
import { ApiFailure, apiFetch } from "@/lib/api";
import {
  bandLabel,
  buildAnswer,
  canSubmit,
  confidenceChoices,
  frequencyNote,
  needsNumeric,
  runPath,
  type AnswerResult,
  type Confidence,
  type Question,
  type Run,
  type RunKind,
} from "@/lib/assess";
import { useOnline } from "@/lib/online";

type Props = {
  kind: RunKind;
  runId: string;
  /** Diagnostics let the student skip one question at a time. */
  skippable?: boolean;
  /** What to show once the run is finished (the run carries its summary). */
  summary: (run: Run) => ReactNode;
  /** Called once when the run is finished, for things like marking the first completed topic. */
  onFinished?: (run: Run) => void;
};

const optionClass = (on: boolean) =>
  `flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-4 py-2 focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-black ${on ? "border-2 border-black" : "border-line"}`;
const secondary = "min-h-11 rounded-lg border border-black bg-white px-4 font-semibold";

function Options({ q, selected, none, onToggle, onNone }: { q: Question; selected: string[]; none: boolean; onToggle: (id: string) => void; onNone: () => void }) {
  const multi = q.kind === "msq";
  const name = `q-${q.id}`;
  return (
    <div className="flex flex-col gap-2">
      {q.options.map((o) => {
        const on = selected.includes(o.id);
        return (
          <label key={o.id} className={optionClass(on)}>
            <input
              type={multi ? "checkbox" : "radio"}
              name={name}
              value={o.id}
              checked={on}
              onChange={() => onToggle(o.id)}
              className="h-5 w-5 shrink-0 accent-black"
            />
            <span>
              <MathText text={o.text} />
            </span>
          </label>
        );
      })}
      {multi ? (
        <label className={optionClass(none)}>
          <input type="checkbox" name={name} checked={none} onChange={onNone} className="h-5 w-5 shrink-0 accent-black" />
          <span>None of these</span>
        </label>
      ) : null}
    </div>
  );
}

function Player({ kind, run, skippable, refetch, onFinishedRun }: { kind: RunKind; run: Run; skippable: boolean; refetch: () => Promise<Run | null>; onFinishedRun: (r: Run) => void }) {
  const online = useOnline();
  const q = run.next_question;
  const [selected, setSelected] = useState<string[]>([]);
  const [none, setNone] = useState(false);
  const [confidence, setConfidence] = useState<Confidence | null>(null);
  const [numeric, setNumeric] = useState({ value: "", unit: "" });
  const [numericNeeded, setNumericNeeded] = useState(false);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shownAt = useRef(Date.now());

  // A new question starts clean.
  const qid = q?.id;
  useEffect(() => {
    setSelected([]);
    setNone(false);
    setConfidence(null);
    setNumeric({ value: "", unit: "" });
    setNumericNeeded(false);
    setResult(null);
    setError(null);
    shownAt.current = Date.now();
  }, [qid]);

  if (!q) return null;
  const total = run.progress.total;
  const position = result ? result.progress.done : run.progress.done + 1;
  const toggle = (id: string) => {
    setNone(false);
    setSelected((cur) => (q.kind === "mcq" ? [id] : cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  };
  const ready = canSubmit({ kind: q.kind, selected, none, confidence }) && online && !busy && (!numericNeeded || numeric.value.trim() !== "");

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
        responseMs: Date.now() - shownAt.current,
        numeric: numericNeeded ? numeric : undefined,
      });
      setResult(await apiFetch<AnswerResult>(runPath(kind, run.id, "/answers"), { method: "POST", body }));
    } catch (e) {
      if (e instanceof ApiFailure && needsNumeric(e)) {
        setNumericNeeded(true);
        setError("This question also needs a number. Type it with its unit, then submit again.");
      } else setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function next() {
    setBusy(true);
    try {
      const fresh = await refetch();
      if (fresh?.status === "finished") onFinishedRun(fresh);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function skip() {
    setBusy(true);
    setError(null);
    try {
      await apiFetch(runPath(kind, run.id, "/skip"), { method: "POST", body: { question_id: q!.id } });
      const fresh = await refetch();
      if (fresh?.status === "finished") onFinishedRun(fresh);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p className="mb-1 mt-0 text-sm text-muted" data-testid="run-progress">
        Question {position} of {total}
      </p>
      <p className="mb-1 mt-0 text-sm text-muted">{q.concept_name}</p>
      {run.question_frequency === "off" && kind === "topic_test" ? (
        <p className="mb-3 mt-0 text-sm" data-testid="frequency-note">
          {frequencyNote("off")}
        </p>
      ) : null}
      {run.notes.map((n) => (
        <p key={n} className="mb-2 mt-0 text-sm text-muted">
          {n}
        </p>
      ))}

      <div data-testid="question" className="mb-5">
        <p className="mb-3 mt-0 whitespace-pre-line text-lg leading-snug">
          <MathText text={q.stem} />
        </p>
        {result ? (
          <div className="flex flex-col gap-2" aria-hidden={false}>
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
        <div className="mb-4">
          <p data-testid="answer-result" role="status" className="m-0 text-2xl font-bold">
            {bandLabel(result.band)}
          </p>
        </div>
      ) : (
        <>
          <div role="radiogroup" aria-label="How sure are you?" className="mb-4 flex flex-wrap gap-2">
            <p className="m-0 basis-full text-base font-medium" aria-hidden="true">
              How sure are you?
            </p>
            {confidenceChoices.map((c) => (
              <label key={c.value} className={`${optionClass(confidence === c.value)} relative flex-1 justify-center px-3 text-center`}>
                <input
                  type="radio"
                  name="confidence"
                  value={c.value}
                  checked={confidence === c.value}
                  onChange={() => setConfidence(c.value)}
                  className="absolute inset-0 m-0 h-full w-full cursor-pointer opacity-0"
                />
                {c.label}
              </label>
            ))}
          </div>
          {numericNeeded ? (
            <div className="mb-4 flex flex-wrap gap-3">
              <label className="flex flex-col gap-1 font-medium">
                Your number
                <input
                  inputMode="decimal"
                  value={numeric.value}
                  onChange={(e) => setNumeric((n) => ({ ...n, value: e.target.value }))}
                  className="min-h-12 w-40 rounded-lg border border-black px-3 text-base"
                />
              </label>
              <label className="flex flex-col gap-1 font-medium">
                Unit
                <input
                  value={numeric.unit}
                  onChange={(e) => setNumeric((n) => ({ ...n, unit: e.target.value }))}
                  className="min-h-12 w-32 rounded-lg border border-black px-3 text-base"
                />
              </label>
            </div>
          ) : null}
          {skippable ? (
            <button type="button" className={`${secondary} mb-4`} onClick={skip} disabled={busy || !online}>
              Skip this question
            </button>
          ) : null}
        </>
      )}

      {!online ? (
        <p role="alert" className="mb-3 mt-0 rounded-lg border border-line p-3" data-testid="needs-internet">
          Grading needs internet. Your choices stay on this screen until you are back online.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mb-3 mt-0">
          {error}
        </p>
      ) : null}

      {result ? (
        <MainButton onClick={next} busy={busy}>
          {result.finished ? "See your result" : "Next question"}
        </MainButton>
      ) : (
        <MainButton onClick={submit} disabled={!ready && !busy} busy={busy}>
          Submit answer
        </MainButton>
      )}
    </>
  );
}

/** Plays one assessment run (diagnostic, topic test, root check) against the real API, question by question. */
export function RunPlayer({ kind, runId, skippable = false, summary, onFinished }: Props) {
  const query = useQuery({
    queryKey: ["run", kind, runId],
    queryFn: () => apiFetch<Run>(runPath(kind, runId)),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const done = useRef(false);
  const run = query.data;
  useEffect(() => {
    if (run?.status === "finished" && !done.current) {
      done.current = true;
      onFinished?.(run);
    }
  }, [run, onFinished]);

  return (
    <QueryGate query={query} what="your questions">
      {(r) =>
        r.status === "finished" || !r.next_question ? (
          summary(r)
        ) : (
          <Player
            key={r.next_question.id}
            kind={kind}
            run={r}
            skippable={skippable}
            refetch={async () => (await query.refetch()).data ?? null}
            onFinishedRun={() => undefined}
          />
        )
      }
    </QueryGate>
  );
}
