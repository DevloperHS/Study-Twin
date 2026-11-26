import { expect, test } from "@playwright/test";
import { openGallery, ready } from "./helpers";

const ID = "maths.chain-rule-viewer";

test.describe("chain rule viewer", () => {
  test("steps through outer derivative times inner derivative, highlighting each part, ending with a numeric check", async ({ page }) => {
    await openGallery(page, "?plan=shaky"); // steps are on, start x is -1 for this plan (start index 1)
    const b = await ready(page, ID);
    const formula = b.getByTestId("chain-formula");
    const titles = ["Name the parts", "Outer derivative", "Inner derivative", "Multiply", "Check with a number"];
    const highlights = ["inner", "outerDeriv", "innerDeriv", "product", "none"];
    for (let i = 0; i < 5; i++) {
      await expect(b.getByTestId("step-title")).toHaveText(`Step ${i + 1} of 5: ${titles[i]}`);
      await expect(formula).toHaveAttribute("data-highlight", highlights[i]);
      if (i < 4) await b.getByRole("button", { name: "Next step" }).click();
    }
    await expect(b.getByRole("button", { name: "Next step" })).toBeDisabled();
    await expect(b.getByTestId("step-body")).toContainText("They agree");
    await b.getByRole("button", { name: "Previous step" }).click();
    await expect(b.getByTestId("step-title")).toHaveText("Step 4 of 5: Multiply");
    await b.getByRole("button", { name: "Restart" }).click();
    await expect(b.getByTestId("step-title")).toHaveText("Step 1 of 5: Name the parts");
  });

  test("the numbers are computed by code: multiply step equals 2 x cos(x²) at the chosen x", async ({ page }) => {
    await openGallery(page, "?plan=shaky");
    const b = await ready(page, ID);
    await b.getByTestId("x-slider").fill("0.5");
    for (let i = 0; i < 3; i++) await b.getByRole("button", { name: "Next step" }).click();
    const expected = (2 * 0.5 * Math.cos(0.25)).toFixed(4);
    await expect(b.getByTestId("step-body")).toContainText(expected);
    await b.getByRole("button", { name: "Next step" }).click();
    await expect(b.getByTestId("step-body")).toContainText(expected);
  });

  test("choosing another outer or inner function rewrites the composition", async ({ page }) => {
    await openGallery(page, "?plan=shaky");
    const b = await ready(page, ID);
    await expect(b.getByTestId("chain-formula")).toContainText("sin(x²)");
    await b.getByRole("group", { name: "Outer function" }).getByRole("button", { name: "u²" }).click();
    await expect(b.getByTestId("chain-formula")).toContainText("(x²)²");
    await b.getByRole("group", { name: "Inner function" }).getByRole("button", { name: "2x + 1" }).click();
    await expect(b.getByTestId("chain-formula")).toContainText("(2x + 1)²");
    await expect(b.getByTestId("chain-formula")).toContainText("2(2x + 1) · 2");
  });

  test("the short version shows the answer and the check at once; Show the steps turns stepping on", async ({ page }) => {
    await openGallery(page);
    const b = await ready(page, ID);
    await expect(b.getByTestId("step-title")).toHaveCount(0);
    await expect(b.getByTestId("chain-answer")).toContainText((2 * Math.cos(1)).toFixed(4));
    await b.getByRole("button", { name: "Show the steps" }).click();
    await expect(b.getByTestId("step-title")).toHaveText("Step 1 of 5: Name the parts");
  });

  test("a confirmed wrong belief starts from the common slip", async ({ page }) => {
    await openGallery(page, "?plan=expose");
    const b = await ready(page, ID);
    // expose plan: start index 2 gives x = 0.5; the slip is the outer derivative alone
    await expect(b.getByTestId("slip")).toContainText(Math.cos(0.25).toFixed(4));
    await expect(b.getByTestId("slip")).toContainText("inner derivative");
  });

  test("keyboard only: step with Enter", async ({ page, isMobile }) => {
    test.skip(!!isMobile, "keyboard test runs on the laptop project");
    await openGallery(page, "?plan=shaky");
    const b = await ready(page, ID);
    await b.getByRole("button", { name: "Next step" }).focus();
    for (let i = 0; i < 4; i++) await page.keyboard.press("Enter");
    await expect(b.getByTestId("step-title")).toHaveText("Step 5 of 5: Check with a number");
  });
});
