"use client";
// Small controls shared by the widgets. Every control is at least 44 px tall, has a text label and works by tap and keyboard.
import { useId, type ReactNode } from "react";

const base = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border px-3 text-sm font-medium bg-white text-black border-black disabled:opacity-100 disabled:border-line disabled:text-muted";

export function Btn({ children, onClick, pressed, disabled, testId, label }: { children: ReactNode; onClick: () => void; pressed?: boolean; disabled?: boolean; testId?: string; label?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      aria-label={label}
      disabled={disabled}
      data-testid={testId}
      className={`${base} ${pressed ? "underline decoration-2 underline-offset-4 font-bold" : ""}`}
    >
      {children}
    </button>
  );
}

/** A labelled range input. The number is the tracked value, so it takes the one blue accent. */
export function Slider({
  label, value, min, max, step, onChange, format, testId, tracked = false, unit = "",
}: {
  label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void;
  format?: (v: number) => string; testId?: string; tracked?: boolean; unit?: string;
}) {
  const id = useId();
  const shown = format ? format(value) : String(value);
  return (
    <div className="my-2">
      <label htmlFor={id} className="flex items-baseline justify-between gap-2 text-sm">
        <span>{label}</span>
        <output htmlFor={id} data-testid={testId ? `${testId}-value` : undefined} className={`font-semibold tabular-nums ${tracked ? "text-accent" : ""}`}>
          {shown}{unit}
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
        className="block h-11 w-full touch-pan-y accent-black"
      />
    </div>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <div className="my-2 flex flex-wrap items-center gap-2">{children}</div>;
}
