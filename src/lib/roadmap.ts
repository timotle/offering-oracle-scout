import { z } from "zod";
import { serviceFailure, webhook } from "./config";
import type { Cell } from "./csv";
import { isReport, type Report } from "./deal-analysis";

// ---------- Chat with the OM ----------
export const CHAT_URL = webhook("dealscreen-chat");
export type ChatTurn = { role: "user" | "assistant"; content: string };
export type ChatAnswer = {
  ok: true; question: string; answer: string;
  status: "Verified" | "Partly verified" | "Not in OM" | "Unverified";
  citations: { page: number; quote: string }[]; unverifiedNumbers: number[];
};
const chatSchema = z.object({
  ok: z.literal(true), question: z.string(), answer: z.string(),
  status: z.enum(["Verified", "Partly verified", "Not in OM", "Unverified"]),
  citations: z.array(z.object({ page: z.number(), quote: z.string() })), unverifiedNumbers: z.array(z.number()),
});

async function postJson(url: string, body: unknown, timeoutMs: number, what: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response: Response;
    try { response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: controller.signal }); }
    catch { throw new Error(controller.signal.aborted ? `The ${what} took too long. Please try again.` : `We couldn’t reach the ${what} service. Check your connection and try again.`); }
    let raw: unknown;
    try { raw = await response.json(); } catch { throw new Error(response.ok ? `The ${what} service returned a response we couldn’t read.` : serviceFailure(response.status, what)); }
    if (!response.ok || (raw && typeof raw === "object" && "ok" in raw && raw.ok === false)) {
      throw new Error(raw && typeof raw === "object" && "error" in raw && typeof raw.error === "string" ? raw.error : serviceFailure(response.status, what));
    }
    return raw;
  } finally { clearTimeout(timer); }
}

export async function askOm(question: string, pages: string[], fileName: string, history: ChatTurn[]): Promise<ChatAnswer> {
  const q = question.trim();
  if (!q) throw new Error("Type a question first.");
  if (q.length > 600) throw new Error("Keep questions under 600 characters.");
  const raw = await postJson(CHAT_URL, { question: q, pages, fileName, history: history.slice(-6) }, 120_000, "chat");
  if (!chatSchema.safeParse(raw).success) throw new Error("The chat service returned an incomplete answer.");
  return raw as ChatAnswer;
}

// ---------- Compare deals (kept in this browser) ----------
export const COMPARE_KEY = "dealscreen.compare.v1";
export const MAX_COMPARE = 6;
export type StoredLike = Pick<Storage, "getItem" | "setItem">;
const browserStorage = (): StoredLike | null => (typeof localStorage === "undefined" ? null : localStorage);

export function loadComparison(storage: StoredLike | null = browserStorage()): Report[] {
  try { const v = JSON.parse(storage?.getItem(COMPARE_KEY) ?? "[]"); return Array.isArray(v) ? v.filter(isReport) : []; } catch { return []; }
}
/** False when the browser refuses to store it (private window or full storage); the list still works until the page closes. */
export function saveComparison(reports: Report[], storage: StoredLike | null = browserStorage()): boolean {
  try { storage?.setItem(COMPARE_KEY, JSON.stringify(reports.slice(0, MAX_COMPARE))); return storage !== null; } catch { return false; }
}
export const reportKey = (r: Report) => `${r.meta.fileName}|${r.meta.processedAt}`;
/** Same deal = same file and property name, even if analyzed again. */
export const sameDeal = (a: { fileName: string; name: string }, b: { fileName: string; name: string }) => a.fileName.toLowerCase() === b.fileName.toLowerCase() && a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
const dealOf = (r: Report) => ({ fileName: r.meta.fileName, name: r.property.name });
export function addToComparison(list: Report[], report: Report): Report[] {
  return [report, ...list.filter(r => reportKey(r) !== reportKey(report) && !sameDeal(dealOf(r), dealOf(report)))].slice(0, MAX_COMPARE);
}

/** For each core metric, the index of the deal with the best verified value (higher is better, except price per unit). */
export function bestByMetric(reports: Report[]): Record<string, number | null> {
  const ids = ["noi", "capRate", "irr", "dscr", "occupancy", "pricePerUnit"];
  const out: Record<string, number | null> = {};
  for (const id of ids) {
    let best: number | null = null; let bestVal = 0;
    reports.forEach((r, i) => {
      const m = r.coreMetrics.find(x => x.id === id);
      if (!m || m.status !== "Verified" || typeof m.raw !== "number") return;
      const better = best === null || (id === "pricePerUnit" ? m.raw < bestVal : m.raw > bestVal);
      if (better) { best = i; bestVal = m.raw; }
    });
    out[id] = reports.length > 1 ? best : null;
  }
  return out;
}

/** The built-in fictional report. A real analysis carries the name of the AI model that read it. */
export const isSample = (r: Report) => r.meta.model === "saved extraction";

export const COMPARE_METRICS: [string, string][] = [["noi", "NOI (trailing)"], ["capRate", "Cap rate"], ["irr", "IRR"], ["dscr", "DSCR"], ["occupancy", "Occupancy"], ["pricePerUnit", "Price per unit"]];
/** One row per metric and one column per deal. Verified numbers stay numbers, so formulas work in Excel. */
export function comparisonRows(reports: Report[]): Cell[][] {
  const units: Record<string, string> = { noi: "$", capRate: "%", irr: "%", dscr: "x", occupancy: "%", pricePerUnit: "$" };
  const metric = (r: Report, id: string) => r.coreMetrics.find(m => m.id === id);
  return [
    ["", "Unit", ...reports.map(r => `${r.property.name}${isSample(r) ? " (fictional sample)" : ""}`)],
    ["Recommendation", "", ...reports.map(r => r.recommendation)],
    ...COMPARE_METRICS.flatMap(([id, label]): Cell[][] => [
      [label, units[id], ...reports.map(r => { const m = metric(r, id); return m?.status === "Verified" && typeof m.raw === "number" ? Math.round(m.raw * 100) / 100 : m?.value ?? ""; })],
      [`${label}: source`, "", ...reports.map(r => { const m = metric(r, id); if (!m) return ""; const pages = [...new Set(m.evidence.flatMap(e => (e.page === null ? [] : [e.page])))]; return `${m.sourceType}${pages.length ? `, p. ${pages.join(", ")}` : ""}`; })],
    ]),
    ...([["Location", "location"], ["Asset type", "assetType"], ["Units", "units"], ["Year built", "yearBuilt"], ["Asking price", "askingPrice"]] as const).map(([label, key]): Cell[] => [label, "", ...reports.map(r => r.property[key])]),
    ["High risks", "", ...reports.map(r => r.risks.filter(x => x.severity === "High").length)],
    ["Conflicts in the OM", "", ...reports.map(r => (r.checks ? r.checks.filter(c => c.status === "Conflict").length : "Not checked"))],
    ["File", "", ...reports.map(r => r.meta.fileName)],
  ];
}

// ---------- Team pipeline ----------
export const PIPELINE_URL = webhook("dealscreen-pipeline");
export const TEAM_KEY = "dealscreen.team.v1";
export type PipelineDeal = {
  id: string; savedAt: string; updatedAt: string; savedBy: string; stage: string; fileName: string;
  notes: { at: string; by: string; text: string }[];
  property: Report["property"]; recommendation: string; recommendationRationale: string;
  coreMetrics: { id: string; label: string; value: string; sourceType: string; raw: number | null }[];
  topRisks: { title: string; severity: string }[];
};
export type PipelineState = { stages: string[]; deals: PipelineDeal[] };
export const isValidTeamCode = (code: string) => /^[A-Za-z0-9_-]{6,40}$/.test(code);

/** Saves a report to the team pipeline unless the same deal is already there. */
export async function saveDealOnce(report: Report, team: { code: string; name?: string }): Promise<{ saved: true } | { saved: false; stage: string }> {
  const current = await pipelineRequest({ action: "list", teamCode: team.code });
  const existing = current.deals.find(d => sameDeal({ fileName: d.fileName, name: d.property.name }, { fileName: report.meta.fileName, name: report.property.name }));
  if (existing) return { saved: false, stage: existing.stage };
  await pipelineRequest({ action: "save", teamCode: team.code, savedBy: team.name ?? "", deal: report });
  return { saved: true };
}
export async function pipelineRequest(body: { action: "list" | "save" | "update" | "delete"; teamCode: string; savedBy?: string; deal?: Report; id?: string; stage?: string; note?: string }): Promise<PipelineState> {
  if (!isValidTeamCode(body.teamCode)) throw new Error("Team code must be 6-40 letters, numbers, - or _.");
  const raw = await postJson(PIPELINE_URL, body, 30_000, "pipeline") as Partial<PipelineState>;
  if (!Array.isArray(raw.deals) || !Array.isArray(raw.stages)) throw new Error("The pipeline service returned an incomplete response.");
  return { stages: raw.stages, deals: raw.deals };
}
