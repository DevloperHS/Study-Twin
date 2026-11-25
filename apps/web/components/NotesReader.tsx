"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { READER_COPY } from "@/lib/copy";
import { PhoneCard } from "./PhoneCard";

/** The focus bar hides itself this long after it was last shown. */
export const BAR_HIDE_MS = 2000;
/** A tap this close to the top of the screen brings the focus bar back. */
export const TOP_ZONE_PX = 64;

type Props = { title: string; meta: string; src: string; backHref: string; backLabel: string };

function FocusSwitch({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onToggle}
      className="flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border-0 bg-transparent px-2 font-display text-sm font-medium text-title outline-offset-2 focus-visible:outline-3 focus-visible:outline-brand"
    >
      {READER_COPY.focus}
      <span
        aria-hidden="true"
        className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors duration-200 ${on ? "bg-brand" : "bg-dot"}`}
      >
        <span
          className={`absolute size-5 rounded-full bg-white shadow transition-transform duration-200 ${on ? "translate-x-6" : "translate-x-1"}`}
        />
      </span>
    </button>
  );
}

/** Uses only what the browser offers. Nothing here can lock the phone or block other apps. */
async function requestFullscreen(el: HTMLElement | null) {
  try {
    if (el && !document.fullscreenElement && el.requestFullscreen) await el.requestFullscreen({ navigationUI: "hide" });
  } catch {
    // Not allowed or not supported (iPhone Safari): the reader still fills the window.
  }
}

async function exitFullscreen() {
  try {
    if (document.fullscreenElement && document.exitFullscreen) await document.exitFullscreen();
  } catch {}
}

async function requestWakeLock(): Promise<WakeLockSentinel | null> {
  try {
    return (await navigator.wakeLock?.request("screen")) ?? null;
  } catch {
    return null;
  }
}

export function NotesReader({ title, meta, src, backHref, backLabel }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const wakeLock = useRef<WakeLockSentinel | null>(null);
  const [focus, setFocus] = useState(false);
  const [barShown, setBarShown] = useState(false);

  const scheduleHide = useCallback(() => {
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(function hide() {
      // Never hide the bar from under a keyboard user who is in it.
      if (barRef.current?.contains(document.activeElement)) hideTimer.current = setTimeout(hide, BAR_HIDE_MS);
      else setBarShown(false);
    }, BAR_HIDE_MS);
  }, []);

  const showBar = useCallback(() => {
    setBarShown(true);
    scheduleHide();
  }, [scheduleHide]);

  const enterFocus = () => {
    setFocus(true);
    showBar();
    void requestFullscreen(rootRef.current);
    void requestWakeLock().then((l) => (wakeLock.current = l));
  };

  const exitFocus = useCallback(() => {
    clearTimeout(hideTimer.current);
    setFocus(false);
    setBarShown(false);
    void exitFullscreen();
    void wakeLock.current?.release().catch(() => {});
    wakeLock.current = null;
  }, []);

  // While focused: a tap near the top or any key brings the bar back, in the page and inside the notes.
  useEffect(() => {
    if (!focus) return;
    const onPointer = (e: PointerEvent) => {
      if (e.clientY <= TOP_ZONE_PX) showBar();
    };
    const onKey = () => showBar();
    const targets: Window[] = [window];
    const attachFrame = () => {
      try {
        const w = frameRef.current?.contentWindow;
        if (w && !targets.includes(w)) {
          w.addEventListener("pointerdown", onPointer);
          w.addEventListener("keydown", onKey);
          targets.push(w);
        }
      } catch {
        // Cross-origin notes: only taps outside the notes are seen.
      }
    };
    window.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey);
    attachFrame();
    const frame = frameRef.current;
    frame?.addEventListener("load", attachFrame);

    // The wake lock is dropped when the tab is hidden; take it again on return.
    const onVisible = () => {
      if (document.visibilityState === "visible") void requestWakeLock().then((l) => (wakeLock.current = l));
    };
    // Leaving browser full screen (back gesture, Esc) keeps focus mode on and shows the bar.
    const onFullscreen = () => {
      if (!document.fullscreenElement) showBar();
    };
    document.addEventListener("visibilitychange", onVisible);
    document.addEventListener("fullscreenchange", onFullscreen);

    return () => {
      for (const t of targets) {
        try {
          t.removeEventListener("pointerdown", onPointer);
          t.removeEventListener("keydown", onKey);
        } catch {}
      }
      frame?.removeEventListener("load", attachFrame);
      document.removeEventListener("visibilitychange", onVisible);
      document.removeEventListener("fullscreenchange", onFullscreen);
    };
  }, [focus, showBar]);

  // Leaving the page ends focus mode.
  useEffect(() => () => exitFocus(), [exitFocus]);

  const reader = (
    <div
      ref={rootRef}
      data-focus={focus || undefined}
      className={
        focus
          ? "fixed inset-0 z-50 flex flex-col bg-white"
          : "relative flex h-dvh flex-col bg-white min-[476px]:h-full"
      }
    >
      {focus ? (
        <>
          <div
            ref={barRef}
            role="region"
            aria-label={READER_COPY.focusOn}
            className={`absolute inset-x-0 top-0 z-10 bg-white/95 px-4 pt-[max(10px,env(safe-area-inset-top))] pb-3 shadow-card backdrop-blur transition duration-200 ${
              barShown ? "visible translate-y-0 opacity-100" : "invisible -translate-y-full opacity-0"
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <p className="font-display text-[15px] leading-[22px] font-semibold text-title">{READER_COPY.focusOn}</p>
              <FocusSwitch on onToggle={exitFocus} />
            </div>
            <p className="mt-1 font-body text-xs leading-4 text-muted">
              {READER_COPY.focusLimit} {READER_COPY.focusHint}
            </p>
          </div>
          {!barShown && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1.5 left-1/2 z-10 h-1 w-9 -translate-x-1/2 rounded-full bg-dot"
            />
          )}
        </>
      ) : (
        <header className="border-b border-chip px-3 pt-[max(8px,env(safe-area-inset-top))] pb-2">
          <div className="flex items-center justify-between gap-2">
            <Link
              href={backHref}
              className="flex min-h-11 items-center gap-1 rounded-full px-2 font-display text-sm font-medium text-brand outline-offset-2 focus-visible:outline-3 focus-visible:outline-brand"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                <path d="M15 5l-7 7 7 7" />
              </svg>
              {backLabel}
            </Link>
            <FocusSwitch on={false} onToggle={enterFocus} />
          </div>
          <h1 className="mt-1 px-2 font-display text-lg leading-7 font-bold text-title">{title}</h1>
          <p className="px-2 font-body text-xs leading-4 text-muted">{meta}</p>
        </header>
      )}
      <iframe
        ref={frameRef}
        src={src}
        title={`${title} notes`}
        className="min-h-0 w-full flex-1 border-0 bg-white"
      />
    </div>
  );

  return <PhoneCard>{reader}</PhoneCard>;
}
