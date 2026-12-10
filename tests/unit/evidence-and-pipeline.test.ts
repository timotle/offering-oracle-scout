import { expect, test } from "bun:test";
import { ALL_TYPES, filterEvidence, getEvidenceRows } from "../../src/lib/deal-analysis";
import { isValidTeamCode, sameDeal } from "../../src/lib/roadmap";
import { sampleReport } from "../fixtures";

const rows = getEvidenceRows({ ...sampleReport, risks: [{ title: "Rent growth", severity: "High", explanation: "Assumes 7% growth", evidence: [{ page: 3, quote: "rent growth of 7.0%" }] }] });

test("empty search with All types shows every evidence row", () => {
  expect(filterEvidence(rows, "", ALL_TYPES)).toHaveLength(rows.length);
});
test("search is case-insensitive and matches labels, values and quotes", () => {
  expect(filterEvidence(rows, "CAP RATE").map(r => r.label)).toEqual(["Cap rate"]);
  expect(filterEvidence(rows, "7.0%").map(r => r.label)).toEqual(["Rent growth"]);
});
test("every word must match", () => {
  expect(filterEvidence(rows, "rent growth")).toHaveLength(1);
  expect(filterEvidence(rows, "rent nothing")).toHaveLength(0);
});
test("the type filter combines with the search", () => {
  expect(filterEvidence(rows, "", "Risk").map(r => r.category)).toEqual(["Risk"]);
  expect(filterEvidence(rows, "cap", "Risk")).toHaveLength(0);
});
test("same deal means same file and property name, ignoring case and spaces", () => {
  expect(sameDeal({ fileName: "OM.pdf", name: " Stonegate Commons" }, { fileName: "om.pdf", name: "stonegate commons" })).toBe(true);
  expect(sameDeal({ fileName: "om.pdf", name: "Stonegate" }, { fileName: "om-v2.pdf", name: "Stonegate" })).toBe(false);
});
test("team codes are 6-40 letters, numbers, dashes or underscores", () => {
  for (const ok of ["123456", "cbre-acq-team", "West_Coast_2026"]) expect(isValidTeamCode(ok)).toBe(true);
  for (const bad of ["abc", "has space", "a".repeat(41), "émoji!"]) expect(isValidTeamCode(bad)).toBe(false);
});
