import type { Metric } from "@/lib/deal-analysis";

// Data for the "Deal snapshot" chart under the executive summary. Only verified values
// are drawn; anything missing is shown with its label (Unpriced, Not Found, ...).

export type SnapshotBar = {
  id: string;
  label: string;
  display: string; // what the card shows, e.g. "6.5%" or "Unpriced"
  value: number | null; // null when the metric is missing
  max: number; // right end of the scale
  fill: number; // 0..1 share of the bar to fill
  unit: string;
  marker?: { at: number; label: string }; // reference line, as a share of the scale
};

export type Snapshot = { occupancy: number | null; occupancyDisplay: string; bars: SnapshotBar[] };

// Fixed scales so two deals read the same way. The DSCR line is the common 1.25x lender minimum.
const SCALES: Record<string, { max: number; unit: string; marker?: { value: number; label: string } }> = {
  capRate: { max: 10, unit: "%" },
  irr: { max: 25, unit: "%" },
  dscr: { max: 2.5, unit: "x", marker: { value: 1.25, label: "1.25x lender minimum" } },
};

export function verifiedNumber(metric: Metric | undefined): number | null {
  if (!metric || metric.status !== "Verified" || metric.sourceType === "Missing") return null;
  const raw = typeof metric.raw === "number" ? metric.raw : typeof metric.raw === "string" ? Number(metric.raw) : NaN;
  return Number.isFinite(raw) ? raw : null;
}

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

export function buildSnapshot(metrics: Metric[]): Snapshot {
  const byId = new Map(metrics.map(m => [m.id, m]));
  const occ = byId.get("occupancy");
  const occupancyRaw = verifiedNumber(occ);
  const occupancy = occupancyRaw === null ? null : Math.max(0, Math.min(100, occupancyRaw));
  const bars = (["capRate", "dscr", "irr"] as const).map((id): SnapshotBar => {
    const m = byId.get(id);
    const scale = SCALES[id]!;
    const value = verifiedNumber(m);
    return {
      id,
      label: m?.label ?? id,
      display: m?.value ?? "Not Found",
      value,
      max: scale.max,
      unit: scale.unit,
      fill: value === null ? 0 : clamp01(value / scale.max),
      ...(scale.marker ? { marker: { at: scale.marker.value / scale.max, label: scale.marker.label } } : {}),
    };
  });
  return { occupancy, occupancyDisplay: occ?.value ?? "Not Found", bars };
}
