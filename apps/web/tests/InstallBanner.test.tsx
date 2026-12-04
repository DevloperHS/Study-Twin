import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InstallBanner } from "@/components/InstallBanner";
import { installKind, isIosSafari, rememberDismissed, wasDismissedRecently } from "@/src/lib/install";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ alt, src }: { alt: string; src: string }) => <img alt={alt} src={src} />,
}));

const IPHONE_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/123.0 Mobile/15E148 Safari/604.1";
const IPHONE_WHATSAPP = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 WhatsApp/24.1";
const ANDROID_CHROME = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0 Mobile Safari/537.36";

function setUa(ua: string) {
  Object.defineProperty(navigator, "userAgent", { value: ua, configurable: true });
}
function setStandalone(on: boolean) {
  window.matchMedia = ((q: string) => ({ matches: on && q.includes("standalone"), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
}
function promptEvent(outcome: "accepted" | "dismissed" = "accepted") {
  const e = new Event("beforeinstallprompt", { cancelable: true }) as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
  e.prompt = vi.fn().mockResolvedValue(undefined);
  e.userChoice = Promise.resolve({ outcome });
  return e;
}

describe("install helpers", () => {
  it("shows iPhone steps only in Safari", () => {
    expect(isIosSafari(IPHONE_SAFARI)).toBe(true);
    expect(isIosSafari(IPHONE_CHROME)).toBe(false);
    expect(isIosSafari(IPHONE_WHATSAPP)).toBe(false);
    expect(isIosSafari(ANDROID_CHROME)).toBe(false);
  });
  it("never shows inside the installed app", () => {
    expect(installKind({ standalone: true, ua: IPHONE_SAFARI, hasPrompt: true })).toBeNull();
    expect(installKind({ standalone: false, ua: ANDROID_CHROME, hasPrompt: true })).toBe("prompt");
    expect(installKind({ standalone: false, ua: IPHONE_SAFARI, hasPrompt: false })).toBe("ios");
    expect(installKind({ standalone: false, ua: ANDROID_CHROME, hasPrompt: false })).toBeNull();
  });
  it("stays hidden for 14 days after dismissing", () => {
    localStorage.clear();
    expect(wasDismissedRecently()).toBe(false);
    rememberDismissed(1_000);
    expect(wasDismissedRecently(1_000 + 13 * 86_400_000)).toBe(true);
    expect(wasDismissedRecently(1_000 + 15 * 86_400_000)).toBe(false);
  });
});

describe("InstallBanner", () => {
  beforeEach(() => {
    localStorage.clear();
    setStandalone(false);
  });
  afterEach(() => setUa(ANDROID_CHROME));

  it("Android: shows Install after the browser offers it and opens the real prompt", async () => {
    setUa(ANDROID_CHROME);
    render(<InstallBanner />);
    expect(screen.queryByRole("complementary", { name: "Install Study Twin" })).toBeNull();
    const e = promptEvent();
    await act(async () => void window.dispatchEvent(e));
    expect(e.defaultPrevented).toBe(true);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Install" })));
    expect(e.prompt).toHaveBeenCalledOnce();
    expect(screen.queryByRole("complementary", { name: "Install Study Twin" })).toBeNull();
  });

  it("iPhone Safari: shows the Add to Home Screen steps, no Install button", () => {
    setUa(IPHONE_SAFARI);
    render(<InstallBanner />);
    expect(screen.getByRole("complementary", { name: "Install Study Twin" })).toHaveTextContent("Add to Home Screen");
    expect(screen.queryByRole("button", { name: "Install" })).toBeNull();
  });

  it("dismissing hides it and keeps it hidden next time", () => {
    setUa(IPHONE_SAFARI);
    const first = render(<InstallBanner />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("complementary")).toBeNull();
    first.unmount();
    render(<InstallBanner />);
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("is hidden once the app is installed", () => {
    setUa(IPHONE_SAFARI);
    setStandalone(true);
    render(<InstallBanner />);
    expect(screen.queryByRole("complementary")).toBeNull();
  });
});
