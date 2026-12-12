import { expect, test, type Page } from "@playwright/test";
import { selectTestIdentity } from "./local-session";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function enterMap(page: Page) {
  await page.goto("/");
  await selectTestIdentity(page, "Kevin");
  await page
    .locator(".campaign-card")
    .filter({ hasText: "Force of Nature" })
    .getByRole("button", { name: /Open campaign/ })
    .click();
  await button(page, "Battle map").first().click();
  await expect(page.getByRole("application")).toBeVisible();
}

test("tools and placement are mutually exclusive and Escape restores the launcher", async ({ page }) => {
  await enterMap(page);
  const tools = button(page, "Tactical tools");
  const place = button(page, "Place");
  await tools.click();
  await expect(button(page, "Neon arrow")).toBeVisible();
  await place.click();
  await expect(tools).toHaveAttribute("aria-expanded", "false");
  await button(page, "Spell effects").focus();
  await page.keyboard.press("Escape");
  await expect(place).toBeFocused();
  await expect(button(page, "Spell effects")).toBeHidden();
  await tools.click();
  await button(page, "Draw line").click();
  await expect(tools).toHaveAttribute("aria-expanded", "false");
  await tools.click();
  await expect(button(page, "Draw line")).toHaveAttribute("aria-pressed", "true");
});

test("the phone dock opens quick actions, the editor and the full-map view", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await enterMap(page);
  const hero = page.getByRole("button", { name: /^Actions for / });
  const actions = page.getByRole("group", { name: /^Quick actions for / });
  await hero.focus();
  await page.keyboard.press("Enter");
  await expect(actions).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(hero).toBeFocused();
  await hero.click();
  await actions.getByText("Effect", { exact: true }).click();
  await expect(page.getByLabel("Effect preset")).toBeFocused();
  await expect(actions).toBeHidden();
  await hero.click();
  await expect(button(page, "Close encounter panel")).toBeHidden();
  await actions.getByText("Details", { exact: true }).click();
  await button(page, "Close encounter panel").click();
  await button(page, "Table menu").click();
  const fit = button(page, "Fit whole map");
  await fit.click();
  await expect(fit).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(fit).toBeHidden();
  await expect(button(page, "Table menu")).toBeFocused();
});
