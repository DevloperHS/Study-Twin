import { describe, expect, it } from "vitest";
import { installAdvice } from "@/lib/install";

const base = { completedTopic: true, standalone: false, hasPromptEvent: false, isIos: false, dismissed: false };

describe("installAdvice", () => {
  it("shows nothing before the first completed topic", () => {
    expect(installAdvice({ ...base, completedTopic: false, hasPromptEvent: true })).toBe("none");
    expect(installAdvice({ ...base, completedTopic: false, isIos: true })).toBe("none");
  });
  it("shows the Install button on Android once the browser offered it", () => {
    expect(installAdvice({ ...base, hasPromptEvent: true })).toBe("button");
  });
  it("shows the Share then Add to Home Screen hint on iPhone", () => {
    expect(installAdvice({ ...base, isIos: true })).toBe("ios-hint");
  });
  it("shows nothing when already installed", () => {
    expect(installAdvice({ ...base, standalone: true, hasPromptEvent: true })).toBe("none");
    expect(installAdvice({ ...base, standalone: true, isIos: true })).toBe("none");
  });
  it("shows nothing once dismissed", () => {
    expect(installAdvice({ ...base, hasPromptEvent: true, dismissed: true })).toBe("none");
  });
  it("shows nothing on desktop with no install prompt", () => {
    expect(installAdvice(base)).toBe("none");
  });
});
