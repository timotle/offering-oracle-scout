import { z } from "zod";

export type Evidence = { page: number | null; quote: string };
export type Metric = { id: string; label: string; value: string; raw?: number | string | null; sourceType: "Explicit" | "Calculated" | "Missing"; status: "Verified" | "Not Found" | "Unpriced"; period?: string; evidence: Evidence[]; note?: string };
export type Finding = { title: string; severity: "High" | "Medium" | "Low"; explanation: string; evidence: Evidence[] };
export type Report = {
  ok: true; schemaVersion: string;
  property: { name: string; location: string; assetType: string; units: string; yearBuilt: string; askingPrice: string };
  coreMetrics: Metric[]; otherFacts: Metric[];
  executiveSummary: string; investmentThesis: string;
  recommendation: "Buy" | "Consider" | "Pass"; recommendationRationale: string;
  risks: Finding[]; opportunities: Finding[]; diligenceQuestions: string[];
  missingInformation: { metric: string; status: string; reason?: string }[];
  validation: { acceptedFields: number; rejectedFields: number; rejected: { field: string; value: unknown; line: number; reason: string }[]; textTruncated: boolean };
  meta: { fileName: string; pageCount: number; model: string; processedAt: string; durationMs: number; inputTokens: number | null; outputTokens: number | null };
};

export const ANALYZE_URL = "https://timotle.app.n8n.cloud/webhook/dealscreen-analyze";
export const ANALYSIS_TIMEOUT_MS = 180_000;
export const MAX_PDF_BYTES = 15 * 1024 * 1024;

export function validatePdf(file: File): string | null {
  if (!(file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf"))) return "Please select a PDF file (.pdf).";
  if (file.size > MAX_PDF_BYTES) return "This PDF is larger than 15 MB. Please choose a smaller file.";
  return null;
}

const evidenceSchema = z.object({ page: z.number().nullable(), quote: z.string() });
const metricSchema = z.object({ id: z.string(), label: z.string(), value: z.string(), raw: z.union([z.number(), z.string(), z.null()]).optional(), sourceType: z.enum(["Explicit", "Calculated", "Missing"]), status: z.enum(["Verified", "Not Found", "Unpriced"]), period: z.string().optional(), evidence: z.array(evidenceSchema), note: z.string().optional() });
const findingSchema = z.object({ title: z.string(), severity: z.enum(["High", "Medium", "Low"]), explanation: z.string(), evidence: z.array(evidenceSchema) });
const reportSchema = z.object({
  ok: z.literal(true), schemaVersion: z.string(),
  property: z.object({ name: z.string(), location: z.string(), assetType: z.string(), units: z.string(), yearBuilt: z.string(), askingPrice: z.string() }),
  coreMetrics: z.array(metricSchema).length(6), otherFacts: z.array(metricSchema), executiveSummary: z.string(), investmentThesis: z.string(), recommendation: z.enum(["Buy", "Consider", "Pass"]), recommendationRationale: z.string(), risks: z.array(findingSchema), opportunities: z.array(findingSchema), diligenceQuestions: z.array(z.string()),
  missingInformation: z.array(z.object({ metric: z.string(), status: z.string(), reason: z.string().optional() })),
  validation: z.object({ acceptedFields: z.number(), rejectedFields: z.number(), rejected: z.array(z.object({ field: z.string(), value: z.unknown(), line: z.number(), reason: z.string() })), textTruncated: z.boolean() }),
  meta: z.object({ fileName: z.string(), pageCount: z.number(), model: z.string(), processedAt: z.string(), durationMs: z.number(), inputTokens: z.number().nullable(), outputTokens: z.number().nullable() }),
});

export function parseReport(raw: unknown): Report {
  if (!reportSchema.safeParse(raw).success) throw new Error("The analysis service returned an incomplete report. Please try another file.");
  // Validate without transforming: JSON downloads retain every original field and value.
  return raw as Report;
}

export async function analyzeDeal(file: File): Promise<Report> {
  const validationError = validatePdf(file);
  if (validationError) throw new Error(validationError);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ANALYSIS_TIMEOUT_MS);
  try {
    const body = new FormData();
    body.append("data", file, file.name);
    let response: Response;
    try {
      response = await fetch(ANALYZE_URL, { method: "POST", body, signal: controller.signal });
    } catch {
      if (controller.signal.aborted) throw new Error("Analysis took longer than 180 seconds. Please try again with a smaller PDF.");
      throw new Error("We couldn’t reach the analysis service. Check your connection and try again.");
    }
    let raw: unknown;
    try { raw = await response.json(); }
    catch {
      if (controller.signal.aborted) throw new Error("Analysis took longer than 180 seconds. Please try again with a smaller PDF.");
      throw new Error("The analysis service returned a response we couldn’t read. Please try again.");
    }
    if (response.status !== 200 || (raw && typeof raw === "object" && "ok" in raw && raw.ok === false)) {
      const error = raw && typeof raw === "object" && "error" in raw && typeof raw.error === "string" ? raw.error : "The analysis service couldn’t complete this report. Please try another file.";
      throw new Error(error);
    }
    return parseReport(raw);
  } finally { clearTimeout(timeout); }
}

export type EvidenceRow = { key: string; label: string; category: string; value: string; evidence: Evidence[] };
export function getEvidenceRows(report: Report): EvidenceRow[] {
  return [
    ...report.coreMetrics.map((m, i) => ({ key: `core-${i}`, label: m.label, category: "Core metric", value: m.value, evidence: m.evidence })),
    ...report.otherFacts.map((m, i) => ({ key: `fact-${i}`, label: m.label, category: "Other fact", value: m.value, evidence: m.evidence })),
    ...report.risks.map((r, i) => ({ key: `risk-${i}`, label: r.title, category: "Risk", value: r.explanation, evidence: r.evidence })),
    ...report.opportunities.map((r, i) => ({ key: `opportunity-${i}`, label: r.title, category: "Opportunity", value: r.explanation, evidence: r.evidence })),
  ];
}
export function sortRisks(risks: Finding[]): Finding[] {
  const rank = { High: 0, Medium: 1, Low: 2 };
  return [...risks].sort((a, b) => rank[a.severity] - rank[b.severity]);
}
