import { afterEach, beforeEach, expect, test } from "bun:test";
import { pipelineRequest, saveDealOnce } from "../../src/lib/roadmap";
import type { Report } from "../../src/lib/deal-analysis";
import cedarJson from "../data/cedar-report.json";
import stonegateJson from "../data/stonegate-report.json";
import { installFakeN8n, STAGES, type FakeN8n } from "./helpers/fake-n8n";

const cedar = cedarJson as unknown as Report;
const stonegate = stonegateJson as unknown as Report;
const originalFetch = globalThis.fetch;
let n8n: FakeN8n;
beforeEach(() => { n8n = installFakeN8n(); });
afterEach(() => { globalThis.fetch = originalFetch; });
const team = { code: "cbre-acq-team", name: "Jordan" };

test("a new team code opens an empty pipeline with all five stages", async () => {
  const state = await pipelineRequest({ action: "list", teamCode: team.code });
  expect(state.stages).toEqual(STAGES);
  expect(state.deals).toHaveLength(0);
});

test("a saved deal lands in New with its summary, and only the summary is sent", async () => {
  expect(await saveDealOnce(stonegate, team)).toEqual({ saved: true });
  const { deals } = await pipelineRequest({ action: "list", teamCode: team.code });
  expect(deals).toHaveLength(1);
  expect(deals[0]).toMatchObject({ stage: "New", savedBy: "Jordan", fileName: "stonegate-commons.pdf", recommendation: "Consider" });
  expect(deals[0].coreMetrics.find(m => m.id === "capRate")?.value).toBe("6.5%");
  const saveCall = n8n.calls.find(c => c.body.action === "save");
  expect(saveCall?.body.pages).toBeUndefined();
});

test("saving the same deal twice is blocked and reports its current stage", async () => {
  await saveDealOnce(stonegate, team);
  const [deal] = n8n.teams[team.code];
  await pipelineRequest({ action: "update", teamCode: team.code, id: deal.id, stage: "Diligence" });
  const again = { ...stonegate, meta: { ...stonegate.meta, processedAt: "2026-12-11T00:00:00Z" } };
  expect(await saveDealOnce(again, team)).toEqual({ saved: false, stage: "Diligence" });
  expect(n8n.teams[team.code]).toHaveLength(1);
});

test("a deal moves through every stage and keeps its notes in order", async () => {
  await saveDealOnce(stonegate, team);
  const id = n8n.teams[team.code][0].id;
  for (const stage of ["Screening", "Diligence", "Offer"]) {
    const state = await pipelineRequest({ action: "update", teamCode: team.code, savedBy: "Jordan", id, stage, note: `Moved to ${stage}` });
    expect(state.deals[0].stage).toBe(stage);
  }
  expect(n8n.teams[team.code][0].notes.map(n => n.text)).toEqual(["Moved to Screening", "Moved to Diligence", "Moved to Offer"]);
});

test("a passed deal can be deleted", async () => {
  await saveDealOnce(cedar, team);
  const id = n8n.teams[team.code][0].id;
  await pipelineRequest({ action: "update", teamCode: team.code, id, stage: "Passed" });
  const state = await pipelineRequest({ action: "delete", teamCode: team.code, id });
  expect(state.deals).toHaveLength(0);
});

test("each team code has its own board", async () => {
  await saveDealOnce(stonegate, team);
  await saveDealOnce(cedar, { code: "west-coast-team", name: "Sam" });
  expect((await pipelineRequest({ action: "list", teamCode: team.code })).deals.map(d => d.property.name)).toEqual(["Stonegate Commons"]);
  expect((await pipelineRequest({ action: "list", teamCode: "west-coast-team" })).deals.map(d => d.property.name)).toEqual(["Cedar Junction"]);
});

test("the same deal can be saved by two different teams", async () => {
  expect(await saveDealOnce(stonegate, team)).toEqual({ saved: true });
  expect(await saveDealOnce(stonegate, { code: "west-coast-team" })).toEqual({ saved: true });
});

test("service errors are shown to the user", async () => {
  n8n.failNext(500, "The pipeline is temporarily unavailable.");
  await expect(pipelineRequest({ action: "list", teamCode: team.code })).rejects.toThrow("The pipeline is temporarily unavailable.");
});

test("an invalid team code never reaches the service", async () => {
  await expect(saveDealOnce(stonegate, { code: "abc" })).rejects.toThrow(/Team code/);
  expect(n8n.calls).toHaveLength(0);
});
