import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { answer, proceed } from "./assess";
import { apiRunTest } from "./assess-api";
import { expect, seededIds, test } from "./fixtures";

async function audit(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return result.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`);
}

async function bluePixels(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const isBlue = (c: string) => {
      const m = c.match(/rgba?\((\d+), (\d+), (\d+)/);
      if (!m) return false;
      const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
      return b > 150 && b - r > 60 && b - g > 40;
    };
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>("*"))) {
      const s = getComputedStyle(el);
      if ([s.color, s.backgroundColor, s.borderTopColor, s.outlineColor].some(isBlue) && !el.matches("[data-tracked-number]")) out.push(`${el.tagName}.${String(el.className).slice(0, 40)}`);
    }
    return out;
  });
}

/** PRD 2.12 on the current screen: white page, black text, Inter, at most one main button and it sits at the bottom, no stray blue. */
async function lookAndFeel(page: Page, name: string) {
  const style = await page.evaluate(() => {
    const b = getComputedStyle(document.body);
    return { bg: b.backgroundColor, color: b.color, font: b.fontFamily };
  });
  expect(style.bg, name).toBe("rgb(255, 255, 255)");
  expect(style.color, name).toBe("rgb(0, 0, 0)");
  expect(style.font, name).toContain("Inter");
  const mains = page.locator("[data-main-button]");
  expect(await mains.count(), name).toBeLessThanOrEqual(1);
  if ((await mains.count()) === 1) {
    const box = (await mains.boundingBox())!;
    const vh = page.viewportSize()!.height;
    expect(Math.round(box.y + box.height), name).toBeLessThanOrEqual(vh);
    expect(box.height, name).toBeGreaterThanOrEqual(44);
  }
  expect(await bluePixels(page), name).toEqual([]);
}

test("every new assessment screen passes axe and follows the look and feel rules", async ({ page, student }) => {
  await student.onboard();
  await student.signIn(page);
  const ids = await seededIds(student);
  const check = async (name: string) => {
    expect(await audit(page), `axe ${name}`).toEqual([]);
    await lookAndFeel(page, name);
  };

  await page.goto("/timer");
  await page.getByRole("button", { name: "Start session" }).click();
  await expect(page.getByTestId("timer-status")).toContainText("Running");

  await page.goto(ids.appsDiagnostic);
  await expect(page.getByTestId("diagnostic-skip-note")).toBeVisible();
  await check("diagnostic intro");
  await page.getByRole("button", { name: "Start the 3 questions" }).click();
  await expect(page.getByTestId("question")).toBeVisible();
  await check("question");
  await answer(page, false, "Certain");
  await check("answer result");
  await proceed(page);
  await answer(page, true);
  await proceed(page);
  await answer(page, true);
  await proceed(page);
  await expect(page.getByTestId("first-guess")).toBeVisible();
  await check("first guess");

  await apiRunTest(student, [ids.slopeId], false);
  await page.goto(`/lesson?c=${ids.chainId}`);
  await expect(page.getByTestId("lesson-block").first()).toBeVisible();
  await page.getByRole("button", { name: "Mark topic complete" }).click();
  await expect(page.getByTestId("question")).toBeVisible();
  await check("msq or mcq question");
  for (let i = 0; i < 3; i++) {
    await answer(page, false, "Certain");
    await proceed(page);
  }
  await expect(page.getByTestId("carried-forward")).toBeVisible();
  await check("test summary");
  await page.locator("[data-main-button]").click();
  await expect(page.getByTestId("refresher").first()).toBeVisible();
  await check("lesson with refresher");

  await page.goto("/diagnosis");
  await expect(page.getByTestId("weak-concept").first()).toBeVisible();
  await check("diagnosis");
  await page.getByTestId("belief").first().getByRole("button", { name: "I disagree" }).click();
  await check("diagnosis disagree form");

  await page.goto(`/root-cause?concept=${ids.chainId}`);
  await expect(page.getByTestId("root-intro")).toBeVisible();
  await check("root cause intro");
  await page.getByRole("button", { name: "Start the short checks" }).click();
  await answer(page, false);
  await proceed(page);
  await expect(page.getByTestId("walk")).toBeVisible();
  await check("root cause walk");

  await page.goto("/revision?chapter=" + encodeURIComponent((await chapterName(student, ids.chainId))));
  await expect(page.getByRole("heading", { name: "Questions you missed" })).toBeVisible();
  await check("chapter revision");

  await page.goto(`/practice?c=${ids.chainId}`);
  await expect(page.getByTestId("practice-honesty")).toBeVisible();
  await check("practice");

  await page.goto("/");
  student.failConcept("Related rates"); // attempts 30 days ago, so it is due
  await page.reload();
  await expect(page.getByTestId("due-item").first()).toBeVisible();
  await page.getByTestId("due-item").first().getByRole("button", { name: "Why this?" }).click();
  await check("home with why this");
});

async function chapterName(student: { api: <T>(p: string) => Promise<{ json: T }> }, conceptId: string): Promise<string> {
  const map = await student.api<{ concepts: { concept_id: string; chapter: string }[] }>("/api/v1/learner/map");
  return map.json.concepts.find((c) => c.concept_id === conceptId)!.chapter;
}
