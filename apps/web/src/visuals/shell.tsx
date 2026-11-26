"use client";
import { useId, type ReactNode } from "react";

/** The frame every widget draws inside: a title, a plain-text description, then the controls. */
export function Shell({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const id = useId();
  return (
    <section data-testid="widget" aria-labelledby={`${id}-t`} aria-describedby={`${id}-d`} className="rounded-xl border border-line p-3">
      <h3 id={`${id}-t`} className="m-0 text-base font-semibold">{title}</h3>
      <p id={`${id}-d`} className="mb-2 mt-1 text-sm text-muted" data-testid="widget-description">{description}</p>
      {children}
    </section>
  );
}

/** A numbered list of worked steps (the "show the steps" content). */
export function StepList({ steps, current }: { steps: ReactNode[]; current?: number }) {
  return (
    <ol className="m-0 my-2 list-decimal pl-6 text-sm" data-testid="steps">
      {steps.map((s, i) => (
        <li key={i} className={`py-0.5 ${current === i ? "font-semibold" : ""}`} aria-current={current === i ? "step" : undefined}>
          {s}
        </li>
      ))}
    </ol>
  );
}
