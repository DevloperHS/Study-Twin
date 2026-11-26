import { expect, noSidewaysScroll, seededIds, smallTargets, test } from "./fixtures";

type Session = { id: string; status: string; planned_minutes: number; goal: string | null; remaining_seconds: number };

test.describe("study timer", () => {
  test.beforeEach(async ({ page, student }) => {
    await student.onboard();
    await student.signIn(page);
  });

  test("start, pause, resume and end, with the server clock deciding", async ({ page, student }) => {
    await page.goto("/timer");
    await expect(page.getByTestId("timer-honesty")).toContainText("cannot block other apps");
    expect(await noSidewaysScroll(page)).toBe(true);
    expect(await smallTargets(page)).toEqual([]);

    await page.getByLabel("Goal for this session").fill("Finish the chain rule");
    await page.getByLabel("Minutes (1 to 60)").fill("10");
    await page.getByRole("button", { name: "Start session" }).click();

    await expect(page.getByTestId("timer-status")).toContainText("Running");
    await expect(page.getByText("Goal: Finish the chain rule")).toBeVisible();
    await expect(page.getByTestId("timer-clock")).toHaveText(/^(09:5\d|10:00)$/);

    const open = await student.api<{ session: Session }>("/api/v1/sessions/current");
    expect(open.json.session).toMatchObject({ status: "active", planned_minutes: 10, goal: "Finish the chain rule" });

    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(page.getByTestId("timer-status")).toContainText("Paused");
    const paused = await page.getByTestId("timer-clock").textContent();
    await page.waitForTimeout(2200);
    await expect(page.getByTestId("timer-clock")).toHaveText(paused!); // does not move while paused
    expect((await student.api<{ session: Session }>("/api/v1/sessions/current")).json.session.status).toBe("paused");

    await page.getByRole("button", { name: "Resume", exact: true }).click();
    await expect(page.getByTestId("timer-status")).toContainText("Running");
    await expect.poll(async () => page.getByTestId("timer-clock").textContent()).not.toBe(paused);

    await page.getByRole("button", { name: "End session" }).click();
    await expect(page.getByTestId("timer-finished")).toBeVisible();
    await expect(page.getByTestId("timer-test-offer")).toContainText("topic test");
    expect((await student.api<{ session: Session | null }>("/api/v1/sessions/current")).json.session).toBeNull();
  });

  test("the timer is capped at 60 minutes", async ({ page }) => {
    await page.goto("/timer");
    await page.getByLabel("Minutes (1 to 60)").fill("500");
    await expect(page.getByLabel("Minutes (1 to 60)")).toHaveValue("60");
  });

  test("a running session is still there after a reload (the server holds it)", async ({ page }) => {
    await page.goto("/timer");
    await page.getByRole("button", { name: "Start session" }).click();
    await expect(page.getByTestId("timer-status")).toContainText("Running");
    await page.reload();
    await expect(page.getByTestId("timer-status")).toContainText("Running");
  });
});

test.describe("question settings", () => {
  test.beforeEach(async ({ page, student }) => {
    await student.onboard();
    await student.signIn(page);
  });

  test("choose when questions appear; Off says it turns back on after the session", async ({ page, student }) => {
    await page.goto("/settings");
    await expect(page.getByLabel(/After each topic/)).toBeChecked();
    await page.getByLabel(/After a few lines/).check();
    await expect.poll(async () => (await student.api<{ question_frequency: string }>("/api/v1/preferences")).json.question_frequency).toBe("after_few_lines");

    await page.getByLabel(/After a section/).check();
    await expect.poll(async () => (await student.api<{ question_frequency: string }>("/api/v1/preferences")).json.question_frequency).toBe("after_section");

    await page.getByLabel(/Off for now/).check();
    await expect(page.getByTestId("off-note")).toContainText("turn back on after your session");
    await expect(page.getByText("Off turns back on after the session.")).toBeVisible();
    // The screen answers at once; the server may need a moment to take the choice.
    await expect
      .poll(async () => (await student.api<{ question_frequency: string }>("/api/v1/preferences")).json.question_frequency)
      .toBe("off");
    const prefs = await student.api<{ question_frequency: string; saved_frequency: string; off_until: string | null }>("/api/v1/preferences");
    expect(prefs.json).toMatchObject({ question_frequency: "off", saved_frequency: "after_section" });
    expect(prefs.json.off_until).not.toBeNull();

    await page.reload();
    await expect(page.getByLabel(/Off for now/)).toBeChecked();
    expect(await noSidewaysScroll(page)).toBe(true);
    expect(await smallTargets(page)).toEqual([]);
  });
});

test.describe("install hint", () => {
  test("nothing is offered before the first completed topic, then the Android button appears", async ({ browser, student }) => {
    const context = await browser.newContext({
      userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36",
      viewport: { width: 360, height: 800 },
      baseURL: "http://127.0.0.1:3123",
    });
    const page = await context.newPage();
    await student.onboard();
    await student.signIn(page);
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.slopeId}`);
    // The browser offers install early; the app waits for the first completed topic.
    await page.evaluate(() => {
      const e = new Event("beforeinstallprompt", { cancelable: true });
      Object.assign(e, { prompt: async () => undefined, userChoice: Promise.resolve({ outcome: "dismissed" }) });
      window.dispatchEvent(e);
    });
    await expect(page.getByRole("region", { name: "Install" })).toHaveCount(0);

    await page.getByRole("button", { name: /Finish and go to/ }).click();
    await expect(page).toHaveURL(new RegExp(`c=${ids.chainId}`));
    await expect(page.getByRole("region", { name: "Install" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Install" })).toBeVisible();
    await page.getByRole("button", { name: "Not now" }).click();
    await expect(page.getByRole("region", { name: "Install" })).toHaveCount(0);
    await context.close();
  });

  test("iPhone shows the Share, then Add to Home Screen hint after the first completed topic", async ({ browser, student }) => {
    const context = await browser.newContext({
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
      viewport: { width: 390, height: 844 },
      baseURL: "http://127.0.0.1:3123",
    });
    const page = await context.newPage();
    await student.onboard();
    await student.signIn(page);
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.slopeId}`);
    await expect(page.getByRole("region", { name: "Install" })).toHaveCount(0);
    await page.getByRole("button", { name: /Finish and go to/ }).click();
    const hint = page.getByRole("region", { name: "Install" });
    await expect(hint).toContainText("Tap Share, then Add to Home Screen");
    await context.close();
  });
});
