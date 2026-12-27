import { afterEach, expect, test } from "bun:test";
import { ANALYZE_URL, ANALYSIS_TIMEOUT_MS, MAX_DIRECT_UPLOAD_BYTES, MAX_PDF_BYTES, analyzeDeal, analyzeDealWithText, parseReport, sortRisks, validatePdf } from "../../src/lib/deal-analysis";
import { itemsToText, pagesNeedingOcr } from "../../src/lib/pdf-text";
import { sampleReport } from "../fixtures";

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
test("PDF size limit is exactly 100 MB, with the boundary accepted", () => {
  expect(MAX_PDF_BYTES).toBe(100 * 1024 * 1024);
  expect(validatePdf(new File([new Uint8Array(100 * 1024 * 1024)], "limit.pdf"))).toBeNull();
  expect(validatePdf(new File([new Uint8Array(100 * 1024 * 1024 + 1)], "large.pdf"))).toContain("100 MB");
});
test("upload uses the requested endpoint and only the data multipart field", async () => {
  let called = false;
  globalThis.fetch = (async (url, options) => {
    called = true;
    expect(url).toBe("https://dealscreenai-phi.vercel.app/webhook/dealscreen-analyze");
    expect(ANALYZE_URL).toBe(url);
    expect(options?.method).toBe("POST");
    expect(options?.signal).toBeInstanceOf(AbortSignal);
    expect(options?.body).toBeInstanceOf(FormData);
    if (!(options?.body instanceof FormData)) throw new Error("Missing multipart body");
    expect([...options.body.keys()]).toEqual(["data"]);
    expect(options.body.get("data")).toBeInstanceOf(File);
    return Response.json({ ok: false, error: "This document could not be read." }, { status: 422 });
  }) as typeof fetch;
  await expect(analyzeDeal(pdf(), { extract: null })).rejects.toThrow("This document could not be read.");
  expect(called).toBe(true);
});
test("network failures have their own message", async () => {
  globalThis.fetch = (async () => { throw new TypeError("Failed to fetch"); }) as typeof fetch;
  await expect(analyzeDeal(pdf(), { extract: null })).rejects.toThrow("couldn’t reach the analysis service");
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
  await expect(analyzeDeal(pdf(), { extract: null })).rejects.toThrow("longer than 180 seconds");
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

const pages = ["Stonegate Commons\nApartment Units: 96\nAsking Price: $18,000,000 ".repeat(3), "NOI $1,170,000 $1,275,000 ".repeat(5)];
test("browser-extracted text is sent as JSON pages instead of the file", async () => {
  let sent: unknown;
  globalThis.fetch = (async (_url, options) => {
    expect(options?.headers).toEqual({ "Content-Type": "application/json" });
    sent = JSON.parse(String(options?.body));
    return Response.json(sampleReport);
  }) as typeof fetch;
  const result = await analyzeDealWithText(pdf(), { extract: async () => ({ pages, pageCount: 2, ocrPages: [2] }) });
  expect(sent).toEqual({ fileName: "offering.pdf", sizeBytes: 8, pages, ocrPages: [2] });
  expect(result.pages).toEqual(pages);
  expect(result.ocrPages).toEqual([2]);
  expect(result.report.property.name).toBe("Stonegate Commons");
});
test("if the browser cannot read the PDF, a small file is uploaded directly", async () => {
  let multipart = false;
  globalThis.fetch = (async (_url, options) => { multipart = options?.body instanceof FormData; return Response.json(sampleReport); }) as typeof fetch;
  const result = await analyzeDealWithText(pdf(), { extract: async () => { throw new Error("worker failed"); } });
  expect(multipart).toBe(true);
  expect(result.pages).toBeNull();
});
test("a large PDF the browser cannot read is refused without a request", async () => {
  let called = false;
  globalThis.fetch = (async () => { called = true; return Response.json({}); }) as typeof fetch;
  const big = new File([new Uint8Array(MAX_DIRECT_UPLOAD_BYTES + 1)], "big.pdf", { type: "application/pdf" });
  await expect(analyzeDeal(big, { extract: async () => { throw new Error("no"); } })).rejects.toThrow("over 15 MB");
  expect(called).toBe(false);
});
test("a PDF with no text even after OCR is refused without a request", async () => {
  let called = false;
  globalThis.fetch = (async () => { called = true; return Response.json({}); }) as typeof fetch;
  await expect(analyzeDeal(pdf(), { extract: async () => ({ pages: ["", " "], pageCount: 2, ocrPages: [] }) })).rejects.toThrow("no readable text");
  expect(called).toBe(false);
});
test("pdf.js text items are joined into lines", () => {
  const items = [{ str: "NOI", transform: [1, 0, 0, 1, 50, 700] }, { str: "$1,170,000", transform: [1, 0, 0, 1, 200, 700] }, { str: "Occupancy 97.5%", transform: [1, 0, 0, 1, 50, 680], hasEOL: true }, { str: "Units 96", transform: [1, 0, 0, 1, 50, 660] }];
  expect(itemsToText(items)).toBe("NOI $1,170,000\nOccupancy 97.5%\nUnits 96");
  expect(pagesNeedingOcr(["plenty of text on this page here", "  ", "x"])).toEqual([1, 2]);
});
