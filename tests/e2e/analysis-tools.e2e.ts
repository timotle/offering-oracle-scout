import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import stonegate from "../data/stonegate-report.json" with { type: "json" };
import { PDF, analyze, mockN8n, nav, openApp, openTab } from "./mock-n8n";

test.beforeEach(async ({ page }) => {
  await mockN8n(page);
  await openApp(page);
});

test("the sample report opens without the backend and shows the OM's contradictions", async ({ page }) => {
  let calls = 0;
  page.on("request", r => { if (r.url().includes("dealscreenai-phi.vercel.app")) calls++; });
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
  await expect(row.getByRole("button", { name: "Show in PDF" })).toBeFocused();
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
  await page.route("https://dealscreenai-phi.vercel.app/**", route => route.fulfill({ status: 404, json: { code: 404, message: "The requested webhook is not registered." } }));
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

test("the sample stays labelled as fictional in the comparison", async ({ page }) => {
  await page.getByRole("button", { name: "See a sample report" }).click();
  await page.getByRole("button", { name: "Add to comparison" }).click();
  await expect(page.getByText("Fictional sample")).toBeVisible();
  await page.getByRole("button", { name: "Harbor Point Residences", exact: true }).click();
  await expect(page.getByText("This is a fictional sample")).toBeVisible();
  await expect(page.getByRole("button", { name: /pipeline/i }).filter({ hasNotText: "Team pipeline" })).toHaveCount(0);
});

test("a slow sample does not replace an analysis started after it", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/samples/harbor-point.pdf", async route => { await held; await route.continue(); });
  await page.getByRole("button", { name: "See a sample report" }).click();
  await analyze(page, PDF.stonegate);
  const loaded = page.waitForResponse("**/samples/harbor-point.pdf");
  release();
  await (await loaded).finished();
  await page.waitForTimeout(300);
  await expect(page.getByRole("heading", { name: "Stonegate Commons" })).toBeVisible();
});

test("a finished analysis waits while another report is open", async ({ page }) => {
  await analyze(page, PDF.cedar);
  await page.getByRole("button", { name: "Add to comparison" }).click();
  await nav(page, "Analyze");
  await page.getByRole("button", { name: "Analyze another deal" }).click();
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/webhook/dealscreen-analyze", async route => {
    if (route.request().method() === "POST") await held;
    await route.fulfill({ json: stonegate, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" } });
  });
  await page.setInputFiles("input[type=file]", PDF.stonegate);
  await page.getByRole("button", { name: /Analyze Deal/i }).click();
  await nav(page, "Compare deals");
  await page.getByRole("button", { name: "Cedar Junction", exact: true }).click();
  await openTab(page, "Risks");
  release();
  await expect(page.getByText("Stonegate Commons is ready.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cedar Junction" })).toBeVisible();
  await page.getByRole("button", { name: "Open report" }).click();
  await expect(page.getByRole("heading", { name: "Stonegate Commons" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Overview" })).toHaveAttribute("aria-selected", "true");
});

test("assumptions survive blocked storage, and odd inputs never show NaN", async ({ page }) => {
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new Error("blocked"); }; });
  await analyze(page, PDF.stonegate);
  await openTab(page, "Underwriting");
  await page.getByLabel(/^Loan to value/).fill("75");
  await page.getByLabel(/^Highest price for a levered IRR/).fill("abc");
  await expect(page.getByText("Enter a target return above to shade")).toBeVisible();
  await expect(page.getByText(/NaN/)).toHaveCount(0);
  await openTab(page, "Overview");
  await openTab(page, "Underwriting");
  await expect(page.getByLabel(/^Loan to value/)).toHaveValue("75");
  await expect(page.getByLabel(/^Highest price for a levered IRR/)).toHaveValue("abc");
  await page.getByLabel(/^Interest rate/).fill("0");
  await page.getByLabel(/^Amortization/).fill("0");
  await expect(page.getByRole("row", { name: /^Year 1 DSCR/ }).getByRole("cell").nth(1)).toHaveText("No payments");
  await page.getByRole("button", { name: /Use the OM’s pro forma/ }).click();
  await expect(page.locator("#uw-noi-note")).toHaveText("From the OM’s pro forma, page 2");
});
