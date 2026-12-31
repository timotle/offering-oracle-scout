import { ArrowLeft, Download, Trash2, Trophy } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Report } from "@/lib/deal-analysis";
import { csvBlob } from "@/lib/csv";
import { downloadBlob } from "@/lib/report-export";
import { bestByMetric, comparisonRows, isSample, reportKey } from "@/lib/roadmap";
import { cn } from "@/lib/utils";

const recStyle = { Buy: "text-success", Consider: "text-foreground", Pass: "text-destructive" };

export function CompareView({ reports, onRemove, onClear, onBack, onOpen }: { reports: Report[]; onRemove: (r: Report) => void; onClear: () => void; onBack: () => void; onOpen: (r: Report) => void }) {
  const best = bestByMetric(reports);
  const metricIds = ["noi", "capRate", "irr", "dscr", "occupancy", "pricePerUnit"];
  const labels: Record<string, string> = { noi: "NOI (trailing)", capRate: "Cap rate", irr: "IRR", dscr: "DSCR", occupancy: "Occupancy", pricePerUnit: "Price per unit" };
  const facts: [string, (r: Report) => string][] = [["Location", r => r.property.location], ["Asset type", r => r.property.assetType], ["Units", r => r.property.units], ["Year built", r => r.property.yearBuilt], ["Asking price", r => r.property.askingPrice]];

  return <section aria-label="Compare deals" className="min-w-0">
    <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-6">
      <div><p className="eyebrow">/ Compare</p><h1 className="page-title">Compare deals</h1></div>
      <div className="flex flex-wrap gap-2"><Button variant="ghost" onClick={onBack}><ArrowLeft/>Back</Button>{reports.length > 0 && <Button variant="outline" onClick={() => downloadBlob(csvBlob(comparisonRows(reports)), "dealscreen-comparison.csv")}><Download/>Download for Excel (CSV)</Button>}{reports.length > 0 && <Button variant="outline" onClick={onClear}>Clear all</Button>}</div>
    </div>
    {reports.length === 0 ? <p className="mt-8 text-sm text-muted-foreground">No deals yet. Analyze an OM and click “Add to comparison”.</p> : <>
      <p className="mt-4 text-sm text-muted-foreground"><Trophy className="mr-1 inline size-4 text-brand-blue"/>marks the best verified value in each row (lowest price per unit). Saved in this browser only, up to 6 deals.</p>
      <div className="mt-5 overflow-x-auto rounded-lg border bg-card"><table className="w-full min-w-[720px] text-left text-sm">
        <thead className="bg-muted"><tr><th className="p-4 text-xs font-medium uppercase text-muted-foreground">Deal</th>{reports.map(r => <th key={reportKey(r)} className="min-w-[180px] p-4 align-top"><button type="button" className="break-words text-left font-semibold text-navy hover:underline" onClick={() => onOpen(r)}>{r.property.name}</button>{isSample(r) && <span className="block text-xs font-normal text-muted-foreground">Fictional sample</span>}<Button variant="ghost" size="sm" className="mt-1 h-7 px-2 text-xs text-muted-foreground" aria-label={`Remove ${r.property.name}`} onClick={() => onRemove(r)}><Trash2 className="size-3"/>Remove</Button></th>)}</tr></thead>
        <tbody className="divide-y">
          <tr><th className="p-4 font-medium">Recommendation</th>{reports.map(r => <td key={reportKey(r)} className={cn("p-4 font-semibold", recStyle[r.recommendation])}>{r.recommendation}</td>)}</tr>
          {metricIds.map(id => <tr key={id}><th className="p-4 font-medium">{labels[id]}</th>{reports.map((r, i) => { const m = r.coreMetrics.find(x => x.id === id); return <td key={reportKey(r)} className={cn("p-4", best[id] === i && "bg-accent font-semibold text-navy")}>{best[id] === i && <Trophy className="mr-1 inline size-4 text-brand-blue" aria-label="Best"/>}<span className={m?.status !== "Verified" ? "text-muted-foreground" : ""}>{m?.value ?? "—"}</span>{m && <span className="ml-2 text-xs text-muted-foreground">{m.sourceType}</span>}</td>; })}</tr>)}
          {facts.map(([label, get]) => <tr key={label}><th className="p-4 font-medium">{label}</th>{reports.map(r => <td key={reportKey(r)} className="break-words p-4 text-muted-foreground">{get(r) || "—"}</td>)}</tr>)}
          <tr><th className="p-4 font-medium">Risks</th>{reports.map(r => <td key={reportKey(r)} className="p-4 text-muted-foreground">{(["High", "Medium", "Low"] as const).map(s => `${r.risks.filter(x => x.severity === s).length} ${s}`).join(" · ")}</td>)}</tr>
          <tr><th className="p-4 font-medium">Top risk</th>{reports.map(r => { const top = r.risks.find(x => x.severity === "High") ?? r.risks[0]; return <td key={reportKey(r)} className="break-words p-4 text-muted-foreground">{top?.title ?? "—"}</td>; })}</tr>
        </tbody>
      </table></div>
    </>}
  </section>;
}
