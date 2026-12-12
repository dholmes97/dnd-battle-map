import { expect, test, type Page } from "@playwright/test";
import { selectTestIdentity } from "./local-session";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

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
