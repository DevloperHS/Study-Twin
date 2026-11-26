import { apiRunTest } from "./assess-api";
import { expect, noSidewaysScroll, seededIds, smallTargets, test } from "./fixtures";

test.describe("revision (US-13, US-14, US-15)", () => {
  test.beforeEach(async ({ student, page }) => {
    await student.onboard();
    await student.signIn(page);
  });

  test("Due today items each have Why this, built from the real attempts", async ({ page, student }) => {
    student.failConcept("The chain rule");
    await page.goto("/");
    const item = page.getByTestId("due-item").filter({ hasText: "The chain rule" });
    await expect(item).toBeVisible();
    await item.getByRole("button", { name: "Why this?" }).click();
    await expect(item.getByTestId("why-text")).toContainText(/The chain rule was shaky in .*\(3 wrong of 3\)/);
    expect(await noSidewaysScroll(page)).toBe(true);
    expect(await smallTargets(page)).toEqual([]);
  });

  test("practising a due item posts the review and shows when it comes back", async ({ page, student }) => {
    const ids = await seededIds(student);
    student.failConcept("The chain rule");
    await page.goto("/");
    await page.getByTestId("due-item").filter({ hasText: "The chain rule" }).getByRole("link", { name: /Practise/ }).click();
    await expect(page).toHaveURL(new RegExp(`/practice\\?c=${ids.chainId}`));
    await expect(page.getByTestId("practice-honesty")).toContainText(/you mark this yourself/i);
    await page.getByRole("radio", { name: "I got it" }).check();
    await page.getByRole("radio", { name: "Fairly sure" }).check();
    const posted = page.waitForResponse((r) => r.url().includes("/api/v1/revision/review") && r.request().method() === "POST");
    await page.getByRole("button", { name: "Save result" }).click();
    expect((await posted).status()).toBe(200);
    await expect(page.getByTestId("next-review")).toContainText(/next review/i);
    // The item leaves Due today.
    const due = await student.api<{ items: { concept_id: string }[] }>("/api/v1/revision/due");
    expect(due.json.items.some((i) => i.concept_id === ids.chainId)).toBe(false);
  });

  test("the chapter revision set collects missed questions, low mastery and wrong beliefs", async ({ page, student }) => {
    const ids = await seededIds(student);
    await apiRunTest(student, [ids.chainId], false);
    await page.goto(`/chapter?id=${ids.diffId}`);
    await page.getByRole("link", { name: "Revise this chapter" }).click();
    await expect(page).toHaveURL(/\/revision\?chapter=/);
    await expect(page.getByRole("heading", { name: "Questions you missed" })).toBeVisible();
    await expect(page.getByTestId("missed-question").first()).toContainText(/Question [ABC] for/);
    await expect(page.getByRole("heading", { name: "Topics to revisit" })).toBeVisible();
    await expect(page.getByTestId("low-mastery")).toContainText("The chain rule");
    await expect(page.getByRole("heading", { name: "Your saved notes" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Ideas that keep coming back" })).toBeVisible();
    expect(await noSidewaysScroll(page)).toBe(true);
    expect(await smallTargets(page)).toEqual([]);
  });

  test("a topic with a Not seen prerequisite shows no refresher", async ({ page, student }) => {
    const ids = await seededIds(student);
    await page.goto("/timer");
    await page.getByRole("button", { name: "Start session" }).click();
    await expect(page.getByTestId("timer-status")).toContainText("Running");
    await page.goto(`/lesson?c=${ids.maximaId}`);
    await expect(page.getByTestId("lesson-block").first()).toBeVisible();
    await expect(page.getByTestId("refresher")).toHaveCount(0);
  });
});
