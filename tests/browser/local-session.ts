import { expect, test, type Page } from "@playwright/test";

// Both browser projects share a disposable Worker. Respect its real sign-in
// limit when a fast run fits more than 30 independent sessions in a minute.
export async function selectTestIdentity(page: Page, person: string, keyboard = false) {
  const button = page.getByRole("button", { name: new RegExp(`${person}.*Test as this person`) });
  for (let attempt = 0; attempt < 2; attempt++) {
    const [response] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith("/api/auth/dev-login") && r.request().method() === "POST"),
      keyboard ? page.keyboard.press("Enter") : button.click(),
    ]);
    if (response.status() !== 429 || attempt === 1) {
      expect(response.status()).toBe(200);
      await expect(page.getByRole("heading", { name: "Campaigns" })).toBeVisible();
      return;
    }
    const seconds = Number(response.headers()["retry-after"]);
    expect(seconds).toBeGreaterThan(0);
    expect(seconds).toBeLessThanOrEqual(60);
    const wait = seconds * 1000 + 250;
    test.setTimeout(test.info().timeout + wait);
    await new Promise((resolve) => setTimeout(resolve, wait));
    if (keyboard) await button.focus();
  }
}
