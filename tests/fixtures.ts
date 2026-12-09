import type { Report } from "../src/lib/deal-analysis";
const metric = (id: string, label: string, value: string, raw: number | null, sourceType: "Explicit" | "Calculated" | "Missing" = "Explicit") => ({ id, label, value, raw, sourceType, status: (sourceType === "Missing" ? "Not Found" : "Verified") as "Verified" | "Not Found", period: "Current", evidence: [{ page: 1, quote: label }] });
export const sampleReport: Report = {
  ok: true, schemaVersion: "dealscreen-ai.v2",
  property: { name: "Stonegate Commons", location: "Madison, WI", assetType: "Garden-style apartments", units: "96", yearBuilt: "2007", askingPrice: "$18,000,000" },
  coreMetrics: [metric("noi", "NOI (trailing)", "$1,170,000", 1170000), metric("capRate", "Cap rate", "6.5%", 6.5, "Calculated"), metric("irr", "IRR", "11%", 11, "Calculated"), metric("dscr", "DSCR", "1.5x", 1.5, "Calculated"), metric("occupancy", "Occupancy", "97.5%", 97.5), metric("pricePerUnit", "Price per unit", "$187,500", 187500, "Calculated")],
  otherFacts: [], executiveSummary: "Summary.", investmentThesis: "Thesis.", recommendation: "Consider", recommendationRationale: "Rationale.",
  risks: [{ title: "Rent growth", severity: "High", explanation: "x", evidence: [] }], opportunities: [], diligenceQuestions: [],
  missingInformation: [], validation: { acceptedFields: 10, rejectedFields: 0, rejected: [], textTruncated: false },
  meta: { fileName: "stonegate-commons.pdf", pageCount: 3, model: "gpt-6-luna", processedAt: "2026-12-09T00:00:00Z", durationMs: 7300, inputTokens: 1500, outputTokens: 1200 },
};
