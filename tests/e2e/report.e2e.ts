import { expect, test } from "@playwright/test";
import { PDF, analyze, mockN8n, openApp, openTab } from "./mock-n8n";

test.beforeEach(async ({ page }) => {
  await mockN8n(page);
  await openApp(page);
});

test("uploading an OM produces a report with the six core metrics", async ({ page }) => {
  await analyze(page, PDF.cedar);
  await expect(page.getByText("Cedar Junction").first()).toBeVisible();
  const metrics = page.locator("article.gallery-metric");
  await expect(metrics).toHaveCount(6);
  for (const label of ["NOI (trailing)", "Cap rate", "IRR", "DSCR", "Occupancy", "Price per unit"])
    await expect(metrics.getByRole("heading", { name: label, exact: true })).toBeVisible();
});

test("clicking a metric citation opens the matching evidence", async ({ page }) => {
  await analyze(page, PDF.cedar);
  await page.getByRole("button", { name: "View evidence on page 3" }).first().click();
  await expect(page.getByRole("tab", { name: /^Evidence/ })).toHaveAttribute("aria-selected", "true");
  // The cited evidence row is highlighted and focusable.
  const highlighted = page.locator('article[id^="evidence-"][tabindex="0"]');
  await expect(highlighted).toHaveCount(1);
  await expect(highlighted).toBeVisible();
});

test("Financials, Summary and Risks tabs render, and risks filter by severity", async ({ page }) => {
  await analyze(page, PDF.cedar);
  await openTab(page, "Financials");
  await expect(page.getByText("Financial metrics")).toBeVisible();
  await openTab(page, "Summary");
  await expect(page.getByText("Executive summary")).toBeVisible();
  await openTab(page, "Risks");
  await expect(page.getByText("Investment risks")).toBeVisible();
  await page.getByRole("button", { name: "High", exact: true }).click();
  await expect(page.getByText(/Diligence questions/)).toBeVisible();
});

test("evidence search and type filter narrow the list", async ({ page }) => {
  await analyze(page, PDF.cedar);
  await openTab(page, "Evidence");
  const rows = page.locator('article[id^="evidence-"]');
  const total = await rows.count();
  expect(total).toBeGreaterThan(0);
  const count = page.getByText(/\d+ of \d+ items/);
  await page.getByPlaceholder("Search keywords").fill("rent");
  await expect(count).toBeVisible();
  const shown = await rows.count();
  await expect(count).toHaveText(`${shown} of ${total} items`);
  expect(shown).toBeGreaterThan(0);
  expect(shown).toBeLessThanOrEqual(total);
  await page.getByPlaceholder("Search keywords").fill("zzqx-no-match");
  await expect(page.getByText("No evidence matches your search.")).toBeVisible();
  await page.getByPlaceholder("Search keywords").fill("");
  await page.locator("select").last().selectOption("Risk");
  await expect(rows.first()).toBeVisible();
  for (const label of await rows.getByTestId("evidence-type").allTextContents()) expect(label.toLowerCase()).toBe("risk");
});

test("Ask the OM gives a verified answer with citations, or says Not in OM", async ({ page }) => {
  await analyze(page, PDF.cedar);
  await openTab(page, "Ask the OM");
  const box = page.getByRole("textbox").last();
  await box.fill("Are there any rent concessions?");
  await box.press("Enter");
  await expect(page.getByText("Verified", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/9 months of base rent abatement/).first()).toBeVisible();
  await box.fill("What are the property taxes?");
  await box.press("Enter");
  await expect(page.getByText("Not in OM").first()).toBeVisible();
});

test("a failed analysis shows an error instead of a report", async ({ page }) => {
  await page.unrouteAll();
  await mockN8n(page, { analyzeStatus: 500 });
  await page.setInputFiles("input[type=file]", PDF.cedar);
  await page.getByRole("button", { name: /Analyze Deal/i }).click();
  await expect(page.getByRole("alert")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Screening complete")).toHaveCount(0);
});

test("while a memo is analyzed, its own pages are shown and ticked off, and the upload box is out of the way", async ({ page }) => {
  await mockN8n(page);
  let answer = () => {};
  const held = new Promise<void>(done => { answer = done; });
  await page.route("**/webhook/dealscreen-analyze", async route => { if (route.request().method() === "POST") await held; return route.fallback(); });
  await openApp(page);
  await page.setInputFiles("input[type=file]", PDF.cedar);
  await page.getByRole("button", { name: /Analyze Deal/ }).click();
  await expect(page.getByTestId("reading-pages").locator("li[data-read=true]")).toHaveCount(4);
  await expect(page.getByRole("button", { name: "Upload an Offering Memorandum PDF" })).toBeHidden();
  answer();
  await expect(page.getByText("Screening complete")).toBeVisible();
});
