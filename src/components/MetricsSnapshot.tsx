import type { Metric } from "@/lib/deal-analysis";
import { buildSnapshot } from "@/lib/metrics-chart";

// Occupancy donut plus bars for cap rate, DSCR and IRR. Draws only verified values.
export function MetricsSnapshot({ metrics }: { metrics: Metric[] }) {
  const { occupancy, occupancyDisplay, bars } = buildSnapshot(metrics);
  const r = 42;
  const c = 2 * Math.PI * r;
  return (
    <section aria-label="Deal snapshot" className="rounded-xl border bg-card p-5">
      <h2 className="text-lg font-semibold text-navy">Deal snapshot</h2>
      <div className="mt-4 flex flex-wrap items-center gap-6">
        <figure className="flex shrink-0 flex-col items-center">
          <svg viewBox="0 0 100 100" className="size-28" role="img" aria-label={occupancy === null ? `Occupancy: ${occupancyDisplay}` : `Occupancy ${occupancyDisplay}, vacancy ${Math.round((100 - occupancy) * 10) / 10}%`}>
            <circle cx="50" cy="50" r={r} fill="none" strokeWidth="12" className="stroke-muted" />
            {occupancy !== null && (
              <circle cx="50" cy="50" r={r} fill="none" strokeWidth="12" strokeLinecap="butt" className="stroke-brand-blue" strokeDasharray={`${(occupancy / 100) * c} ${c}`} transform="rotate(-90 50 50)" data-testid="occupancy-arc" />
            )}
            <text x="50" y="50" textAnchor="middle" dominantBaseline="central" className="fill-foreground text-[15px] font-semibold">{occupancy === null ? "n/a" : occupancyDisplay}</text>
          </svg>
          <figcaption className="mt-2 text-center text-xs text-muted-foreground">
            {occupancy === null ? <>Occupancy: {occupancyDisplay}</> : <>Occupied <span aria-hidden>·</span> vacant {Math.round((100 - occupancy) * 10) / 10}%</>}
          </figcaption>
        </figure>
        <ul className="min-w-[200px] flex-1 space-y-4">
          {bars.map(b => (
            <li key={b.id} data-testid={`bar-${b.id}`}>
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="font-medium text-navy">{b.label}</span>
                <span className={b.value === null ? "text-muted-foreground" : "font-semibold tabular-nums text-foreground"}>{b.display}</span>
              </div>
              <div className="relative mt-1.5 h-2.5 rounded-full bg-muted" role="img" aria-label={b.value === null ? `${b.label}: ${b.display}` : `${b.label} ${b.display} on a 0 to ${b.max}${b.unit} scale`}>
                {b.value !== null && <div className="h-full rounded-full bg-brand-blue" style={{ width: `${b.fill * 100}%` }} />}
                {b.marker && <div className="absolute -top-1 h-[18px] w-0.5 bg-foreground/70" style={{ left: `${b.marker.at * 100}%` }} title={b.marker.label} />}
              </div>
              <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
                <span>0{b.unit}</span>
                {b.marker && <span>{b.marker.label}</span>}
                <span>{b.max}{b.unit}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-4 text-xs text-muted-foreground">Only verified values are drawn. Bars use fixed scales so deals compare at a glance.</p>
    </section>
  );
}
