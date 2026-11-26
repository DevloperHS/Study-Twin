import { expect, seededIds, test } from "./fixtures";

// Quick checks in the lesson follow the student's question setting (the server's effective setting).
test.describe("inline questions follow the question setting", () => {
  test.beforeEach(async ({ student, page }) => {
    await student.onboard();
    await student.signIn(page);
  });

  const cases: [string, number][] = [
    ["after_few_lines", 1], // 3 blocks: one check after the third
    ["after_each_topic", 1], // one at the end of the topic
    ["after_section", 0], // the chain rule is not the last topic of its chapter... the check waits for the end of the chapter
    ["off", 0],
  ];
  for (const [setting, count] of cases) {
    test(`${setting}: ${count} quick check(s) in the lesson`, async ({ page, student }) => {
      const ids = await seededIds(student);
      const put = await student.api("/api/v1/preferences", { method: "PUT", body: { question_frequency: setting } });
      expect(put.status).toBe(200);
      await page.goto(`/lesson?c=${ids.slopeId}`);
      await expect(page.getByTestId("lesson-block")).toHaveCount(3);
      await expect(page.getByTestId("inline-check")).toHaveCount(count);
      if (setting === "off") {
        await expect(page.getByTestId("frequency-note")).toContainText("turn back on after this session");
        await expect(page.getByTestId("frequency-note")).toContainText("topic test is still required");
      } else {
        await expect(page.getByTestId("frequency-note")).toHaveCount(0);
      }
    });
  }

  test("a quick check opens the real topic test of the topic", async ({ page, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.slopeId}`);
    await page.getByTestId("inline-check").getByRole("link", { name: "Try a question" }).click();
    await expect(page).toHaveURL(/\/test\?run=/);
    await expect(page.getByTestId("question")).toBeVisible();
  });
});
