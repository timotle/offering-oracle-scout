import { z } from "zod";
import { serviceFailure, webhook } from "./config";
import type { ExtractedPdf, ExtractProgress } from "./pdf-text";

/** `quote` is one printed line. `continues` is the rest of its sentence when the PDF wraps it onto the next lines. */
export type Evidence = { page: number | null; quote: string; continues?: string | undefined };
export const fullQuote = (e: Evidence) => (e.continues ? `${e.quote} ${e.continues}` : e.quote);
export type Confidence = "High" | "Medium" | "Low";
/** Does the OM agree with itself? Worked out in code by the analysis workflow. */
export type Check = { id: string; label: string; status: "Pass" | "Review" | "Conflict"; detail: string; evidence: Evidence[] };
export type Metric = { id: string; label: string; value: string; raw?: number | string | null; sourceType: "Explicit" | "Calculated" | "Missing"; status: "Verified" | "Not Found" | "Unpriced"; period?: string; evidence: Evidence[]; note?: string; confidence?: Confidence; confidenceReason?: string };
export type Finding = { title: string; severity: "High" | "Medium" | "Low"; explanation: string; evidence: Evidence[] };
export type Report = {
  ok: true; schemaVersion: string;
  property: { name: string; location: string; assetType: string; units: string; yearBuilt: string; askingPrice: string };
  coreMetrics: Metric[]; otherFacts: Metric[]; checks?: Check[];
  executiveSummary: string; investmentThesis: string;
  recommendation: "Buy" | "Consider" | "Pass"; recommendationRationale: string;
  risks: Finding[]; opportunities: Finding[]; diligenceQuestions: string[];
  missingInformation: { metric: string; status: string; reason?: string }[];
  validation: { acceptedFields: number; rejectedFields: number; rejected: { field: string; value: unknown; line: number; reason: string }[]; textTruncated: boolean; narrative?: { checked: number; unsupported: { section: string; text: string }[] } };
  meta: { fileName: string; pageCount: number; model: string; processedAt: string; durationMs: number; inputTokens: number | null; outputTokens: number | null; promptVersion?: string };
};

export const ANALYZE_URL = webhook("dealscreen-analyze");
export const ANALYSIS_TIMEOUT_MS = 180_000;
/** The browser reads the PDF text itself, so large image-heavy OMs work. */
export const MAX_PDF_BYTES = 100 * 1024 * 1024;
/** Fallback when the browser cannot read the PDF: the file itself is uploaded, which n8n caps at 15 MB. */
export const MAX_DIRECT_UPLOAD_BYTES = 15 * 1024 * 1024;
export const MIN_TEXT_CHARS = 200;

export function validatePdf(file: File): string | null {
  if (!(file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf"))) return "Please select a PDF file (.pdf).";
  if (file.size === 0) return "This file is empty. Please choose another copy.";
  if (file.size > MAX_PDF_BYTES) return "This PDF is larger than 100 MB. Please choose a smaller file.";
  return null;
}

const evidenceSchema = z.object({ page: z.number().nullable(), quote: z.string(), continues: z.string().optional() });
const metricSchema = z.object({ id: z.string(), label: z.string(), value: z.string(), raw: z.union([z.number(), z.string(), z.null()]).optional(), sourceType: z.enum(["Explicit", "Calculated", "Missing"]), status: z.enum(["Verified", "Not Found", "Unpriced"]), period: z.string().optional(), evidence: z.array(evidenceSchema), note: z.string().optional(), confidence: z.enum(["High", "Medium", "Low"]).optional(), confidenceReason: z.string().optional() });
const checkSchema = z.object({ id: z.string(), label: z.string(), status: z.enum(["Pass", "Review", "Conflict"]), detail: z.string(), evidence: z.array(evidenceSchema) });
const findingSchema = z.object({ title: z.string(), severity: z.enum(["High", "Medium", "Low"]), explanation: z.string(), evidence: z.array(evidenceSchema) });
const reportSchema = z.object({
  ok: z.literal(true), schemaVersion: z.string(),
  property: z.object({ name: z.string(), location: z.string(), assetType: z.string(), units: z.string(), yearBuilt: z.string(), askingPrice: z.string() }),
  coreMetrics: z.array(metricSchema).length(6), otherFacts: z.array(metricSchema), checks: z.array(checkSchema).optional(), executiveSummary: z.string(), investmentThesis: z.string(), recommendation: z.enum(["Buy", "Consider", "Pass"]), recommendationRationale: z.string(), risks: z.array(findingSchema), opportunities: z.array(findingSchema), diligenceQuestions: z.array(z.string()),
  missingInformation: z.array(z.object({ metric: z.string(), status: z.string(), reason: z.string().optional() })),
  validation: z.object({ acceptedFields: z.number(), rejectedFields: z.number(), rejected: z.array(z.object({ field: z.string(), value: z.unknown(), line: z.number(), reason: z.string() })), textTruncated: z.boolean(), narrative: z.object({ checked: z.number(), unsupported: z.array(z.object({ section: z.string(), text: z.string() })) }).optional() }),
  meta: z.object({ fileName: z.string(), pageCount: z.number(), model: z.string(), processedAt: z.string(), durationMs: z.number(), inputTokens: z.number().nullable(), outputTokens: z.number().nullable(), promptVersion: z.string().optional() }),
});

export const isReport = (raw: unknown): raw is Report => reportSchema.safeParse(raw).success;

export function parseReport(raw: unknown): Report {
  if (!isReport(raw)) throw new Error("The analysis service returned an incomplete report. Please try another file.");
  // Validate without transforming: JSON downloads retain every original field and value.
  return raw;
}

export type AnalysisProgress = ExtractProgress | { stage: "analyzing" };
export type AnalysisResult = { report: Report; pages: string[] | null; ocrPages: number[]; unreadPages?: number[] };
export type AnalyzeOptions = {
  /** Reads the PDF text in the browser. Pass null to upload the file itself. */
  extract?: ((file: File, onProgress?: (p: ExtractProgress) => void) => Promise<ExtractedPdf>) | null;
  onProgress?: (p: AnalysisProgress) => void;
  /** Stops the reading or the request. The promise then rejects with an AbortError. */
  signal?: AbortSignal;
};
/** Problems with the file itself. Uploading the same file to the server would not help. */
const FILE_PROBLEMS: Record<string, string> = {
  PasswordException: "This PDF is locked with a password. Save a copy without the password and try again.",
  InvalidPDFException: "This file is damaged or isn’t really a PDF. Open it on your computer to check, then try another copy.",
};
const NO_TEXT = "This PDF has no readable text, even after OCR. Upload a searchable PDF or a clearer scan.";

async function defaultExtract(file: File, onProgress?: (p: ExtractProgress) => void) {
  const { extractPdfText } = await import("./pdf-text");
  return extractPdfText(file, onProgress);
}

export async function analyzeDeal(file: File, options: AnalyzeOptions = {}): Promise<Report> {
  return (await analyzeDealWithText(file, options)).report;
}

export async function analyzeDealWithText(file: File, options: AnalyzeOptions = {}): Promise<AnalysisResult> {
  const validationError = validatePdf(file);
  if (validationError) throw new Error(validationError);
  const extract = options.extract === undefined ? defaultExtract : options.extract;
  let extracted: ExtractedPdf | null = null;
  if (extract) {
    try { extracted = await extract(file, p => { options.signal?.throwIfAborted(); options.onProgress?.(p); }); }
    catch (e) {
      options.signal?.throwIfAborted();
      const problem = e instanceof Error ? FILE_PROBLEMS[e.name] : undefined;
      if (problem) throw new Error(problem);
      extracted = null;
    }
    options.signal?.throwIfAborted();
  }
  if (extracted && extracted.pages.join("").replace(/\s/g, "").length < MIN_TEXT_CHARS) throw new Error(NO_TEXT);
  if (!extracted && file.size > MAX_DIRECT_UPLOAD_BYTES) throw new Error("We couldn’t read this PDF in your browser, and it is too large (over 15 MB) to upload directly. Try a smaller or compressed copy.");
  options.onProgress?.({ stage: "analyzing" });

  const controller = new AbortController();
  const stop = () => controller.abort();
  options.signal?.addEventListener("abort", stop);
  const timeout = setTimeout(() => controller.abort(), ANALYSIS_TIMEOUT_MS);
  try {
    let init: RequestInit;
    if (extracted) {
      init = { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fileName: file.name, sizeBytes: file.size, pages: extracted.pages, ocrPages: extracted.ocrPages, tags: extracted.tags }), signal: controller.signal };
    } else {
      const body = new FormData();
      body.append("data", file, file.name);
      init = { method: "POST", body, signal: controller.signal };
    }
    let response: Response;
    try {
      response = await fetch(ANALYZE_URL, init);
    } catch {
      options.signal?.throwIfAborted();
      if (controller.signal.aborted) throw new Error("Analysis took longer than 180 seconds. Please try again with a smaller PDF.");
      throw new Error("We couldn’t reach the analysis service. Check your connection and try again.");
    }
    let raw: unknown;
    try { raw = await response.json(); }
    catch {
      options.signal?.throwIfAborted();
      if (controller.signal.aborted) throw new Error("Analysis took longer than 180 seconds. Please try again with a smaller PDF.");
      throw new Error(response.ok ? "The analysis service returned a response we couldn’t read. Please try again." : serviceFailure(response.status, "analysis"));
    }
    // The free server takes page text only, never the file.
    if (response.status === 415) throw new Error("We couldn’t read this PDF in your browser. Refresh the page and try again, or use another browser.");
    if (response.status !== 200 || (raw && typeof raw === "object" && "ok" in raw && raw.ok === false)) {
      const error = raw && typeof raw === "object" && "error" in raw && typeof raw.error === "string" ? raw.error : serviceFailure(response.status, "analysis");
      throw new Error(error);
    }
    return { report: parseReport(raw), pages: extracted?.pages ?? null, ocrPages: extracted?.ocrPages ?? [], unreadPages: extracted?.unreadPages ?? [] };
  } finally { clearTimeout(timeout); options.signal?.removeEventListener("abort", stop); }
}

export type EvidenceRow = { key: string; label: string; category: string; value: string; evidence: Evidence[] };
export function getEvidenceRows(report: Report): EvidenceRow[] {
  return [
    ...report.coreMetrics.map((m, i) => ({ key: `core-${i}`, label: m.label, category: "Core metric", value: m.value, evidence: m.evidence })),
    ...report.otherFacts.map((m, i) => ({ key: `fact-${i}`, label: m.label, category: "Other fact", value: m.value, evidence: m.evidence })),
    ...(report.checks ?? []).map((c, i) => ({ key: `check-${i}`, label: c.label, category: "Cross-check", value: c.detail, evidence: c.evidence })),
    ...report.risks.map((r, i) => ({ key: `risk-${i}`, label: r.title, category: "Risk", value: r.explanation, evidence: r.evidence })),
    ...report.opportunities.map((r, i) => ({ key: `opportunity-${i}`, label: r.title, category: "Opportunity", value: r.explanation, evidence: r.evidence })),
  ];
}
/** Keyword search (every word must match) plus an optional type filter for the Evidence tab. */
export const ALL_TYPES = "All types";
export function filterEvidence(rows: EvidenceRow[], query: string, type: string = ALL_TYPES): EvidenceRow[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return rows.filter(r => (type === ALL_TYPES || r.category === type) && words.every(w => [r.category, r.label, r.value, ...r.evidence.map(fullQuote)].join(" ").toLowerCase().includes(w)));
}
export function sortRisks(risks: Finding[]): Finding[] {
  const rank = { High: 0, Medium: 1, Low: 2 };
  return [...risks].sort((a, b) => rank[a.severity] - rank[b.severity]);
}
