"use client";

import { PHONE } from "@/components/app/ui";
import { useNotesSignals } from "@/src/behaviour/useNotesSignals";
import { canGoBackInApp } from "@/src/lib/nav";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { READER_COPY } from "@/lib/copy";

/** The focus bar hides itself this long after it was last shown. */
export const BAR_HIDE_MS = 2000;
/** A tap this close to the top of the screen brings the focus bar back. */
export const TOP_ZONE_PX = 64;

type Props = {
  title: string;
  meta: string;
  /** Final iframe URL (with #pageN already applied). */
  src: string;
  /** Show "Open in new tab": the notes live on another site, which may refuse to be framed. */
  external?: boolean;
  /** Where Back goes when there is no in-app history (the student opened this link directly). */
  backHref: string;
};

function FocusSwitch({
  on,
  onToggle,
  onTeal,
  compact,
}: {
  on: boolean;
  onToggle: () => void;
  onTeal?: boolean;
  /** Short visible label ("Focus") for the slim header; the accessible name stays "Focus mode". */
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={compact ? READER_COPY.focus : undefined}
      onClick={onToggle}
      className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-full border-0 bg-transparent px-2 font-display text-sm font-medium outline-offset-2 focus-visible:outline-3 ${
        onTeal ? "text-white focus-visible:outline-white" : "text-title focus-visible:outline-brand"
      }`}
    >
      {compact ? <span aria-hidden="true">{READER_COPY.focusShort}</span> : READER_COPY.focus}
      <span
        aria-hidden="true"
        className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors duration-200 ${
          on ? "bg-brand" : onTeal ? "bg-white/35" : "bg-dot"
        }`}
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

export function NotesReader({ title, meta, src, external = false, backHref }: Props) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  useNotesSignals(frameRef);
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

  const goBack = () => {
    // A link opened straight into the reader has no in-app page to go back to.
    if (canGoBackInApp()) router.back();
    else router.push(backHref);
  };

  // Leaving the page ends focus mode.
  useEffect(() => () => exitFocus(), [exitFocus]);

  const reader = (
    <div
      ref={rootRef}
      data-focus={focus || undefined}
      className={
        focus
          ? "fixed inset-0 z-50 flex flex-col bg-white"
          : `relative ${PHONE}`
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
        <>
          <header className="flex h-12 shrink-0 items-center gap-1 bg-brand pr-1 text-white" title={meta}>
            <button
              type="button"
              onClick={goBack}
              aria-label={READER_COPY.back}
              className="press flex size-12 shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent text-white outline-offset-[-6px] focus-visible:outline-3 focus-visible:outline-white"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                <path d="M19 12H5M11 5l-7 7 7 7" />
              </svg>
            </button>
            <h1 className="min-w-0 flex-1 truncate font-display text-base leading-6 font-semibold">{title}</h1>
            <FocusSwitch on={false} onToggle={enterFocus} onTeal compact />
          </header>
          {external && (
            <p className="border-b border-chip bg-page px-4 py-1.5 font-body text-xs leading-5 text-muted">
              {READER_COPY.blockedHint}{" "}
              <a
                href={src}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-6 items-center font-display font-medium text-brand underline outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand"
              >
                {READER_COPY.openNewTab}{" "}
                <span className="sr-only">{READER_COPY.newTab}</span>
              </a>
            </p>
          )}
        </>
      )}
      <iframe
        ref={frameRef}
        src={src}
        title={`${title} notes`}
        allow="autoplay"
        className="block min-h-0 w-full flex-1 border-0 bg-white"
      />
    </div>
  );

  return reader;
}
