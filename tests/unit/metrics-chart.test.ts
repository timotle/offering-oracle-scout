import { describe, expect, test } from "bun:test";
import { buildSnapshot, verifiedNumber } from "../../src/lib/metrics-chart";
import cedar from "../data/cedar-report.json";
import stonegate from "../data/stonegate-report.json";
import type { Metric } from "../../src/lib/deal-analysis";

describe("deal snapshot chart data", () => {
  test("priced deal draws every bar from verified values", () => {
    const s = buildSnapshot(stonegate.coreMetrics as Metric[]);
    expect(s.occupancy).toBe(97.5);
    const byId = Object.fromEntries(s.bars.map(b => [b.id, b]));
    expect(byId.capRate!.fill).toBeCloseTo(0.65);
    expect(byId.dscr!.fill).toBeCloseTo(0.6);
    expect(byId.dscr!.marker!.at).toBeCloseTo(0.5);
    expect(byId.irr!.fill).toBeCloseTo(0.44);
  });

  test("unpriced deal draws nothing it cannot verify and keeps the gap labels", () => {
    const s = buildSnapshot(cedar.coreMetrics as Metric[]);
    expect(s.occupancy).toBe(94);
    for (const b of s.bars) { expect(b.value).toBeNull(); expect(b.fill).toBe(0); }
    expect(s.bars.map(b => b.display)).toEqual(["Unpriced", "External Reference", "Not Found"]);
  });

  test("missing occupancy gives no arc", () => {
    const metrics = (cedar.coreMetrics as Metric[]).map(m => m.id === "occupancy" ? { ...m, value: "Not Found", raw: null, sourceType: "Missing" as const, status: "Not Found" as const } : m);
    const s = buildSnapshot(metrics);
    expect(s.occupancy).toBeNull();
    expect(s.occupancyDisplay).toBe("Not Found");
  });

  test("values past the scale are clamped, and unverified numbers are ignored", () => {
    const base: Metric = { id: "dscr", label: "DSCR", value: "4x", raw: 4, sourceType: "Calculated", status: "Verified", evidence: [] };
    expect(buildSnapshot([base]).bars.find(b => b.id === "dscr")!.fill).toBe(1);
    expect(verifiedNumber({ ...base, status: "Not Found" })).toBeNull();
    expect(verifiedNumber({ ...base, raw: "1.4" })).toBe(1.4);
    expect(verifiedNumber({ ...base, raw: "n/a" })).toBeNull();
  });
});
