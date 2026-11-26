"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ONBOARDING_SLIDES, type OnboardingSlide } from "@/src/data/onboarding-slides";
import { FIGURES } from "./figures";

const AUTO_MS = 4000;
const DOT_STEP = 28; // px between dot centres
const NEXT_HREF = "/subjects"; // pick a subject, then consent (no sign-in anywhere)

function subscribeMotion(cb: () => void) {
  const m = window.matchMedia("(prefers-reduced-motion: reduce)");
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}
function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeMotion, () => window.matchMedia("(prefers-reduced-motion: reduce)").matches, () => false);
}

function Figure({ slide, priority }: { slide: OnboardingSlide; priority: boolean }) {
  const f = slide.figure;
  if (f.type === "svg") {
    const Svg = FIGURES[f.name];
    return (
      <div role="img" aria-label={slide.title} className="absolute inset-0 flex items-center justify-center px-4 pt-[max(24px,env(safe-area-inset-top))] pb-14">
        <Svg />
      </div>
    );
  }
  return (
    <Image
      src={f.src}
      alt={f.alt || slide.title}
      fill
      priority={priority}
      sizes="390px"
      className={f.fit === "cover" ? "object-cover object-top" : "object-contain p-6 pb-14"}
    />
  );
}

const EASE = "cubic-bezier(0.22, 0.8, 0.24, 1)";
const SLIDE_MS = 450;

/**
 * Welcome carousel: all slides sit side by side and slide across together (figure and text); while a finger
 * is down they follow it, and on release they settle on the nearest slide. The yellow dot moves with them.
 * Auto-advances every 4 s (paused while a finger is down, stops on the last slide, off with reduced motion).
 * Swipe, tap a dot, or use the arrow keys.
 */
export function OnboardingCarousel({ slides = ONBOARDING_SLIDES }: { slides?: OnboardingSlide[] }) {
  const router = useRouter();
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [drag, setDrag] = useState<number | null>(null); // finger offset in px while dragging
  const [width, setWidth] = useState(390);
  const start = useRef<{ x: number; y: number; t: number; w: number; horizontal: boolean | null } | null>(null);
  const n = slides.length;
  const last = index === n - 1;

  const go = (i: number) => setIndex(Math.max(0, Math.min(n - 1, i)));
  const goRef = useRef(go);
  useEffect(() => {
    goRef.current = go;
  });

  const held = drag !== null;
  useEffect(() => {
    if (reduced || held || last) return;
    const t = setTimeout(() => goRef.current(index + 1), AUTO_MS);
    return () => clearTimeout(t);
  }, [index, held, last, reduced]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") goRef.current(index + 1);
      else if (e.key === "ArrowLeft") goRef.current(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index]);

  // Rubber band at the first and last slide.
  const pull = drag === null ? 0 : (index === 0 && drag > 0) || (last && drag < 0) ? drag / 3 : drag;
  const moving = drag === null && !reduced;
  const track = (extra = 0): React.CSSProperties => ({
    transform: `translate3d(calc(${-index * 100}% + ${pull * (1 + extra)}px), 0, 0)`,
    transition: moving ? `transform ${SLIDE_MS}ms ${EASE}` : "none",
  });
  const progress = Math.max(0, Math.min(n - 1, index - pull / width));

  function end(e: React.PointerEvent) {
    const s = start.current;
    start.current = null;
    const dx = drag ?? 0;
    setDrag(null);
    if (!s || !s.horizontal) return;
    const fast = Math.abs(dx) / Math.max(1, e.timeStamp - s.t) > 0.45; // a quick flick
    if (Math.abs(dx) > s.w * 0.22 || (fast && Math.abs(dx) > 24)) go(index + (dx < 0 ? 1 : -1));
  }

  return (
    <section
      role="region"
      aria-roledescription="carousel"
      aria-label="Welcome to Study Twin"
      className="relative flex min-h-0 flex-1 touch-pan-y flex-col select-none"
      onPointerDown={(e) => {
        start.current = { x: e.clientX, y: e.clientY, t: e.timeStamp, w: e.currentTarget.clientWidth || 390, horizontal: null };
        setWidth(e.currentTarget.clientWidth || 390);
        setDrag(0);
      }}
      onPointerMove={(e) => {
        const s = start.current;
        if (!s) return;
        const dx = e.clientX - s.x, dy = e.clientY - s.y;
        if (s.horizontal === null && Math.hypot(dx, dy) > 6) s.horizontal = Math.abs(dx) > Math.abs(dy);
        if (s.horizontal) setDrag(dx);
      }}
      onPointerUp={end}
      onPointerCancel={() => {
        start.current = null;
        setDrag(null);
      }}
    >
      {/* Figures: one track that slides */}
      <div className="relative min-h-0 flex-1 overflow-hidden bg-hero min-[476px]:h-[444px] min-[476px]:flex-none">
        <div className="absolute inset-0 flex will-change-transform" style={track()}>
          {slides.map((s, i) => (
            <div
              key={s.id}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${n}`}
              aria-hidden={i !== index}
              className="relative h-full w-full shrink-0 overflow-hidden"
            >
              <Figure slide={s} priority={i === 0} />
            </div>
          ))}
        </div>
      </div>
      {!last && (
        <button
          type="button"
          onClick={() => router.push(NEXT_HREF)}
          className="absolute top-[max(8px,env(safe-area-inset-top))] right-2 z-20 flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent px-3 font-display text-sm font-medium text-white outline-offset-2 focus-visible:outline-3 focus-visible:outline-white"
        >
          Skip
        </button>
      )}
      <div className="relative z-10 -mt-[49px] flex flex-col items-center rounded-t-sheet bg-white px-4 pt-[21px] pb-[max(2rem,env(safe-area-inset-bottom))] min-[476px]:h-[343px] min-[476px]:pb-0">
        <div className="relative flex" role="group" aria-label="Choose a slide">
          {slides.map((s, i) => (
            <button
              key={s.id}
              type="button"
              aria-label={`Slide ${i + 1} of ${n}: ${s.title}`}
              aria-current={i === index ? "true" : undefined}
              onClick={() => go(i)}
              className="-my-[16.5px] flex size-11 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent outline-offset-[-6px] focus-visible:outline-3 focus-visible:outline-brand"
              style={{ marginLeft: i ? DOT_STEP - 44 : 0 }}
            >
              <span className="size-[11px] rounded-full bg-dot" />
            </button>
          ))}
          <span
            aria-hidden="true"
            data-testid="active-dot"
            className="pointer-events-none absolute top-1/2 left-[16.5px] h-[11px] rounded-full bg-accent"
            style={{
              width: 11,
              transform: `translate(${progress * DOT_STEP}px, -50%)`,
              transition: moving ? `transform 220ms ${EASE}` : "none",
            }}
          />
        </div>
        {/* Text: its own track, sliding with the figures; the slides beside it fade out */}
        <div className="-mx-4 w-[calc(100%+2rem)] overflow-hidden">
          <div className="flex will-change-transform" style={track()}>
            {slides.map((s, i) => {
              const Title = i === index ? "h1" : "p";
              return (
                <div
                  key={s.id}
                  aria-hidden={i !== index}
                  className="flex w-full shrink-0 flex-col items-center px-4"
                  style={{ opacity: i === index ? 1 : 0.15, transition: moving ? `opacity ${SLIDE_MS}ms ${EASE}` : "none" }}
                >
                  <Title className="mt-7 flex h-[72px] w-[300px] items-center justify-center text-center text-balance font-display text-2xl leading-9 font-bold tracking-[0.01em] text-title">
                    {s.title}
                  </Title>
                  <p className="mt-[7.5px] h-[73px] max-w-[328px] text-center font-body text-[13px] leading-[18.2px] tracking-[-0.01em] text-ink">{s.subtitle}</p>
                </div>
              );
            })}
          </div>
        </div>
        <button
          type="button"
          onClick={() => (last ? router.push(NEXT_HREF) : go(index + 1))}
          className="mt-6 flex h-[60px] w-[204px] cursor-pointer items-center justify-center rounded-[30px] border-0 bg-black font-display text-xl leading-none tracking-[-0.02em] text-white outline-offset-4 transition-transform duration-150 outline-none focus-visible:outline-3 focus-visible:outline-brand active:scale-[0.97]"
        >
          {last ? "Let's go" : "Next"}
        </button>
      </div>
    </section>
  );
}
