"use client";
import { useEffect, useState } from "react";
import { getDeferredPrompt } from "@/lib/install-event";
import { installAdvice } from "@/lib/install";
import { dismissInstall, hasCompletedTopic, installDismissed } from "@/lib/milestone";

export function InstallPrompt() {
  const [tick, setTick] = useState(0);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const bump = () => setTick((t) => t + 1);
    window.addEventListener("st-milestone", bump);
    window.addEventListener("st-install-offer", bump);
    return () => {
      window.removeEventListener("st-milestone", bump);
      window.removeEventListener("st-install-offer", bump);
    };
  }, []);

  void tick; // re-evaluate after the milestone, an install offer or a dismissal
  if (!mounted) return null;
  const prompt = getDeferredPrompt();
  const advice = installAdvice({
    completedTopic: hasCompletedTopic(),
    standalone:
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
    hasPromptEvent: prompt !== null,
    isIos: /iPhone|iPad|iPod/.test(navigator.userAgent),
    dismissed: installDismissed(),
  });

  if (advice === "none") return null;
  const close = () => {
    dismissInstall();
    setTick((t) => t + 1);
  };
  return (
    <section aria-label="Install" className="mt-10 rounded-lg border border-line p-5">
      {advice === "button" ? (
        <>
          <p className="m-0 font-semibold">Keep Study Twin on your phone</p>
          <p className="mb-0 mt-2 text-muted">It opens full screen and your opened lessons work offline.</p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              className="min-h-11 rounded-lg border border-black px-4 font-semibold"
              onClick={async () => {
                await prompt?.prompt();
                close();
              }}
            >
              Install
            </button>
            <button type="button" className="min-h-11 px-4 font-medium text-muted" onClick={close}>
              Not now
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="m-0 font-semibold">Add Study Twin to your Home Screen</p>
          <p className="mb-0 mt-2 text-muted">Tap Share, then Add to Home Screen.</p>
          <button type="button" className="mt-3 min-h-11 min-w-12 px-3 font-medium text-muted underline underline-offset-4" onClick={close}>
            Got it
          </button>
        </>
      )}
    </section>
  );
}
