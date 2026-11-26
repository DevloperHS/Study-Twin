import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SubjectPicker } from "@/components/SubjectPicker";
import { PICKED_SUBJECTS_KEY } from "@/lib/subjects";
import { routerPush } from "./setup";

const subject = (name: RegExp) => screen.getByRole("radio", { name });
const checked = () => screen.getAllByRole("radio").filter((r) => r.getAttribute("aria-checked") === "true");
const continueButton = () => screen.getByRole("button", { name: "Continue" });

describe("SubjectPicker", () => {
  it("shows the four subjects as a radio group with Physics selected by default", () => {
    render(<SubjectPicker />);
    const group = screen.getByRole("radiogroup", { name: "Subjects" });
    const radios = Array.from(group.querySelectorAll('[role="radio"]'));
    expect(radios.map((b) => b.textContent)).toEqual([
      "PhysicsJEE · NEET",
      "ChemistryJEE · NEET",
      "MathematicsJEE",
      "BiologyNEET",
    ]);
    expect(subject(/Physics/)).toHaveAttribute("aria-checked", "true");
    expect(checked()).toHaveLength(1);
    expect(continueButton()).toBeEnabled();
  });

  it("moves the selection when another subject is tapped", async () => {
    const user = userEvent.setup();
    render(<SubjectPicker />);
    await user.click(subject(/Biology/));
    expect(subject(/Biology/)).toHaveAttribute("aria-checked", "true");
    expect(subject(/Physics/)).toHaveAttribute("aria-checked", "false");
    expect(checked()).toHaveLength(1);
  });

  it("keeps one subject selected when the selected one is tapped again", async () => {
    const user = userEvent.setup();
    render(<SubjectPicker />);
    await user.click(subject(/Physics/));
    expect(subject(/Physics/)).toHaveAttribute("aria-checked", "true");
    expect(checked()).toHaveLength(1);
  });

  it("puts only the selected subject in the tab order", async () => {
    const user = userEvent.setup();
    render(<SubjectPicker initial="Chemistry" />);
    await user.tab();
    expect(subject(/Chemistry/)).toHaveFocus();
    await user.tab();
    expect(continueButton()).toHaveFocus();
  });

  it("moves focus and selection with the arrow keys, wrapping at the ends", async () => {
    const user = userEvent.setup();
    render(<SubjectPicker />);
    await user.tab();
    expect(subject(/Physics/)).toHaveFocus();

    await user.keyboard("{ArrowRight}");
    expect(subject(/Chemistry/)).toHaveFocus();
    expect(subject(/Chemistry/)).toHaveAttribute("aria-checked", "true");

    await user.keyboard("{ArrowDown}");
    expect(subject(/Mathematics/)).toHaveAttribute("aria-checked", "true");

    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(subject(/Physics/)).toHaveFocus();
    expect(subject(/Physics/)).toHaveAttribute("aria-checked", "true");

    await user.keyboard("{ArrowLeft}");
    expect(subject(/Biology/)).toHaveFocus();
    expect(subject(/Biology/)).toHaveAttribute("aria-checked", "true");

    await user.keyboard("{ArrowUp}");
    expect(subject(/Mathematics/)).toHaveAttribute("aria-checked", "true");

    await user.keyboard("{Home}");
    expect(subject(/Physics/)).toHaveAttribute("aria-checked", "true");
    await user.keyboard("{End}");
    expect(subject(/Biology/)).toHaveAttribute("aria-checked", "true");
    expect(checked()).toHaveLength(1);
  });

  it("selects the focused subject with Space", async () => {
    const user = userEvent.setup();
    render(<SubjectPicker />);
    subject(/Biology/).focus();
    await user.keyboard(" ");
    expect(subject(/Biology/)).toHaveAttribute("aria-checked", "true");
  });

  it("sends the one picked subject id", async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    render(<SubjectPicker onContinue={onContinue} />);
    await user.click(subject(/Mathematics/));
    await user.click(continueButton());
    expect(onContinue).toHaveBeenCalledWith("Maths");
  });

  it("by default saves the choice and goes to consent", async () => {
    const user = userEvent.setup();
    render(<SubjectPicker />);
    await user.click(subject(/Chemistry/));
    await user.click(continueButton());
    expect(JSON.parse(sessionStorage.getItem(PICKED_SUBJECTS_KEY)!)).toEqual(["Chemistry"]);
    expect(routerPush).toHaveBeenCalledWith("/consent");
    expect(localStorage.getItem("studytwin.subject")).toBe("Chemistry");
  });

  it("keeps Physics when nothing is changed", async () => {
    const user = userEvent.setup();
    render(<SubjectPicker />);
    await user.click(continueButton());
    expect(JSON.parse(sessionStorage.getItem(PICKED_SUBJECTS_KEY)!)).toEqual(["Physics"]);
  });

  it("starts from an earlier choice", () => {
    render(<SubjectPicker initial="Maths" />);
    expect(subject(/Mathematics/)).toHaveAttribute("aria-checked", "true");
    expect(checked()).toHaveLength(1);
  });
});
