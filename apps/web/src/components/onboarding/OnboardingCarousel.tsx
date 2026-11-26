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

/**
 * Welcome carousel: the figure and the text change together; the yellow dot moves with them.
 * Auto-advances every 4 s (paused while a finger is down, stops on the last slide, off with reduced motion).
 * Swipe, tap a dot, or use the arrow keys.
 */
export function OnboardingCarousel({ slides = ONBOARDING_SLIDES }: { slides?: OnboardingSlide[] }) {
  const router = useRouter();
  const reduced = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [dir, setDir] = useState(1);
  const [held, setHeld] = useState(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const n = slides.length;
  const last = index === n - 1;
  const slide = slides[index];

  const go = (i: number) => {
    const to = Math.max(0, Math.min(n - 1, i));
    if (to === index) return;
    setDir(to > index ? 1 : -1);
    setIndex(to);
  };
  const goRef = useRef(go);
  useEffect(() => {
    goRef.current = go;
  });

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

  const anim = reduced ? "" : dir > 0 ? "animate-[ob-in-right_200ms_ease-out]" : "animate-[ob-in-left_200ms_ease-out]";

  return (
    <section
      role="region"
      aria-roledescription="carousel"
      aria-label="Welcome to Study Twin"
      className="relative flex min-h-0 flex-1 touch-pan-y flex-col select-none"
      onPointerDown={(e) => {
        start.current = { x: e.clientX, y: e.clientY };
        setHeld(true);
      }}
      onPointerUp={(e) => {
        const s = start.current;
        start.current = null;
        setHeld(false);
        if (!s) return;
        const dx = e.clientX - s.x, dy = e.clientY - s.y;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) go(index + (dx < 0 ? 1 : -1));
      }}
      onPointerCancel={() => {
        start.current = null;
        setHeld(false);
      }}
    >
      <div
        role="group"
        aria-roledescription="slide"
        aria-label={`${index + 1} of ${n}`}
        className="contents"
      >
        <div key={`f-${slide.id}`} className={`relative min-h-0 flex-1 overflow-hidden bg-hero min-[476px]:h-[444px] min-[476px]:flex-none ${anim}`}>
          <Figure slide={slide} priority={index === 0} />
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
              className="pointer-events-none absolute top-1/2 left-[16.5px] size-[11px] rounded-full bg-accent motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out"
              style={{ transform: `translate(${index * DOT_STEP}px, -50%)` }}
            />
          </div>
          <div key={`t-${slide.id}`} className={`flex flex-col items-center ${anim}`} aria-live={reduced ? "polite" : "off"}>
            <h1 className="mt-7 flex h-[72px] w-[300px] items-center justify-center text-center text-balance font-display text-2xl leading-9 font-bold tracking-[0.01em] text-title">
              {slide.title}
            </h1>
            <p className="mt-[7.5px] h-[73px] max-w-[328px] text-center font-body text-[13px] leading-[18.2px] tracking-[-0.01em] text-ink">
              {slide.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => (last ? router.push(NEXT_HREF) : go(index + 1))}
            className="mt-6 flex h-[60px] w-[204px] cursor-pointer items-center justify-center rounded-[30px] border-0 bg-black font-display text-xl leading-none tracking-[-0.02em] text-white outline-offset-4 focus-visible:outline-3 focus-visible:outline-brand"
          >
            {last ? "Let's go" : "Next"}
          </button>
        </div>
      </div>
    </section>
  );
}
