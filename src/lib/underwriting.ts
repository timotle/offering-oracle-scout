// Deterministic underwriting. No AI: every result is worked out here from the assumptions on screen.
import type { Report } from "./deal-analysis";
import type { Cell } from "./csv";

export type Assumptions = {
  price: number; noi: number; noiGrowth: number; holdYears: number; exitCap: number;
  closingCosts: number; sellingCosts: number; ltv: number; rate: number; amortYears: number; reserves: number;
};
export type AssumptionKey = keyof Assumptions;
export type Origin = { from: "OM"; page: number | null; proForma?: true } | { from: "Default"; rule?: string } | { from: "You" };

/** Label, unit, allowed range. Percentages are entered as 6.5, not 0.065. */
export const FIELDS: Record<AssumptionKey, { label: string; unit: "$" | "%" | "years"; min: number; max: number; hint?: string }> = {
  price: { label: "Purchase price", unit: "$", min: 1, max: 1e11 },
  noi: { label: "Year 1 NOI", unit: "$", min: 1, max: 1e10 },
  noiGrowth: { label: "NOI growth per year", unit: "%", min: -20, max: 20 },
  holdYears: { label: "Hold period", unit: "years", min: 1, max: 15 },
  exitCap: { label: "Exit cap rate", unit: "%", min: 1, max: 20 },
  closingCosts: { label: "Closing costs", unit: "%", min: 0, max: 10, hint: "of price" },
  sellingCosts: { label: "Selling costs", unit: "%", min: 0, max: 10, hint: "of sale price" },
  ltv: { label: "Loan to value", unit: "%", min: 0, max: 90 },
  rate: { label: "Interest rate", unit: "%", min: 0, max: 20 },
  amortYears: { label: "Amortization", unit: "years", min: 0, max: 40, hint: "0 = interest only" },
  reserves: { label: "Capital reserves per year", unit: "$", min: 0, max: 1e9 },
};
export const KEYS = Object.keys(FIELDS) as AssumptionKey[];

const verified = (report: Report, id: string) => {
  const m = report.coreMetrics.find(x => x.id === id && x.status === "Verified");
  return m && typeof m.raw === "number" ? { value: m.raw, page: m.evidence[0]?.page ?? null } : null;
};
/** "$18,000,000" or "$18 million" -> 18000000. Facts carry only their printed text. */
const amount = (text: string) => {
  const m = /^\$?\s*([\d,]+(?:\.\d+)?)\s*(million|mm|m|thousand|k)?\s*%?$/i.exec(text.trim());
  if (!m) return NaN;
  const unit = m[2]?.toLowerCase();
  return Number(m[1]!.replace(/,/g, "")) * (!unit ? 1 : unit.startsWith("m") ? 1e6 : 1e3);
};
const fact = (report: Report, id: string) => {
  const f = report.otherFacts.find(x => x.id === id && x.status === "Verified");
  const n = f ? amount(f.value) : NaN;
  return f && Number.isFinite(n) ? { value: n, page: f.evidence[0]?.page ?? null } : null;
};
export const proFormaNoi = (report: Report) => fact(report, "projectedNoi") ?? fact(report, "proFormaNoi");

/** Starting point for a deal: verified OM values where there are any, plain defaults for the rest, and nothing at all for an unknown price or NOI. */
export function startingAssumptions(report: Report): { values: Partial<Assumptions>; origins: Partial<Record<AssumptionKey, Origin>> } {
  const values: Partial<Assumptions> = { noiGrowth: 3, holdYears: 5, exitCap: 6, closingCosts: 1, sellingCosts: 2, ltv: 60, rate: 6, amortYears: 30, reserves: 0 };
  const origins: Partial<Record<AssumptionKey, Origin>> = {};
  for (const k of KEYS) if (values[k] !== undefined) origins[k] = { from: "Default" };
  const price = fact(report, "askingPrice"), noi = verified(report, "noi"), units = fact(report, "units");
  if (price && price.value > 0) { values.price = price.value; origins.price = { from: "OM", page: price.page }; }
  if (noi && noi.value > 0) { values.noi = noi.value; origins.noi = { from: "OM", page: noi.page }; }
  if (units && units.value > 0) { values.reserves = Math.round(units.value * 250); origins.reserves = { from: "Default", rule: "$250 a unit" }; }
  // Exit half a point above the going-in cap rate, the usual cautious convention.
  if (values.price && values.noi) { values.exitCap = Math.min(20, Math.max(1, Math.round((values.noi / values.price * 100 + 0.5) * 4) / 4)); origins.exitCap = { from: "Default", rule: "0.5 points above today’s cap rate" }; }
  return { values, origins };
}

export function problemWith(key: AssumptionKey, value: number | undefined): string | null {
  const f = FIELDS[key];
  if (value === undefined || !Number.isFinite(value)) return "Enter a number.";
  if (value < f.min || value > f.max) return `Use ${f.min.toLocaleString("en-US")} to ${f.max.toLocaleString("en-US")}.`;
  if ((key === "holdYears" || key === "amortYears") && !Number.isInteger(value)) return "Use whole years.";
  return null;
}
export const isComplete = (a: Partial<Assumptions>): a is Assumptions => KEYS.every(k => problemWith(k, a[k]) === null);

/** Yearly IRR in percent. Null when the series has no single answer (no outflow first, or more than one sign change). */
export function irr(flows: number[]): number | null {
  const signs = flows.filter(v => v !== 0).map(Math.sign);
  if (!(flows[0]! < 0) || signs.filter((s, i) => i > 0 && s !== signs[i - 1]).length !== 1) return null;
  const npv = (r: number) => flows.reduce((sum, v, t) => sum + v / Math.pow(1 + r, t), 0);
  let lo = -0.99, hi = 1;
  while (npv(hi) > 0 && hi < 1e4) hi *= 2;
  if (npv(lo) < 0 || npv(hi) > 0) return null;
  for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (npv(mid) > 0) lo = mid; else hi = mid; }
  return ((lo + hi) / 2) * 100;
}
/** Twelve monthly payments per $1 of loan. */
export function loanConstant(ratePct: number, amortYears: number): number {
  const r = ratePct / 100 / 12, n = amortYears * 12;
  if (!n) return ratePct / 100;
  return 12 * (r ? r / (1 - Math.pow(1 + r, -n)) : 1 / n);
}
export function loanBalance(loan: number, ratePct: number, amortYears: number, afterYears: number): number {
  if (!amortYears) return loan;
  if (afterYears >= amortYears) return 0;
  const r = ratePct / 100 / 12, n = amortYears * 12, k = afterYears * 12;
  return r ? loan * (Math.pow(1 + r, n) - Math.pow(1 + r, k)) / (Math.pow(1 + r, n) - 1) : loan * (1 - k / n);
}

export type YearRow = { year: number; noi: number; reserves: number; debtService: number; cashFlow: number };
export type Result = {
  loan: number; equity: number; goingInCap: number; debtYield: number | null; dscr: number | null; minDscr: number | null; cashOnCash: number;
  years: YearRow[]; exit: { noi: number; price: number; sellingCosts: number; loanPayoff: number; net: number };
  unlevered: number[]; levered: number[]; unleveredIrr: number | null; leveredIrr: number | null; equityMultiple: number;
};
export function underwrite(a: Assumptions): Result {
  const loan = a.price * a.ltv / 100;
  const costs = a.price * a.closingCosts / 100;
  const equity = a.price + costs - loan;
  const debtService = loan * loanConstant(a.rate, a.amortYears);
  const noiIn = (year: number) => a.noi * Math.pow(1 + a.noiGrowth / 100, year - 1);
  const years: YearRow[] = Array.from({ length: a.holdYears }, (_, i) => {
    const year = i + 1, noi = noiIn(year);
    // A loan that amortizes in fewer years than the hold is paid off by then.
    const paid = a.amortYears && year > a.amortYears ? 0 : debtService;
    return { year, noi, reserves: a.reserves, debtService: paid, cashFlow: noi - a.reserves - paid };
  });
  // Sale at the end of the hold, priced on the next year's NOI.
  const exitNoi = noiIn(a.holdYears + 1), exitPrice = exitNoi / (a.exitCap / 100);
  const sellingCosts = exitPrice * a.sellingCosts / 100, loanPayoff = loanBalance(loan, a.rate, a.amortYears, a.holdYears);
  const net = exitPrice - sellingCosts - loanPayoff;
  const last = (i: number) => i === years.length - 1;
  const unlevered = [-(a.price + costs), ...years.map((y, i) => y.noi - y.reserves + (last(i) ? exitPrice - sellingCosts : 0))];
  const levered = [-equity, ...years.map((y, i) => y.cashFlow + (last(i) ? net : 0))];
  const cover = years.filter(y => y.debtService > 0).map(y => y.noi / y.debtService);
  return {
    loan, equity, goingInCap: a.noi / a.price * 100, debtYield: loan ? a.noi / loan * 100 : null,
    dscr: cover[0] ?? null, minDscr: cover.length ? Math.min(...cover) : null, cashOnCash: years[0]!.cashFlow / equity * 100,
    years, exit: { noi: exitNoi, price: exitPrice, sellingCosts, loanPayoff, net },
    unlevered, levered, unleveredIrr: irr(unlevered), leveredIrr: irr(levered), equityMultiple: levered.slice(1).reduce((s, v) => s + v, 0) / equity,
  };
}

/**
 * The highest price, in whole dollars, that still reaches a levered IRR target with every other assumption held.
 * At a fixed return the value of the deal is a straight line in the price, so this is solved directly, not by trial.
 * Null when no positive price reaches it, or when the cash flows at that price have no single IRR.
 */
export function priceForIrr(a: Omit<Assumptions, "price">, target: number): number | null {
  const one = underwrite({ ...a, price: 1 }), today = (v: number, year: number) => v / Math.pow(1 + target / 100, year);
  // Income side, which does not depend on the price.
  const income = one.years.reduce((sum, y) => sum + today(y.noi - y.reserves, y.year), 0) + today(one.exit.price - one.exit.sellingCosts, a.holdYears);
  // Cost of each $1 of price: equity now, then loan payments and the payoff.
  const cost = one.equity + one.years.reduce((sum, y) => sum + today(y.debtService, y.year), 0) + today(one.exit.loanPayoff, a.holdYears);
  const price = Math.floor(income / cost);
  if (!(price >= 1)) return null;
  const check = irr(underwrite({ ...a, price }).levered);
  return check !== null && Math.abs(check - target) < 0.01 ? price : null;
}
/** The highest price whose loan is still covered at the target DSCR in year 1. */
export function priceForDscr(a: Omit<Assumptions, "price">, target: number): number | null {
  const perDollar = a.ltv / 100 * loanConstant(a.rate, a.amortYears);
  return perDollar > 0 ? Math.floor(a.noi / (target * perDollar)) : null;
}

export const SCENARIOS = [
  { name: "Downside", noi: -5, growth: -1, exitCap: 0.5 },
  { name: "Base", noi: 0, growth: 0, exitCap: 0 },
  { name: "Upside", noi: 5, growth: 1, exitCap: -0.5 },
] as const;
export const applyScenario = (a: Assumptions, s: (typeof SCENARIOS)[number]): Assumptions => ({ ...a, noi: a.noi * (1 + s.noi / 100), noiGrowth: a.noiGrowth + s.growth, exitCap: Math.max(0.5, a.exitCap + s.exitCap) });

export type Grid = { title: string; rowLabel: string; colLabel: string; rows: number[]; cols: number[]; cells: (number | null)[][]; baseRow: number; baseCol: number };
const steps = (base: number, step: number, min: number, max: number) => [-2, -1, 0, 1, 2].map(i => Math.round((base + i * step) * 1e6) / 1e6).filter(v => v >= min && v <= max);
/** Levered IRR for a range of prices and exit cap rates. */
export function irrGrid(a: Assumptions): Grid {
  const rows = [-10, -5, 0, 5, 10].map(p => a.price * (1 + p / 100)), cols = steps(a.exitCap, 0.5, 0.5, 25);
  return { title: "Levered IRR", rowLabel: "Purchase price", colLabel: "Exit cap rate", rows, cols, cells: rows.map(price => cols.map(exitCap => underwrite({ ...a, price, exitCap }).leveredIrr)), baseRow: 2, baseCol: cols.indexOf(a.exitCap) };
}
/** Year 1 debt coverage for a range of interest rates and loan sizes. */
export function dscrGrid(a: Assumptions): Grid {
  const rows = steps(a.rate, 0.5, 0, 25), cols = steps(a.ltv, 5, 5, 95);
  return { title: "Year 1 DSCR", rowLabel: "Interest rate", colLabel: "Loan to value", rows, cols, cells: rows.map(rate => cols.map(ltv => underwrite({ ...a, rate, ltv }).dscr)), baseRow: rows.indexOf(a.rate), baseCol: cols.indexOf(a.ltv) };
}

const describe = (o: Origin | undefined) => (!o ? "" : o.from === "OM" ? `From the OM${o.proForma ? "’s pro forma" : ""}${o.page === null ? "" : `, page ${o.page}`}` : o.from === "You" ? "Entered by you" : o.rule ? `Default: ${o.rule}` : "Default assumption");
export function modelRows(name: string, a: Assumptions, origins: Partial<Record<AssumptionKey, Origin>>): Cell[][] {
  const r = underwrite(a), round = (n: number | null, d = 2) => (n === null ? "n/a" : Math.round(n * 10 ** d) / 10 ** d);
  return [
    [name], ["Worked out from the assumptions below. Not a forecast or investment advice."], [],
    ["Assumption", "Value", "Unit", "Source"], ...KEYS.map((k): Cell[] => [FIELDS[k].label, a[k], FIELDS[k].unit, describe(origins[k])]), [],
    ["Result", "Value"], ["Levered IRR %", round(r.leveredIrr)], ["Unlevered IRR %", round(r.unleveredIrr)], ["Equity multiple", round(r.equityMultiple)], ["Year 1 cash-on-cash %", round(r.cashOnCash)], ["Year 1 DSCR", round(r.dscr)], ["Going-in cap rate %", round(r.goingInCap)], ["Loan", round(r.loan, 0)], ["Equity", round(r.equity, 0)], [],
    ["Year", "NOI", "Reserves", "Debt service", "Cash flow", "Net sale proceeds", "Levered cash flow"],
    [0, null, null, null, null, null, round(r.levered[0]!, 0)],
    ...r.years.map((y, i): Cell[] => [y.year, round(y.noi, 0), round(-y.reserves, 0), round(-y.debtService, 0), round(y.cashFlow, 0), i === r.years.length - 1 ? round(r.exit.net, 0) : null, round(r.levered[i + 1]!, 0)]),
  ];
}
export const underwritingKey = (report: Report) => `dealscreen.underwriting.v1|${report.meta.fileName}|${report.property.name}|${report.property.askingPrice}|${report.meta.pageCount}`.toLowerCase();
export { describe as describeOrigin };
