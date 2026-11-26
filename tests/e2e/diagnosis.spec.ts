import { answer, proceed } from "./assess";
import { apiRunTest } from "./assess-api";
import { expect, noSidewaysScroll, seededIds, smallTargets, test } from "./fixtures";

test.describe("diagnosis (US-10, US-12) and root cause (US-11)", () => {
  test.beforeEach(async ({ student, page }) => {
    await student.onboard();
    await student.signIn(page);
  });

  test("shows weak concepts, wrong beliefs with evidence and the carried-forward map, always worded as may and evidence", async ({ page, student }) => {
    const ids = await seededIds(student);
    await apiRunTest(student, [ids.chainId], false);
    await page.goto("/diagnosis");

    const weak = page.getByTestId("weak-concept").filter({ hasText: "The chain rule" });
    await expect(weak).toBeVisible();
    await expect(weak).toContainText(/evidence/i);
    await expect(weak).toContainText(/Confidence/i);
    await expect(weak.getByTestId("evidence-count")).toContainText(/\d/);

    const belief = page.getByTestId("belief").first();
    await expect(belief).toBeVisible();
    await expect(belief).toContainText(/may|hypothesis/i);
    await expect(belief.getByTestId("evidence-count")).toContainText(/\d/);

    const carried = page.getByTestId("carried-map");
    await expect(carried).toContainText("The chain rule");

    // Never a fact: nothing says "you have" or "you are wrong".
    const text = await page.locator("main").innerText();
    expect(text).not.toMatch(/you have (the )?misconception|you are wrong|you always/i);
    expect(await noSidewaysScroll(page)).toBe(true);
    expect(await smallTargets(page)).toEqual([]);
  });

  test("I disagree sends the reason and the belief is shown as challenged", async ({ page, student }) => {
    const ids = await seededIds(student);
    await apiRunTest(student, [ids.chainId], false);
    await page.goto("/diagnosis");
    const belief = page.getByTestId("belief").first();
    await belief.getByRole("button", { name: "I disagree" }).click();
    await belief.getByLabel("Why do you disagree?").fill("I answered too fast, I know this one.");
    await belief.getByRole("button", { name: "Send my reason" }).click();
    // The list may reorder once a belief is challenged, so look at the whole screen.
    await expect(page.getByTestId("challenged")).toHaveCount(1);
    await expect(page.getByTestId("challenged")).toContainText(/a person will review/i);
    const diagnosis = await student.api<{ wrong_beliefs: { status: string }[] }>("/api/v1/diagnosis");
    expect(diagnosis.json.wrong_beliefs.some((b) => b.status === "challenged")).toBe(true);
  });

  test("root cause: after two wrong answers the app walks the chain, then the student chooses", async ({ page, student }) => {
    const ids = await seededIds(student);
    await apiRunTest(student, [ids.chainId], false);
    await page.goto("/diagnosis");
    await page.getByRole("link", { name: "Find the root of: The chain rule" }).click();
    await expect(page).toHaveURL(/\/root-cause\?concept=/);
    await expect(page.getByTestId("root-intro")).toContainText(/short checks/i);
    await page.getByRole("button", { name: "Start the short checks" }).click();

    await expect(page.getByTestId("question")).toBeVisible();
    await expect(page.getByTestId("question")).toContainText("e2e.slope");
    await answer(page, false, "Fairly sure");
    await proceed(page);

    const walk = page.getByTestId("walk");
    await expect(walk).toBeVisible();
    await expect(walk).toContainText("The chain rule");
    await expect(walk).toContainText("Slope of a line");
    await expect(page.getByTestId("likely-root")).toContainText("Slope of a line");
    await expect(page.getByTestId("likely-root")).toContainText(/likely|may/i);
    expect(await smallTargets(page)).toEqual([]);

    await page.getByRole("button", { name: "Carry on for now" }).click();
    await expect(page.getByTestId("choice-saved")).toContainText(/carry on/i);
    const saved = await student.api<{ choice: string }>(`/api/v1/diagnosis/root-cause/${ids.chainId}`);
    expect(saved.json.choice).toBe("carry_on");
  });

  test("root cause: fix the root now opens the root topic", async ({ page, student }) => {
    const ids = await seededIds(student);
    await apiRunTest(student, [ids.chainId], false);
    await page.goto(`/root-cause?concept=${ids.chainId}`);
    await page.getByRole("button", { name: "Start the short checks" }).click();
    await answer(page, false);
    await proceed(page);
    await page.getByRole("button", { name: /Fix the root now/ }).click();
    await expect(page).toHaveURL(new RegExp(`/lesson\\?c=${ids.slopeId}`));
  });

  test("root cause is only offered when the concept was failed twice", async ({ page, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/root-cause?concept=${ids.slopeId}`);
    await expect(page.getByTestId("root-not-yet")).toContainText(/two wrong answers/i);
    await expect(page.getByRole("button", { name: "Start the short checks" })).toHaveCount(0);
  });
});
