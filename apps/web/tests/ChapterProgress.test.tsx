import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ChapterProgress } from "@/components/app/ChapterProgress";

describe("ChapterProgress", () => {
  it("shows pages opened as a progress bar with a count", () => {
    render(<ChapterProgress seen={3} total={6} />);
    const bar = screen.getByRole("progressbar", { name: /pages opened/i });
    expect(bar).toHaveAttribute("aria-valuenow", "50");
    expect(screen.getByText("3 of 6 pages opened")).toBeInTheDocument();
  });
  it("says 1 page, not 1 pages", () => {
    render(<ChapterProgress seen={1} total={1} />);
    expect(screen.getByText("1 of 1 page opened")).toBeInTheDocument();
  });
  it("shows nothing before the student has opened a page", () => {
    const { container } = render(<ChapterProgress seen={0} total={6} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("shows nothing when the numbers make no sense", () => {
    const { container } = render(<ChapterProgress seen={2} total={0} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("never goes past 100 percent", () => {
    render(<ChapterProgress seen={9} total={6} />);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
  });
});
