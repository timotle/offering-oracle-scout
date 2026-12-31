// An impatient person at the keyboard: double clicks, wrong order, refresh, back button, bad files, two windows.
import { expect, test, type Page, type Route } from "@playwright/test";
import cedar from "../data/cedar-report.json" with { type: "json" };
import stonegate from "../data/stonegate-report.json" with { type: "json" };
import { PDF, analyze, mockN8n, nav, openApp, openTab } from "./mock-n8n";

const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
/** Holds every POST to one webhook until release() is called, and counts them. */
async function hold(page: Page, name: string, reply: (route: Route, n: number) => Promise<void> | void) {
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  const state = { count: 0, release: () => release() };
  await page.route(`**/webhook/${name}`, async route => {
    if (route.request().method() !== "POST") return route.fulfill({ status: 204, headers: CORS });
    const n = ++state.count;
    await held;
    await Promise.resolve(reply(route, n)).catch(() => {});
  });
  return state;
}
const heading = (page: Page, name: string) => page.getByRole("heading", { name, exact: true, level: 1 });
const analyzeButton = (page: Page) => page.getByRole("button", { name: "Analyze Deal" });
async function openTeam(page: Page, code: string) {
  await page.getByPlaceholder(/cbre-acq-team/).fill(code);
  await page.getByRole("button", { name: /Open pipeline/ }).click();
}
async function savedDeal(page: Page, code = "chaos-team") {
  await nav(page, "Team pipeline");
  await openTeam(page, code);
  await expect(page.getByText(/is set up/).first()).toBeVisible();
  await nav(page, "Analyze");
  await analyze(page, PDF.stonegate);
  await page.getByRole("button", { name: /Save to team pipeline/ }).click();
  await expect(page.getByText(/Saved to the/)).toBeVisible();
  await nav(page, "Team pipeline");
  return page.locator("article", { hasText: "Stonegate Commons" });
}

test.beforeEach(async ({ page }) => { await mockN8n(page); await openApp(page); });

// ---------- Saving ----------
test("a refresh keeps the open report, its chat, its checked questions and its PDF", async ({ page }) => {
  await analyze(page, PDF.stonegate);
  await openTab(page, "Ask the OM");
  await page.getByRole("button", { name: "Are there any rent concessions or abatements?" }).click();
  await expect(page.getByText(/9 months of base rent abatement/).first()).toBeVisible();
  await openTab(page, "Risks");
  await page.getByRole("checkbox").first().check();
  await page.waitForTimeout(300);
  await page.reload();
  await expect(heading(page, "Stonegate Commons")).toBeVisible();
  await openTab(page, "Ask the OM");
  await expect(page.getByText(/9 months of base rent abatement/).first()).toBeVisible();
  await openTab(page, "Risks");
  await expect(page.getByRole("checkbox").first()).toBeChecked();
  await openTab(page, "Evidence");
  await page.getByRole("button", { name: "Show in PDF" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("old reports are listed on the first screen and can be opened and deleted", async ({ page }) => {
  await analyze(page, PDF.cedar);
  await page.getByRole("button", { name: "Analyze another deal" }).click();
  await analyze(page, PDF.stonegate);
  await page.goto("/");
  const saved = page.getByRole("region", { name: "Saved reports" });
  await expect(saved.getByRole("listitem")).toHaveCount(2);
  await saved.getByRole("button", { name: "Delete Cedar Junction" }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(saved.getByRole("listitem")).toHaveCount(2);
  await saved.getByRole("button", { name: "Delete Cedar Junction" }).click();
  await page.getByRole("button", { name: "Delete report" }).click();
  await expect(saved.getByRole("listitem")).toHaveCount(1);
  await page.reload();
  await expect(saved.getByRole("listitem")).toHaveCount(1);
  await saved.getByRole("button", { name: "Stonegate Commons", exact: true }).click();
  await expect(heading(page, "Stonegate Commons")).toBeVisible();
});

test("choosing a file that was already analyzed offers the saved report", async ({ page }) => {
  await analyze(page, PDF.stonegate);
  await page.getByRole("button", { name: "Analyze another deal" }).click();
  await page.setInputFiles("input[type=file]", PDF.stonegate);
  await page.getByRole("button", { name: "Open saved report" }).click();
  await expect(heading(page, "Stonegate Commons")).toBeVisible();
});

test("a report opened from Compare still has its chat and pages", async ({ page }) => {
  await analyze(page, PDF.stonegate);
  await page.getByRole("button", { name: "Add to comparison" }).click();
  await page.goto("/");
  await nav(page, "Compare deals");
  await page.getByRole("button", { name: "Stonegate Commons", exact: true }).click();
  await openTab(page, "Ask the OM");
  await expect(page.getByLabel("Question about the OM")).toBeVisible();
});

test("the app still works when the browser refuses to save anything", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "indexedDB", { get() { throw new Error("blocked"); } });
    Storage.prototype.setItem = () => { throw new Error("blocked"); };
  });
  await page.goto("/"); await page.waitForTimeout(800);
  await analyze(page, PDF.stonegate);
  await expect(page.getByText(/couldn’t save this report/)).toBeVisible();
  await nav(page, "Team pipeline");
  await openTeam(page, "blocked-team");
  await expect(page.getByText(/blocked-team.*is set up/)).toBeVisible();
  await nav(page, "Analyze");
  await expect(heading(page, "Stonegate Commons")).toBeVisible();
});

test("damaged saved data does not break the app", async ({ page }) => {
  await page.evaluate(() => {
    localStorage.setItem("dealscreen.compare.v1", '[{"ok":true},null,7]');
    localStorage.setItem("dealscreen.team.v1", '{"code":123456789,"name":{"a":1}}');
  });
  await page.goto("/?view=nonsense&report=gone"); await page.waitForTimeout(800);
  await expect(page.getByText(/isn’t saved in this browser/)).toBeVisible();
  await expect(analyzeButton(page)).toBeVisible();
  await nav(page, "Compare deals");
  await expect(page.getByText("No deals yet.")).toBeVisible();
  await nav(page, "Team pipeline");
  await openTeam(page, "chaos-team");
  await expect(page.getByText(/chaos-team.*is set up/)).toBeVisible();
});

// ---------- Moving around ----------
test("the browser's back and forward buttons move between screens", async ({ page }) => {
  await analyze(page, PDF.stonegate);
  await nav(page, "Compare deals");
  await expect(heading(page, "Compare deals")).toBeVisible();
  await page.goBack();
  await expect(heading(page, "Stonegate Commons")).toBeVisible();
  await page.goBack();
  await expect(analyzeButton(page)).toBeVisible();
  await page.goForward();
  await expect(heading(page, "Stonegate Commons")).toBeVisible();
});

test("a refresh stays on the same screen", async ({ page }) => {
  await nav(page, "Team pipeline");
  await page.reload();
  await expect(heading(page, "Team pipeline")).toBeVisible();
});

// ---------- Analyzing ----------
test("spam-clicking Analyze starts one analysis", async ({ page }) => {
  const calls = await hold(page, "dealscreen-analyze", r => r.fulfill({ json: stonegate, headers: CORS }));
  await page.setInputFiles("input[type=file]", PDF.stonegate);
  await analyzeButton(page).evaluate((b: HTMLButtonElement) => { for (let i = 0; i < 15; i++) b.click(); });
  await expect.poll(() => calls.count).toBe(1);
  await page.waitForTimeout(400);
  calls.release();
  await expect(heading(page, "Stonegate Commons")).toBeVisible();
  expect(calls.count).toBe(1);
});

test("an analysis can be cancelled, and a late answer is ignored", async ({ page }) => {
  const calls = await hold(page, "dealscreen-analyze", (r, n) => r.fulfill({ json: n === 1 ? cedar : stonegate, headers: CORS }));
  await page.setInputFiles("input[type=file]", PDF.cedar);
  await analyzeButton(page).click();
  await expect.poll(() => calls.count).toBe(1);
  await page.getByRole("button", { name: "Cancel analysis" }).click();
  await expect(page.getByRole("region", { name: "Analysis progress" })).toHaveCount(0);
  await expect(page.getByRole("alert")).toHaveCount(0);
  await page.setInputFiles("input[type=file]", PDF.stonegate);
  await analyzeButton(page).click();
  await expect.poll(() => calls.count).toBe(2);
  calls.release();
  await expect(heading(page, "Stonegate Commons")).toBeVisible();
});

test("leaving the page during an analysis asks first", async ({ page }) => {
  const calls = await hold(page, "dealscreen-analyze", r => r.fulfill({ json: stonegate, headers: CORS }));
  const kinds: string[] = [];
  page.on("dialog", d => { kinds.push(d.type()); void d.accept(); });
  await page.setInputFiles("input[type=file]", PDF.stonegate);
  await analyzeButton(page).click();
  await expect.poll(() => calls.count).toBe(1);
  await page.reload();
  expect(kinds).toEqual(["beforeunload"]);
});

test("a result or an error is announced on another screen", async ({ page }) => {
  const calls = await hold(page, "dealscreen-analyze", (r, n) => n === 1 ? r.fulfill({ status: 500, json: { ok: false, error: "It broke." }, headers: CORS }) : r.fulfill({ json: stonegate, headers: CORS }));
  await page.setInputFiles("input[type=file]", PDF.stonegate);
  await analyzeButton(page).click();
  await nav(page, "Team pipeline");
  calls.release();
  await expect(page.getByText("It broke.")).toBeVisible();
  await nav(page, "Analyze");
  await analyzeButton(page).click();
  await nav(page, "Compare deals");
  await expect(page.getByText("Stonegate Commons is ready.")).toBeVisible();
  await page.getByRole("button", { name: "Open report" }).click();
  await expect(heading(page, "Stonegate Commons")).toBeVisible();
});

// ---------- Bad files ----------
const bad = (name: string, body: string, mimeType = "application/pdf") => ({ name, mimeType, buffer: Buffer.from(body) });
test("bad files are explained in plain words and never sent to the server", async ({ page }) => {
  const calls = await hold(page, "dealscreen-analyze", r => r.fulfill({ status: 415, json: { ok: false, error: "Send the page text as JSON" }, headers: CORS }));
  calls.release();
  const input = page.locator("input[type=file]");
  await input.setInputFiles(bad("empty.pdf", ""));
  await expect(page.getByText("This file is empty.")).toBeVisible();
  await input.setInputFiles(bad("photo.png", "x", "image/png"));
  await expect(page.getByText("Please select a PDF file (.pdf).")).toBeVisible();
  await input.setInputFiles(bad("broken.pdf", "this is not a pdf at all"));
  await expect(page.getByText("Please select a PDF file (.pdf).")).toHaveCount(0);
  await analyzeButton(page).click();
  await expect(page.getByText(/damaged or isn’t really a PDF/)).toBeVisible();
  await input.setInputFiles("tests/e2e/fixtures/locked.pdf");
  await expect(page.getByText(/damaged or isn’t really a PDF/)).toHaveCount(0);
  await analyzeButton(page).click();
  await expect(page.getByText(/password/)).toBeVisible();
  expect(calls.count).toBe(0);
});

test("a wrong file does not remove the good one already chosen", async ({ page }) => {
  await page.setInputFiles("input[type=file]", PDF.stonegate);
  await page.setInputFiles("input[type=file]", bad("photo.png", "x", "image/png"));
  await expect(page.getByText("Please select a PDF file (.pdf).")).toBeVisible();
  await expect(page.getByText("stonegate-commons.pdf")).toBeVisible();
  await expect(analyzeButton(page)).toBeEnabled();
});

test("a PDF dropped beside the box does not replace the app", async ({ page }) => {
  const prevented = await page.evaluate(() => ["dragover", "drop"].map(type => {
    const e = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() });
    document.querySelector("header")!.dispatchEvent(e);
    return e.defaultPrevented;
  }));
  expect(prevented).toEqual([true, true]);
});

// ---------- Ask the OM ----------
test("chat answers survive switching tabs and screens while they load", async ({ page }) => {
  const calls = await hold(page, "dealscreen-chat", r => r.fulfill({ json: { ok: true, question: "q", answer: "Taxes are not covered.", status: "Not in OM", citations: [], unverifiedNumbers: [] }, headers: CORS }));
  await analyze(page, PDF.stonegate);
  await openTab(page, "Ask the OM");
  const box = page.getByLabel("Question about the OM");
  await box.fill("What are the taxes?");
  for (let i = 0; i < 6; i++) await box.press("Enter");
  await openTab(page, "Risks");
  await nav(page, "Compare deals");
  calls.release();
  await page.waitForTimeout(300);
  await nav(page, "Analyze");
  await openTab(page, "Ask the OM");
  await expect(page.getByText("Taxes are not covered.")).toBeVisible();
  expect(calls.count).toBe(1);
});

test("a failed question can be tried again without retyping", async ({ page }) => {
  await hold(page, "dealscreen-chat", (r, n) => n === 1 ? r.abort() : r.fulfill({ json: { ok: true, question: "q", answer: "Second time lucky.", status: "Not in OM", citations: [], unverifiedNumbers: [] }, headers: CORS })).then(c => c.release());
  await analyze(page, PDF.stonegate);
  await openTab(page, "Ask the OM");
  await page.getByLabel("Question about the OM").fill("Hello?");
  await page.getByLabel("Question about the OM").press("Enter");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Second time lucky.")).toBeVisible();
});

// ---------- Compare ----------
test("two windows do not erase each other's comparison", async ({ page, context }) => {
  await analyze(page, PDF.stonegate);
  const other = await context.newPage();
  await mockN8n(other); await openApp(other);
  await analyze(other, PDF.cedar);
  await other.getByRole("button", { name: "Add to comparison" }).click();
  await page.getByRole("button", { name: "Add to comparison" }).click();
  await expect(page.getByRole("button", { name: "Cedar Junction", exact: true })).toBeVisible();
  await expect(other.getByRole("button", { name: "Stonegate Commons", exact: true })).toBeVisible();
});

test("clearing the comparison can be undone, and a seventh deal says which one left", async ({ page }) => {
  await page.evaluate(r => localStorage.setItem("dealscreen.compare.v1", JSON.stringify(Array.from({ length: 6 }, (_, i) => ({ ...r, property: { ...r.property, name: `Deal ${i + 1}` }, meta: { ...r.meta, fileName: `deal-${i + 1}.pdf` } })))), cedar as any);
  await openApp(page);
  await nav(page, "Compare deals");
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(page.getByText("No deals yet.")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Deal 6", exact: true })).toBeVisible();
  await nav(page, "Analyze");
  await analyze(page, PDF.stonegate);
  await page.getByRole("button", { name: "Add to comparison" }).click();
  await expect(page.getByText(/Deal 6 was taken out/)).toBeVisible();
});

// ---------- Team pipeline ----------
test("deleting a team deal asks first", async ({ page }) => {
  const card = await savedDeal(page);
  await card.getByRole("button", { name: /^Delete/ }).dblclick();
  await expect(card).toHaveCount(1);
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(card).toHaveCount(1);
  await card.getByRole("button", { name: /^Delete/ }).click();
  await page.getByRole("button", { name: "Delete deal" }).click();
  await expect(card).toHaveCount(0);
});

test("a note that fails to save is kept in the box", async ({ page }) => {
  const card = await savedDeal(page);
  await page.route("**/webhook/dealscreen-pipeline", r => r.abort());
  await card.getByPlaceholder("Add a note").fill("Call the broker");
  await card.getByPlaceholder("Add a note").press("Enter");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(card.getByPlaceholder("Add a note")).toHaveValue("Call the broker");
});

test("pressing Enter many times adds a note once", async ({ page }) => {
  const card = await savedDeal(page);
  const note = card.getByPlaceholder("Add a note");
  await note.fill("Once");
  await note.evaluate((el: HTMLInputElement) => { for (let i = 0; i < 6; i++) el.form!.requestSubmit(); });
  await expect(card.getByRole("listitem")).toHaveCount(1);
  await page.waitForTimeout(300);
  await expect(card.getByRole("listitem")).toHaveCount(1);
});

test("every note stays readable, not only the last three", async ({ page }) => {
  const card = await savedDeal(page);
  for (const text of ["First", "Second", "Third", "Fourth"]) {
    await card.getByPlaceholder("Add a note").fill(text);
    await card.getByPlaceholder("Add a note").press("Enter");
    await expect(card.getByRole("listitem").filter({ hasText: text })).toBeVisible();
  }
  await card.getByRole("button", { name: "Show all 4 notes" }).click();
  await expect(card.getByText("First")).toBeVisible();
});

test("a slow answer for one team never shows up under another team", async ({ page }) => {
  await savedDeal(page, "slow-team");
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/webhook/dealscreen-pipeline", async route => {
    if ((route.request().postData() ?? "").includes("slow-team")) await held;
    await route.fallback();
  });
  await page.getByRole("button", { name: "Refresh" }).click();
  await openTeam(page, "other-team");
  await expect(page.getByText(/other-team.*No deals yet/)).toBeVisible();
  release();
  await page.waitForTimeout(400);
  await expect(page.getByRole("heading", { name: "Stonegate Commons" })).toHaveCount(0);
  await expect(page.getByText(/other-team.*No deals yet/)).toBeVisible();
});

test("a teammate's changes appear without pressing Refresh, and a note being typed is kept", async ({ page }) => {
  const teams = await mockN8n(page);
  await page.clock.install();
  await openApp(page);
  const card = await savedDeal(page);
  await card.getByPlaceholder("Add a note").fill("Half a thou");
  const deal = Object.values(teams.teams)[0]![0];
  deal.stage = "Offer";
  deal.notes.push({ at: new Date().toISOString(), by: "Ben", text: "Broker called" });
  await page.clock.runFor(21_000);
  await expect(card.locator("select")).toHaveValue("Offer");
  await expect(card.getByText("Broker called")).toBeVisible();
  await expect(card.getByPlaceholder("Add a note")).toHaveValue("Half a thou");
});

test("changing a deal that a teammate deleted says so and removes the old card", async ({ page }) => {
  const card = await savedDeal(page);
  await page.route("**/webhook/dealscreen-pipeline", async route => {
    const action = JSON.parse(route.request().postData() ?? "{}").action;
    if (action === "update") return route.fulfill({ status: 404, headers: CORS, json: { ok: false, error: "Deal not found." } });
    if (action === "list") return route.fulfill({ headers: CORS, json: { stages: ["New", "Screening", "Diligence", "Offer", "Passed"], deals: [] } });
    return route.fallback();
  });
  await card.locator("select").selectOption("Offer");
  await expect(page.getByRole("alert")).toHaveText(/teammate already deleted/);
  await expect(card).toHaveCount(0);
});

// ---------- Everything at once ----------
test("200 random clicks and keys never crash the app or start a second analysis", async ({ page }) => {
  test.setTimeout(120_000);
  const problems: string[] = [];
  page.on("pageerror", e => problems.push(e.message));
  let running = 0, most = 0;
  await page.route("**/webhook/dealscreen-analyze", async route => {
    if (route.request().method() !== "POST") return route.fulfill({ status: 204, headers: CORS });
    most = Math.max(most, ++running);
    await new Promise(r => setTimeout(r, 150));
    running--;
    await route.fulfill({ json: stonegate, headers: CORS }).catch(() => {});
  });
  // A failing run can be repeated, and other orders tried, with CHAOS_SEED.
  let seed = Number(process.env["CHAOS_SEED"] ?? 20261230);
  const random = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  await analyze(page, PDF.stonegate);
  for (let i = 0; i < 200; i++) {
    const roll = random(20);
    if (roll === 0) await page.goBack({ waitUntil: "commit" }).catch(() => {});
    else if (roll === 1) await page.setInputFiles("input[type=file]", random(2) ? PDF.stonegate : PDF.cedar, { timeout: 300 }).catch(() => {});
    else if (roll === 2) await page.keyboard.press(["Escape", "Enter", "Tab", "Space"][random(4)]!);
    else if (roll < 6) await page.evaluate(n => { const el = [...document.querySelectorAll<HTMLInputElement>("main input:not([type=file]):not([type=checkbox]), main textarea")]; el[n % (el.length || 1)]?.focus(); }, random(50)).then(() => page.keyboard.type(["-1", "9e99", "<b>x</b>", "team-xqc-1", "$$$"][random(5)]!));
    else await page.evaluate(n => { const el = [...document.querySelectorAll<HTMLElement>("button:not([disabled]), input[type=checkbox]")].filter(b => !/Download/.test(b.textContent ?? "")); const target = el[n % (el.length || 1)]; target?.focus(); target?.click(); if (n % 4 === 0) target?.click(); }, random(1000));
    if (page.url() === "about:blank") await page.goto("/");
  }
  expect(problems).toEqual([]);
  expect(most).toBeLessThanOrEqual(1);
  await page.goto("/");
  await expect(analyzeButton(page)).toBeVisible();
  await expect(page.getByText(/NaN|undefined|\[object/)).toHaveCount(0);
});

test("a PDF chosen before the page finishes loading is still picked up", async ({ page }) => {
  await page.goto("/", { waitUntil: "commit" });
  await page.setInputFiles("input[type=file]", PDF.stonegate);
  await expect(analyzeButton(page)).toBeEnabled({ timeout: 15_000 });
});
