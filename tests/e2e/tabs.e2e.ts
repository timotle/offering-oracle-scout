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

test("on a phone the main screens are in a bottom bar and facts need no sideways scrolling", async ({ page }) => {
  await mockN8n(page);
  await openApp(page);
  await page.setViewportSize({ width: 390, height: 700 });
  await analyze(page, PDF.cedar);
  await openTab(page, "Financials");
  const table = page.locator(".facts-table");
  expect(await table.evaluate(t => t.parentElement!.scrollWidth - t.parentElement!.clientWidth)).toBeLessThanOrEqual(0);
  const bar = page.getByRole("navigation", { name: "Main navigation" });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(bar).toBeInViewport({ ratio: 1 });
  // The end of the page is not hidden behind the bar.
  const [end, top] = [await page.locator("footer").last().boundingBox(), await bar.boundingBox()];
  expect(end!.y + end!.height).toBeLessThanOrEqual(top!.y);
  await openTab(page, "Overview");
  await page.getByRole("button", { name: "View evidence on page 2" }).first().click();
  await expect(page.getByRole("tab", { name: /^Evidence/ })).toBeInViewport({ ratio: 1 });
});
