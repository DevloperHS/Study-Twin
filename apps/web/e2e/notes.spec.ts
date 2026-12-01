import { expect, test } from "@playwright/test";

/* The rebuilt notes books (notes-src/build.mjs), each at 390 x 780. */
const BOOKS = [
  { file: "electrostatics", pages: 6, title: "Electrostatics" },
  { file: "magnetism", pages: 15, title: "Magnetism and Matter" },
  { file: "newton-laws", pages: 4, title: "Resultant of Two Forces" },
  { file: "three-d-geometry", pages: 22, title: "Three Dimensional Geometry" },
];
const THREE_CDN = "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js";

test.use({ viewport: { width: 390, height: 780 } });
test.beforeEach(async ({ page }) => {
  await page.route(THREE_CDN, (r) => r.fulfill({ path: "e2e/fixtures/three.min.js", contentType: "text/javascript" }));
});

for (const b of BOOKS) {
  test(`${b.file}: every page fits 390 px, figures not cropped, views and page turns work`, async ({ page }) => {
    test.setTimeout(90_000); // every page × every figure × four views
    const errors: string[] = [];
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(`/notes/${b.file}.html`);
    await expect(page.locator(".page.show h1")).toHaveText(b.title);
    await expect(page.locator("#bt")).toHaveText(`1 / ${b.pages}`);

    for (let i = 1; i <= b.pages; i++) {
      await page.goto(`/notes/${b.file}.html#page${i}`);
      const pg = page.locator(".page.show");
      await expect(page.locator("#bt")).toHaveText(`${i} / ${b.pages}`);
      // No horizontal scroll on the page.
      const [sw, cw] = await pg.evaluate((el) => [el.scrollWidth, el.clientWidth]);
      expect(sw, `page ${i} scrolls sideways`).toBeLessThanOrEqual(cw);
      // Each figure lies inside the page width and has a drawn canvas.
      const figs = pg.locator(".fig");
      // The ⋮ menu switches every figure on the page (flat views are labelled; 3D shows the rotate hint).
      if (await figs.count()) {
        for (const [name, hint] of [["Front", /^Front view/], ["Top", /^Top view/], ["Side", /^Side view/], ["3D", /drag to rotate/]] as const) {
          await page.getByRole("button", { name: "Menu" }).click();
          await page.getByRole("group", { name: "Figure view" }).getByRole("button", { name, exact: true }).click();
          await expect(page.getByRole("group", { name: "Figure view" }).getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "true");
          for (let k = 0; k < (await figs.count()); k++) await expect(figs.nth(k).locator(".vb")).toHaveText(hint);
          await page.keyboard.press("Escape");
        }
      }
      for (let k = 0; k < (await figs.count()); k++) {
        const fig = figs.nth(k);
        await fig.scrollIntoViewIfNeeded();
        const box = (await fig.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(390);
        await expect(fig.locator(".cv canvas")).toBeVisible();
        // Double-tap switches 3D -> last flat view (Side) -> 3D.
        await fig.locator(".cv").dblclick({ position: { x: 60, y: 120 } });
        await expect(fig.locator(".vb")).toHaveText(/^Side view/);
        await fig.locator(".cv").dblclick({ position: { x: 60, y: 120 } });
        await expect(fig.locator(".vb")).toHaveText(/drag to rotate/);
      }
    }

    // No bottom bar: the book fills the screen; the ⋮ menu holds page turning, contents and sound (off at first).
    await page.goto(`/notes/${b.file}.html#page1`);
    expect(await page.locator(".page.show").evaluate((el) => Math.round(el.getBoundingClientRect().bottom))).toBe(page.viewportSize()!.height);
    await page.getByRole("button", { name: "Menu" }).click();
    await expect(page.getByRole("button", { name: "Sound off" })).toBeVisible();

    // Page turns: next button, slider, drag (page curl follows the finger), tap on the page edge.
    await page.getByRole("button", { name: "Next page" }).click();
    await expect(page.locator("#bt")).toHaveText(`2 / ${b.pages}`);
    await page.locator("#bg").fill(String(b.pages));
    await page.locator("#bg").dispatchEvent("change");
    await expect(page.locator("#bt")).toHaveText(`${b.pages} / ${b.pages}`);
    await page.keyboard.press("Escape");
    await page.goto(`/notes/${b.file}.html#page1`);
    await expect(page.locator("#bt")).toHaveText(`1 / ${b.pages}`);
    await page.mouse.move(360, 200); await page.mouse.down();
    await page.mouse.move(40, 200, { steps: 12 }); await page.mouse.up();
    await expect(page.locator("#bt")).toHaveText(`2 / ${b.pages}`);
    await page.waitForTimeout(700); // let the curl finish before the next gesture
    await page.mouse.click(382, 150); // tap on the right page edge, beside the title (the ⋮ button is above, figures are lower)
    await expect(page.locator("#bt")).toHaveText(`3 / ${b.pages}`);

    expect(errors, errors.join("\n")).toEqual([]);
  });
}

test("Lens: hold a word and slide; the shutter explains it from this chapter only, and a tap outside closes it", async ({ page }) => {
  await page.route("https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js", (r) => r.fulfill({ path: "e2e/fixtures/three.min.js", contentType: "text/javascript" }));
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto("/notes/electrostatics.html#page3");
  const p = page.locator(".page.show p.sub");
  await expect(p).toBeVisible();
  // "Its dipole": hold on "Its", slide to "dipole".
  const words = await p.evaluate((el) => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n: Node | null;
    while ((n = w.nextNode())) {
      const i = (n as Text).data.indexOf("Its dipole");
      if (i >= 0) {
        const r = document.createRange();
        r.setStart(n, i); r.setEnd(n, i + 3); const a = r.getBoundingClientRect();
        r.setStart(n, i + 4); r.setEnd(n, i + 10); const b = r.getBoundingClientRect();
        return [a.left + 3, (a.top + a.bottom) / 2, b.right - 3];
      }
    }
    return null;
  });
  expect(words).not.toBeNull();
  const [x, y, x2] = words!;
  // A real finger: touch, hold, slide (sent as touch events, as a phone does).
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", px = 0, py = 0) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: px, y: py }] });
  await touch("touchStart", x, y);
  await page.waitForTimeout(550);
  for (let k = 1; k <= 4; k++) { await touch("touchMove", x + ((x2 - x) * k) / 4, y); await page.waitForTimeout(30); }
  await touch("touchEnd");
  const lens = page.getByRole("dialog", { name: "Explain" });
  await expect(lens).toBeVisible();
  await expect(lens).toContainText("Its dipole");
  await expect(lens).toContainText("not set up"); // no Gemini key on the test server: the reason, nothing else
  await expect(lens.getByText(/meanwhile/i)).toHaveCount(0);
  await expect(page.locator("#bt")).toHaveText("3 / 6"); // selecting did not turn the page
  await page.mouse.click(195, 120);
  await expect(lens).toBeHidden();

  // A formula: its number and the sentence that introduces it.
  await page.locator(".page.show .eq[data-r]").first().scrollIntoViewIfNeeded();
  const eq = (await page.locator(".page.show .eq[data-r]").first().boundingBox())!;
  await page.mouse.move(eq.x + 30, eq.y + 14);
  await page.mouse.down();
  await page.waitForTimeout(550);
  await page.mouse.up();
  await expect(lens).toContainText("“this formula”"); // a held formula opens the Lens for that formula
  await page.mouse.click(195, 120);
  await expect(lens).toBeHidden();

  // Mouse: a right-click on a word opens the Lens for that word.
  await page.locator(".page.show p.sub").scrollIntoViewIfNeeded();
  await page.mouse.click(x + 40, y, { button: "right" });
  await expect(lens).toBeVisible();
  await expect(lens).toContainText("not set up");
  expect(errors).toEqual([]);
});

test("Lens Ask: a doubt goes to the app's own AI route with the chapter, selection and sign-in; the answer streams in, labelled", async ({ page }) => {
  await page.route("https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js", (r) => r.fulfill({ path: "e2e/fixtures/three.min.js", contentType: "text/javascript" }));
  await page.addInitScript(() => localStorage.setItem("studytwin.auth", JSON.stringify({ access_token: "tok-123" })));
  let sent: { body: Record<string, unknown>; auth: string | null } | undefined;
  await page.route("**/api/lens", async (r) => {
    sent = { body: r.request().postDataJSON(), auth: r.request().headers()["authorization"] };
    await r.fulfill({ status: 200, headers: { "Content-Type": "text/plain", "X-Lens-Pages": "1" }, body: "The resultant $\\vec R$ is the diagonal of the parallelogram." });
  });
  await page.setViewportSize({ width: 390, height: 780 });
  await page.goto("/notes/newton-laws.html#page1");
  const word = page.locator(".page.show p[data-r]").filter({ hasText: "resultant" }).first();
  await word.scrollIntoViewIfNeeded();
  const b = (await word.boundingBox())!;
  await page.mouse.click(b.x + 30, b.y + 10, { button: "right" });
  const lens = page.getByRole("dialog", { name: "Explain" });
  await expect(lens).toBeVisible();
  // It explains the selection by itself first, from Gemini; no rule cards on open.
  await expect(lens.locator(".lai")).toHaveCount(1);
  await expect(lens.locator(".lai")).toContainText("is the diagonal of the parallelogram.");
  await expect(lens.locator(".lc")).toHaveCount(0);
  expect(sent!.body.question).toMatch(/Explain the selected text/);
  await lens.getByRole("textbox", { name: "Ask a doubt about this" }).fill("why is it the diagonal?");
  await lens.getByRole("button", { name: "Ask" }).click();
  await expect(lens.locator(".lai")).toHaveCount(2);
  await expect(lens.locator(".lai").last()).toContainText("AI explanation");
  await expect(lens.locator(".lai").last()).toContainText("is the diagonal of the parallelogram.");
  await expect(lens.locator(".lai").last()).toContainText("From this chapter · page 1");
  expect(sent!.auth).toBe("Bearer tok-123");
  expect(sent!.body).toMatchObject({ book: "newton-laws", question: "why is it the diagonal?" });
  expect(String(sent!.body.selection).length).toBeGreaterThan(0);
  await expect(page.locator("#bt")).toHaveText("1 / 4"); // typing did not turn the page

  // Edit a sent question: it and its answer go away, and the question is back in the box to change and resend.
  await lens.getByRole("button", { name: "Edit this question" }).click();
  await expect(lens.locator(".lme")).toHaveCount(0);
  await expect(lens.getByRole("textbox", { name: "Ask a doubt about this" })).toHaveValue("why is it the diagonal?");
});

test("the AI route says it is not set up when the server has no Gemini key", async ({ request }) => {
  const r = await request.post("/api/lens", { data: { book: "newton-laws", question: "what is a force?" } });
  expect([401, 503]).toContain(r.status());
  expect((await r.json()).error.code).toMatch(/ai_not_configured|not_signed_in/);
});
