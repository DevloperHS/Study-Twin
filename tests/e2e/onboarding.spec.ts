import { expect, noSidewaysScroll, seededIds, smallTargets, test } from "./fixtures";

test.describe("onboarding: consent before anything", () => {
  test("a new student is sent to the consent screen and sees nothing else", async ({ page, student }) => {
    await student.signIn(page);
    await page.goto("/");
    await expect(page).toHaveURL(/\/welcome$/);
    await expect(page.getByRole("heading", { name: "Welcome" })).toBeVisible();

    // The real API refuses content until consent is recorded.
    const blocked = await student.api("/api/v1/subjects/maths/chapters");
    expect(blocked.status).toBe(403);
  });

  test("the consent text names Google Gemini and the main button needs the tick box", async ({ page, student }) => {
    await student.signIn(page);
    await page.goto("/welcome");
    await expect(page.getByTestId("ai-notice")).toContainText("Gemini");
    await expect(page.getByTestId("ai-notice")).toContainText("may be used by Google");

    const agree = page.getByRole("button", { name: "I agree" });
    await expect(agree).toHaveAttribute("aria-disabled", "true");
    await agree.click({ force: true });
    await expect(page.getByRole("heading", { name: "Welcome" })).toBeVisible();
    expect((await student.api("/api/v1/consent")).json).toMatchObject({ consented: false });

    await page.getByRole("checkbox").check();
    await agree.click();
    await expect(page.getByText("Pick what you study")).toBeVisible();
    expect((await student.api("/api/v1/consent")).json).toMatchObject({ consented: true });
  });

  test("subjects are picked, saved on the server, and can be changed later", async ({ page, student }) => {
    await student.signIn(page);
    await page.goto("/welcome");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "I agree" }).click();
    await expect(page.getByText("Pick what you study")).toBeVisible();

    const cont = page.getByRole("button", { name: "Continue" });
    await expect(cont).toHaveAttribute("aria-disabled", "true");
    await page.getByLabel("Maths").check();
    await page.getByLabel("Physics").check();
    await cont.click();
    await expect(page).toHaveURL(/\/$/);
    expect((await student.api<{ subjects: string[] }>("/api/v1/subjects")).json.subjects.sort()).toEqual(["Maths", "Physics"]);

    await page.goto("/settings");
    await page.getByLabel("Physics").uncheck();
    await expect(page.getByText("Saved.")).toBeVisible();
    expect((await student.api<{ subjects: string[] }>("/api/v1/subjects")).json.subjects).toEqual(["Maths"]);
  });

  test("consent screen: no sideways scroll, targets at least 44 px", async ({ page, student }) => {
    await student.signIn(page);
    await page.goto("/welcome");
    await expect(page.getByTestId("ai-notice")).toBeVisible();
    expect(await noSidewaysScroll(page)).toBe(true);
    expect(await smallTargets(page)).toEqual([]);
  });

  test("a signed-out visitor is sent to sign in, never to a blank page", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/signin$/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(page.getByLabel("Email")).toBeVisible();
  });

  test("seeded content is reachable once consent exists (sanity check of the real stack)", async ({ student }) => {
    await student.onboard();
    const ids = await seededIds(student);
    expect(ids.chainId).toBeTruthy();
  });
});
