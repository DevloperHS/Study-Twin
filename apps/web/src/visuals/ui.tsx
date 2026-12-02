"use client";
// Small controls shared by the widgets, in the app's style. Every control is at least 44 px tall,
// has a text label and works by tap and keyboard.
import { useId, type CSSProperties, type ReactNode } from "react";

const BASE =
  "inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full border-2 border-solid px-3 font-display text-sm font-medium outline-offset-2 focus-visible:outline-3 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-45";

export function Btn({ children, onClick, pressed, disabled, testId, label }: { children: ReactNode; onClick: () => void; pressed?: boolean; disabled?: boolean; testId?: string; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      aria-label={label}
      disabled={disabled}
      data-testid={testId}
      className={`press ${BASE} ${pressed ? "border-brand bg-brand text-white" : "border-chip bg-white text-title"}`}
    >
      {children}
    </button>
  );
}

/** A labelled range input with its value shown. */
export function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format,
  testId,
  unit = "",
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  testId?: string;
  unit?: string;
}) {
  const id = useId();
  return (
    <div className="my-2">
      <label htmlFor={id} className="flex items-baseline justify-between gap-2 font-body text-sm text-title">
        <span>{label}</span>
        <output htmlFor={id} data-testid={testId ? `${testId}-value` : undefined} className="font-display font-semibold text-brand tabular-nums">
          {format ? format(value) : String(value)}
          {unit}
        </output>
      </label>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        data-testid={testId}
        onChange={(e) => onChange(Number(e.target.value))}
        className="metal-range"
        style={{ "--p": `${max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0}%` } as CSSProperties}
      />
    </div>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <div className="my-2 flex flex-wrap items-center gap-2">{children}</div>;
}

/** The frame every widget draws inside: a title, a plain-text description (read by screen readers), then the controls. */
export function Shell({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const id = useId();
  return (
    <section data-testid="widget" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`} className="rounded-3xl border-2 border-chip bg-white p-3">
      <h3 id={`${id}-t`} className="font-display text-[15px] font-semibold text-title">
        {title}
      </h3>
      <p id={`${id}-d`} className="mt-1 mb-2 font-body text-sm leading-5 text-muted" data-testid="widget-description">
        {description}
      </p>
      {children}
    </section>
  );
}

/** A numbered list of worked steps (the "show the steps" content). */
export function StepList({ steps, current }: { steps: ReactNode[]; current?: number }) {
  return (
    <ol className="my-2 list-decimal pl-6 font-body text-sm leading-5 text-title" data-testid="steps">
      {steps.map((s, i) => (
        <li key={i} className={`py-0.5 ${current === i ? "font-semibold" : ""}`} aria-current={current === i ? "step" : undefined}>
          {s}
        </li>
      ))}
    </ol>
  );
}
