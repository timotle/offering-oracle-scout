import { expect, test } from "@playwright/test";
import { PDF, analyze, mockN8n, openApp, openTab } from "./mock-n8n";

for (const width of [390, 1280]) test(`report tabs stay in view and a new tab opens at its top (${width}px)`, async ({ page }) => {
  await mockN8n(page);
  await openApp(page);
  await page.setViewportSize({ width, height: 700 });
  await analyze(page, PDF.cedar);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.getByRole("tab", { name: "Overview" })).toBeInViewport();
  await openTab(page, "Risks");
  await expect(page.getByRole("heading", { name: "Investment risks" })).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("pointing at or focusing a page button shows its quote, and a click still opens the evidence", async ({ page }) => {
  await mockN8n(page);
  await openApp(page);
  await analyze(page, PDF.cedar);
  const noi = page.locator("article.gallery-metric", { hasText: "NOI (trailing)" }).getByRole("button", { name: "View evidence on page 3" });
  const quote = page.locator("blockquote", { hasText: "Net Operating Income $2,500,000" });
  await expect(quote).toHaveCount(0);
  await noi.hover();
  await expect(quote).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(quote).toHaveCount(0);
  await noi.focus();
  await expect(quote).toBeVisible();
  await noi.click();
  await expect(page.getByRole("tab", { name: /^Evidence/ })).toHaveAttribute("aria-selected", "true");
});

test("the tab highlight ends up on the open tab", async ({ page }) => {
  await mockN8n(page);
  await openApp(page);
  await analyze(page, PDF.cedar);
  for (const name of ["Evidence", "Financials"]) {
    await openTab(page, name);
    await expect.poll(async () => {
      const [a, b] = await Promise.all([page.locator(".tab-pill").boundingBox(), page.getByRole("tab", { name: new RegExp("^" + name) }).boundingBox()]);
      return Math.abs(a!.x - b!.x) + Math.abs(a!.width - b!.width) + Math.abs(a!.y - b!.y);
    }).toBeLessThan(2);
  }
});
