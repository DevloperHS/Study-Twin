"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";

type TourStep = {
  target: string;
  eyebrow: string;
  title: string;
  body: string;
};

type Spotlight = {
  top: number;
  right: number;
  bottom: number;
  left: number;
  width: number;
  height: number;
};

type View = {
  width: number;
  height: number;
  spotlight: Spotlight | null;
};

const STORAGE_KEY = "studytwin-home-tour-v1";
const PAD = 8;
const CARD_HEIGHT = 220;
const CARD_GAP = 28;

const STEPS: TourStep[] = [
  {
    target: 'main a[href="/learn"]',
    eyebrow: "Start here",
    title: "Learn one idea at a time",
    body: "Open chapters, follow prerequisites, and continue from exactly where you stopped.",
  },
  {
    target: 'main a[href="/revision"]',
    eyebrow: "Stay ahead",
    title: "Revise before you forget",
    body: "See what is due today and refresh weak ideas in a few focused minutes.",
  },
  {
    target: 'main a[href="/progress"]',
    eyebrow: "Know your level",
    title: "Track real progress",
    body: "Check mastered concepts and find wrong beliefs that still need fixing.",
  },
  {
    target: 'main a[href="/notes"]',
    eyebrow: "Your knowledge",
    title: "Search all your notes",
    body: "Save useful explanations and find them again from one search box.",
  },
  {
    target: 'main a[href="/timer"]',
    eyebrow: "Lock in",
    title: "Start a focused session",
    body: "Set one goal and study for up to 60 minutes without losing direction.",
  },
  {
    target: 'main a[href="/settings"]',
    eyebrow: "Make it yours",
    title: "Control your Study Twin",
    body: "Change your subject and manage questions, preferences, and your data.",
  },
];

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value));
}

function storeCompletion() {
  try {
    window.localStorage.setItem(STORAGE_KEY, "done");
  } catch {
    // The tour still works when storage is unavailable.
  }
}

export function HomeTour() {
  const [open, setOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [view, setView] = useState<View>({ width: 0, height: 0, spotlight: null });
  const id = useId().replace(/:/g, "");
  const maskId = `home-tour-mask-${id}`;
  const arrowId = `home-tour-arrow-${id}`;
  const step = STEPS[stepIndex];

  const finish = useCallback(() => {
    storeCompletion();
    setOpen(false);
  }, []);

  const measure = useCallback(() => {
    const element = document.querySelector<HTMLElement>(STEPS[stepIndex].target);
    const rect = element?.getBoundingClientRect();
    setView({
      width: window.innerWidth,
      height: window.innerHeight,
      spotlight: rect
        ? {
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
            left: rect.left,
            width: rect.width,
            height: rect.height,
          }
        : null,
    });
  }, [stepIndex]);

  useEffect(() => {
    let completed = false;
    try {
      completed = window.localStorage.getItem(STORAGE_KEY) === "done";
    } catch {
      // Show the tour if storage is unavailable.
    }
    if (completed) return;
    const timer = window.setTimeout(() => setOpen(true), 700);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!open) return;

    const target = document.querySelector<HTMLElement>(step.target);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "center" });

    const frame = window.requestAnimationFrame(measure);
    const settle = window.setTimeout(measure, reducedMotion ? 50 : 450);
    const observer = target ? new ResizeObserver(measure) : null;
    if (target) observer?.observe(target);

    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(settle);
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [measure, open, step.target]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") finish();
      if (event.key === "ArrowLeft") setStepIndex((current) => Math.max(0, current - 1));
      if (event.key === "ArrowRight") {
        if (stepIndex === STEPS.length - 1) finish();
        else setStepIndex((current) => current + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [finish, open, stepIndex]);

  const start = () => {
    setStepIndex(0);
    setOpen(true);
  };

  const next = () => {
    if (stepIndex === STEPS.length - 1) finish();
    else setStepIndex((current) => current + 1);
  };

  const viewportWidth = view.width || 390;
  const viewportHeight = view.height || 844;
  const cardWidth = Math.min(320, viewportWidth - 24);
  const target = view.spotlight;
  const targetX = target ? target.left + target.width / 2 : viewportWidth / 2;
  const roomBelow = target ? viewportHeight - target.bottom : 0;
  const placeBelow = target ? roomBelow >= CARD_HEIGHT + CARD_GAP + 12 : true;
  const cardLeft = target
    ? clamp(targetX - cardWidth / 2, 12, viewportWidth - cardWidth - 12)
    : (viewportWidth - cardWidth) / 2;
  const cardTop = target
    ? placeBelow
      ? clamp(target.bottom + CARD_GAP, 12, viewportHeight - CARD_HEIGHT - 12)
      : clamp(target.top - CARD_GAP - CARD_HEIGHT, 12, viewportHeight - CARD_HEIGHT - 12)
    : (viewportHeight - CARD_HEIGHT) / 2;
  const arrowStartX = clamp(targetX, cardLeft + 34, cardLeft + cardWidth - 34);
  const arrowStartY = placeBelow ? cardTop : cardTop + CARD_HEIGHT;
  const arrowEndY = target ? (placeBelow ? target.bottom + PAD + 2 : target.top - PAD - 2) : 0;
  const arrowPath = target
    ? `M ${arrowStartX} ${arrowStartY} C ${arrowStartX} ${(arrowStartY + arrowEndY) / 2}, ${targetX} ${(arrowStartY + arrowEndY) / 2}, ${targetX} ${arrowEndY}`
    : "";

  const launcher = (
    <button
      type="button"
      aria-label="Show feature tour"
      title="Show feature tour"
      onClick={start}
      className="mr-2 flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-chip bg-white font-display text-lg font-bold text-brand outline-offset-2 focus-visible:outline-3 focus-visible:outline-brand"
    >
      ?
    </button>
  );

  if (!open) return launcher;

  return (
    <>
      {launcher}
      {createPortal(
        <div className="fixed inset-0 z-[1000]" aria-live="polite">
          <svg className="pointer-events-none absolute inset-0 size-full" aria-hidden="true">
            <defs>
              <mask id={maskId} maskUnits="userSpaceOnUse">
                <rect width="100%" height="100%" fill="white" />
                {target && (
                  <rect
                    x={target.left - PAD}
                    y={target.top - PAD}
                    width={target.width + PAD * 2}
                    height={target.height + PAD * 2}
                    rx="22"
                    fill="black"
                  />
                )}
              </mask>
              <marker id={arrowId} viewBox="0 0 12 12" refX="9" refY="6" markerWidth="8" markerHeight="8" orient="auto">
                <path d="M 0 0 L 12 6 L 0 12 z" fill="#F4C430" />
              </marker>
            </defs>
            <rect width="100%" height="100%" fill="rgba(5, 20, 35, 0.72)" mask={`url(#${maskId})`} />
            {target && (
              <>
                <rect
                  x={target.left - PAD}
                  y={target.top - PAD}
                  width={target.width + PAD * 2}
                  height={target.height + PAD * 2}
                  rx="22"
                  fill="none"
                  stroke="#F4C430"
                  strokeWidth="3"
                  className="motion-safe:animate-pulse"
                />
                <path
                  d={arrowPath}
                  fill="none"
                  stroke="#F4C430"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray="2 10"
                  markerEnd={`url(#${arrowId})`}
                />
              </>
            )}
          </svg>

          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${id}-title`}
            aria-describedby={`${id}-body`}
            className="fixed flex flex-col rounded-[28px] border-2 border-white/70 bg-white p-5 text-title shadow-2xl"
            style={{ left: cardLeft, top: cardTop, width: cardWidth, height: CARD_HEIGHT }}
          >
            <div className="flex items-center justify-between gap-3">
              <span className="rounded-full bg-[#FFF4B8] px-3 py-1 font-display text-[11px] font-bold tracking-[0.08em] text-[#705600] uppercase">
                {step.eyebrow}
              </span>
              <span className="font-body text-xs font-medium text-muted">
                {stepIndex + 1}/{STEPS.length}
              </span>
            </div>

            <h2 id={`${id}-title`} className="mt-3 font-display text-xl leading-7 font-bold text-title">
              {step.title}
            </h2>
            <p id={`${id}-body`} className="mt-1 font-body text-sm leading-5 text-muted">
              {step.body}
            </p>

            <div className="mt-auto flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5" aria-label={`Step ${stepIndex + 1} of ${STEPS.length}`}>
                {STEPS.map((item, index) => (
                  <span
                    key={item.target}
                    className={`h-2 rounded-full transition-all ${index === stepIndex ? "w-6 bg-[#F4C430]" : "w-2 bg-[#D7DEE3]"}`}
                  />
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={finish} className="min-h-10 cursor-pointer px-2 font-display text-xs font-semibold text-muted">
                  Skip
                </button>
                <button
                  type="button"
                  onClick={next}
                  className="min-h-11 cursor-pointer rounded-full border-0 bg-brand px-5 font-display text-sm font-semibold text-white outline-offset-2 focus-visible:outline-3 focus-visible:outline-brand"
                >
                  {stepIndex === STEPS.length - 1 ? "Let's go" : "Next"}
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
