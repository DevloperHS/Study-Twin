import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WelcomePage from "@/app/page";
import { OnboardingCarousel } from "@/src/components/onboarding/OnboardingCarousel";
import { ONBOARDING_SLIDES } from "@/src/data/onboarding-slides";
import { routerPush } from "./setup";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ alt, src }: { alt: string; src: string }) => <img alt={alt} src={src} />,
}));

function motion(reduce: boolean) {
  window.matchMedia = ((q: string) => ({ matches: reduce && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
}

describe("Welcome carousel", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    motion(false);
  });
  afterEach(() => vi.useRealTimers());

  it("slide 1 is the current welcome screen", () => {
    render(<WelcomePage />);
    expect(screen.getByRole("region", { name: "Welcome to Study Twin" })).toHaveAttribute("aria-roledescription", "carousel");
    expect(screen.getByRole("heading", { level: 1, name: "Learn Forward, Fix Backward" })).toBeInTheDocument();
    expect(screen.getByText(ONBOARDING_SLIDES[0].subtitle)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /student in yellow headphones/ })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "1 of 3" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skip" })).toBeInTheDocument();
  });

  it("auto-advances every 4 s and stops on the last slide, where Let's go opens the subject screen", () => {
    render(<WelcomePage />);
    act(() => vi.advanceTimersByTime(4000));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("See it in 3D. Ask anything.");
    expect(screen.getByRole("img", { name: "See it in 3D. Ask anything." })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(4000));
    expect(screen.getByRole("group", { name: "3 of 3" })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(8000));
    expect(screen.getByRole("group", { name: "3 of 3" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Skip" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Let's go" }));
    expect(routerPush).toHaveBeenCalledWith("/subjects");
  });

  it("dots, arrow keys; no auto-advance with reduced motion", () => {
    motion(true);
    render(<WelcomePage />);
    act(() => vi.advanceTimersByTime(10000));
    expect(screen.getByRole("group", { name: "1 of 3" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Slide 3 of 3/ }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Fix the real cause. Revise on time.");
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByRole("group", { name: "2 of 3" })).toBeInTheDocument();
  });

  it("an image figure from public/onboarding renders with the slide title as alt text", () => {
    motion(true);
    render(<OnboardingCarousel slides={[{ id: "x", title: "My slide", subtitle: "Sub", figure: { type: "image", src: "/onboarding/x.png" } }]} />);
    expect(screen.getByRole("img", { name: "My slide" })).toHaveAttribute("src", "/onboarding/x.png");
  });
});
