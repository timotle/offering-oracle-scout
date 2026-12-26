import { expect, test } from "bun:test";
import cedar from "../data/cedar-report.json";
import stonegate from "../data/stonegate-report.json";
import harbor from "../../src/data/sample-report.json";
import { parseReport } from "../../src/lib/deal-analysis";
import { SCENARIOS, applyScenario, dscrGrid, irr, irrGrid, isComplete, loanBalance, loanConstant, modelRows, priceForDscr, priceForIrr, problemWith, proFormaNoi, startingAssumptions, underwrite, underwritingKey, type Assumptions } from "../../src/lib/underwriting";

const base: Assumptions = { price: 10_000_000, noi: 600_000, noiGrowth: 3, holdYears: 5, exitCap: 6, closingCosts: 1, sellingCosts: 2, ltv: 60, rate: 6, amortYears: 30, reserves: 0 };

test("IRR matches hand-checked series, and refuses series without one answer", () => {
  expect(irr([-100, 60, 60])!).toBeCloseTo(13.0662, 3);
  expect(irr([-6_000_000, 660_000, 660_000, 6_660_000])!).toBeCloseTo(11, 6);
  expect(irr([-100, 0, 0, 50])!).toBeCloseTo(-20.6299, 3);
  expect(irr([-100, 230, -132])).toBeNull();
  expect(irr([100, 50])).toBeNull();
  expect(irr([-100, -5])).toBeNull();
  expect(irr([-1, 500])!).toBeCloseTo(49_900, 0);
});
test("loan payments and balances match standard mortgage tables", () => {
  // $1,000,000 at 6% over 30 years is $5,995.51 a month, with $930,543.57 left after 5 years.
  expect(1_000_000 * loanConstant(6, 30) / 12).toBeCloseTo(5995.51, 2);
  expect(loanBalance(1_000_000, 6, 30, 5)).toBeCloseTo(930_543.57, 1);
  expect(loanConstant(6, 0)).toBeCloseTo(0.06, 12);
  expect(loanBalance(1_000_000, 6, 0, 5)).toBe(1_000_000);
  expect(loanConstant(0, 25)).toBeCloseTo(0.04, 12);
  expect(loanBalance(1_000_000, 6, 10, 10)).toBe(0);
});
test("an all-cash deal with flat income and the same exit cap earns its cap rate", () => {
  const r = underwrite({ ...base, noiGrowth: 0, closingCosts: 0, sellingCosts: 0, ltv: 0 });
  expect(r.leveredIrr!).toBeCloseTo(6, 6);
  expect(r.unleveredIrr!).toBeCloseTo(6, 6);
  expect(r.dscr).toBeNull();
  expect(r.debtYield).toBeNull();
  expect(r.equityMultiple).toBeCloseTo(1.3, 10);
});
test("the full model adds up", () => {
  const r = underwrite(base);
  expect(r.loan).toBe(6_000_000);
  expect(r.equity).toBe(4_100_000);
  expect(r.dscr!).toBeCloseTo(600_000 / (6_000_000 * 0.0719460630), 5);
  expect(r.exit.price).toBeCloseTo(600_000 * 1.03 ** 5 / 0.06, 4);
  expect(r.levered.at(-1)!).toBeCloseTo(r.years.at(-1)!.cashFlow + r.exit.price * 0.98 - r.exit.loanPayoff, 4);
  // The reported IRR sets the present value of the cash flows to zero.
  const rate = r.leveredIrr! / 100;
  expect(Math.abs(r.levered.reduce((s, v, t) => s + v / (1 + rate) ** t, 0))).toBeLessThan(0.01);
  // Borrowing at the unlevered return or below cannot lower the levered return, and the reverse.
  expect(r.leveredIrr! > r.unleveredIrr!).toBe(r.unleveredIrr! > 6);
});
test("a loan that is paid off during the hold stops costing money", () => {
  const r = underwrite({ ...base, amortYears: 3 });
  expect(r.years.map(y => y.debtService > 0)).toEqual([true, true, true, false, false]);
  expect(r.exit.loanPayoff).toBe(0);
});
test("the solved prices reach their targets", () => {
  const { price: _price, ...rest } = base;
  const p = priceForIrr(rest, 12)!;
  expect(underwrite({ ...base, price: p }).leveredIrr!).toBeCloseTo(12, 2);
  expect(underwrite({ ...base, price: p * 1.01 }).leveredIrr!).toBeLessThan(12);
  const d = priceForDscr(rest, 1.25)!;
  expect(underwrite({ ...base, price: d }).dscr!).toBeCloseTo(1.25, 6);
  expect(underwrite({ ...base, price: d }).dscr!).toBeGreaterThanOrEqual(1.25);
  expect(underwrite({ ...base, price: p }).leveredIrr!).toBeGreaterThanOrEqual(12);
  expect(priceForDscr({ ...rest, ltv: 0 }, 1.25)).toBeNull();
});
test("sensitivity grids agree with the model at the marked cell and move the right way", () => {
  const g = irrGrid(base), d = dscrGrid(base), r = underwrite(base);
  expect(g.cells[g.baseRow]![g.baseCol]!).toBeCloseTo(r.leveredIrr!, 10);
  expect(d.cells[d.baseRow]![d.baseCol]!).toBeCloseTo(r.dscr!, 10);
  for (let i = 1; i < g.rows.length; i++) expect(g.cells[i]![0]!).toBeLessThan(g.cells[i - 1]![0]!);
  for (let j = 1; j < d.cols.length; j++) expect(d.cells[0]![j]!).toBeLessThan(d.cells[0]![j - 1]!);
  expect(underwrite(applyScenario(base, SCENARIOS[0])).leveredIrr!).toBeLessThan(r.leveredIrr!);
  expect(underwrite(applyScenario(base, SCENARIOS[2])).leveredIrr!).toBeGreaterThan(r.leveredIrr!);
});
test("starting values come from the OM with their page, and unknown ones stay empty", () => {
  const s = startingAssumptions(parseReport(stonegate));
  expect(s.values.price).toBe(18_000_000);
  expect(s.origins.price).toEqual({ from: "OM", page: 1 });
  expect(s.values.noi).toBe(1_170_000);
  expect(s.values.exitCap).toBe(7);
  expect(s.values.reserves).toBe(96 * 250);
  expect(s.origins.reserves).toEqual({ from: "Default", rule: "$250 a unit" });
  const c = startingAssumptions(parseReport(cedar));
  expect(c.values.price).toBeUndefined();
  expect(c.origins.price).toBeUndefined();
  expect(isComplete(c.values)).toBe(false);
  expect(proFormaNoi(parseReport(harbor))).toEqual({ value: 2_380_000, page: 2 });
});
test("bad inputs are explained", () => {
  expect(problemWith("ltv", 95)).toBe("Use 0 to 90.");
  expect(problemWith("exitCap", 0)).toBe("Use 1 to 20.");
  expect(problemWith("holdYears", 2.5)).toBe("Use whole years.");
  expect(problemWith("price", NaN)).toBe("Enter a number.");
  expect(problemWith("amortYears", 0)).toBeNull();
});
test("the download lists every assumption with its source", () => {
  const rows = modelRows("Stonegate", base, { price: { from: "OM", page: 1 }, ltv: { from: "You" } });
  expect(rows.find(r => r[0] === "Purchase price")).toEqual(["Purchase price", 10_000_000, "$", "From the OM, page 1"]);
  expect(rows.find(r => r[0] === "Loan to value")?.[3]).toBe("Entered by you");
  expect(rows.filter(r => typeof r[0] === "number")).toHaveLength(6);
});
test("a price is found even when cheaper prices have no single IRR", () => {
  // Found in review: falling income and heavy debt service, where trial and error stopped too early.
  const deal = { noi: 1_000_000, noiGrowth: -1, holdYears: 7, exitCap: 6, closingCosts: 1, sellingCosts: 2, ltv: 80, rate: 7, amortYears: 20, reserves: 0 };
  const p = priceForIrr(deal, 12)!;
  expect(p).toBeCloseTo(13_550_675, -2);
  expect(underwrite({ ...deal, price: p }).leveredIrr!).toBeCloseTo(12, 3);
  expect(priceForIrr({ ...deal, reserves: 5_000_000 }, 12)).toBeNull();
});
test("facts written in millions are read, and unrelated deals do not share saved assumptions", () => {
  const r = parseReport(stonegate);
  const priced = (value: string) => ({ ...r, property: { ...r.property, askingPrice: value }, otherFacts: r.otherFacts.map(f => (f.id === "askingPrice" ? { ...f, value } : f)) });
  expect(startingAssumptions(priced("$42.5 million")).values.price).toBe(42_500_000);
  expect(startingAssumptions(priced("Call for offers")).values.price).toBeUndefined();
  expect(underwritingKey(priced("$42.5 million"))).not.toBe(underwritingKey(r));
});
