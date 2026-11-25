import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SubjectPicker } from "@/components/SubjectPicker";
import { PICKED_SUBJECTS_KEY } from "@/lib/subjects";
import { routerPush } from "./setup";

const subject = (name: RegExp) => screen.getByRole("button", { name });
const continueButton = () => screen.getByRole("button", { name: "Continue" });

describe("SubjectPicker", () => {
  it("shows the four subjects as toggle buttons, none picked at first", () => {
    render(<SubjectPicker />);
    const group = screen.getByRole("group", { name: "Subjects" });
    const buttons = Array.from(group.querySelectorAll("button"));
    expect(buttons.map((b) => b.textContent)).toEqual([
      "PhysicsJEE · NEET",
      "ChemistryJEE · NEET",
      "MathematicsJEE",
      "BiologyNEET",
    ]);
    for (const b of buttons) expect(b).toHaveAttribute("aria-pressed", "false");
  });

  it("keeps Continue disabled until a subject is picked", async () => {
    const user = userEvent.setup();
    render(<SubjectPicker />);
    expect(continueButton()).toBeDisabled();

    await user.click(subject(/Biology/));
    expect(subject(/Biology/)).toHaveAttribute("aria-pressed", "true");
    expect(continueButton()).toBeEnabled();

    await user.click(subject(/Biology/));
    expect(subject(/Biology/)).toHaveAttribute("aria-pressed", "false");
    expect(continueButton()).toBeDisabled();
  });

  it("allows more than one subject", async () => {
    const user = userEvent.setup();
    render(<SubjectPicker />);
    await user.click(subject(/Physics/));
    await user.click(subject(/Chemistry/));
    expect(subject(/Physics/)).toHaveAttribute("aria-pressed", "true");
    expect(subject(/Chemistry/)).toHaveAttribute("aria-pressed", "true");
    expect(subject(/Mathematics/)).toHaveAttribute("aria-pressed", "false");
  });

  it("works from the keyboard", async () => {
    const user = userEvent.setup();
    render(<SubjectPicker />);
    await user.tab();
    expect(subject(/Physics/)).toHaveFocus();
    await user.keyboard(" ");
    expect(subject(/Physics/)).toHaveAttribute("aria-pressed", "true");
  });

  it("explains to screen readers why Continue is disabled", async () => {
    const user = userEvent.setup();
    render(<SubjectPicker />);
    expect(continueButton()).toHaveAccessibleDescription(/Pick at least one subject/);
    await user.click(subject(/Physics/));
    expect(continueButton()).not.toHaveAccessibleDescription(/Pick at least one subject/);
  });

  it("sends API subject ids in API order, whatever the tap order", async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    render(<SubjectPicker onContinue={onContinue} />);
    await user.click(subject(/Biology/));
    await user.click(subject(/Mathematics/));
    await user.click(subject(/Physics/));
    await user.click(continueButton());
    expect(onContinue).toHaveBeenCalledWith(["Physics", "Maths", "Biology"]);
  });

  it("by default saves the choice and goes to consent", async () => {
    const user = userEvent.setup();
    render(<SubjectPicker />);
    await user.click(subject(/Chemistry/));
    await user.click(continueButton());
    expect(JSON.parse(sessionStorage.getItem(PICKED_SUBJECTS_KEY)!)).toEqual(["Chemistry"]);
    expect(routerPush).toHaveBeenCalledWith("/consent");
  });

  it("starts from an earlier choice", () => {
    render(<SubjectPicker initial={["Maths"]} />);
    expect(subject(/Mathematics/)).toHaveAttribute("aria-pressed", "true");
    expect(continueButton()).toBeEnabled();
  });
});
