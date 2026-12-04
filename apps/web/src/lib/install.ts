/** Helpers for the "install the app" banner (components/InstallBanner.tsx). Pure, so they can be tested. */

export type InstallKind = "prompt" | "ios" | null;

const DISMISS_KEY = "studytwin-install-dismissed";
const DISMISS_DAYS = 14;

/** Chrome fires this on Android once the app is installable; keeping the event lets us open the real prompt later. */
export type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

/** True for iPhone and iPad (iPadOS 13+ reports itself as a Mac with a touch screen). */
export function isIos(ua: string, maxTouchPoints = 0): boolean {
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
}

/** Safari itself: iOS browsers that wrap WebKit (Chrome, Firefox, Edge) and in-app browsers (WhatsApp, Instagram) do not offer the Share sheet steps we show. */
export function isIosSafari(ua: string, maxTouchPoints = 0): boolean {
  if (!isIos(ua, maxTouchPoints)) return false;
  if (/CriOS|FxiOS|EdgiOS|OPiOS|GSA|FBAN|FBAV|Instagram|WhatsApp|Line\/|Snapchat|MicroMessenger/.test(ua)) return false;
  return /Safari/.test(ua);
}

/** Which kind of banner to show, if any. Android Chrome needs the captured install event; iPhone Safari needs the Add to Home Screen steps. */
export function installKind(opts: { standalone: boolean; ua: string; maxTouchPoints?: number; hasPrompt: boolean }): InstallKind {
  if (opts.standalone) return null;
  if (opts.hasPrompt) return "prompt";
  if (isIosSafari(opts.ua, opts.maxTouchPoints ?? 0)) return "ios";
  return null;
}

export function wasDismissedRecently(now = Date.now()): boolean {
  try {
    const t = Number(localStorage.getItem(DISMISS_KEY));
    return Number.isFinite(t) && t > 0 && now - t < DISMISS_DAYS * 86_400_000;
  } catch {
    return false;
  }
}

export function rememberDismissed(now = Date.now()): void {
  try {
    localStorage.setItem(DISMISS_KEY, String(now));
  } catch {
    // Private mode: the banner may come back next visit, which is fine.
  }
}
