import { afterEach, beforeEach, expect, test } from "bun:test";
import { analyzeDealWithText, filterEvidence, getEvidenceRows } from "../../src/lib/deal-analysis";
import { addToComparison, askOm, bestByMetric, loadComparison, saveComparison } from "../../src/lib/roadmap";
import { buildPdfReport, reportFilename } from "../../src/lib/report-export";
import { installFakeN8n, type FakeN8n } from "./helpers/fake-n8n";

const originalFetch = globalThis.fetch;
let n8n: FakeN8n;
beforeEach(() => { n8n = installFakeN8n(); });
afterEach(() => { globalThis.fetch = originalFetch; });
const pdf = (name: string) => new File([new Uint8Array(1000)], name, { type: "application/pdf" });
const pages = ["Page one text ".repeat(20), "Page two text ".repeat(20)];
const analyze = (name: string) => analyzeDealWithText(pdf(name), { extract: async () => ({ pages, pageCount: 2, ocrPages: [] }) });

test("analyzing an OM returns a full report with cited metrics", async () => {
  const { report } = await analyze("cedar-junction.pdf");
  expect(report.property.name).toBe("Cedar Junction");
  expect(report.coreMetrics).toHaveLength(6);
  const noi = report.coreMetrics.find(m => m.id === "noi")!;
  expect(noi.value).toBe("$2,500,000");
  expect(noi.evidence[0].page).toBe(3);
  expect(n8n.calls[0].body.pages).toEqual(pages);
});

test("unpriced and missing values are labelled instead of filled in", async () => {
  const { report } = await analyze("cedar-junction.pdf");
  const byId = Object.fromEntries(report.coreMetrics.map(m => [m.id, m]));
  expect(byId.capRate.value).toBe("Unpriced");
  expect(byId.capRate.sourceType).toBe("Missing");
  expect(byId.dscr.value).toBe("External Reference");
  expect(byId.irr.status).toBe("Not Found");
});

test("every core metric shows up in the Evidence tab, and search narrows it", async () => {
  const { report } = await analyze("cedar-junction.pdf");
  const rows = getEvidenceRows(report);
  expect(rows.filter(r => r.category === "Core metric")).toHaveLength(6);
  const rent = filterEvidence(rows, "rent");
  expect(rent.length).toBeGreaterThan(0);
  expect(rent.length).toBeLessThan(rows.length);
  expect(filterEvidence(rows, "", "Risk").every(r => r.category === "Risk")).toBe(true);
});

test("two analyzed deals compare with the best verified values marked", async () => {
  const cedar = (await analyze("cedar-junction.pdf")).report;
  const stonegate = (await analyze("stonegate-commons.pdf")).report;
  const list = addToComparison(addToComparison([], cedar), stonegate);
  const best = bestByMetric(list);
  expect(list[best.capRate!].property.name).toBe("Stonegate Commons");
  expect(list[best.noi!].property.name).toBe("Cedar Junction");
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  saveComparison(list, storage);
  expect(loadComparison(storage).map(r => r.property.name)).toEqual(["Stonegate Commons", "Cedar Junction"]);
});

test("re-analyzing the same OM replaces it in the comparison", async () => {
  const first = (await analyze("stonegate-commons.pdf")).report;
  const second = { ...first, meta: { ...first.meta, processedAt: "2026-12-11T00:00:00Z" } };
  expect(addToComparison(addToComparison([], first), second)).toHaveLength(1);
});

test("Ask the OM answers with citations, or says Not in OM", async () => {
  const yes = await askOm("Are there any rent abatements?", pages, "cedar-junction.pdf", []);
  expect(yes.status).toBe("Verified");
  expect(yes.citations[0].page).toBe(4);
  const no = await askOm("What are the property taxes?", pages, "cedar-junction.pdf", [{ role: "user", content: "hi" }]);
  expect(no.status).toBe("Not in OM");
  expect(n8n.calls.at(-1)?.body.history).toHaveLength(1);
});

test("analysis service errors reach the user", async () => {
  n8n.failNext(429, "Daily analysis limit reached. Try again tomorrow.");
  await expect(analyze("cedar-junction.pdf")).rejects.toThrow("Daily analysis limit reached");
});

test("the PDF export is a real PDF with a readable file name", async () => {
  const { report } = await analyze("stonegate-commons.pdf");
  const blob = await buildPdfReport(report);
  expect(new TextDecoder().decode((await blob.arrayBuffer()).slice(0, 5))).toBe("%PDF-");
  expect(reportFilename(report, "pdf")).toMatch(/stonegate.*\.pdf$/i);
});
