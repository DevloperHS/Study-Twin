import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TopicsScreen } from "@/components/TopicsScreen";
import { SUBJECTS, subjectBySlug } from "@/lib/subjects";

const subject = (slug: string) => subjectBySlug(slug)!;
const card = (title: string) => screen.getByRole("listitem", { name: title });

describe("TopicsScreen", () => {
  it("lists the Physics topics in order", () => {
    render(<TopicsScreen subject={subject("physics")} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Physics");
    const titles = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(titles).toEqual(["Electrostatics", "Magnetism", "Newton's Laws of Motion"]);
  });

  it("shows Coming soon for Electrostatics and no link", () => {
    render(<TopicsScreen subject={subject("physics")} />);
    const c = card("Electrostatics");
    expect(c).toHaveTextContent("NCERT Class 12");
    expect(within(c).getByText("Coming soon")).toBeInTheDocument();
    expect(within(c).queryByRole("link")).toBeNull();
  });

  it("opens the Magnetism notes in a new tab", () => {
    render(<TopicsScreen subject={subject("physics")} />);
    const c = card("Magnetism");
    expect(c).toHaveTextContent("NCERT Class 12 · Magnetism and Matter");
    const link = within(c).getByRole("link", { name: "Open notes (opens in a new tab)" });
    expect(link).toHaveAttribute("href", "https://claude.ai/artifact/XjbJqpKKGgSUZyvQiFk75W");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAccessibleDescription("Magnetism");
  });

  it("opens the Newton's Laws notes in a new tab", () => {
    render(<TopicsScreen subject={subject("physics")} />);
    const c = card("Newton's Laws of Motion");
    expect(c).toHaveTextContent("NCERT Class 11");
    const link = within(c).getByRole("link", { name: /^Open notes: Resultant of Two Forces/ });
    expect(link).toHaveAttribute("href", "https://claude.ai/artifact/XwQmJNvR9zd3zc79toqaAg");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it.each(SUBJECTS.filter((s) => s.id !== "Physics").map((s) => s.slug))(
    "shows Topics coming soon for %s",
    (slug) => {
      render(<TopicsScreen subject={subject(slug)} />);
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(subject(slug).label);
      expect(screen.getByRole("heading", { name: "Topics coming soon" })).toBeInTheDocument();
      expect(screen.queryByRole("list")).toBeNull();
    },
  );

  it("links back to the subjects page", () => {
    render(<TopicsScreen subject={subject("physics")} />);
    expect(screen.getByRole("link", { name: "Subjects" })).toHaveAttribute("href", "/subjects");
  });
});
