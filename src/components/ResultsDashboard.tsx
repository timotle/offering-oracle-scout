import {
  Building2,
  CalendarClock,
  CircleDollarSign,
  Gauge,
  MapPin,
  Percent,
  TrendingUp,
  Users,
  Layers,
  AlertTriangle,
} from "lucide-react";
import type { DealAnalysis, Recommendation } from "@/lib/deal-analysis";

const recStyles: Record<Recommendation, string> = {
  Buy: "bg-success/10 text-success border-success/30",
  Consider: "bg-warning/15 text-warning border-warning/40",
  Pass: "bg-destructive/10 text-destructive border-destructive/30",
};

function MetricCard({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Building2;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border bg-card p-5 shadow-[var(--shadow-card)]">
      <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        <Icon className="size-4 text-brand-blue" />
        {label}
      </div>
      <p className="mt-2 text-xl font-semibold text-navy">{value}</p>
    </div>
  );
}

export function ResultsDashboard({ deal }: { deal: DealAnalysis }) {
  return (
    <section className="space-y-6" aria-label="Analysis results">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[image:var(--gradient-brand)] p-6 text-primary-foreground shadow-[var(--shadow-lift)]">
        <div>
          <p className="text-xs uppercase tracking-widest opacity-75">Screening complete</p>
          <h2 className="mt-1 text-2xl font-semibold">{deal.propertyName}</h2>
          <p className="text-sm opacity-85">{deal.location}</p>
        </div>
        <div
          className={`rounded-full border bg-background px-5 py-2 text-sm font-semibold ${recStyles[deal.recommendation]}`}
        >
          Recommendation: {deal.recommendation}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <MetricCard icon={Building2} label="Property Name" value={deal.propertyName} />
        <MetricCard icon={MapPin} label="Location" value={deal.location} />
        <MetricCard icon={CircleDollarSign} label="Purchase Price" value={deal.purchasePrice} />
        <MetricCard icon={Percent} label="Cap Rate" value={deal.capRate} />
        <MetricCard icon={Gauge} label="NOI" value={deal.noi} />
        <MetricCard icon={Users} label="Occupancy" value={deal.occupancy} />
        <MetricCard icon={CalendarClock} label="Year Built" value={deal.yearBuilt} />
        {deal.irr ? <MetricCard icon={TrendingUp} label="IRR" value={deal.irr} /> : null}
        {deal.equityMultiple ? (
          <MetricCard icon={Layers} label="Equity Multiple" value={deal.equityMultiple} />
        ) : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border bg-card p-6 shadow-[var(--shadow-card)]">
          <h3 className="flex items-center gap-2 text-base font-semibold text-navy">
            <AlertTriangle className="size-4 text-warning" />
            Top 5 Risks
          </h3>
          {deal.risks.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">No risks were returned for this deal.</p>
          ) : (
          <ol className="mt-4 space-y-3">
            {deal.risks.slice(0, 5).map((risk, i) => (
              <li key={risk} className="flex gap-3 text-sm text-muted-foreground">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-navy">
                  {i + 1}
                </span>
                {risk}
              </li>
            ))}
          </ol>
          )}
        </div>

        <div className="rounded-2xl border bg-card p-6 shadow-[var(--shadow-card)]">
          <h3 className="text-base font-semibold text-navy">Investment Summary</h3>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{deal.summary}</p>
        </div>
      </div>
    </section>
  );
}