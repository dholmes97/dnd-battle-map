import { expect, test, type Page } from "@playwright/test";
import { selectTestIdentity } from "./local-session";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("a pending DM roll leaves the next attack chooser clickable", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.goto("/");
  await selectTestIdentity(page, "Kevin");
  await page.getByText("Production QA", { exact: true }).click();
  await button(page, "Reset QA fixture").click();
  await expect(page.getByText("Interaction QA fixture reset.")).toBeVisible();
  await button(page, "Open QA DM").click();
  await button(page, "Fit whole map").click();
  await page.locator(".roster-row").filter({ hasText: "QA Champion" }).click();
  const canvas = page.locator("canvas.map-canvas");
  const bounds = (await canvas.boundingBox())!;
  const cell = Math.min(bounds.width / 16, bounds.height / 12);
  // The Scout starts at (5.5, 7.5) on the centered 16 × 12 QA map.
  const position = { x: bounds.width / 2 - 2.5 * cell, y: bounds.height / 2 + 1.5 * cell };
  const attackScout = async () => {
    await button(page, "Attack…").click();
    await canvas.click({ position });
  };
  await attackScout();
  await button(page, "Roll attack").click();
  const review = page.getByRole("group", { name: "Release attack result for QA Scout" });
  await expect(review).toBeVisible();
  await attackScout();
  await page.getByRole("radio", { name: "advantage", exact: true }).check();
  await button(page, "Roll attack").click();
  await expect(review).toHaveCount(2);
});

test("a player changes HP, undoes and redoes it while the DM watches and replies in chat", async ({ page: dm, browser }) => {
  test.setTimeout(60_000);
  const scout = await browser.newPage();
  try {
    for (const [page, name] of [[dm, "Kevin"], [scout, "Dan"]] as const) {
      await page.goto("/");
      await selectTestIdentity(page, name);
      await page.getByText("Production QA", { exact: true }).click();
    }
    await button(dm, "Reset QA fixture").click();
    await expect(dm.getByText("Interaction QA fixture reset.")).toBeVisible();
    await button(dm, "Open QA DM").click();
    await button(scout, "Open QA Player 2").click();
    await dm.locator(".roster-row").filter({ hasText: "QA Scout" }).click();
    const dmHp = dm.locator(".hp-readout strong");
    await expect(dmHp).toHaveText("HP 24/24");
    await scout.getByLabel("HP change amount").fill("3");
    await button(scout, "Apply 3 damage to QA Scout").click();
    await expect(dmHp).toHaveText("HP 21/24");
    await expect(button(dm, "Undo last action")).toBeDisabled();
    await button(scout, "Undo last action").click();
    await expect(dmHp).toHaveText("HP 24/24");
    await button(scout, "Redo last action").click();
    await expect(dmHp).toHaveText("HP 21/24");
    const message = `Take cover by the oak ${Date.now()}`;
    await dm.getByRole("button", { name: /^Chat\b/ }).click();
    await dm.getByPlaceholder("Write a message…").fill(message);
    await button(dm, "Send").click();
    await scout.getByRole("button", { name: /^Chat\b/ }).click();
    await expect(scout.getByText(message)).toBeVisible();
  } finally {
    await scout.close();
  }
});

test("other participants see live intermediate drag states before the player completes the move", async ({ page: dm, browser }) => {
  test.setTimeout(60_000);
  const scout = await browser.newPage();
  try {
    for (const [page, name] of [[dm, "Kevin"], [scout, "Dan"]] as const) {
      await page.goto("/");
      await selectTestIdentity(page, name);
      await page.getByText("Production QA", { exact: true }).click();
    }
    await button(dm, "Reset QA fixture").click();
    await expect(dm.getByText("Interaction QA fixture reset.")).toBeVisible();
    await button(dm, "Open QA DM").click();
    await button(scout, "Open QA Player 2").click();

    await expect(dm.locator("canvas.map-canvas")).toBeVisible();
    await expect(scout.locator("canvas.map-canvas")).toBeVisible();
    await scout.getByLabel("Fit whole map").click();
    await dm.getByLabel("Fit whole map").click();

    // Watch for a live preview event arriving at the DM while the player is still dragging.
    const dmPreviewReceived = dm.waitForResponse(async (response) => {
      if (!response.url().includes("/events") || response.status() !== 200) return false;
      const body = await response.json().catch(() => null) as { kind?: string; previews?: unknown[] } | null;
      return body?.kind === "previews" && Array.isArray(body.previews) && body.previews.length > 0;
    }, { timeout: 10_000 });

    // Grab the QA Scout token on the scout's canvas via keyboard grab + arrow keys (deterministic in headless browsers)
    // so intermediate drag previews stream before pressing Enter to commit.
    await scout.locator(".roster-row").filter({ hasText: "QA Scout" }).click();
    const scoutCanvas = scout.locator("canvas.map-canvas");
    await scoutCanvas.focus();
    await scout.keyboard.press("Space");
    await scout.keyboard.press("ArrowRight");
    await scout.keyboard.press("ArrowRight");

    const previewResponse = await dmPreviewReceived;
    const previewBody = await previewResponse.json() as { kind: string; previews: Array<{ participantName: string; x: number; y: number }> };
    expect(previewBody.kind).toBe("previews");
    expect(previewBody.previews.length).toBeGreaterThan(0);

    // Now commit the move and confirm DM receives a compact delta update.
    const dmDeltaReceived = dm.waitForResponse(async (response) => {
      if (!response.url().includes("/events") || response.status() !== 200) return false;
      const body = await response.json().catch(() => null) as { kind?: string } | null;
      return body?.kind === "delta";
    }, { timeout: 10_000 });
    await scout.keyboard.press("Enter");
    const deltaResponse = await dmDeltaReceived;
    const deltaBody = await deltaResponse.json() as { kind: string; encounter: { mapPackage?: unknown }; mapImages?: unknown };
    expect(deltaBody.kind).toBe("delta");
    expect(deltaBody.encounter.mapPackage).toBeUndefined();
    expect(deltaBody.mapImages).toBeUndefined();
  } finally {
    await scout.close();
  }
});
