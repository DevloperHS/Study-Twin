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

  it("opens Electrostatics in the Reader (no longer coming soon)", () => {
    render(<TopicsScreen subject={subject("physics")} />);
    const c = card("Electrostatics");
    expect(c).toHaveTextContent("NCERT Class 12");
    expect(within(c).queryByText("Coming soon")).toBeNull();
    expect(within(c).getByRole("link", { name: "Open notes" })).toHaveAttribute("href", "/reader/electrostatics");
  });

  it("opens Magnetism and Newton's Laws in the Reader, in the same tab", () => {
    render(<TopicsScreen subject={subject("physics")} />);
    const mag = within(card("Magnetism")).getByRole("link", { name: "Open notes" });
    expect(card("Magnetism")).toHaveTextContent("NCERT Class 12 · Magnetism and Matter");
    expect(mag).toHaveAttribute("href", "/reader/magnetism");
    expect(mag).not.toHaveAttribute("target");
    expect(mag).toHaveAccessibleDescription("Magnetism");

    expect(card("Newton's Laws of Motion")).toHaveTextContent("NCERT Class 11");
    const newton = within(card("Newton's Laws of Motion")).getByRole("link", { name: "Open notes: Resultant of Two Forces" });
    expect(newton).toHaveAttribute("href", "/reader/newtons-laws-of-motion");
    expect(newton).not.toHaveAttribute("target");
  });

  it("shows The Solid State for Chemistry, with a Voids shortcut", () => {
    render(<TopicsScreen subject={subject("chemistry")} />);
    const c = card("The Solid State");
    expect(c).toHaveTextContent("NCERT Class 12, Unit 1");
    expect(within(c).getByRole("link", { name: "Open notes" })).toHaveAttribute("href", "/reader/solid-state");
    expect(within(c).getByRole("link", { name: "Voids (page 6)" })).toHaveAttribute("href", "/reader/solid-state?page=6");
  });

  it("opens Three Dimensional Geometry for Maths in the Reader", () => {
    render(<TopicsScreen subject={subject("maths")} />);
    const c = card("Three Dimensional Geometry");
    expect(c).toHaveTextContent("NCERT Class 12, Chapter 11");
    expect(within(c).getByRole("link", { name: "Open notes" })).toHaveAttribute("href", "/reader/three-dimensional-geometry");
    expect(within(c).getByRole("link", { name: "Practice (page 21)" })).toHaveAttribute("href", "/reader/three-dimensional-geometry?page=21");
  });

  it.each(SUBJECTS.filter((s) => s.id === "Biology").map((s) => s.slug))(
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
