import { expect, test } from "@playwright/test";
import { selectTestIdentity } from "./local-session";

test("DM deletion ends a live player's session and the DM can restore the same adventure", async ({ browser, page }) => {
  const player = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const name = "Rainwood " + Date.now();
  const button = (label: string) => page.getByRole("button", { name: label, exact: true });
  try {
    await page.goto("/");
    await selectTestIdentity(page, "Dan");
    await button("Start an adventure").click();
    await page.getByLabel("Campaign name").fill(name);
    await button("Create starter campaign").click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
    await player.goto("/");
    await selectTestIdentity(player, "Barry");
    const card = player.locator(".campaign-card").filter({ hasText: name });
    await card.getByRole("button", { name: /Open campaign/ }).click();
    await expect(player.getByRole("button", { name: "Manage campaign" })).toHaveCount(0);
    await player.getByRole("button", { name: "Enter encounter" }).click();
    await expect(player.getByRole("application", { name: /battle grid/i })).toBeVisible();
    await button("Manage campaign").click();
    await button("Delete campaign").click();
    const dialog = page.getByRole("dialog", { name: "Delete " + name + "?" });
    await expect(dialog.getByRole("button", { name: "Keep campaign" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(button("Delete campaign")).toBeFocused();
    await button("Delete campaign").click();
    await dialog.getByRole("button", { name: "Move to Trash" }).click();
    await expect(page.getByText(name + " moved to Trash.")).toBeVisible();
    await expect(player.getByText(/encounter is no longer available/i)).toBeVisible({ timeout: 15000 });
    await expect(card).toHaveCount(0);
    await expect(player.locator(".campaign-trash")).toHaveCount(0);
    await page.reload();
    await page.locator(".campaign-trash summary").click();
    await page.locator(".campaign-trash article").filter({ hasText: name }).getByRole("button").click();
    await expect(page.getByText(name + " restored.")).toBeVisible();
    await player.reload();
    await card.getByRole("button", { name: /Open campaign/ }).click();
    await player.getByRole("button", { name: "Enter encounter" }).click();
    await expect(player.getByRole("application", { name: /battle grid/i })).toBeVisible();
  } finally {
    await player.close();
  }
});
