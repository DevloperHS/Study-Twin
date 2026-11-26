import type { Page } from "@playwright/test";
import { expect } from "@playwright/test";

// The test content (harness/serve_api.py) marks the right options per purpose: A = a, B = a and b, C = a and c.
// The option text carries the question id, e.g. "Option a of e2e.chain.qb", so a test can tell which question it sees.
const RIGHT: Record<string, string[]> = { qa: ["a"], qb: ["a", "b"], qc: ["a", "c"] };
const WRONG: Record<string, string[]> = { qa: ["b"], qb: ["c", "d"], qc: ["b", "d"] };

export type Confidence = "Guessing" | "Fairly sure" | "Certain";

/** The id suffix (qa, qb, qc) of the question on screen, read from its option texts. */
export async function questionPurpose(page: Page): Promise<string> {
  const text = await page.getByTestId("question").innerText();
  const m = text.match(/Option [a-e] of [\w.]+\.(q[abc])/);
  if (!m) throw new Error("no question on screen");
  return m[1];
}

export async function currentConcept(page: Page): Promise<string> {
  const text = await page.getByTestId("question").innerText();
  const m = text.match(/Option [a-e] of ([\w.]+)\.q[abc]/);
  if (!m) throw new Error("no question on screen");
  return m[1];
}

/** Choose the right or the wrong options of the question on screen, pick a confidence and submit. Returns the result label. */
export async function answer(page: Page, right: boolean, confidence: Confidence = "Fairly sure"): Promise<string> {
  const purpose = await questionPurpose(page);
  const ids = (right ? RIGHT : WRONG)[purpose];
  for (const id of ids) await page.getByTestId("question").getByLabel(new RegExp(`^Option ${id} of`)).check();
  await page.getByRole("radio", { name: confidence }).check();
  await page.getByRole("button", { name: "Submit answer" }).click();
  const result = page.getByTestId("answer-result");
  await expect(result).toBeVisible();
  return (await result.innerText()).trim();
}

/** After a result: go to the next question or the summary. */
export async function proceed(page: Page): Promise<void> {
  await page.getByRole("button", { name: /Next question|See your result/ }).click();
  // The next question (or the summary) replaces the result; wait for that, so the next step never reads the old question.
  await expect(page.getByTestId("answer-result")).toHaveCount(0);
}
