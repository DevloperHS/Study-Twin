// Holds the browser's install offer. Captured once for the whole app (Providers), read by InstallPrompt.
export type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

let deferred: PromptEvent | null = null;

export const getDeferredPrompt = () => deferred;

export function captureInstallPrompt(): () => void {
  const onPrompt = (e: Event) => {
    e.preventDefault();
    deferred = e as PromptEvent;
    window.dispatchEvent(new Event("st-install-offer"));
  };
  const onInstalled = () => {
    deferred = null;
    window.dispatchEvent(new Event("st-install-offer"));
  };
  window.addEventListener("beforeinstallprompt", onPrompt);
  window.addEventListener("appinstalled", onInstalled);
  return () => {
    window.removeEventListener("beforeinstallprompt", onPrompt);
    window.removeEventListener("appinstalled", onInstalled);
  };
}
