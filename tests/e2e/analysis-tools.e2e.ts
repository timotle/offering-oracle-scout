import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { PDF, analyze, mockN8n, openApp, openTab } from "./mock-n8n";

test.beforeEach(async ({ page }) => {
  await mockN8n(page);
  await openApp(page);
});

test("the sample report opens without the backend and shows the OM's contradictions", async ({ page }) => {
  let calls = 0;
  page.on("request", r => { if (r.url().includes("n8n.cloud")) calls++; });
  await page.getByRole("button", { name: "See a sample report" }).click();
  await expect(page.getByText("This is a fictional sample")).toBeVisible();
  const checks = page.getByRole("region", { name: "Cross-checks" });
  await expect(checks.getByText("The OM prints 95.5% on page 1 and 91% on page 3.")).toBeVisible();
  await expect(checks.getByText(/based on pro forma NOI/).first()).toBeVisible();
  await expect(page.locator("article.gallery-metric", { hasText: "Occupancy" }).getByText("Low confidence.")).toBeVisible();
  expect(calls).toBe(0);
});

test("a quote opens the real PDF page with the line highlighted", async ({ page }) => {
  await analyze(page, PDF.stonegate);
  await openTab(page, "Evidence");
  const row = page.locator('article[id="evidence-core-0"]');
  await row.getByRole("button", { name: "Show in PDF" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Page 2 of 3" })).toBeVisible();
  const marks = dialog.getByTestId("quote-highlight");
  await expect(marks).toHaveCount(3);
  // The highlight has to sit on the printed row: inside the page, and on one line.
  const canvas = (await dialog.locator("canvas").boundingBox())!;
  const boxes = await marks.evaluateAll(els => els.map(e => e.getBoundingClientRect().toJSON()));
  for (const b of boxes) {
    expect(b.left).toBeGreaterThanOrEqual(canvas.x - 1);
    expect(b.right).toBeLessThanOrEqual(canvas.x + canvas.width + 1);
    expect(Math.abs(b.top - boxes[0].top)).toBeLessThan(6);
  }
  await dialog.getByRole("button", { name: "Next" }).click();
  await expect(dialog.getByRole("heading", { name: "Page 3 of 3" })).toBeVisible();
  await expect(marks).toHaveCount(0);
  await dialog.getByRole("button", { name: "Back to page 2" }).click();
  await expect(marks).toHaveCount(3);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("underwriting starts from OM values, reacts to changes and keeps them", async ({ page }) => {
  await analyze(page, PDF.stonegate);
  await openTab(page, "Underwriting");
  await expect(page.getByLabel(/^Purchase price/)).toHaveValue("18,000,000");
  await expect(page.locator("#uw-price-note")).toHaveText("From the OM, page 1");
  const dscr = page.getByRole("row", { name: /^Year 1 DSCR/ }).getByRole("cell").nth(1);
  await expect(dscr).toHaveText("1.51x");
  await page.getByLabel(/^Loan to value/).fill("75");
  await expect(dscr).toHaveText("1.20x");
  await expect(page.locator("#uw-ltv-note")).toHaveText("Entered by you");
  await page.getByLabel(/^Loan to value/).fill("120");
  await expect(page.locator("#uw-ltv-note")).toHaveText("Use 0 to 90.");
  await expect(page.getByText("Fill in every assumption to see results.")).toBeVisible();
  await page.getByLabel(/^Loan to value/).fill("70");
  await openTab(page, "Overview");
  await openTab(page, "Underwriting");
  await expect(page.getByLabel(/^Loan to value/)).toHaveValue("70");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: /Download for Excel/ }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("stonegate-commons-underwriting.csv");
  expect(readFileSync((await file.path())!, "utf8")).toContain("Loan to value,70,%,Entered by you");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.getByLabel(/^Loan to value/)).toHaveValue("60");
});

test("an unpriced OM can be priced from a target return", async ({ page }) => {
  await analyze(page, PDF.cedar);
  await openTab(page, "Underwriting");
  await expect(page.getByText(/The OM does not give a price/)).toBeVisible();
  await expect(page.getByTestId("price-for-irr")).toContainText("$");
  await page.getByRole("button", { name: "Use this price" }).click();
  await expect(page.getByRole("row", { name: /^Levered IRR/ }).getByRole("cell").nth(1)).toHaveText("12.0%");
});

test("an offline backend is explained without blaming the file", async ({ page }) => {
  await page.unrouteAll();
  await page.route("https://timotle.app.n8n.cloud/**", route => route.fulfill({ status: 404, json: { code: 404, message: "The requested webhook is not registered." } }));
  await page.setInputFiles("input[type=file]", PDF.cedar);
  await page.getByRole("button", { name: /Analyze Deal/i }).click();
  await expect(page.getByRole("alert")).toContainText("offline right now");
});

test("the new screens fit a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "See a sample report" }).click();
  for (const tab of ["Overview", "Underwriting", "Evidence"]) {
    await openTab(page, tab);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  }
});
