import { answer, proceed } from "./assess";
import { expect, test } from "./fixtures";

type Chapter = { id: string; title: string };
type Overview = { concepts: { id: string; name: string }[] };

test.describe("numeric question", () => {
  test.beforeEach(async ({ student, page }) => {
    await student.onboard();
    await student.signIn(page);
  });

  test("the number and unit fields show before the first submit, and the key is never on screen", async ({ page, student }) => {
    const list = await student.api<{ chapters: Chapter[] }>("/api/v1/subjects/maths/chapters");
    const motion = list.json.chapters.find((c) => c.title === "Motion basics")!;
    const overview = await student.api<Overview>(`/api/v1/chapters/${motion.id}`);
    const speed = overview.json.concepts.find((c) => c.name === "Speed of a car")!;

    const rejected: number[] = [];
    page.on("response", (r) => {
      if (r.url().includes("/assessment/") && r.status() === 422) rejected.push(r.status());
    });

    await page.goto(`/lesson?c=${speed.id}`);
    await expect(page.getByTestId("lesson-block").first()).toBeVisible();
    await page.getByRole("button", { name: "Mark topic complete" }).click();
    await expect(page).toHaveURL(/\/test\?run=/);
    await expect(page.getByTestId("question")).toBeVisible();

    // Question 1 needs a number: the fields are there already, the unit starts with the one expected.
    const fields = page.getByTestId("numeric-answer");
    await expect(fields).toBeVisible();
    await expect(page.getByLabel("Your number")).toHaveValue("");
    await expect(page.getByLabel("Unit")).toHaveValue("m/s");
    const shown = await page.locator("main").innerText();
    expect(shown).not.toMatch(/12\.5|tolerance|numeric_key/i);

    // Right option, no number yet: not ready to submit.
    await page.getByTestId("question").getByLabel(/^Option a of/).check();
    await page.getByRole("radio", { name: "Certain" }).check();
    const submit = page.getByRole("button", { name: "Submit answer" });
    await expect(submit).toHaveAttribute("aria-disabled", "true");

    // 45 km/h is 12.5 m/s: the unit is converted by code.
    await page.getByLabel("Your number").fill("45");
    await page.getByLabel("Unit").fill("km/h");
    await expect(submit).not.toHaveAttribute("aria-disabled", "true");
    await submit.click();
    await expect(page.getByTestId("answer-result")).toHaveText(/Passed/);
    await proceed(page);

    // The next questions are plain: no number fields.
    await expect(page.getByTestId("numeric-answer")).toHaveCount(0);
    expect(await answer(page, true)).toBe("Passed");
    expect(rejected).toEqual([]);
  });
});
