// The browser's install offer can arrive before React starts, so an inline script in the page head
// (see INSTALL_CAPTURE_SCRIPT, used by the root layout) keeps it on window. InstallPrompt reads it here.
export type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

declare global {
  interface Window {
    __stPrompt?: PromptEvent | null;
  }
}

export const INSTALL_CAPTURE_SCRIPT = `
window.addEventListener("beforeinstallprompt", function (e) {
  e.preventDefault();
  window.__stPrompt = e;
  window.dispatchEvent(new Event("st-install-offer"));
});
window.addEventListener("appinstalled", function () {
  window.__stPrompt = null;
  window.dispatchEvent(new Event("st-install-offer"));
});`;

export const getDeferredPrompt = (): PromptEvent | null => (typeof window === "undefined" ? null : (window.__stPrompt ?? null));
