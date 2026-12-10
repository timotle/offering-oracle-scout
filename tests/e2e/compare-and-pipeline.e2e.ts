import { expect, test, type Page } from "@playwright/test";
import { PDF, analyze, mockN8n, nav, openApp } from "./mock-n8n";

async function analyzeBothAndCompare(page: Page) {
  await analyze(page, PDF.cedar);
  await page.getByRole("button", { name: /Add to comparison/ }).click();
  await nav(page, "Analyze");
  await page.getByRole("button", { name: /Analyze another deal/ }).click();
  await analyze(page, PDF.stonegate);
  await page.getByRole("button", { name: /Add to comparison/ }).click();
}

async function openPipeline(page: Page, code: string) {
  await page.getByPlaceholder(/cbre-acq-team/).fill(code);
  await page.getByRole("button", { name: /Open pipeline/ }).click();
  await expect(page.getByText(new RegExp(`${code}.*is set up`)).first()).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await mockN8n(page);
  await openApp(page);
});

test("two analyzed deals appear side by side in Compare, without duplicates", async ({ page }) => {
  await analyzeBothAndCompare(page);
  await nav(page, "Compare deals");
  await expect(page.getByRole("button", { name: "Cedar Junction" }).first()).toBeVisible();
  const stonegate = page.getByRole("button", { name: "Stonegate Commons" });
  await expect(stonegate.first()).toBeVisible();
  const before = await stonegate.count();

  // Adding the same deal again must not create a second column.
  await page.getByRole("button", { name: "Stonegate Commons" }).first().click();
  await page.getByRole("button", { name: /Add to comparison/ }).click();
  await nav(page, "Compare deals");
  await expect(page.getByRole("button", { name: "Stonegate Commons" })).toHaveCount(before);
});

test("team pipeline: set up, save, block duplicates, move through stages with notes", async ({ page }) => {
  await nav(page, "Team pipeline");
  await expect(page.getByText(/No team pipeline is set up yet/)).toBeVisible();
  await openPipeline(page, "cbre-acq-team");
  await expect(page.getByText(/No deals yet/)).toBeVisible();

  await nav(page, "Analyze");
  await analyze(page, PDF.stonegate);
  await expect(page.getByText(/is set up\. Click Save to team pipeline/)).toBeVisible();
  await page.getByRole("button", { name: /Save to team pipeline/ }).click();
  await expect(page.getByText(/Saved to the/)).toBeVisible();
  await page.getByRole("button", { name: /Save to team pipeline/ }).click();
  await expect(page.getByText(/already in the/)).toBeVisible();

  await nav(page, "Team pipeline");
  const card = page.locator("article", { hasText: "Stonegate Commons" });
  await expect(card).toHaveCount(1);
  await expect(card.locator("select")).toHaveValue("New");

  for (const stage of ["Screening", "Diligence", "Offer"]) {
    await card.locator("select").selectOption(stage);
    await expect(card.locator("select")).toHaveValue(stage);
  }
  await card.getByPlaceholder("Add a note").fill("Rent roll matches. Sending LOI.");
  await card.getByPlaceholder("Add a note").press("Enter");
  await expect(card.getByText("Rent roll matches. Sending LOI.")).toBeVisible();
});

test("switching team codes shows each team's own pipeline", async ({ page }) => {
  await nav(page, "Team pipeline");
  await openPipeline(page, "cbre-acq-team");
  await nav(page, "Analyze");
  await analyze(page, PDF.cedar);
  await page.getByRole("button", { name: /Save to team pipeline/ }).click();
  await expect(page.getByText(/Saved to the/)).toBeVisible();

  await nav(page, "Team pipeline");
  await expect(page.locator("article", { hasText: "Cedar Junction" })).toHaveCount(1);
  await openPipeline(page, "west-coast-team");
  await expect(page.locator("article", { hasText: "Cedar Junction" })).toHaveCount(0);
  await openPipeline(page, "cbre-acq-team");
  await expect(page.locator("article", { hasText: "Cedar Junction" })).toHaveCount(1);
});
