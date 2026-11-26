import type { Page } from "@playwright/test";
import { answer, currentConcept, proceed } from "./assess";
import { expect, noSidewaysScroll, seededIds, smallTargets, test } from "./fixtures";

async function startTest(page: Page, conceptId: string) {
  await page.goto(`/lesson?c=${conceptId}`);
  await expect(page.getByTestId("lesson-block").first()).toBeVisible();
  await page.getByRole("button", { name: "Mark topic complete" }).click();
  await expect(page).toHaveURL(/\/test\?run=/);
  await expect(page.getByTestId("question")).toBeVisible();
}

test.describe("topic test (US-9)", () => {
  test.beforeEach(async ({ student, page }) => {
    await student.onboard();
    await student.signIn(page);
  });

  test("one question at a time, confidence before submit, only passed, almost or not yet", async ({ page, student }) => {
    const ids = await seededIds(student);
    await startTest(page, ids.chainId);

    await expect(page.getByTestId("run-progress")).toHaveText("Question 1 of 3");
    expect(await noSidewaysScroll(page)).toBe(true);
    expect(await smallTargets(page)).toEqual([]);
    // Question 1 is single choice: radios. Nothing says how many options are right.
    await expect(page.getByTestId("question").getByRole("radio")).toHaveCount(4);
    const submit = page.getByRole("button", { name: "Submit answer" });
    await expect(submit).toHaveAttribute("aria-disabled", "true");
    await page.getByTestId("question").getByLabel(/^Option a of/).check();
    await expect(submit).toHaveAttribute("aria-disabled", "true"); // still no confidence
    await page.getByRole("radio", { name: "Certain" }).check();
    await expect(submit).not.toHaveAttribute("aria-disabled", "true");

    await expect(page.getByRole("radiogroup", { name: "How sure are you?" })).toBeVisible();
    expect(await answer(page, true, "Certain")).toBe("Passed");
    await expect(page.getByTestId("run-progress")).toHaveText("Question 1 of 3");
    await proceed(page);

    // Question 2 is multiple choice: checkboxes, five options, and no hint of how many are right.
    await expect(page.getByTestId("run-progress")).toHaveText("Question 2 of 3");
    await expect(page.getByTestId("question").getByRole("checkbox")).toHaveCount(6); // five options and "None of these"
    const body = await page.locator("main").innerText();
    expect(body).not.toMatch(/how many|\d+ (of the )?(options|answers) (is|are) (right|correct)|select (two|three|all)|choose (two|three)/i);
    expect(await answer(page, true)).toBe("Passed");
    await proceed(page);
    expect(await answer(page, true)).toBe("Passed");
    await page.getByRole("button", { name: "See your result" }).click();
    await expect(page.getByRole("heading", { name: "Topic test finished" })).toBeVisible();
    const final = await page.locator("main").innerText();
    expect(final).not.toMatch(/\d+ (of )?\d+ correct|score of/i);
  });

  test("a failed test still finishes, opens the next topic and carries the weak concept forward", async ({ page, student }) => {
    const ids = await seededIds(student);
    await startTest(page, ids.chainId);
    for (let i = 0; i < 3; i++) {
      const label = await answer(page, false, "Certain");
      expect(["Almost", "Not yet"]).toContain(label);
      await proceed(page);
    }
    await expect(page.getByRole("heading", { name: "Topic test finished" })).toBeVisible();
    const carried = page.getByTestId("carried-forward");
    await expect(carried).toContainText("The chain rule");
    await expect(carried).toContainText(/evidence|may/i);
    expect(await smallTargets(page)).toEqual([]);

    const main = page.locator("[data-main-button]");
    await expect(main).toContainText(/Open the next topic/);
    await main.click();
    await expect(page).toHaveURL(/\/lesson\?c=/);
    await expect(page.getByRole("heading", { level: 2, name: /Area under a curve|Finding maxima|Related rates/ })).toBeVisible();
    await expect(page.getByTestId("lesson-block").first()).toBeVisible();
  });

  test("reloading in the middle resumes exactly where the student stopped", async ({ page, student }) => {
    const ids = await seededIds(student);
    await startTest(page, ids.chainId);
    await answer(page, true);
    await proceed(page);
    await expect(page.getByTestId("run-progress")).toHaveText("Question 2 of 3");
    const concept = await currentConcept(page);
    await page.reload();
    await expect(page.getByTestId("run-progress")).toHaveText("Question 2 of 3");
    await expect(page.getByTestId("question")).toContainText(`${concept}.qb`);

    // Starting the same test again (from the lesson) resumes it as well, and home offers the open test.
    await page.goto("/");
    const resume = page.getByRole("link", { name: /Resume your topic test/ });
    await expect(resume).toBeVisible();
    await resume.click();
    await expect(page.getByTestId("run-progress")).toHaveText("Question 2 of 3");
  });

  test("no response before submit holds a key, a belief or a count of right options", async ({ page, student }) => {
    const ids = await seededIds(student);
    const bodies: string[] = [];
    page.on("response", async (res) => {
      if (res.url().includes("/api/v1/assessment/") && res.request().method() === "GET") bodies.push(await res.text().catch(() => ""));
      if (res.url().includes("/api/v1/assessment/tests") && res.request().method() === "POST" && !res.url().includes("answers")) bodies.push(await res.text().catch(() => ""));
    });
    await startTest(page, ids.chainId);
    await answer(page, true);
    await proceed(page);
    await expect(page.getByTestId("question")).toBeVisible();
    expect(bodies.length).toBeGreaterThan(1);
    for (const text of bodies) {
      expect(text).not.toMatch(/"correct"|"explanation"|option_beliefs|belief|numeric_key|right_count|n_correct|"key"/i);
      const run = JSON.parse(text) as { next_question: Record<string, unknown> | null };
      if (run.next_question) expect(Object.keys(run.next_question).sort()).toEqual(["concept_id", "concept_name", "id", "kind", "numeric", "options", "position", "stem"]);
    }
  });

  test("a whole test can be finished with the keyboard alone", async ({ page, student }) => {
    const ids = await seededIds(student);
    await startTest(page, ids.chainId);
    const tabTo = async (find: () => ReturnType<Page["locator"]>) => {
      const target = find();
      for (let i = 0; i < 60 && !(await target.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("Tab");
      await expect(target).toBeFocused();
    };
    for (let n = 0; n < 3; n++) {
      const purpose = await page.getByTestId("question").innerText();
      const options = n === 0 ? ["a"] : purpose.includes(".qb") ? ["a", "b"] : ["a", "c"];
      for (const o of options) {
        await tabTo(() => page.getByTestId("question").getByLabel(new RegExp(`^Option ${o} of`)));
        await page.keyboard.press("Space");
      }
      await tabTo(() => page.getByRole("radio", { name: "Guessing" }));
      await page.keyboard.press("ArrowRight"); // Fairly sure
      await tabTo(() => page.getByRole("button", { name: "Submit answer" }));
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("answer-result")).toContainText("Passed");
      await tabTo(() => page.getByRole("button", { name: /Next question|See your result/ }));
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("answer-result")).toHaveCount(0);
    }
    await expect(page.getByRole("heading", { name: "Topic test finished" })).toBeVisible();
  });

  test("the question setting is shown: off is temporary, the topic test is still required", async ({ page, student }) => {
    const ids = await seededIds(student);
    await student.api("/api/v1/preferences", { method: "PUT", body: { question_frequency: "off" } });
    await startTest(page, ids.chainId);
    await expect(page.getByTestId("frequency-note")).toContainText("turn back on after this session");
    await expect(page.getByTestId("frequency-note")).toContainText("topic test is still required");
    await expect(page.getByTestId("question")).toBeVisible();
  });
});

test.describe("timer end offers the topic test", () => {
  test("after a session the main button takes the student to the topic test of the last lesson", async ({ page, student }) => {
    await student.onboard();
    await student.signIn(page);
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.chainId}`);
    await expect(page.getByTestId("lesson-block").first()).toBeVisible();
    await page.goto("/timer");
    await page.getByRole("button", { name: "Start session" }).click();
    await expect(page.getByTestId("timer-status")).toContainText("Running");
    await page.getByRole("button", { name: "End session" }).click();
    await expect(page.getByTestId("timer-finished")).toBeVisible();
    await page.getByRole("link", { name: /Take the topic test: The chain rule/ }).click();
    await expect(page).toHaveURL(/\/test\?run=/);
    await expect(page.getByTestId("question")).toBeVisible();
  });
});
