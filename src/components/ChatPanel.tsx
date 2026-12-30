import { useState } from "react";
import { FileText, LoaderCircle, MessageSquare, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { ChatAnswer } from "@/lib/roadmap";
import { askSaved, isAnswering, type SavedReport } from "@/lib/saved-reports";
import { cn } from "@/lib/utils";

const statusStyle: Record<ChatAnswer["status"], string> = {
  Verified: "bg-success/10 text-success",
  "Partly verified": "bg-warning/15 text-foreground",
  "Not in OM": "bg-muted text-muted-foreground",
  Unverified: "bg-destructive/10 text-destructive",
};
const SUGGESTIONS = ["What is the trailing NOI and where is it stated?", "Are there any rent concessions or abatements?", "What does the OM say about financing?", "When were the units built and how many are there?"];

export function ChatPanel({ saved }: { saved: SavedReport }) {
  const [question, setQuestion] = useState("");
  const entries = saved.chat, busy = isAnswering(saved);

  if (!saved.pages) return <div className="rounded-lg border bg-muted/40 p-6 text-sm text-muted-foreground">Chat needs the OM’s text, and this copy of the report doesn’t have it. Analyze the PDF again to ask questions.</div>;

  const ask = (q: string) => {
    if (!q.trim() || busy) return;
    void askSaved(saved.id, q);
  };
  const submit = () => { if (busy || !question.trim()) return; ask(question); setQuestion(""); };

  return <div className="space-y-6">
    <div className="flex items-start gap-3"><MessageSquare className="mt-1 size-5 shrink-0 text-brand-blue"/><div><h2 className="text-lg font-semibold text-navy">Ask the OM</h2><p className="mt-1 text-sm text-muted-foreground">Answers come only from this memorandum. Each one is checked against the quoted lines, and numbers the quotes don’t support are flagged.</p></div></div>
    {entries.length === 0 && <div className="flex flex-wrap gap-2">{SUGGESTIONS.map(s => <Button key={s} variant="outline" size="sm" className="h-auto whitespace-normal py-2 text-left" onClick={() => ask(s)}>{s}</Button>)}</div>}
    <ol className="space-y-5" aria-live="polite">{entries.map((e, i) => <li key={i} className="space-y-3">
      <p className="ml-auto w-fit max-w-[85%] rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground">{e.question}</p>
      {!e.answer && !e.error && <p className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin motion-reduce:animate-none"/>Reading the OM…</p>}
      {e.error && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">{e.error}<Button variant="outline" size="sm" disabled={busy} onClick={() => ask(e.question)}>Try again</Button></div>}
      {e.answer && <article className="max-w-[92%] rounded-lg border bg-card p-4 shadow-[var(--shadow-card)]">
        <span className={cn("inline-flex rounded px-2 py-1 text-xs font-medium", statusStyle[e.answer.status])}>{e.answer.status}</span>
        <p className="mt-3 whitespace-pre-line break-words text-sm leading-7 text-navy">{e.answer.answer}</p>
        {e.answer.unverifiedNumbers.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Not found in the quoted lines: {e.answer.unverifiedNumbers.join(", ")}. Check these against the OM.</p>}
        {e.answer.citations.length > 0 && <div className="mt-4 space-y-2">{e.answer.citations.map((c, k) => <div key={k} className="border-l-2 border-brand-blue/30 pl-3 text-sm"><blockquote className="break-words italic leading-6 text-muted-foreground">“{c.quote}”</blockquote><span className="mt-1 inline-flex items-center gap-1 text-xs text-brand-blue"><FileText className="size-3"/>p. {c.page}</span></div>)}</div>}
      </article>}
    </li>)}</ol>
    {question.length >= 600 && <p role="status" className="text-xs text-muted-foreground">Questions can be up to 600 characters. Anything longer was cut off.</p>}
    <form className="flex items-end gap-2" onSubmit={ev => { ev.preventDefault(); submit(); }}>
      <Textarea aria-label="Question about the OM" value={question} maxLength={600} rows={2} placeholder="Ask about rents, financing, tenants, capital plans…" onChange={ev => setQuestion(ev.target.value)} onKeyDown={ev => { if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); submit(); } }} className="min-h-[52px] resize-none"/>
      <Button type="submit" size="icon" className="size-[52px] shrink-0" disabled={busy || !question.trim()} aria-label="Ask"><Send/></Button>
    </form>
  </div>;
}
