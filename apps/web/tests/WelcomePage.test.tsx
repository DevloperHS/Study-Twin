import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import WelcomePage from "@/app/page";
import { WELCOME } from "@/lib/copy";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ alt }: { alt: string }) => <img alt={alt} />,
}));

describe("Welcome page", () => {
  it("shows the title, body, step and a link to the subjects page", () => {
    render(<WelcomePage />);
    expect(screen.getByRole("heading", { level: 1, name: WELCOME.title })).toBeInTheDocument();
    expect(screen.getByText(WELCOME.body)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Step 1 of 3" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /student in yellow headphones/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Let's Go" })).toHaveAttribute("href", "/subjects");
  });
});
