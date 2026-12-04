"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { installKind, rememberDismissed, wasDismissedRecently, type InstallKind, type InstallPromptEvent } from "@/src/lib/install";

const standalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/**
 * A small dismissible card asking people to install the app.
 * Android Chrome: an Install button that opens the browser's own install prompt.
 * iPhone Safari: no install prompt exists, so it shows the Share, Add to Home Screen steps.
 * Never shown inside the installed app or for 14 days after it was dismissed.
 */
export function InstallBanner() {
  const [kind, setKind] = useState<InstallKind>(null);
  const [event, setEvent] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    if (wasDismissedRecently()) return;
    const decide = (prompt: InstallPromptEvent | null) =>
      setKind(installKind({ standalone: standalone(), ua: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints, hasPrompt: !!prompt }));
    decide(null);
    const onPrompt = (e: Event) => {
      e.preventDefault(); // stop Chrome's own mini-bar, we show ours
      setEvent(e as InstallPromptEvent);
      decide(e as InstallPromptEvent);
    };
    const onInstalled = () => {
      rememberDismissed();
      setKind(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!kind) return null;

  const dismiss = () => {
    rememberDismissed();
    setKind(null);
  };
  const install = async () => {
    if (!event) return;
    await event.prompt();
    const { outcome } = await event.userChoice;
    setEvent(null);
    if (outcome === "accepted") setKind(null);
    else dismiss();
  };

  return (
    <aside
      aria-label="Install Study Twin"
      className="fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-[366px] items-center gap-3 rounded-3xl bg-brand p-3 pr-2 text-white shadow-card"
    >
      <Image src="/icons/icon-192.png" alt="" width={44} height={44} className="shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1 font-body text-[13px] leading-snug">
        <p className="font-display text-sm font-semibold">Get the Study Twin app</p>
        {kind === "prompt" ? (
          <p className="opacity-90">Opens fast from your home screen, even offline.</p>
        ) : (
          <p className="opacity-90">
            Tap <span className="font-semibold">Share</span>, then <span className="font-semibold">Add to Home Screen</span>.
          </p>
        )}
      </div>
      {kind === "prompt" && (
        <button type="button" onClick={install} className="shrink-0 rounded-full bg-accent px-4 py-2 font-display text-sm font-semibold text-title">
          Install
        </button>
      )}
      <button type="button" onClick={dismiss} aria-label="Dismiss" className="grid size-9 shrink-0 place-items-center rounded-full text-xl leading-none text-white/80">
        ×
      </button>
    </aside>
  );
}
