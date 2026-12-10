import { afterEach, expect, test } from "bun:test";
import { CHAT_URL, MAX_COMPARE, PIPELINE_URL, addToComparison, askOm, bestByMetric, isValidTeamCode, loadComparison, pipelineRequest, saveComparison } from "../../src/lib/roadmap";
import { sampleReport } from "../fixtures";
import type { Report } from "../../src/lib/deal-analysis";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

test("askOm posts the question, pages and recent history and validates the answer", async () => {
  let body = { question: "", history: [] as unknown[] };
  globalThis.fetch = (async (url, options) => {
    expect(url).toBe(CHAT_URL);
    body = JSON.parse(String(options?.body));
    return Response.json({ ok: true, question: "q", answer: "NOI is $1,170,000.", status: "Verified", citations: [{ page: 2, quote: "NOI $1,170,000" }], unverifiedNumbers: [] });
  }) as typeof fetch;
  const history = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", content: String(i) }) as const);
  const a = await askOm(" What is NOI? ", ["p1", "p2"], "om.pdf", [...history]);
  expect(body.question).toBe("What is NOI?");
  expect(body.history.length).toBe(6);
  expect(a.citations[0]?.page).toBe(2);
});
test("askOm surfaces service errors and rejects empty questions", async () => {
  globalThis.fetch = (async () => Response.json({ ok: false, error: "Daily chat limit (150) reached." }, { status: 429 })) as typeof fetch;
  await expect(askOm("Rent?", ["p"], "om.pdf", [])).rejects.toThrow("Daily chat limit");
  await expect(askOm("  ", ["p"], "om.pdf", [])).rejects.toThrow("Type a question");
});

const withMetric = (name: string, id: string, raw: number | null, status: "Verified" | "Unpriced" = "Verified"): Report => ({
  ...sampleReport, property: { ...sampleReport.property, name }, meta: { ...sampleReport.meta, fileName: name, processedAt: name },
  coreMetrics: sampleReport.coreMetrics.map(m => (m.id === id ? { ...m, raw, status } : m)),
});
test("comparison keeps the newest copy of a deal, caps the list and stores it", () => {
  let list: Report[] = [];
  for (let i = 0; i < MAX_COMPARE + 2; i++) list = addToComparison(list, withMetric(`Deal ${i}`, "noi", i));
  expect(list.length).toBe(MAX_COMPARE);
  expect(list[0]?.property.name).toBe(`Deal ${MAX_COMPARE + 1}`);
  list = addToComparison(list, list[3]!);
  expect(list.length).toBe(MAX_COMPARE);
  const mem = new Map<string, string>();
  const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  saveComparison(list, storage);
  expect(loadComparison(storage).length).toBe(MAX_COMPARE);
  expect(loadComparison({ getItem: () => "not json", setItem: () => {} })).toEqual([]);
});
test("best metric ignores unverified values and prefers the lowest price per unit", () => {
  const a = withMetric("A", "capRate", 6.5), b = withMetric("B", "capRate", 7.1), c = withMetric("C", "capRate", null, "Unpriced");
  const best = bestByMetric([a, b, c]);
  expect(best.capRate).toBe(1);
  const cheap = withMetric("Cheap", "pricePerUnit", 150000);
  expect(bestByMetric([a, cheap]).pricePerUnit).toBe(1);
  expect(bestByMetric([a]).capRate).toBeNull();
});
test("pipeline requests validate the team code and the response", async () => {
  await expect(pipelineRequest({ action: "list", teamCode: "bad" })).rejects.toThrow("Team code");
  expect(isValidTeamCode("cbre-team-1")).toBe(true);
  globalThis.fetch = (async (url, options) => {
    expect(url).toBe(PIPELINE_URL);
    expect(JSON.parse(String(options?.body)).action).toBe("list");
    return Response.json({ ok: true, stages: ["New"], deals: [] });
  }) as typeof fetch;
  expect(await pipelineRequest({ action: "list", teamCode: "cbre-team-1" })).toEqual({ stages: ["New"], deals: [] });
});

test("comparison keeps one copy of a re-analyzed deal", () => {
  const again = { ...sampleReport, meta: { ...sampleReport.meta, processedAt: "2026-12-10T00:00:00Z" } };
  const list = addToComparison(addToComparison([], sampleReport), again);
  expect(list).toHaveLength(1);
  expect(list[0].meta.processedAt).toBe("2026-12-10T00:00:00Z");
});
