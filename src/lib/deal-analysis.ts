export type Recommendation = "Buy" | "Consider" | "Pass";

export interface DealAnalysis {
  propertyName: string;
  location: string;
  purchasePrice: string;
  capRate: string;
  noi: string;
  occupancy: string;
  yearBuilt: string;
  irr?: string | undefined;
  equityMultiple?: string | undefined;
  risks: string[];
  summary: string;
  recommendation: Recommendation;
}

/**
 * n8n webhook that receives the Offering Memorandum PDF (multipart/form-data)
 * and returns the analysis JSON.
 */
export const ANALYSIS_WEBHOOK_URL =
  "https://timotle.app.n8n.cloud/webhook/22d10e98-9a63-4929-836a-e399772bfd4a";

const str = (v: unknown, fallback = "—"): string =>
  v === null || v === undefined || v === "" ? fallback : String(v);

const optional = (v: unknown): string | undefined =>
  v === null || v === undefined || v === "" ? undefined : String(v);

function pick(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && obj[k] !== "") return obj[k];
  }
  return undefined;
}

function normalizeRecommendation(v: unknown): Recommendation {
  const s = String(v ?? "").toLowerCase();
  if (s.includes("buy")) return "Buy";
  if (s.includes("pass")) return "Pass";
  return "Consider";
}

function normalizeRisks(v: unknown): string[] {
  if (Array.isArray(v)) {
    return v
      .map((r) =>
        typeof r === "string"
          ? r
          : str((r as Record<string, unknown>)?.["risk"] ?? (r as Record<string, unknown>)?.["description"], ""),
      )
      .filter(Boolean)
      .slice(0, 5);
  }
  if (typeof v === "string" && v.trim()) {
    return v
      .split(/\n|(?:^|\s)\d+\.\s|•/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5);
  }
  return [];
}

/** Accepts the various shapes n8n commonly returns and maps to DealAnalysis. */
export function normalizeAnalysis(raw: unknown): DealAnalysis {
  let root: unknown = raw;
  if (Array.isArray(root)) root = root[0];
  if (root && typeof root === "object") {
    const r = root as Record<string, unknown>;
    if (r["json"] && typeof r["json"] === "object") root = r["json"];
  }
  if (root && typeof root === "object") {
    const r = root as Record<string, unknown>;
    for (const key of ["data", "result", "analysis", "output"]) {
      const nested = r[key];
      if (nested && typeof nested === "object" && !Array.isArray(nested)) {
        root = nested;
        break;
      }
    }
  }

  if (!root || typeof root !== "object") {
    throw new Error("The analysis service returned an unexpected response.");
  }
  const d = root as Record<string, unknown>;

  return {
    propertyName: str(pick(d, ["propertyName", "property_name", "property", "name"])),
    location: str(pick(d, ["location", "address", "market", "city"])),
    purchasePrice: str(pick(d, ["purchasePrice", "purchase_price", "price", "askingPrice"])),
    capRate: str(pick(d, ["capRate", "cap_rate", "cap"])),
    noi: str(pick(d, ["noi", "NOI", "netOperatingIncome", "net_operating_income"])),
    occupancy: str(pick(d, ["occupancy", "occupancyRate", "occupancy_rate"])),
    yearBuilt: str(pick(d, ["yearBuilt", "year_built", "vintage"])),
    irr: optional(pick(d, ["irr", "IRR", "projectedIRR", "projected_irr"])),
    equityMultiple: optional(pick(d, ["equityMultiple", "equity_multiple", "em", "moic"])),
    risks: normalizeRisks(pick(d, ["risks", "topRisks", "top_risks", "top5Risks", "keyRisks"])),
    summary: str(
      pick(d, ["summary", "investmentSummary", "investment_summary", "analysis"]),
      "No investment summary was returned.",
    ),
    recommendation: normalizeRecommendation(
      pick(d, ["recommendation", "overallRecommendation", "overall_recommendation", "verdict"]),
    ),
  };
}

export async function analyzeDeal(file: File): Promise<DealAnalysis> {
  if (!ANALYSIS_WEBHOOK_URL || ANALYSIS_WEBHOOK_URL.startsWith("PASTE_YOUR")) {
    throw new Error(
      "The analysis endpoint isn't configured yet. Add your webhook URL to continue.",
    );
  }

  let response: Response;
  try {
    const body = new FormData();
    body.append("file", file, file.name);
    body.append("data", file, file.name); // n8n binary field aliases
    body.append("filename", file.name);
    response = await fetch(ANALYSIS_WEBHOOK_URL, { method: "POST", body });
  } catch {
    throw new Error(
      "We couldn't reach the analysis service. Check your connection and try again.",
    );
  }

  if (!response.ok) {
    throw new Error(
      `The analysis service returned an error (${response.status}). Please try again in a moment.`,
    );
  }

  const text = await response.text();
  if (!text.trim()) throw new Error("The analysis service returned an empty response.");

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("The analysis service returned a response we couldn't read.");
  }

  return normalizeAnalysis(parsed);
}