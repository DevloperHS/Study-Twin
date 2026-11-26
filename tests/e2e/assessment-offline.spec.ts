import { answer, proceed } from "./assess";
import { apiRunTest } from "./assess-api";
import { expect, seededIds, test } from "./fixtures";

test.describe("offline and the service worker (assessment)", () => {
  test.beforeEach(async ({ student, page }) => {
    await student.onboard();
    await student.signIn(page);
  });

  test("starting a test offline says plainly that tests need internet", async ({ page, context, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.chainId}`);
    await expect(page.getByTestId("lesson-block").first()).toBeVisible();
    await context.setOffline(true);
    await page.getByRole("button", { name: "Mark topic complete" }).click();
    await expect(page.getByTestId("needs-internet")).toContainText(/tests need internet/i);
    await expect(page.getByTestId("question")).toHaveCount(0);
    await context.setOffline(false);
  });

  test("submitting while offline does not send anything and says grading needs internet", async ({ page, context, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.chainId}`);
    await page.getByRole("button", { name: "Mark topic complete" }).click();
    await expect(page.getByTestId("question")).toBeVisible();
    await page.getByTestId("question").getByLabel(/^Option a of/).check();
    await page.getByRole("radio", { name: "Certain" }).check();
    await context.setOffline(true);
    await expect(page.getByTestId("needs-internet")).toContainText(/grading needs internet/i);
    await expect(page.getByRole("button", { name: "Submit answer" })).toHaveAttribute("aria-disabled", "true");
    await context.setOffline(false);
    await expect(page.getByRole("button", { name: "Submit answer" })).not.toHaveAttribute("aria-disabled", "true");
  });

  test("the service worker never stores assessment, diagnosis, revision or answer traffic", async ({ page, student }) => {
    const ids = await seededIds(student);
    await apiRunTest(student, [ids.slopeId], false);
    student.failConcept("The chain rule");

    // A real session in the browser: diagnostic, topic test, diagnosis, revision and a lesson, with the worker running.
    await page.goto(`/lesson?c=${ids.chainId}`);
    await expect(page.getByTestId("lesson-block").first()).toBeVisible();
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.getByRole("button", { name: "Mark topic complete" }).click();
    for (let i = 0; i < 3; i++) {
      await answer(page, i === 0, "Guessing");
      await proceed(page);
    }
    await expect(page.getByRole("heading", { name: "Topic test finished" })).toBeVisible();
    await page.goto(ids.appsDiagnostic);
    await page.getByRole("button", { name: "Start the 3 questions" }).click();
    await answer(page, true);
    await page.goto("/diagnosis");
    await expect(page.getByTestId("weak-concept").first()).toBeVisible();
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Due today" })).toBeVisible();
    await expect(page.getByTestId("learner-map")).toBeVisible();
    await page.goto(`/lesson?c=${ids.chainId}`);
    await expect(page.getByTestId("lesson-block").first()).toBeVisible();
    await page.waitForTimeout(3500); // the worker stores the shell two seconds after load

    const stored = await page.evaluate(async () => {
      const out: string[] = [];
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const req of await cache.keys()) out.push(req.url);
      }
      return out;
    });
    expect(stored.some((u) => u.includes("/lesson"))).toBe(true); // the cache is in use, so the check below is not vacuous
    expect(stored.filter((u) => /\/api\/v1\/(assessment|diagnosis|revision|learner|preferences|sessions)|answers|\/test\?run=|\/diagnostic\?run=/.test(u))).toEqual([]);
  });
});
