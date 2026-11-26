import { expect, press, seededIds, test } from "./fixtures";

// Spends ONE real Gemini call. Runs only with E2E_REAL_AI=1 (the API process then holds the real key) and only
// in one project, so a full run never uses more than one call. If the provider refuses (limit or outage) the API
// answers with the written lesson (fallback) and this test says so and skips instead of passing.
test("a real AI explanation is labelled AI explanation and lists the lesson blocks it used", async ({ page, student }, info) => {
  test.skip(process.env.E2E_REAL_AI !== "1", "set E2E_REAL_AI=1 to spend one real call");
  test.skip(info.project.name !== "phone-360", "one project only, to keep the call count at one");
  await student.onboard();
  await student.signIn(page);
  const ids = await seededIds(student);
  await page.goto(`/lesson?c=${ids.chainId}`);
  await press(page.getByTestId("word-token").filter({ hasText: /^derivative$/ }).first());
  await page.getByTestId("mode-simpler").click();
  test.setTimeout(120_000);
  await expect(page.getByTestId("explain-answer").or(page.getByTestId("explain-problem"))).toBeVisible({ timeout: 100_000 });
  if (await page.getByTestId("explain-problem").isVisible()) test.skip(true, "the provider did not answer in time");
  if ((await page.getByTestId("answer-label").textContent()) !== "AI explanation") {
    test.skip(true, "the provider did not answer (limit or outage): the API returned the written lesson, as designed");
  }
  await expect(page.getByTestId("answer-label")).toHaveText("AI explanation");
  await expect(page.getByText("Lesson content used")).toBeVisible();
  await expect(page.getByRole("button", { name: "Report a problem with this explanation" })).toBeVisible();
});
