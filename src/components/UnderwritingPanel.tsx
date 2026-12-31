import { useMemo, useState } from "react";
import { Download, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Report } from "@/lib/deal-analysis";
import { csvBlob } from "@/lib/csv";
import { deliverFile, reportFilename } from "@/lib/report-export";
import { FIELDS, KEYS, SCENARIOS, applyScenario, describeOrigin, dscrGrid, irrGrid, isComplete, modelRows, priceForDscr, priceForIrr, problemWith, proFormaNoi, startingAssumptions, underwrite, underwritingKey, type AssumptionKey, type Assumptions, type Grid, type Origin } from "@/lib/underwriting";
import { cn } from "@/lib/utils";

const usd = (n: number) => `${n < 0 ? "-" : ""}$${Math.abs(Math.round(n)).toLocaleString("en-US")}`;
const pct = (n: number | null, digits = 1) => (n === null ? "n/a" : `${n.toFixed(digits)}%`);
const times = (n: number | null, loan = 1) => (n === null ? (loan > 0 ? "No payments" : "No debt") : `${n.toFixed(2)}x`);
const show = (key: AssumptionKey, v: number | undefined) => (v === undefined ? "" : FIELDS[key].unit === "$" ? Math.round(v).toLocaleString("en-US") : String(Math.round(v * 1000) / 1000));
const parse = (s: string) => { const t = s.replace(/[$,%\s]/g, ""); return t === "" ? undefined : Number(t); };
type Typed = Partial<Record<AssumptionKey | "target", string>>;
// Keeps typed values when the browser refuses storage, until the page closes.
const memory = new Map<string, Typed>();

function load(key: string): Typed {
  const kept = memory.get(key);
  if (kept) return kept;
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    return v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([k, x]) => (k in FIELDS || k === "target") && typeof x === "string")) : {};
  } catch { return {}; }
}

function Sensitivity({ grid, format, good, caption }: { grid: Grid; format: (n: number | null) => string; good: (n: number) => boolean; caption: string }) {
  const money = grid.rowLabel === "Purchase price";
  return <div className="min-w-0"><h3 className="font-semibold text-navy">{grid.title}</h3><p className="mt-1 text-xs text-muted-foreground">{caption}</p>
    <div className="mt-3 overflow-x-auto rounded-lg border bg-card"><table className="w-full min-w-[430px] text-right text-sm tabular-nums"><caption className="sr-only">{grid.title} by {grid.rowLabel.toLowerCase()} and {grid.colLabel.toLowerCase()}</caption>
      <thead className="bg-muted text-xs text-muted-foreground"><tr><th scope="col" className="p-2.5 text-left font-medium">{grid.rowLabel} / {grid.colLabel.toLowerCase()}</th>{grid.cols.map(c => <th key={c} scope="col" className="p-2.5 font-medium">{pct(c, 2)}</th>)}</tr></thead>
      <tbody className="divide-y">{grid.rows.map((r, i) => <tr key={r}><th scope="row" className="p-2.5 text-left font-medium">{money ? usd(r) : pct(r, 2)}</th>{grid.cells[i]!.map((v, j) => { const base = i === grid.baseRow && j === grid.baseCol; return <td key={j} className={cn("p-2.5", v !== null && good(v) ? "bg-accent text-navy" : "text-muted-foreground", base && "font-semibold ring-2 ring-inset ring-brand-blue")}>{format(v)}{base && <span className="sr-only"> (your assumptions)</span>}</td>; })}</tr>)}</tbody>
    </table></div></div>;
}

export function UnderwritingPanel({ report }: { report: Report }) {
  const key = underwritingKey(report);
  const start = useMemo(() => startingAssumptions(report), [report]);
  const [typed, setTyped] = useState<Typed>(() => load(key));
  const [failed, setFailed] = useState(false);
  const save = (next: Typed) => { setTyped(next); memory.set(key, next); try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* kept in memory */ } };

  const values: Partial<Assumptions> = { ...start.values };
  const origins: Partial<Record<AssumptionKey, Origin>> = { ...start.origins };
  for (const k of KEYS) if (typed[k] !== undefined) { const n = parse(typed[k]); if (n === undefined) delete values[k]; else values[k] = n; origins[k] = { from: "You" }; }
  const set = (k: keyof Typed, v: string) => save({ ...typed, [k]: v });
  const forecast = proFormaNoi(report);
  if (forecast && values.noi === forecast.value && origins.noi?.from === "You") origins.noi = { from: "OM", page: forecast.page, proForma: true };
  const target = typed.target ?? "12";
  const ready = isComplete(values);
  const result = ready ? underwrite(values) : null;
  const withoutPrice = { ...values, price: 1 };
  const targetIrr = parse(target);
  const validTarget = targetIrr !== undefined && targetIrr > 0 && targetIrr <= 50 ? targetIrr : null;
  const solvable = isComplete(withoutPrice) && validTarget !== null;
  const irrPrice = solvable ? priceForIrr(withoutPrice, validTarget) : null;
  const dscrPrice = isComplete(withoutPrice) ? priceForDscr(withoutPrice, 1.25) : null;
  const unpriced = start.values.price === undefined;

  return <div className="space-y-8">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="max-w-3xl"><h2 className="text-lg font-semibold text-navy">Underwriting</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">Test your own price and loan. Every result is calculated from the assumptions below, with no AI. OM values are filled in where they were verified. The rest are plain defaults for you to change.</p></div>
      <div className="flex flex-wrap gap-2">
        {Object.keys(typed).length > 0 && <Button variant="ghost" onClick={() => save({})}><RotateCcw/>Reset</Button>}
        <Button variant="outline" disabled={!ready} onClick={() => { if (!ready) return; setFailed(false); void deliverFile(csvBlob(modelRows(report.property.name, values, origins)), reportFilename(report, "csv").replace(/-report\.csv$/, "-underwriting.csv")).catch(() => setFailed(true)); }}><Download/>Download for Excel (CSV)</Button>
      </div>
    </div>
    {failed && <p role="alert" className="text-sm text-destructive">The download couldn’t start. Please try again.</p>}

    <section aria-label="Assumptions"><h3 className="font-semibold text-navy">Assumptions</h3>
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-4 sm:gap-x-5 lg:grid-cols-4">{KEYS.map(k => {
        const f = FIELDS[k], text = typed[k] ?? show(k, start.values[k]), empty = text.trim() === "", problem = empty && (k === "price" || k === "noi") ? null : problemWith(k, values[k]);
        const om = origins[k]?.from === "OM";
        return <div key={k} className="min-w-0"><label htmlFor={`uw-${k}`} className="text-sm font-medium">{f.label} <span className="text-xs font-normal text-muted-foreground">{f.unit}{f.hint ? ` ${f.hint}` : ""}</span></label>
          <Input id={`uw-${k}`} inputMode="decimal" className="mt-1.5 tabular-nums" value={text} aria-invalid={!!problem} aria-describedby={`uw-${k}-note`} placeholder={k === "price" && unpriced ? "Not in the OM" : undefined} onChange={e => set(k, e.target.value)}/>
          <p id={`uw-${k}-note`} className={cn("mt-1 text-xs", problem ? "text-destructive" : om ? "text-brand-blue" : "text-muted-foreground")}>{problem ?? (empty ? "Enter a value to see results." : describeOrigin(origins[k]))}</p>
        </div>; })}</div>
      {forecast && values.noi !== forecast.value && <p className="mt-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">{start.values.noi === undefined ? "The OM gives no verified trailing NOI." : "Year 1 NOI starts from the trailing figure."}<Button variant="outline" size="sm" onClick={() => set("noi", show("noi", forecast.value))}>Use the OM’s pro forma, {usd(forecast.value)}</Button></p>}
    </section>

    <section aria-label="Price for a target return" className="border-t pt-6"><h3 className="font-semibold text-navy">What could you pay?</h3>
      <div className="mt-3 grid gap-5 md:grid-cols-2">
        <div><label htmlFor="uw-target" className="text-sm font-medium">Highest price for a levered IRR of</label><div className="mt-1.5 flex items-center gap-2"><Input id="uw-target" inputMode="decimal" className="w-20 tabular-nums" value={target} onChange={e => set("target", e.target.value)}/><span className="text-sm">%</span></div>
          <p className="mt-2 text-xl font-semibold tabular-nums text-navy" data-testid="price-for-irr">{irrPrice === null ? <span className="text-sm font-normal text-muted-foreground">{solvable ? "No single price gives this return." : "Fill in the assumptions and a target up to 50%."}</span> : usd(irrPrice)}</p>
          {irrPrice !== null && <Button variant="outline" size="sm" className="mt-2" onClick={() => set("price", show("price", irrPrice))}>Use this price</Button>}</div>
        <div><p className="text-sm font-medium">Highest price for 1.25x debt coverage in year 1</p><p className="mt-3 text-xl font-semibold tabular-nums text-navy">{dscrPrice === null ? <span className="text-sm font-normal text-muted-foreground">{values.ltv ? "This loan has no payments." : "Needs a loan."}</span> : usd(dscrPrice)}</p>{dscrPrice !== null && <p className="mt-1 text-xs text-muted-foreground">At {pct(values.ltv ?? null, 0)} loan to value and a {pct(values.rate ?? null, 2)} rate.</p>}</div>
      </div>
    </section>

    {ready && result ? <>
      <section aria-label="Results" className="border-t pt-6"><h3 className="font-semibold text-navy">Scenarios</h3><p className="mt-1 text-xs text-muted-foreground">Downside: NOI 5% lower, growth 1 point lower, exit cap rate 0.5 points higher. Upside is the reverse.</p>
        <div className="mt-3 overflow-x-auto rounded-lg border bg-card"><table className="w-full text-left text-xs sm:text-sm tabular-nums"><thead className="bg-muted text-xs uppercase text-muted-foreground"><tr><th className="px-2 py-3 font-medium sm:px-3">Result</th>{SCENARIOS.map(s => <th key={s.name} scope="col" className="px-2 py-3 font-medium sm:px-3">{s.name}</th>)}</tr></thead>
          <tbody className="divide-y">{([["Levered IRR", r => pct(r.leveredIrr)], ["Unlevered IRR", r => pct(r.unleveredIrr)], ["Equity multiple", r => `${r.equityMultiple.toFixed(2)}x`], ["Year 1 cash-on-cash", r => pct(r.cashOnCash)], ["Year 1 DSCR", r => times(r.dscr, r.loan)], ["Going-in cap rate", r => pct(r.goingInCap, 2)], ["Debt yield", r => pct(r.debtYield)], ["Sale price", r => usd(r.exit.price)]] as [string, (r: ReturnType<typeof underwrite>) => string][]).map(([label, get]) => <tr key={label}><th scope="row" className="px-2 py-3 font-medium sm:px-3">{label}</th>{SCENARIOS.map(s => <td key={s.name} className={cn("px-2 py-3 sm:px-3", s.name === "Base" ? "font-semibold text-navy" : "text-muted-foreground")}>{get(underwrite(applyScenario(values, s)))}</td>)}</tr>)}</tbody></table></div>
        {result.leveredIrr === null && <p className="mt-3 text-sm text-muted-foreground">There is no levered IRR here, because the equity is not paid back or the cash flow changes sign more than once.</p>}
      </section>
      <section aria-label="Sensitivity" className="grid gap-6 border-t pt-6 xl:grid-cols-2">
        <Sensitivity grid={irrGrid(values)} format={v => pct(v)} good={v => validTarget !== null && v >= validTarget} caption={validTarget === null ? "Enter a target return above to shade the cells that reach it." : `Shaded cells reach your ${pct(validTarget)} target.`}/>
        <Sensitivity grid={dscrGrid(values)} format={v => times(v)} good={v => v >= 1.25} caption="Shaded cells cover the debt at least 1.25 times."/>
      </section>
      <section aria-label="Yearly cash flow" className="border-t pt-6"><h3 className="font-semibold text-navy">Yearly cash flow</h3>
        <div className="mt-3 overflow-x-auto rounded-lg border bg-card"><table className="w-full min-w-[620px] text-right text-sm tabular-nums"><thead className="bg-muted text-xs uppercase text-muted-foreground"><tr>{["Year", "NOI", "Reserves", "Debt service", "Net sale proceeds", "Cash flow to equity"].map((h, i) => <th key={h} scope="col" className={cn("p-3 font-medium", i === 0 && "text-left")}>{h}</th>)}</tr></thead>
          <tbody className="divide-y"><tr><th scope="row" className="p-3 text-left font-medium">0</th><td className="p-3 text-muted-foreground" colSpan={4}>Equity: price and closing costs less the {usd(result.loan)} loan</td><td className="p-3 font-medium">{usd(result.levered[0]!)}</td></tr>
            {result.years.map((y, i) => <tr key={y.year}><th scope="row" className="p-3 text-left font-medium">{y.year}</th><td className="p-3">{usd(y.noi)}</td><td className="p-3">{usd(-y.reserves)}</td><td className="p-3">{usd(-y.debtService)}</td><td className="p-3">{i === result.years.length - 1 ? usd(result.exit.net) : ""}</td><td className="p-3 font-medium">{usd(result.levered[i + 1]!)}</td></tr>)}</tbody></table></div>
        <p className="mt-3 text-xs leading-5 text-muted-foreground">The sale is priced on the NOI of the year after the hold. Loan payments are monthly; returns use yearly cash flows. DSCR uses NOI before reserves. This is a screening model, not a forecast or investment advice.</p>
      </section>
    </> : <p role="status" className="rounded-md border bg-card px-4 py-3 text-sm">{unpriced && values.price === undefined ? "The OM does not give a price. Enter one, or use a target return above, to see results." : "Fill in every assumption to see results."}</p>}
  </div>;
}
