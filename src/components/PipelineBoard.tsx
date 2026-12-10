import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, LoaderCircle, RefreshCw, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TEAM_KEY, isValidTeamCode, pipelineRequest, type PipelineDeal, type PipelineState } from "@/lib/roadmap";

export function useTeam() {
  const [team, setTeamState] = useState<{ code: string; name: string }>({ code: "", name: "" });
  useEffect(() => { try { const v = JSON.parse(localStorage.getItem(TEAM_KEY) ?? "{}"); setTeamState({ code: v.code ?? "", name: v.name ?? "" }); } catch { /* ignore */ } }, []);
  const setTeam = (t: { code: string; name: string }) => { setTeamState(t); localStorage.setItem(TEAM_KEY, JSON.stringify(t)); };
  return [team, setTeam] as const;
}

const metric = (d: PipelineDeal, id: string) => d.coreMetrics.find(m => m.id === id)?.value ?? "—";

export function PipelineBoard({ onBack }: { onBack: () => void }) {
  const [team, setTeam] = useTeam();
  const [draft, setDraft] = useState({ code: "", name: "" });
  const [state, setState] = useState<PipelineState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  useEffect(() => setDraft(team), [team]);

  const run = useCallback(async (body: Omit<Parameters<typeof pipelineRequest>[0], "teamCode">) => {
    if (!isValidTeamCode(team.code)) return;
    setBusy(true); setError(null);
    try { setState(await pipelineRequest({ ...body, teamCode: team.code, savedBy: team.name })); }
    catch (e) { setError(e instanceof Error ? e.message : "The pipeline request failed."); }
    finally { setBusy(false); }
  }, [team]);
  useEffect(() => { void run({ action: "list" }); }, [run]);

  return <section aria-label="Team pipeline" className="min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-5">
      <h1 className="flex items-center gap-2 text-2xl font-semibold text-navy"><Users className="size-6 text-brand-blue"/>Team pipeline</h1>
      <div className="flex gap-2"><Button variant="ghost" onClick={onBack}><ArrowLeft/>Back</Button>{state && <Button variant="outline" disabled={busy} onClick={() => void run({ action: "list" })}><RefreshCw/>Refresh</Button>}</div>
    </div>
    <form className="mt-5 flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); if (isValidTeamCode(draft.code.trim())) setTeam({ code: draft.code.trim(), name: draft.name.trim() }); else setError("Team code must be 6-40 letters, numbers, - or _."); }}>
      <label className="text-sm"><span className="mb-1 block text-xs uppercase tracking-wide text-muted-foreground">Team code</span><Input value={draft.code} onChange={e => setDraft({ ...draft, code: e.target.value })} placeholder="e.g. cbre-acq-team" className="w-56"/></label>
      <label className="text-sm"><span className="mb-1 block text-xs uppercase tracking-wide text-muted-foreground">Your name</span><Input value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} placeholder="Optional" className="w-44"/></label>
      <Button type="submit" variant="outline">Open pipeline</Button>
    </form>
    <p className="mt-2 text-xs text-muted-foreground">Everyone who uses the same team code sees the same deals. Only report summaries are saved, never the OM itself.</p>
    {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
    {!isValidTeamCode(team.code) && !error && <p role="status" className="mt-4 rounded-md border border-border bg-card px-4 py-3 text-sm">No team pipeline is set up yet. Enter a team code and click <strong>Open pipeline</strong> to create one or join your team’s.</p>}
    {state && !error && <p role="status" className="mt-4 rounded-md border border-border bg-card px-4 py-3 text-sm">{state.deals.length ? <>Pipeline <strong>“{team.code}”</strong> is set up and open with {state.deals.length} {state.deals.length === 1 ? "deal" : "deals"}.</> : <>Pipeline <strong>“{team.code}”</strong> is set up. No deals yet: analyze an OM and click <strong>Save to pipeline</strong> on the report.</>}</p>}
    {busy && !state && <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin motion-reduce:animate-none"/>Loading pipeline…</p>}
    {state && <div className="pipeline-editorial-board">{state.stages.map(stage => { const deals = state.deals.filter(d => d.stage === stage); return <div key={stage} className="pipeline-editorial-lane">
      <h2 className="pipeline-editorial-heading flex items-center justify-between text-sm font-semibold text-navy">{stage}<span className="text-xs font-normal text-muted-foreground">{deals.length}</span></h2>
      <div className="space-y-3">{deals.map(d => <article key={d.id} className="pipeline-editorial-deal min-w-0 p-3 text-sm">
        <h3 className="break-words font-semibold text-navy">{d.property.name}</h3>
        <p className="break-words text-xs text-muted-foreground">{d.property.location}</p>
        <p className="mt-2 text-xs"><span className="font-medium">{d.recommendation}</span> · NOI {metric(d, "noi")} · Cap {metric(d, "capRate")}</p>
        {d.topRisks[0] && <p className="mt-1 break-words text-xs text-muted-foreground">Top risk: {d.topRisks[0].title}</p>}
        <label className="mt-3 block text-xs"><span className="sr-only">Stage</span><select className="w-full rounded border bg-background px-2 py-1" value={d.stage} disabled={busy} onChange={e => void run({ action: "update", id: d.id, stage: e.target.value })}>{state.stages.map(s => <option key={s}>{s}</option>)}</select></label>
        {d.notes.length > 0 && <ul className="mt-2 space-y-1">{d.notes.slice(-3).map((n, i) => <li key={i} className="break-words text-xs text-muted-foreground"><span className="font-medium text-foreground">{n.by || "Note"}:</span> {n.text}</li>)}</ul>}
        <form className="mt-2 flex gap-1" onSubmit={e => { e.preventDefault(); const text = (notes[d.id] ?? "").trim(); if (text) { void run({ action: "update", id: d.id, note: text }); setNotes({ ...notes, [d.id]: "" }); } }}>
          <Input aria-label="Add a note" value={notes[d.id] ?? ""} onChange={e => setNotes({ ...notes, [d.id]: e.target.value })} placeholder="Add a note" className="h-8 text-xs"/>
          <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" aria-label={`Delete ${d.property.name}`} disabled={busy} onClick={() => void run({ action: "delete", id: d.id })}><Trash2 className="size-4"/></Button>
        </form>
        <p className="mt-2 text-[11px] text-muted-foreground">Saved {new Date(d.savedAt).toLocaleDateString()}{d.savedBy ? ` by ${d.savedBy}` : ""}</p>
      </article>)}</div>
    </div>; })}</div>}
  </section>;
}
