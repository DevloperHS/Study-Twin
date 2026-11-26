import { answer, proceed } from "./assess";
import { expect, seededIds, test } from "./fixtures";

// The PRD loop (4.10), in the browser against the real stack:
// diagnostic, fail Chain Rule in the topic test, finish, the next topic opens, the Chain Rule refresher appears
// with the right Why this, and the diagnosis shows the evidence.
test("the Chain Rule loop", async ({ page, student }) => {
  await student.onboard();
  await student.signIn(page);
  const ids = await seededIds(student);

  // A study session exists, so refreshers can be counted against it.
  await page.goto("/timer");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page.getByTestId("timer-status")).toContainText("Running");

  // 1. The diagnostic of the next chapter.
  await page.goto(`/diagnostic?chapter=${ids.appsId}`);
  await page.getByRole("button", { name: "Start the 3 questions" }).click();
  for (let i = 0; i < 3; i++) {
    await answer(page, true);
    await proceed(page);
  }
  await expect(page.getByRole("heading", { name: "Your first guess" })).toBeVisible();

  // 2. Fail Chain Rule in the topic test.
  await page.goto(`/lesson?c=${ids.chainId}`);
  await page.getByRole("button", { name: "Mark topic complete" }).click();
  for (let i = 0; i < 3; i++) {
    expect(["Almost", "Not yet"]).toContain(await answer(page, false, "Certain"));
    await proceed(page);
  }

  // 3. Finish: the next topic opens even though the test was failed.
  await expect(page.getByRole("heading", { name: "Topic test finished" })).toBeVisible();
  await expect(page.getByTestId("carried-forward")).toContainText("The chain rule");
  await page.locator("[data-main-button]").click();
  await expect(page).toHaveURL(/\/lesson\?c=/);

  // 4. The refresher for the Chain Rule appears in the lesson, with the real reason behind it.
  const card = page.getByTestId("refresher").first();
  await expect(card).toBeVisible();
  await expect(card).toContainText("The chain rule");
  await card.getByRole("button", { name: "Why this?" }).click();
  await expect(card.getByTestId("why-text")).toContainText(/The chain rule was shaky in .*\(3 wrong of \d\)/);
  // At most 2 refreshers per session, even after a reload.
  await page.reload();
  await expect(page.getByTestId("refresher").first()).toBeVisible();
  expect(await page.getByTestId("refresher").count()).toBeLessThanOrEqual(2);

  // 5. The diagnosis shows the evidence, worded as "may" and "evidence".
  await page.goto("/diagnosis");
  const weak = page.getByTestId("weak-concept").filter({ hasText: "The chain rule" });
  await expect(weak).toBeVisible();
  await expect(weak).toContainText(/evidence/i);
  await expect(weak).toContainText(/may/i);
  await expect(page.getByTestId("belief").first()).toContainText(/may|hypothesis/i);
});
