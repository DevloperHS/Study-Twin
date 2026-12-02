"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { motionMs } from "@/src/lib/motion";

/**
 * Bottom sheet (mobile UI pattern): 1 container with rounded top corners, 2 content (rows of icon + label, or any
 * content), 3 a full-width Cancel button, 4 a drag handle. Slides up; closes by Cancel, tapping outside, Escape,
 * or dragging the handle down. Keeps keyboard focus inside while open and gives it back on close.
 */
export function BottomSheet({
  title,
  subtitle,
  onClose,
  children,
  actions,
  cancelLabel = "Cancel",
  role = "dialog",
  busy,
}: {
  title: string;
  subtitle?: ReactNode;
  onClose: () => void;
  children?: ReactNode;
  /** Main action(s), shown above Cancel. */
  actions?: ReactNode;
  cancelLabel?: string;
  role?: "dialog" | "alertdialog";
  busy?: boolean;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  const [drag, setDrag] = useState(0);
  const start = useRef<number | null>(null);
  const closingRef = useRef(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const close = useCallback(() => {
    if (busy || closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    // Wait for the slide-down (--motion-fast), then tell the parent.
    closeTimer.current = setTimeout(onClose, motionMs("fast"));
  }, [busy, onClose]);
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const first = panel.current?.querySelector<HTMLElement>("[data-autofocus], textarea, input, select");
    (first ?? panel.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else if (e.key === "Tab" && panel.current) {
        const f = Array.from(panel.current.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'));
        if (!f.length) return;
        const a = f[0], z = f[f.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      before?.focus?.();
    };
  }, [close]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" onClick={close}>
      <div aria-hidden="true" className={`absolute inset-0 bg-black/40 ${closing ? "motion-scrim-out" : "motion-fade"}`} />
      <div
        ref={panel}
        role={role}
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className={`relative flex max-h-[90dvh] w-full max-w-[390px] flex-col rounded-t-[24px] bg-white shadow-[0_-8px_30px_rgba(0,0,0,0.12)] outline-none ${
          closing ? "motion-sheet-out" : "motion-sheet-in"
        }`}
        // While dragging, the sheet follows the finger with no easing; on release it eases back (or closes).
        style={drag ? { transform: `translate3d(0, ${drag}px, 0)`, transition: "none" } : undefined}
      >
        {/* 4 · drag handle */}
        <div
          className="flex h-6 shrink-0 cursor-grab touch-none items-center justify-center"
          onPointerDown={(e) => {
            start.current = e.clientY;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => start.current !== null && setDrag(Math.max(0, e.clientY - start.current))}
          onPointerUp={() => {
            const d = drag;
            start.current = null;
            setDrag(0);
            if (d > 80) close();
          }}
          onPointerCancel={() => {
            start.current = null;
            setDrag(0);
          }}
        >
          <span aria-hidden="true" className="h-1 w-9 rounded-full bg-[#d0d5dd]" />
        </div>
        <div className="shrink-0 px-5 pb-2">
          <h2 id={`${id}-t`} className="font-display text-base font-bold text-title">{title}</h2>
          {subtitle && <div className="mt-0.5 font-body text-sm text-muted">{subtitle}</div>}
        </div>
        {/* 2 · content */}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-2">{children}</div>
        {/* 3 · actions + Cancel */}
        <div className="flex shrink-0 flex-col gap-2 px-5 pt-2 pb-[max(16px,env(safe-area-inset-bottom))]">
          {actions}
          <button
            type="button"
            onClick={close}
            disabled={busy}
            className="press flex min-h-12 w-full cursor-pointer items-center justify-center rounded-full border-0 bg-[#ececec] font-display text-[15px] font-medium text-[#4b5563] outline-offset-2 focus-visible:outline-3 focus-visible:outline-brand disabled:opacity-45"
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/** 2 · a content row: icon + label, 48 px tall. */
export function SheetItem({ icon, label, onClick, disabled, pressed }: { icon: ReactNode; label: string; onClick: () => void; disabled?: boolean; pressed?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      className={`press-fade flex min-h-12 w-full cursor-pointer items-center gap-4 rounded-xl border-0 bg-transparent px-1 text-left font-body text-[15px] outline-offset-0 focus-visible:outline-3 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-45 ${
        pressed ? "font-semibold text-brand" : "text-title"
      }`}
    >
      <span aria-hidden="true" className={`flex size-6 shrink-0 items-center justify-center ${pressed ? "text-brand" : "text-[#4b5563]"}`}>
        {icon}
      </span>
      {label}
    </button>
  );
}

const ic = (d: string) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
);
export const ICONS = {
  simpler: ic("M4 7h16M4 12h10M4 17h6"),
  steps: ic("M5 6h2M5 12h2M5 18h2M10 6h9M10 12h9M10 18h9"),
  example: ic("M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.4 1 1.1 1 1.8V16h5v-.3c0-.7.4-1.4 1-1.8A6 6 0 0 0 12 3z"),
  explain: ic("M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5h.01"),
  save: ic("M6 3h12v18l-6-4-6 4z"),
  doubt: ic("M4 4h16v12H9l-5 4zM12 8.5v3M12 13.5h.01"),
  report: ic("M5 21V4M5 4h11l-2 4 2 4H5"),
  download: ic("M12 4v11M7 11l5 5 5-5M5 20h14"),
};
