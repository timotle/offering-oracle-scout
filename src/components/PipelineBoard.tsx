import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, LoaderCircle, RefreshCw, Trash2, Users } from "lucide-react";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TEAM_KEY, isValidTeamCode, pipelineRequest, type PipelineDeal, type PipelineState } from "@/lib/roadmap";

type Team = { code: string; name: string };
/** How often an open board looks for teammates' changes. */
const REFRESH_MS = 20_000;
// Keeps the team when the browser refuses storage, until the page closes.
let remembered: Team | null = null;
function loadTeam(): Team {
  if (remembered) return remembered;
  try {
    const v: unknown = JSON.parse(localStorage.getItem(TEAM_KEY) ?? "{}");
    const text = (k: string) => { const x = v && typeof v === "object" ? (v as Record<string, unknown>)[k] : ""; return typeof x === "string" ? x : ""; };
    return { code: text("code"), name: text("name") };
  } catch { return { code: "", name: "" }; }
}
export function useTeam() {
  const [team, setTeamState] = useState<Team>({ code: "", name: "" });
  useEffect(() => setTeamState(loadTeam()), []);
  const setTeam = (t: Team) => {
    setTeamState(t);
    try { localStorage.setItem(TEAM_KEY, JSON.stringify(t)); remembered = null; } catch { remembered = t; }
  };
  return [team, setTeam] as const;
}

const metric = (d: PipelineDeal, id: string) => d.coreMetrics.find(m => m.id === id)?.value ?? "—";

export function PipelineBoard({ onBack }: { onBack: () => void }) {
  const [team, setTeam] = useTeam();
  const [draft, setDraft] = useState({ code: "", name: "" });
  const [board, setBoard] = useState<{ team: string; state: PipelineState } | null>(null);
  // Another team's deals are never shown, even while the new team is loading.
  const state = board?.team === team.code ? board.state : null;
  const latest = useRef(0);
  const changing = useRef(false);
  const checking = useRef(false);
  const loadFailed = useRef(false);
  const [allNotes, setAllNotes] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  useEffect(() => setDraft(team), [team]);

  /** Looks for teammates' changes in the background. It never interrupts: failures stay quiet and a newer request wins. */
  const sync = useCallback(async () => {
    if (!isValidTeamCode(team.code) || changing.current || checking.current) return;
    checking.current = true;
    const seen = latest.current;
    try {
      const next = await pipelineRequest({ action: "list", teamCode: team.code });
      if (seen !== latest.current) return;
      setBoard({ team: team.code, state: next });
      if (loadFailed.current) { loadFailed.current = false; setError(null); }
    } catch { /* the next check tries again */ } finally { checking.current = false; }
  }, [team.code]);
  /** Resolves to true once the server has saved it. An answer that arrives after a newer request is not shown. */
  const run = useCallback(async (body: Omit<Parameters<typeof pipelineRequest>[0], "teamCode">): Promise<boolean> => {
    if (!isValidTeamCode(team.code)) return false;
    if (body.action !== "list") { if (changing.current) return false; changing.current = true; }
    const request = ++latest.current;
    let gone = false;
    setBusy(true); setError(null); loadFailed.current = false;
    try {
      const next = await pipelineRequest({ ...body, teamCode: team.code, savedBy: team.name });
      if (request === latest.current) setBoard({ team: team.code, state: next });
      return true;
    } catch (e) {
      if (request === latest.current) {
        const message = e instanceof Error ? e.message : "The pipeline request failed.";
        loadFailed.current = body.action === "list";
        gone = message === "Deal not found.";
        setError(gone ? "A teammate already deleted this deal, so nothing was changed." : message);
      }
      return false;
    } finally {
      if (body.action !== "list") changing.current = false;
      if (request === latest.current) setBusy(false);
      if (gone) void sync();
    }
  }, [team, sync]);
  const addNote = async (id: string) => {
    const text = (notes[id] ?? "").trim();
    // The words stay in the box until they are saved.
    if (text && await run({ action: "update", id, note: text })) setNotes(n => ((n[id] ?? "").trim() === text ? { ...n, [id]: "" } : n));
  };
  useEffect(() => { void run({ action: "list" }); }, [run]);
  useEffect(() => {
    const check = () => { if (document.visibilityState === "visible") void sync(); };
    const timer = setInterval(check, REFRESH_MS);
    document.addEventListener("visibilitychange", check);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", check); };
  }, [sync]);

  return <section aria-label="Team pipeline" className="min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-5">
      <h1 className="flex items-center gap-2 text-2xl font-semibold text-navy"><Users className="size-6 text-brand-blue"/>Team pipeline</h1>
      <div className="flex gap-2"><Button variant="ghost" onClick={onBack}><ArrowLeft/>Back</Button>{isValidTeamCode(team.code) && <Button variant="outline" disabled={busy} onClick={() => void run({ action: "list" })}><RefreshCw/>Refresh</Button>}</div>
    </div>
    <form className="mt-5 flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); if (isValidTeamCode(draft.code.trim())) setTeam({ code: draft.code.trim(), name: draft.name.trim() }); else setError("Team code must be 6-40 letters, numbers, - or _."); }}>
      <label className="text-sm"><span className="mb-1 block text-xs uppercase tracking-wide text-muted-foreground">Team code</span><Input value={draft.code} onChange={e => setDraft({ ...draft, code: e.target.value })} placeholder="e.g. cbre-acq-team" className="w-56"/></label>
      <label className="text-sm"><span className="mb-1 block text-xs uppercase tracking-wide text-muted-foreground">Your name</span><Input value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} maxLength={60} placeholder="Optional" className="w-44"/></label>
      <Button type="submit" variant="outline">Open pipeline</Button>
    </form>
    <p className="mt-2 text-xs text-muted-foreground">Everyone who uses the same team code sees the same deals. Only report summaries are saved, never the OM itself.</p>
    {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
    {!isValidTeamCode(team.code) && !error && <p role="status" className="mt-4 rounded-md border border-border bg-card px-4 py-3 text-sm">No team pipeline is set up yet. Enter a team code and click <strong>Open pipeline</strong> to create one or join your team’s.</p>}
    {state && !error && <p role="status" className="mt-4 rounded-md border border-border bg-card px-4 py-3 text-sm">{state.deals.length ? <>Pipeline <strong>“{team.code}”</strong> is set up and open with {state.deals.length} {state.deals.length === 1 ? "deal" : "deals"}.</> : <>Pipeline <strong>“{team.code}”</strong> is set up. No deals yet: analyze an OM and click <strong>Save to team pipeline</strong> on the report.</>}</p>}
    {busy && !state && <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin motion-reduce:animate-none"/>Loading pipeline…</p>}
    {state && <div className="pipeline-editorial-board">{state.stages.map(stage => { const deals = state.deals.filter(d => d.stage === stage); return <div key={stage} className="pipeline-editorial-lane">
      <h2 className="pipeline-editorial-heading flex items-center justify-between text-sm font-semibold text-navy">{stage}<span className="text-xs font-normal text-muted-foreground">{deals.length}</span></h2>
      <div className="space-y-3">{deals.map(d => <article key={d.id} className="pipeline-editorial-deal min-w-0 p-3 text-sm">
        <h3 className="break-words font-semibold text-navy">{d.property.name}</h3>
        <p className="break-words text-xs text-muted-foreground">{d.property.location}</p>
        <p className="mt-2 text-xs"><span className="font-medium">{d.recommendation}</span> · NOI {metric(d, "noi")} · Cap {metric(d, "capRate")}</p>
        {d.topRisks[0] && <p className="mt-1 break-words text-xs text-muted-foreground">Top risk: {d.topRisks[0].title}</p>}
        <label className="mt-3 block text-xs"><span className="sr-only">Stage</span><select className="w-full rounded border bg-background px-2 py-1" value={d.stage} disabled={busy} onChange={e => void run({ action: "update", id: d.id, stage: e.target.value })}>{state.stages.map(s => <option key={s}>{s}</option>)}</select></label>
        {d.notes.length > 0 && <ul className="mt-2 space-y-1">{(allNotes[d.id] ? d.notes : d.notes.slice(-3)).map((n, i) => <li key={i} className="break-words text-xs text-muted-foreground"><span className="font-medium text-foreground">{n.by || "Note"}:</span> {n.text}</li>)}</ul>}
        {d.notes.length > 3 && <button type="button" className="mt-1 text-xs text-brand-blue underline" onClick={() => setAllNotes(a => ({ ...a, [d.id]: !a[d.id] }))}>{allNotes[d.id] ? "Show the last 3 notes" : `Show all ${d.notes.length} notes`}</button>}
        <form className="mt-2 flex gap-1" onSubmit={e => { e.preventDefault(); void addNote(d.id); }}>
          <Input aria-label="Add a note" value={notes[d.id] ?? ""} onChange={e => setNotes({ ...notes, [d.id]: e.target.value })} maxLength={1000} placeholder="Add a note" className="h-8 text-xs"/>
          <ConfirmDelete title={`Delete ${d.property.name}?`} detail="This removes the deal and its notes for everyone on the team. It can’t be undone." action="Delete deal" onConfirm={() => void run({ action: "delete", id: d.id })}>
            <Button type="button" variant="ghost" size="icon" className="size-8 shrink-0" aria-label={`Delete ${d.property.name}`} disabled={busy}><Trash2 className="size-4"/></Button>
          </ConfirmDelete>
        </form>
        <p className="mt-2 text-[11px] text-muted-foreground">Saved {new Date(d.savedAt).toLocaleDateString()}{d.savedBy ? ` by ${d.savedBy}` : ""}</p>
      </article>)}</div>
    </div>; })}</div>}
  </section>;
}
