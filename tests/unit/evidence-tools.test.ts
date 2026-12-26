import { afterEach, expect, test } from "bun:test";
import cedar from "../data/cedar-report.json";
import harbor from "../../src/data/sample-report.json";
import { toCsv } from "../../src/lib/csv";
import { analyzeDeal, fullQuote, getEvidenceRows, parseReport } from "../../src/lib/deal-analysis";
import { findQuote, itemsToLines } from "../../src/lib/pdf-text";
import { buildPdfReport } from "../../src/lib/report-export";
import { COMPARE_KEY, comparisonRows, loadComparison, pipelineRequest, saveComparison } from "../../src/lib/roadmap";
import { sampleReport } from "../fixtures";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

const at = (str: string, x: number, y: number) => ({ str, transform: [1, 0, 0, 1, x, y] });
const items = [at("Offering summary", 50, 720), at("NOI", 50, 700), at(" ", 100, 700), at("$1,170,000", 200, 700), at("$1,275,000", 300, 700), at("Occupancy", 50, 680), at("97.5%", 200, 680), at("NOI", 50, 660), at("margin", 80, 660)];
test("a quote is found as the exact text items of its line", () => {
  expect(itemsToLines(items).map(l => l.text)).toEqual(["Offering summary", "NOI $1,170,000 $1,275,000", "Occupancy 97.5%", "NOI margin"]);
  expect(findQuote(items, "NOI $1,170,000 $1,275,000")).toEqual([1, 3, 4]);
  expect(findQuote(items, "Occupancy  97.5%")).toEqual([5, 6]);
  expect(findQuote(items, "Not on this page at all")).toEqual([]);
  expect(findQuote(items, "")).toEqual([]);
});
test("a wrapped sentence is highlighted on every line it covers, and shown whole", () => {
  const wrapped = [at("The projected rent growth has not been", 50, 700), at("earned as trailing rent. Lease terms follow.", 50, 680), at("Next heading", 50, 660)];
  expect(findQuote(wrapped, "The projected rent growth has not been", "earned as trailing rent.")).toEqual([0, 1]);
  expect(findQuote(wrapped, "The projected rent growth has not been", "words from somewhere else.")).toEqual([0]);
  expect(findQuote(wrapped, "The projected rent growth has not been")).toEqual([0]);
  expect(fullQuote({ page: 3, quote: "has not been", continues: "earned." })).toBe("has not been earned.");
  expect(fullQuote({ page: 3, quote: "Occupancy 97.5%" })).toBe("Occupancy 97.5%");
});
test("CSV text is quoted, and text that would run as a formula is disarmed", () => {
  expect(toCsv([["Name, with comma", 'He said "hi"', 12.5, null, -3]])).toBe('"Name, with comma","He said ""hi""",12.5,,-3');
  expect(toCsv([["=HYPERLINK(1)", "+1", "-2", "@x"]])).toBe("'=HYPERLINK(1),'+1,'-2,'@x");
});
test("the comparison keeps verified numbers as numbers and labels the rest", () => {
  const rows = comparisonRows([parseReport(harbor), parseReport(cedar), sampleReport]);
  expect(rows.find(r => r[0] === "NOI (trailing)")).toEqual(["NOI (trailing)", "$", 2_125_000, 2_500_000, 1_170_000]);
  expect(rows.find(r => r[0] === "Cap rate")).toEqual(["Cap rate", "%", 5.6, "Unpriced", 6.5]);
  expect(rows.find(r => r[0] === "Conflicts in the OM")).toEqual(["Conflicts in the OM", "", 1, 0, "Not checked"]);
});
test("damaged saved deals are dropped, and full storage does not crash the page", () => {
  const storage = { getItem: (k: string) => (k === COMPARE_KEY ? JSON.stringify([sampleReport, { property: {} }, null]) : null), setItem: () => { throw new Error("QuotaExceededError"); } };
  expect(loadComparison(storage)).toHaveLength(1);
  expect(saveComparison([sampleReport], storage)).toBe(false);
});
test("a switched-off n8n workflow is reported as offline, not as a bad file", async () => {
  globalThis.fetch = (async () => Response.json({ code: 404, message: "The requested webhook is not registered." }, { status: 404 })) as unknown as typeof fetch;
  const pdf = new File(["%PDF"], "a.pdf", { type: "application/pdf" });
  await expect(analyzeDeal(pdf, { extract: null })).rejects.toThrow("offline right now");
  globalThis.fetch = (async () => new Response("<html>Bad gateway</html>", { status: 502 })) as unknown as typeof fetch;
  await expect(analyzeDeal(pdf, { extract: null })).rejects.toThrow("offline right now");
  await expect(pipelineRequest({ action: "list", teamCode: "cbre-team" })).rejects.toThrow("pipeline service is offline");
});
test("cross-checks have evidence rows and appear in the PDF report", async () => {
  const report = parseReport(harbor);
  const row = getEvidenceRows(report).find(r => r.key === "check-0")!;
  expect(row.category).toBe("Cross-check");
  expect(row.evidence.map(e => e.page)).toEqual([1, 3]);
  const blob = await buildPdfReport(report);
  expect(await blob.text()).toContain("Occupancy appears twice");
  // Reports from the earlier workflow have no checks and still open.
  expect(getEvidenceRows(sampleReport).some(r => r.category === "Cross-check")).toBe(false);
});
