import { afterEach, expect, test } from "bun:test";
import { ANALYZE_URL, ANALYSIS_TIMEOUT_MS, MAX_PDF_BYTES, analyzeDeal, parseReport, sortRisks, validatePdf } from "../src/lib/deal-analysis";

const originalFetch = globalThis.fetch;
const originalTimeout = globalThis.setTimeout;
afterEach(() => { globalThis.fetch = originalFetch; globalThis.setTimeout = originalTimeout; });
const pdf = () => new File(["%PDF-1.7"], "offering.pdf", { type: "application/pdf" });

test("PDF validation accepts .pdf or application/pdf and rejects other files", () => {
  expect(validatePdf(pdf())).toBeNull();
  expect(validatePdf(new File(["pdf"], "offering.PDF"))).toBeNull();
  expect(validatePdf(new File(["pdf"], "document", { type: "application/pdf" }))).toBeNull();
  expect(validatePdf(new File(["text"], "notes.txt", { type: "text/plain" }))).not.toBeNull();
});
test("PDF size limit is exactly 15 MB, with the boundary accepted", () => {
  expect(MAX_PDF_BYTES).toBe(15 * 1024 * 1024);
  expect(validatePdf(new File([new Uint8Array(15 * 1024 * 1024)], "limit.pdf"))).toBeNull();
  expect(validatePdf(new File([new Uint8Array(15 * 1024 * 1024 + 1)], "large.pdf"))).toContain("15 MB");
});
test("upload uses the requested endpoint and only the data multipart field", async () => {
  let called = false;
  globalThis.fetch = (async (url, options) => {
    called = true;
    expect(url).toBe("https://timotle.app.n8n.cloud/webhook/dealscreen-analyze");
    expect(ANALYZE_URL).toBe(url);
    expect(options?.method).toBe("POST");
    expect(options?.signal).toBeInstanceOf(AbortSignal);
    expect(options?.body).toBeInstanceOf(FormData);
    if (!(options?.body instanceof FormData)) throw new Error("Missing multipart body");
    expect([...options.body.keys()]).toEqual(["data"]);
    expect(options.body.get("data")).toBeInstanceOf(File);
    return Response.json({ ok: false, error: "This document could not be read." }, { status: 422 });
  }) as typeof fetch;
  await expect(analyzeDeal(pdf())).rejects.toThrow("This document could not be read.");
  expect(called).toBe(true);
});
test("network failures have their own message", async () => {
  globalThis.fetch = (async () => { throw new TypeError("Failed to fetch"); }) as typeof fetch;
  await expect(analyzeDeal(pdf())).rejects.toThrow("couldn’t reach the analysis service");
});
test("timeout aborts after exactly 180 seconds with a distinct message", async () => {
  let expire: (() => void) | undefined;
  globalThis.setTimeout = ((handler: () => void, delay: number) => {
    expect(delay).toBe(180_000); expect(ANALYSIS_TIMEOUT_MS).toBe(180_000); expire = handler;
    return originalTimeout(() => {}, 0);
  }) as typeof setTimeout;
  globalThis.fetch = (async (_url, options) => {
    expire?.(); expect(options?.signal?.aborted).toBe(true);
    throw new DOMException("Aborted", "AbortError");
  }) as typeof fetch;
  await expect(analyzeDeal(pdf())).rejects.toThrow("longer than 180 seconds");
});
test("invalid PDFs never send a request", async () => {
  let called = false;
  globalThis.fetch = (async () => { called = true; return Response.json({}); }) as typeof fetch;
  await expect(analyzeDeal(new File(["notes"], "notes.txt"))).rejects.toThrow("PDF");
  expect(called).toBe(false);
});
test("incomplete or old response shapes are rejected instead of filled with placeholder values", () => {
  expect(() => parseReport({ propertyName: "Old response" })).toThrow("incomplete report");
  expect(() => parseReport({ ok: true, coreMetrics: [] })).toThrow("incomplete report");
});
test("risks sort High then Medium then Low without mutating input", () => {
  const risks = ["Low", "High", "Medium"].map(severity => ({ title: severity, severity: severity as "High" | "Medium" | "Low", explanation: "", evidence: [] }));
  expect(sortRisks(risks).map(r => r.severity)).toEqual(["High", "Medium", "Low"]);
  expect(risks[0]?.severity).toBe("Low");
});
