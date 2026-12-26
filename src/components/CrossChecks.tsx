import { AlertTriangle, CheckCircle2, CircleHelp } from "lucide-react";
import type { Check, Evidence } from "@/lib/deal-analysis";
import { cn } from "@/lib/utils";

const look = { Conflict: { Icon: AlertTriangle, style: "text-destructive" }, Review: { Icon: CircleHelp, style: "text-warning" }, Pass: { Icon: CheckCircle2, style: "text-success" } };

export function CrossChecks({ checks, citations }: { checks: Check[]; citations: (evidence: Evidence[], key: string) => React.ReactNode }) {
  const count = (s: Check["status"]) => checks.filter(c => c.status === s).length;
  const parts = [[count("Conflict"), "conflict"], [count("Review"), "to review"], [count("Pass"), "passed"]].filter(([n]) => n).map(([n, word]) => `${n} ${word === "conflict" && n !== 1 ? "conflicts" : word}`);
  return <section className="border-t pt-5" aria-label="Cross-checks">
    <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-lg font-semibold text-navy">Does the OM agree with itself?</h2><p className="text-sm text-muted-foreground">{parts.join(", ")}</p></div>
    <ul className="mt-3 divide-y">{checks.map((c, i) => { const { Icon, style } = look[c.status]; return <li key={c.id} className="flex flex-wrap items-start gap-3 py-3 sm:flex-nowrap">
      <Icon className={cn("mt-0.5 size-4 shrink-0", style)} aria-hidden="true"/>
      <div className="min-w-0 flex-1"><p className="text-sm font-medium">{c.label} <span className={cn("ml-2 text-xs", style)}>{c.status}</span></p><p className="mt-1 break-words text-sm text-muted-foreground">{c.detail}</p></div>
      <div className="shrink-0">{citations(c.evidence, `check-${i}`)}</div>
    </li>; })}</ul>
  </section>;
}
