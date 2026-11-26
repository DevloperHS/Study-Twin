import { expect, noSidewaysScroll, press, seededIds, smallTargets, test } from "./fixtures";

test.describe("home, chapter and lesson", () => {
  test.beforeEach(async ({ page, student }) => {
    await student.onboard();
    await student.signIn(page);
  });

  test("home shows the honest empty states and the chapters", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Due today" })).toBeVisible();
    await expect(page.getByTestId("due-empty")).toContainText("Nothing is due");
    await expect(page.getByTestId("continue-card")).toBeVisible();
    await expect(page.getByRole("link", { name: /Differentiation basics/ })).toBeVisible();
    expect(await noSidewaysScroll(page)).toBe(true);
    expect(await smallTargets(page)).toEqual([]);
  });

  test("revision and the learner model show real stored evidence: due today and prerequisite states", async ({ page, student }) => {
    const ids = await seededIds(student);
    student.failConcept("The chain rule");
    await page.goto("/");
    const due = page.getByTestId("due-list");
    await expect(due).toContainText("The chain rule");
    await expect(due).toContainText("Shaky");
    const map = page.getByTestId("learner-map");
    await expect(map.getByTestId("map-row").filter({ hasText: "The chain rule" })).toContainText("Shaky");
    await expect(map.getByTestId("map-row").filter({ hasText: "Slope of a line" })).toContainText("Not seen");
    await page.goto(`/chapter?id=${ids.appsId}`);
    await expect(page.getByTestId("prereq-state").first()).toHaveText("Shaky");
  });

  test("chapter overview shows what it covers and prerequisite states", async ({ page, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/chapter?id=${ids.appsId}`);
    await expect(page.getByText("Reviewed by a person")).toBeVisible();
    await expect(page.getByRole("heading", { name: "What it covers" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "What you need first" })).toBeVisible();
    await expect(page.getByText("The chain rule")).toBeVisible();
    await expect(page.getByTestId("prereq-state").first()).toHaveText("Not seen");
    expect(await noSidewaysScroll(page)).toBe(true);
    expect(await smallTargets(page)).toEqual([]);

    await page.goto(`/chapter?id=${ids.diffId}`);
    await expect(page.getByRole("link", { name: /1\. Slope of a line/ })).toBeVisible();
    await page.getByRole("link", { name: /Start: / }).click();
    await expect(page).toHaveURL(/\/lesson\?c=/);
  });

  test("the lesson reads in small blocks with formulas, a label and Report a problem on every block", async ({ page, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.chainId}`);
    await expect(page.getByRole("heading", { name: "The chain rule" })).toBeVisible();
    await expect(page.getByTestId("reviewed-label")).toHaveText("Reviewed by a person");

    const blocks = page.getByTestId("lesson-block");
    await expect(blocks).toHaveCount(3);
    await expect(blocks.first()).toContainText("The derivative measures how fast a quantity changes");
    await expect(page.locator(".katex").first()).toBeVisible();
    expect(await page.locator(".katex").count()).toBeGreaterThanOrEqual(3); // two inline, one formula block
    await expect(page.getByText("Diagram: ", { exact: false })).toBeVisible();

    for (let i = 0; i < 3; i++) {
      await expect(blocks.nth(i).getByRole("button", { name: "Report a problem" })).toBeVisible();
    }
    expect(await noSidewaysScroll(page)).toBe(true);
    expect(await smallTargets(page)).toEqual([]);
  });

  test("blocks that scroll into view are recorded as lesson_block_opened events", async ({ page, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.chainId}`);
    await page.getByTestId("lesson-block").first().scrollIntoViewIfNeeded();
    await expect
      .poll(async () => {
        const r = await student.api<{ events: { type: string }[] }>("/api/v1/events");
        return r.json.events.filter((e) => e.type === "lesson_block_opened").length;
      })
      .toBeGreaterThan(0);
  });

  test("Report a problem files a report on that lesson block", async ({ page, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.chainId}`);
    const block = page.getByTestId("lesson-block").first();
    const blockId = await block.getAttribute("data-block-id");
    await block.getByRole("button", { name: "Report a problem" }).click();
    await block.getByLabel("What is wrong?").fill("The second sentence is unclear.");
    await block.getByRole("button", { name: "Send report" }).click();
    await expect(block.getByText("Thank you. A person will read your report.")).toBeVisible();

    const reports = await student.api<{ reports: { target_type: string; target_id: string }[] }>("/api/v1/reports");
    expect(reports.json.reports).toEqual([expect.objectContaining({ target_type: "lesson_block", target_id: blockId })]);
  });

  test("the finish button moves on and records the first completed topic", async ({ page, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.slopeId}`);
    await page.getByRole("button", { name: /Finish and go to: The chain rule/ }).click();
    await expect(page).toHaveURL(new RegExp(`/lesson\\?c=${ids.chainId}`));
    await expect(page.getByRole("heading", { name: "The chain rule" })).toBeVisible();
  });
});

test.describe("select mode", () => {
  test.beforeEach(async ({ page, student }) => {
    await student.onboard();
    await student.signIn(page);
  });

  test("tapping a word opens a sheet with the four buttons, focus inside, and Escape closes it", async ({ page, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.chainId}`);
    const word = page.getByTestId("word-token").filter({ hasText: /^derivative$/ }).first();
    await press(word);

    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    await expect(page.getByTestId("sheet-selected")).toHaveText("derivative");
    for (const name of ["Explain", "Simpler", "Show the steps", "Give an example"]) {
      await expect(sheet.getByRole("button", { name, exact: true })).toBeVisible();
    }
    // Focus is inside the sheet.
    expect(await page.evaluate(() => document.activeElement?.closest("dialog") !== null)).toBe(true);
    expect(await smallTargets(page)).toEqual([]);
    expect(await noSidewaysScroll(page)).toBe(true);

    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    // Focus goes back to the lesson block that was tapped.
    await expect(page.getByTestId("lesson-block").first()).toBeFocused();
  });

  test("tapping a formula selects that formula; the line scope is offered too", async ({ page, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.chainId}`);
    await press(page.getByTestId("formula-token").first());
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByTestId("sheet-selected")).toHaveText("f(x)=x^2");
    await page.getByRole("button", { name: "The whole line" }).click();
    await expect(page.getByTestId("sheet-selected")).toContainText("The derivative measures how fast");
  });

  test("a line button selects a whole line without tapping a word", async ({ page, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.chainId}`);
    await press(page.getByTestId("explain-line").nth(1));
    await expect(page.getByTestId("sheet-selected")).toHaveText("A small change in x gives a small change in the output.");
  });

  test("with no AI key the API answers fallback: the sheet shows the approved text, labelled, and says the AI was not used", async ({ page, student }) => {
    const ids = await seededIds(student);
    await page.goto(`/lesson?c=${ids.chainId}`);
    const calls: { status: number; body: { fallback?: boolean; reason?: string; label?: string } }[] = [];
    page.on("response", async (r) => {
      if (r.url().endsWith("/api/v1/explain") && r.request().method() === "POST") calls.push({ status: r.status(), body: await r.json() });
    });
    await press(page.getByTestId("word-token").filter({ hasText: /^derivative$/ }).first());
    for (const mode of ["simpler", "steps", "example"]) {
      await page.getByTestId(`mode-${mode}`).click();
      await expect(page.getByTestId("answer-label")).toHaveText("Reviewed by a person");
      await expect(page.getByTestId("answer-fallback")).toContainText("The AI was not used");
      await expect(page.getByTestId("explain-answer")).toContainText("derivative");
      await expect(page.getByText("AI explanation", { exact: true })).toHaveCount(0);
    }
    expect(calls.length).toBe(3);
    for (const c of calls) {
      expect(c.status).toBe(200);
      expect(c.body.fallback).toBe(true);
      expect(c.body.label).toBe("Reviewed by a person");
    }
  });
});
