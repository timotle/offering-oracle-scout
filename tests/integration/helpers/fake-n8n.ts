// An in-memory stand-in for the three n8n webhooks, so integration tests never call
// the real n8n or OpenAI. Install it with installFakeN8n() and restore fetch afterwards.
import { ANALYZE_URL } from "../../../src/lib/deal-analysis";
import { CHAT_URL, PIPELINE_URL, type PipelineDeal } from "../../../src/lib/roadmap";
import cedar from "../../data/cedar-report.json";
import stonegate from "../../data/stonegate-report.json";

export const STAGES = ["New", "Screening", "Diligence", "Offer", "Passed"];
export type FakeN8n = { calls: { url: string; body: any }[]; teams: Record<string, PipelineDeal[]>; failNext: (status: number, error: string) => void };

export function installFakeN8n(): FakeN8n {
  const state: FakeN8n & { failure: { status: number; error: string } | null } = {
    calls: [], teams: {}, failure: null,
    failNext(status, error) { state.failure = { status, error }; },
  };
  let id = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    state.calls.push({ url, body });
    if (state.failure) { const f = state.failure; state.failure = null; return Response.json({ ok: false, error: f.error }, { status: f.status }); }
    if (url === ANALYZE_URL) return Response.json(String(body.fileName).includes("cedar") ? cedar : stonegate);
    if (url === CHAT_URL) {
      const q = String(body.question).toLowerCase();
      if (q.includes("abatement")) return Response.json({ ok: true, question: body.question, answer: "The anchor retail tenant receives 9 months of base rent abatement.", status: "Verified", citations: [{ page: 4, quote: "The anchor retail tenant receives 9 months of base rent abatement." }], unverifiedNumbers: [] });
      return Response.json({ ok: true, question: body.question, answer: "The memorandum does not cover this.", status: "Not in OM", citations: [], unverifiedNumbers: [] });
    }
    if (url === PIPELINE_URL) {
      const list = (state.teams[body.teamCode] ??= []);
      const now = new Date().toISOString();
      if (body.action === "save") {
        const d = body.deal;
        list.push({ id: `d${++id}`, savedAt: now, updatedAt: now, savedBy: body.savedBy ?? "", stage: "New", fileName: d.meta.fileName, notes: [], property: d.property, recommendation: d.recommendation, recommendationRationale: d.recommendationRationale, coreMetrics: d.coreMetrics.map((m: any) => ({ id: m.id, label: m.label, value: m.value, sourceType: m.sourceType, raw: m.raw ?? null })), topRisks: d.risks.slice(0, 5).map((r: any) => ({ title: r.title, severity: r.severity })) });
      }
      if (body.action === "update") {
        const d = list.find(x => x.id === body.id);
        if (!d) return Response.json({ ok: false, error: "Deal not found." }, { status: 404 });
        if (body.stage) d.stage = body.stage;
        if (body.note) d.notes.push({ at: now, by: body.savedBy ?? "", text: body.note });
      }
      if (body.action === "delete") state.teams[body.teamCode] = list.filter(x => x.id !== body.id);
      return Response.json({ stages: STAGES, deals: state.teams[body.teamCode] });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
  return state;
}
