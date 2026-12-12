import { selectTestIdentity } from "./local-session";
import { test, expect, type Page } from "@playwright/test";

const click = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
async function login(page: Page, name: string) {
  await page.goto("/");
  await selectTestIdentity(page, name);
}
async function expectPartyPortraits(page: Page) {
  const paintings = page.locator(".campaign-member-portrait img[src^='/alder/']");
  await expect(paintings).toHaveCount(3);
  // The faces span most of these square paintings. Account for both clipping and CSS zoom.
  const visibleFractions = await paintings.evaluateAll((images) =>
    images.map((image) => {
      const frame = image.parentElement!.getBoundingClientRect();
      const art = image.getBoundingClientRect();
      return Math.min(frame.width, frame.height) / Math.max(art.width, art.height);
    }),
  );
  for (const fraction of visibleFractions) expect(fraction).toBeGreaterThanOrEqual(0.8);
}
test("a DM and two players can build, prepare, share a clue and resolve a check", async ({
  browser,
  page,
}, testInfo) => {
  test.setTimeout(100000);
  const name = "Crossing " + testInfo.project.name + " " + Date.now();
  const capture = async (p: Page, label: string) => {
    if (process.env.ALDER_CAPTURE) {
      await p.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((a) => a.effect?.getTiming().iterations === 1)
            .map((a) => a.finished.catch(() => null)),
        ),
      );
      await p.screenshot({ path: ".working/" + label + ".png" });
    }
  };
  const first = await browser.newPage({ viewport: { width: 390, height: 844 } }),
    other = await browser.newPage();
  for (const p of [page, first, other]) p.setDefaultTimeout(5000);
  try {
    await login(page, "Dan");
    await click(page, "Try a practice scene");
    await click(page, "I’ll use my shoulder to lift the lever");
    await click(page, "Roll d20");
    await click(page, "Look downstream");
    await click(page, "Leave bread and back away");
    await click(page, "Close guide");
    await click(page, "Start an adventure");
    await page.getByLabel("Campaign name").fill(name);
    await capture(page, "launch");
    await click(page, "Create starter campaign");
    await expect(page.getByRole("heading", { name })).toBeVisible();
    await expectPartyPortraits(page);
    await capture(page, "home");
    await click(page, "Nessa Goldwake · Lv 1 sheet");
    await expect(page.getByRole("button", { name: "Level down" })).toHaveCount(0);
    for (const level of [2, 3]) {
      await click(page, "Level up");
      await click(page, "Award level");
      await expect(page.getByText(`Nessa Goldwake is now level ${level}.`)).toBeVisible();
    }
    await expect(page.getByRole("button", { name: "Level up" })).toHaveCount(0);
    await click(page, "Level down");
    await expect(page.getByText("Level 2 slots 2 → 0")).toBeVisible();
    await click(page, "Lower level");
    await expect(page.getByText("Nessa Goldwake is now level 2.")).toBeVisible();
    await click(page, "Level down");
    await click(page, "Lower level");
    await expect(page.getByText("Nessa Goldwake is now level 1.")).toBeVisible();
    await click(page, "Close guide");
    await expect(page.getByRole("button", { name: "Nessa Goldwake · Lv 1 sheet" })).toBeVisible();
    for (const [p, who] of [
      [first, "Barry"],
      [other, "Kevin"],
    ] as const) {
      await login(p, who);
      await p
        .locator(".campaign-card")
        .filter({ hasText: name })
        .getByRole("button", { name: /Open campaign/ })
        .click();
    }
    await click(first, "Build a hero");
    await capture(first, "path");
    await first.getByRole("button", { name: /Wizard.*Change the odds/ }).click();
    await click(first, "Save & continue");
    await first.getByLabel("Hero name").fill("Fenn");
    await click(first, "Save & continue");
    await click(first, "Roll score 1");
    await expect(first.getByRole("button", { name: "Roll score 2" })).toBeVisible();
    await click(first, "Roll remaining scores");
    await expect(first.getByLabel("INT base score")).toBeVisible();
    await capture(first, "roll");
    await click(first, "Save & continue");
    await click(first, "Activate Fenn");
    await expect(first.getByRole("button", { name: /Fenn · Lv 1 sheet/ })).toBeVisible();
    await expectPartyPortraits(first);
    await click(first, "Fenn · Lv 1 sheet");
    await first.emulateMedia({ media: "print" });
    await expect(first.getByText(/Wizards of the Coast LLC/)).toBeVisible();
    await expect(first.getByRole("button", { name: "Print / Save PDF" })).toBeHidden();
    if (testInfo.project.name === "chromium") {
      const bytes = await first.pdf({
        format: "Letter",
        margin: { top: "10mm", left: "12mm", right: "12mm", bottom: "10mm" },
      });
      expect(bytes.length).toBeGreaterThan(10000);
      if (process.env.ALDER_CAPTURE)
        await first.pdf({
          path: ".working/print.pdf",
          format: "Letter",
          margin: { top: "10mm", left: "12mm", right: "12mm", bottom: "10mm" },
        });
    }
    await first.emulateMedia({ media: "screen" });
    await click(first, "Close guide");
    await click(page, "Set up");
    await click(page, "Session guide");
    await expect(page.getByText("The keeper", { exact: false }).first()).toBeVisible();
    await click(page, "Sheets");
    await click(page, "Import latest sheet");
    await click(page, "Confirm import");
    await expect(page.getByText(/Fenn · .* HP/)).toBeVisible();
    await capture(page, "setup");
    await click(page, "Close guide");
    await page
      .getByRole("button", { name: /Return to encounter|Return to campaign/ })
      .first()
      .click();
    for (const p of [page, first, other]) {
      await click(p, p === page ? "Battle map" : "Enter encounter");
      await expect(p.getByRole("application", { name: /battle grid/i })).toBeVisible();
    }
    await capture(page, "map");
    await click(page, "Table guide");
    await capture(page, "guide");
    await click(page, "Handouts");
    await page.getByLabel("Illustrated handout").selectOption("4");
    await page.getByRole("combobox", { name: "Send to" }).selectOption("Barry");
    await page.getByLabel("Show immediately to connected recipients").check();
    await click(page, "Send to Barry");
    await expect(page.getByText("Sent to Barry.")).toBeVisible({ timeout: 15000 });
    await expect(first.getByText("A quiet clue").first()).toBeVisible({ timeout: 15000 });
    await expect(first.locator(".handout-lightbox-image img")).toBeVisible();
    await expect(other.getByText("A quiet clue")).toHaveCount(0);
    await first.keyboard.press("Escape");
    await click(page, "Checks");
    await page.getByLabel("Who rolls?").selectOption({ label: "Fenn" });
    await page.getByRole("combobox", { name: "Test", exact: true }).selectOption("Investigation");
    await click(page, "Request roll");
    await first.getByRole("button", { name: /Roll Investigation/ }).click({ timeout: 15000 });
    await capture(first, "check");
    await click(first, "Roll d20");
    await expect(page.locator(".al-result")).toBeVisible({ timeout: 15000 });
    await click(other, "Table guide");
    await other.getByRole("button", { name: /Checks/ }).click();
    await expect(other.locator(".al-result")).toBeVisible({ timeout: 15000 });
    await click(first, "Sheets");
    await click(first, "Spend Level 1 slots");
    await expect(first.getByText("Level 1 slots · 1/2")).toBeVisible();
    await click(first, "Long rest");
    await click(first, "Confirm long rest");
    await expect(first.getByText("Level 1 slots · 2/2")).toBeVisible();
    await click(first, "Rules");
    await first.getByRole("searchbox").fill("Fire Bolt");
    await expect(first.getByRole("link", { name: /p. 132/ }).first()).toBeVisible();
  } finally {
    await first.close();
    await other.close();
  }
});
