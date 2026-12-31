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
