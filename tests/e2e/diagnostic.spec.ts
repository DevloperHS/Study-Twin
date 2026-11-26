import { answer, proceed } from "./assess";
import { expect, noSidewaysScroll, seededIds, smallTargets, test } from "./fixtures";

test.describe("diagnostic (US-2)", () => {
  test.beforeEach(async ({ student, page }) => {
    await student.onboard();
    await student.signIn(page);
  });

  test("a chapter starts with 3 questions, and the result is a first guess, not a grade", async ({ page, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/chapter?id=${ids.appsId}`);
    await page.getByRole("link", { name: /Start with 3 quick questions/ }).click();
    await expect(page).toHaveURL(/\/diagnostic\?chapter=/);
    await expect(page.getByTestId("diagnostic-skip-note")).toContainText(/will not know/);
    expect(await noSidewaysScroll(page)).toBe(true);
    await page.getByRole("button", { name: "Start the 3 questions" }).click();

    await expect(page.getByTestId("run-progress")).toHaveText("Question 1 of 3");
    for (let i = 0; i < 3; i++) {
      await answer(page, i !== 1, "Guessing");
      await proceed(page);
    }
    await expect(page.getByRole("heading", { name: "Your first guess" })).toBeVisible();
    await expect(page.getByTestId("first-guess")).toContainText(/first guess/i);
    await expect(page.getByTestId("first-guess")).toContainText(/not a grade/i);
    await expect(page.getByTestId("first-guess")).not.toContainText(/\d+ ?%|score/i);
    expect(await smallTargets(page)).toEqual([]);
    await page.locator("[data-main-button]").click();
    await expect(page).toHaveURL(/\/chapter\?id=|\/lesson\?c=/);
  });

  test("skipping is allowed, and the app says what it will then not know", async ({ page, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/diagnostic?chapter=${ids.appsId}`);
    await page.getByRole("link", { name: "Skip the questions for now" }).click();
    await expect(page).toHaveURL(/\/chapter\?id=/);
    const open = await student.api<{ runs: unknown[] }>("/api/v1/assessment/runs/in-progress");
    expect(open.json.runs).toEqual([]);

    // Skipping each question one by one ends in an honest result: nothing is known yet.
    await page.goto(`/diagnostic?chapter=${ids.appsId}`);
    await page.getByRole("button", { name: "Start the 3 questions" }).click();
    for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Skip this question" }).click();
    await expect(page.getByRole("heading", { name: "Your first guess" })).toBeVisible();
    await expect(page.getByTestId("not-known")).toContainText(/not know|not known/i);
  });

  test("a diagnostic left in the middle resumes after a reload", async ({ page, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/diagnostic?chapter=${ids.appsId}`);
    await page.getByRole("button", { name: "Start the 3 questions" }).click();
    await answer(page, true);
    await proceed(page);
    await expect(page.getByTestId("run-progress")).toHaveText("Question 2 of 3");
    await page.reload();
    await expect(page.getByTestId("run-progress")).toHaveText("Question 2 of 3");
  });
});
