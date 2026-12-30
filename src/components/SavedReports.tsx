import { Trash2 } from "lucide-react";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { Button } from "@/components/ui/button";
import type { SavedReport } from "@/lib/saved-reports";

export function SavedReports({ reports, onOpen, onDelete }: { reports: SavedReport[]; onOpen: (id: string) => void; onDelete: (id: string) => void }) {
  return <section aria-label="Saved reports" className="mt-8">
    <h2 className="text-lg font-semibold text-navy">Saved reports</h2>
    <p className="mt-1 text-xs text-muted-foreground">Your last 20 reports, with their PDFs. They are saved in this browser only.</p>
    <ul className="mt-3 divide-y rounded-lg border bg-card">{reports.map(e => <li key={e.id} className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0"><button type="button" className="max-w-full break-words text-left text-sm font-semibold text-navy hover:underline" onClick={() => onOpen(e.id)}>{e.report.property.name}</button>
        <p className="truncate text-xs text-muted-foreground">{e.report.recommendation} · {e.report.meta.fileName} · {new Date(e.savedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</p></div>
      <ConfirmDelete title={`Delete the report for ${e.report.property.name}?`} detail="This removes the report, its PDF and its chat from this browser. It can’t be undone." action="Delete report" onConfirm={() => onDelete(e.id)}>
        <Button variant="ghost" size="icon" className="size-8 shrink-0" aria-label={`Delete ${e.report.property.name}`}><Trash2 className="size-4"/></Button>
      </ConfirmDelete>
    </li>)}</ul>
  </section>;
}
