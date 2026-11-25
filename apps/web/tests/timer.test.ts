import { describe, expect, it } from "vitest";
import { formatClock, remainingNow } from "@/lib/timer";

describe("formatClock", () => {
  it("formats minutes and seconds", () => {
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(65)).toBe("01:05");
    expect(formatClock(3600)).toBe("60:00");
  });
  it("never goes negative", () => expect(formatClock(-4)).toBe("00:00"));
});

describe("remainingNow", () => {
  const base = { remaining_seconds: 100, status: "active" as const };
  it("counts down from the moment the server answered", () => {
    expect(remainingNow(base, 1_000, 31_000)).toBe(70);
  });
  it("does not count while paused", () => {
    expect(remainingNow({ ...base, status: "paused" }, 1_000, 99_000)).toBe(100);
  });
  it("stops at zero", () => expect(remainingNow(base, 0, 500_000)).toBe(0));
  it("does not count after the session ended", () => {
    expect(remainingNow({ remaining_seconds: 0, status: "completed" }, 0, 10_000)).toBe(0);
  });
});
