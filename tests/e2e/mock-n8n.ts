// Routes the three n8n webhooks to in-memory fakes, so end-to-end tests never reach
// the real n8n or OpenAI. Each test gets its own fresh state.
import type { Page } from "@playwright/test";
import cedar from "../data/cedar-report.json" with { type: "json" };
import stonegate from "../data/stonegate-report.json" with { type: "json" };

export const STAGES = ["New", "Screening", "Diligence", "Offer", "Passed"];
export const PDF = {
  cedar: "tests/e2e/fixtures/cedar-junction.pdf",
  stonegate: "tests/e2e/fixtures/stonegate-commons.pdf",
};

type Options = { analyzeStatus?: number };

export async function mockN8n(page: Page, options: Options = {}) {
  const teams: Record<string, any[]> = {};
  let id = 0;
  const now = () => new Date().toISOString();

  function pipeline(b: any) {
    const list = (teams[b.teamCode] ??= []);
    if (b.action === "save") {
      const d = b.deal;
      list.push({
        id: `d${++id}`, savedAt: now(), updatedAt: now(), savedBy: b.savedBy ?? "", stage: "New",
        fileName: d.meta.fileName, notes: [], property: d.property,
        recommendation: d.recommendation, recommendationRationale: d.recommendationRationale,
        coreMetrics: d.coreMetrics.map((m: any) => ({ id: m.id, label: m.label, value: m.value, sourceType: m.sourceType, raw: m.raw ?? null })),
        topRisks: d.risks.slice(0, 5).map((r: any) => ({ title: r.title, severity: r.severity })),
      });
    }
    if (b.action === "update") {
      const d = list.find(x => x.id === b.id);
      if (b.stage) d.stage = b.stage;
      if (b.note) d.notes.push({ at: now(), by: b.savedBy ?? "", text: b.note });
    }
    if (b.action === "delete") teams[b.teamCode] = list.filter(x => x.id !== b.id);
    return { stages: STAGES, deals: teams[b.teamCode] };
  }

  function chat(b: any) {
    const q = String(b.question).toLowerCase();
    if (q.includes("concession") || q.includes("abatement"))
      return { ok: true, question: b.question, answer: "Yes. The anchor retail tenant receives 9 months of base rent abatement.", status: "Verified", citations: [{ page: 4, quote: "The anchor retail tenant receives 9 months of base rent abatement." }], unverifiedNumbers: [] };
    return { ok: true, question: b.question, answer: "The memorandum does not mention property taxes.", status: "Not in OM", citations: [], unverifiedNumbers: [] };
  }

  await page.route("https://dealscreenai-phi.vercel.app/**", async route => {
    const url = route.request().url();
    let body: any = {};
    try { body = JSON.parse(route.request().postData() ?? "{}"); } catch { /* multipart */ }
    if (url.includes("analyze")) {
      if (options.analyzeStatus && options.analyzeStatus !== 200)
        return route.fulfill({ status: options.analyzeStatus, json: { ok: false, error: "The analysis service is unavailable." } });
      return route.fulfill({ json: String(body.fileName ?? "").includes("cedar") ? cedar : stonegate });
    }
    if (url.includes("chat")) return route.fulfill({ json: chat(body) });
    if (url.includes("pipeline")) return route.fulfill({ json: pipeline(body) });
    return route.fulfill({ status: 404, json: { ok: false, error: "Unknown webhook" } });
  });
  return { teams };
}

export async function openApp(page: Page) {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  // Wait for hydration so the file input's change handler is attached.
  await page.getByRole("button", { name: /Analyze Deal/i }).waitFor();
  await page.waitForTimeout(500);
}

export async function analyze(page: Page, file: string) {
  await page.setInputFiles("input[type=file]", file);
  await page.getByRole("button", { name: /Analyze Deal/i }).click();
  await page.getByText("Screening complete").waitFor({ timeout: 30_000 });
}

export const nav = (page: Page, name: string) =>
  page.getByRole("navigation").getByRole("button", { name: new RegExp(name) }).click();

export const openTab = (page: Page, name: string) =>
  page.getByRole("tab", { name: new RegExp("^" + name) }).click();
