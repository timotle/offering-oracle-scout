import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, BookOpen, CheckCircle2, Columns3, Download, FileJson, FileText, MapPin, Search, ShieldCheck, Users } from "lucide-react";
import { ChatPanel } from "@/components/ChatPanel";
import { CrossChecks } from "@/components/CrossChecks";
import { PageViewer, type PageTarget } from "@/components/PageViewer";
import { UnderwritingPanel } from "@/components/UnderwritingPanel";
import { useTeam } from "@/components/PipelineBoard";
import { isValidTeamCode, saveDealOnce } from "@/lib/roadmap";
import { Button } from "@/components/ui/button";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Evidence, Finding, Metric, Report } from "@/lib/deal-analysis";
import { setChecked, type SavedReport } from "@/lib/saved-reports";
import { ALL_TYPES, filterEvidence, fullQuote, getEvidenceRows, sortRisks } from "@/lib/deal-analysis";
import { buildPdfReport, deliverFile, reportFilename, REPORT_NOTE, SOURCE_LEGEND } from "@/lib/report-export";
import { cn } from "@/lib/utils";

const recommendationStyle = { Buy: "border-success/30 bg-success/10 text-success", Consider: "border-warning/40 bg-warning/15 text-foreground", Pass: "border-destructive/30 bg-destructive/10 text-destructive" };
const severityStyle = { High: "bg-destructive/10 text-destructive", Medium: "bg-warning/15 text-foreground", Low: "bg-success/10 text-success" };
const sourceStyle = { Explicit: "bg-accent text-brand-blue", Calculated: "bg-success/10 text-success", Missing: "bg-muted text-muted-foreground" };
const sectionTitle = "text-lg font-semibold text-navy";
const prose = "whitespace-pre-line break-words text-sm leading-7 text-muted-foreground";

function SourceBadge({ metric }: { metric: Metric }) {
  return <span className={cn("inline-flex max-w-full shrink-0 whitespace-nowrap rounded px-2 py-1 text-xs font-medium", sourceStyle[metric.sourceType])}>{metric.sourceType}</span>;
}
/** Only says something when there is a reason to look twice. Older reports carry no confidence. */
function ConfidenceNote({ metric }: { metric: Metric }) {
  if (!metric.confidence || metric.confidence === "High") return null;
  return <p className={cn("mt-3 break-words border-l-2 pl-2 text-xs leading-5", metric.confidence === "Low" ? "border-destructive text-destructive" : "border-warning text-warning")}><strong>{metric.confidence} confidence.</strong> {metric.confidenceReason}</p>;
}
/** Page buttons. With `preview`, pointing at one or focusing it shows the quote, and a click still opens the evidence. */
function Citations({ evidence, rowKey, onSelect, preview = false }: { evidence: Evidence[]; rowKey: string; onSelect: (key: string, page: number) => void; preview?: boolean }) {
  const pages = [...new Set(evidence.flatMap(e => e.page === null ? [] : [e.page]))];
  return <span className="inline-flex flex-wrap gap-1.5">{pages.map(page => {
    const button = <Button key={page} variant="outline" size="sm" className="h-7 px-2 text-xs text-brand-blue" aria-label={`View evidence on page ${page}`} onClick={() => onSelect(rowKey, page)}><FileText className="size-3"/>p. {page}</Button>;
    if (!preview) return button;
    return <HoverCard key={page} openDelay={120} closeDelay={80}><HoverCardTrigger asChild>{button}</HoverCardTrigger>
      <HoverCardContent align="start" collisionPadding={12} className="w-80 max-w-[calc(100vw-24px)] duration-150">
        <p className="text-xs font-medium text-brand-blue">Page {page}</p>
        {evidence.filter(e => e.page === page).map((e, i) => <blockquote key={i} className="mt-2 line-clamp-6 break-words border-l-2 border-brand-blue/40 pl-3 text-sm italic leading-6">“{fullQuote(e)}”</blockquote>)}
      </HoverCardContent></HoverCard>;
  })}</span>;
}
function Quotes({ evidence, rowKey, onSelect }: { evidence: Evidence[]; rowKey: string; onSelect: (key: string, page: number) => void }) {
  return <div className="mt-4 space-y-3">{evidence.map((e, i) => <div key={i} className="border-l-2 border-brand-blue/30 pl-3"><blockquote className="mb-2 break-words text-sm italic leading-6 text-muted-foreground">“{fullQuote(e)}”</blockquote><Citations evidence={[e]} rowKey={rowKey} onSelect={onSelect}/>{e.page === null && <span className="text-xs text-muted-foreground">Page unavailable</span>}</div>)}</div>;
}

export type DashboardProps = { saved: SavedReport; onReset: () => void; sample?: boolean; onCompare?: (report: Report) => void; onOpenPipeline?: (() => void) | undefined };
export function ResultsDashboard({ saved, onReset, sample = false, onCompare, onOpenPipeline }: DashboardProps) {
  const { report, file, ocrPages, unreadPages } = saved;
  const [team] = useTeam();
  const [pipelineMsg, setPipelineMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const saveToPipeline = async () => {
    if (!isValidTeamCode(team.code)) { onOpenPipeline?.(); return; }
    setSaving(true); setPipelineMsg(null);
    try {
      const result = await saveDealOnce(report, team);
      setPipelineMsg({ ok: true, text: result.saved ? `Saved to the “${team.code}” pipeline under New.` : `${report.property.name} is already in the “${team.code}” pipeline (${result.stage}). It was not added twice.` });
    }
    catch (e) { setPipelineMsg({ ok: false, text: e instanceof Error ? e.message : "Saving failed." }); }
    finally { setSaving(false); }
  };
  const [tab, setTab] = useState("overview");
  const [filter, setFilter] = useState("All");
  const [selected, setSelected] = useState<{ key: string; page: number } | null>(null);
  const [viewing, setViewing] = useState<PageTarget | null>(null);
  const [pdf, setPdf] = useState<Blob | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [pdfAttempt, setPdfAttempt] = useState(0);
  const evidenceRows = useMemo(() => getEvidenceRows(report), [report]);
  const [evidenceQuery, setEvidenceQuery] = useState("");
  const [evidenceType, setEvidenceType] = useState(ALL_TYPES);
  const evidenceTypes = useMemo(() => [...new Set(evidenceRows.map(r => r.category))], [evidenceRows]);
  const visibleEvidence = useMemo(() => filterEvidence(evidenceRows, evidenceQuery, evidenceType), [evidenceRows, evidenceQuery, evidenceType]);
  const metrics = [...report.coreMetrics.map((m, i) => ({ metric: m, key: `core-${i}` })), ...report.otherFacts.map((m, i) => ({ metric: m, key: `fact-${i}` }))];
  useEffect(() => {
    let active = true;
    setPdf(null); setPdfError(null);
    buildPdfReport(report).then(blob => { if (active) setPdf(blob); }).catch(() => { if (active) setPdfError("We couldn’t prepare the PDF report. Please try again."); });
    return () => { active = false; };
  }, [report, pdfAttempt]);
  useEffect(() => {
    if (tab !== "evidence" || !selected) return;
    const timer = setTimeout(() => document.getElementById(`evidence-${selected.key}`)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth", block: "center" }), 60);
    return () => clearTimeout(timer);
  }, [tab, selected]);
  const tabList = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  // One highlight that slides to the open tab, measured again when the tabs change size.
  useLayoutEffect(() => {
    const list = tabList.current;
    if (!list) return;
    const place = () => {
      const active = list.querySelector<HTMLElement>("[role=tab][data-state=active]");
      if (active && pill.current) Object.assign(pill.current.style, { width: `${active.offsetWidth}px`, height: `${active.offsetHeight}px`, transform: `translate(${active.offsetLeft}px, ${active.offsetTop}px)` });
    };
    place();
    // On a phone the open tab can be off to the side, for example after a page button opens Evidence.
    const active = list.querySelector<HTMLElement>("[role=tab][data-state=active]"), row = list.parentElement;
    if (active && row) row.scrollTo({ left: active.offsetLeft - (row.clientWidth - active.offsetWidth) / 2 });
    const watch = new ResizeObserver(place);
    list.querySelectorAll("[role=tab]").forEach(t => watch.observe(t));
    return () => watch.disconnect();
  }, [tab]);
  const tabStart = useRef<HTMLDivElement>(null);
  /** From far down one tab, the next one opens at its top, with the tabs still in view. */
  const changeTab = (next: string) => {
    setTab(next);
    const start = tabStart.current;
    if (start && start.getBoundingClientRect().top < 0) requestAnimationFrame(() => start.scrollIntoView({ behavior: "instant", block: "start" }));
  };
  const selectEvidence = (key: string, page: number) => { setSelected({ key, page }); setEvidenceQuery(""); setEvidenceType(ALL_TYPES); setTab("evidence"); };
  const download = (blob: Blob, extension: string) => { setExportError(null); void deliverFile(blob, reportFilename(report, extension)).catch(() => setExportError("The download couldn’t start. Please try again.")); };
  const findingCard = (finding: Finding, key: string) => <article key={key} className="rounded-lg border bg-card p-5">
    <div className="flex items-start justify-between gap-3"><h3 className="min-w-0 break-words font-semibold text-navy">{finding.title}</h3><span className={cn("shrink-0 rounded px-2 py-1 text-xs font-medium", severityStyle[finding.severity])}>{finding.severity}</span></div>
    <p className={cn(prose, "mt-3")}>{finding.explanation}</p><Quotes evidence={finding.evidence} rowKey={key} onSelect={selectEvidence}/>
  </article>;

  return <section aria-label="Analysis results" className="min-w-0">
    <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
      <span className="text-sm font-medium text-muted-foreground">Investment report</span>
      <Button variant="ghost" onClick={onReset}><ArrowLeft/>Analyze another deal</Button>
    </div>
    {sample && <p role="status" className="mt-4 rounded-md border bg-card px-4 py-3 text-sm">This is a fictional sample, built from a saved extraction. No AI was called.</p>}
    {!saved.kept && !saved.temporary && <p role="status" className="mt-4 rounded-md border border-warning bg-card px-4 py-3 text-sm">This browser couldn’t save this report. Download it before you close or refresh this page.</p>}
    <header className="py-5">
      <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-brand-blue"><CheckCircle2 className="size-4"/>Screening complete</p>
      <h1 className="mt-3 break-words text-3xl font-semibold text-navy sm:text-4xl">{report.property.name}</h1>
      <p className="mt-2 flex items-start gap-2 text-sm text-muted-foreground"><MapPin className="mt-0.5 size-4 shrink-0"/><span className="break-words">{report.property.location}</span></p>
      <dl className="mt-5 grid grid-cols-2 gap-x-5 gap-y-4 md:grid-cols-4">{[["Asset type", report.property.assetType], ["Units", report.property.units], ["Year built", report.property.yearBuilt], ["Asking price", report.property.askingPrice]].map(([label, value]) => <div key={label}><dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-base font-semibold text-navy">{value}</dd></div>)}</dl>
    </header>
    <div className="report-actions mb-4 flex flex-wrap gap-2">
      <Button variant="default" disabled={!pdf} onClick={() => { if (pdf) download(pdf, "pdf"); }}><Download/>{pdf ? "Download PDF report" : pdfError ? "PDF unavailable" : "Preparing PDF…"}</Button>
      <Button variant="outline" onClick={() => download(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }), "json")}><FileJson/>Download JSON</Button>
      {onCompare && <Button variant="outline" onClick={() => onCompare(report)}><Columns3/>Add to comparison</Button>}
      {onOpenPipeline && <Button variant="outline" disabled={saving} onClick={() => void saveToPipeline()}><Users/>{isValidTeamCode(team.code) ? (saving ? "Saving…" : "Save to team pipeline") : "Set up team pipeline"}</Button>}
    </div>
    {onOpenPipeline && (pipelineMsg || isValidTeamCode(team.code)) && <div role="status" className={cn("mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md border px-4 py-3 text-sm", pipelineMsg && !pipelineMsg.ok ? "border-destructive text-destructive" : "border-border bg-card")}><span>{pipelineMsg ? pipelineMsg.text : <>Team pipeline <strong>“{team.code}”</strong> is set up. Click Save to team pipeline to add this deal.</>}</span>{pipelineMsg?.ok && <Button variant="outline" size="sm" onClick={onOpenPipeline}><Users/>View pipeline</Button>}</div>}
    {ocrPages.length > 0 && <p className="mb-4 border-l-2 border-warning pl-3 text-sm text-muted-foreground">{ocrPages.length === 1 ? `Page ${ocrPages[0]} was a scanned image and was` : `Pages ${ocrPages.join(", ")} were scanned images and were`} read with OCR. Check figures from those pages carefully.</p>}
    {unreadPages.length > 0 && <p className="mb-4 border-l-2 border-warning pl-3 text-sm text-muted-foreground">{unreadPages.length === 1 ? `Page ${unreadPages[0]} is a scanned image that wasn’t` : `Pages ${unreadPages.join(", ")} are scanned images that weren’t`} read. Figures that appear only there are missing from this report.</p>}
    {pdfError && <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 text-sm text-destructive">{pdfError}<Button variant="outline" size="sm" onClick={() => setPdfAttempt(a => a + 1)}>Retry PDF</Button></div>}
    {exportError && <p role="alert" className="mb-4 text-sm text-destructive">{exportError}</p>}
    <Tabs value={tab} onValueChange={changeTab}>
      <div ref={tabStart} aria-hidden="true"/>
      <div className="report-tabs overflow-x-auto border-b"><TabsList ref={tabList} className="relative h-auto min-w-full justify-start gap-1 rounded-none bg-transparent p-0 pb-2"><span ref={pill} aria-hidden="true" className="tab-pill"/><TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="financials">Financials</TabsTrigger><TabsTrigger value="underwriting">Underwriting</TabsTrigger><TabsTrigger value="summary">Summary &amp; thesis</TabsTrigger><TabsTrigger value="risks">Risks <span className="ml-1 text-xs">{report.risks.length}</span></TabsTrigger><TabsTrigger value="evidence">Evidence</TabsTrigger><TabsTrigger value="chat">Ask the OM</TabsTrigger></TabsList></div>
      <TabsContent value="overview" className="mt-5 space-y-6">
        <div className="overview-gallery">
        <div className="gallery-editorial">
        <div className="gallery-recommendation rounded-xl border border-border border-l-4 border-l-brand-blue bg-card px-5 py-5"><div className="flex flex-wrap items-center gap-3"><h2 className={sectionTitle}>Recommendation</h2><span className={cn("rounded-full border px-3 py-1 text-sm font-semibold", recommendationStyle[report.recommendation])}>{report.recommendation}</span></div><p className={cn(prose, "mt-3")}>{report.recommendationRationale}</p></div>
        <div className="gallery-summary"><h2 className={sectionTitle}>Executive summary</h2><p className={cn(prose, "mt-3")}>{report.executiveSummary}</p>{!!report.validation.narrative?.unsupported.length && <p className="mt-3 border-l-2 border-warning pl-3 text-sm text-muted-foreground">{report.validation.narrative.unsupported.length} {report.validation.narrative.unsupported.length === 1 ? "number" : "numbers"} in the written parts could not be found in the OM. <button type="button" className="text-brand-blue underline" onClick={() => setTab("evidence")}>See the Evidence tab</button></p>}</div>
        </div>
        <div className="gallery-metrics"><h2 className={sectionTitle}>Core metrics</h2><div className="gallery-metric-grid mt-3">{[0, 1].map(col => <div key={col} className="gallery-metric-col">{report.coreMetrics.map((metric, i) => i % 2 === col ? <article key={i} style={{ order: i }} className="gallery-metric min-w-0 rounded-xl border bg-card p-5 shadow-[var(--shadow-card)]"><div className="flex min-w-0 flex-wrap items-center justify-between gap-2"><h3 className="min-w-0 break-words text-sm font-medium text-navy">{metric.label}</h3><SourceBadge metric={metric}/></div><p className={cn("mt-3 break-words text-2xl font-semibold tabular-nums sm:text-[1.8rem]", metric.sourceType === "Missing" || metric.status !== "Verified" ? "text-muted-foreground" : "text-navy")}>{metric.value}</p>{metric.period && <p className="mt-2 text-xs text-muted-foreground">{metric.period}</p>}{metric.note && <p className="mt-3 break-words text-xs leading-5 text-muted-foreground">{metric.note}</p>}<ConfidenceNote metric={metric}/>{metric.evidence.some(e => e.page !== null) && <div className="mt-3"><Citations preview evidence={metric.evidence} rowKey={`core-${i}`} onSelect={selectEvidence}/></div>}</article> : null)}</div>)}</div></div>
        </div>
        {!!report.checks?.length && <CrossChecks checks={report.checks} citations={(evidence, key) => <Citations preview evidence={evidence} rowKey={key} onSelect={selectEvidence}/>}/>}
        {report.missingInformation.length > 0 && <div className="border-t pt-5"><h2 className={sectionTitle}>Missing information</h2><dl className="mt-3 divide-y">{report.missingInformation.map((m, i) => <div key={i} className="py-3"><dt className="text-sm font-medium">{m.metric} <span className="ml-2 text-xs text-muted-foreground">{m.status}</span></dt>{m.reason && <dd className="mt-1 text-sm text-muted-foreground">{m.reason}</dd>}</div>)}</dl></div>}
      </TabsContent>
      <TabsContent value="financials" className="mt-6"><h2 className={sectionTitle}>Financial metrics &amp; property facts</h2><div className="mt-4 overflow-x-auto rounded-lg border bg-card"><table className="facts-table w-full min-w-[900px] text-left text-sm"><thead className="bg-muted text-xs uppercase text-muted-foreground"><tr>{["Metric", "Value", "Source", "Period", "Page", "Evidence quote"].map(h => <th key={h} className="p-4 font-medium">{h}</th>)}</tr></thead><tbody className="divide-y">{metrics.map(({ metric: m, key }) => <tr key={key}><th className="p-4 align-top font-medium">{m.label}</th><td className="p-4 align-top"><span className={m.status !== "Verified" ? "text-muted-foreground" : ""}>{m.value}</span>{m.note && <p className="mt-2 text-xs text-muted-foreground">{m.note}</p>}<ConfidenceNote metric={m}/></td><td className="p-4 align-top"><SourceBadge metric={m}/></td><td className="p-4 align-top text-muted-foreground">{m.period ?? "—"}</td><td className="p-4 align-top"><Citations evidence={m.evidence} rowKey={key} onSelect={selectEvidence}/>{!m.evidence.some(e => e.page !== null) && "—"}</td><td className="max-w-sm p-4 align-top text-muted-foreground">{m.evidence.length ? m.evidence.map((e, i) => <p key={i} className="mb-2 break-words">“{fullQuote(e)}” {e.page === null ? "" : `(p. ${e.page})`}</p>) : "No evidence returned"}</td></tr>)}</tbody></table></div><p className="mt-4 text-xs leading-5 text-muted-foreground">{SOURCE_LEGEND}</p></TabsContent>
      <TabsContent value="underwriting" className="mt-6"><UnderwritingPanel report={report}/></TabsContent>
      <TabsContent value="summary" className="mt-6 space-y-8"><div><h2 className={sectionTitle}>Executive summary</h2><p className={cn(prose, "mt-3")}>{report.executiveSummary}</p></div><div className="border-t pt-6"><h2 className={sectionTitle}>Investment thesis</h2><p className={cn(prose, "mt-3")}>{report.investmentThesis}</p></div><div className="border-t pt-6"><h2 className={sectionTitle}>Opportunities</h2><div className="mt-4 grid gap-4 md:grid-cols-2">{report.opportunities.map((f, i) => findingCard(f, `opportunity-${i}`))}</div>{report.opportunities.length === 0 && <p className={cn(prose, "mt-3")}>No opportunities were returned.</p>}</div></TabsContent>
      <TabsContent value="risks" className="mt-5 space-y-6"><div className="flex flex-wrap items-center justify-between gap-4"><h2 className={sectionTitle}>Investment risks</h2><div className="flex flex-wrap gap-1" aria-label="Filter risks">{["All", "High", "Medium", "Low"].map(f => <Button key={f} variant={filter === f ? "default" : "outline"} size="sm" aria-pressed={filter === f} onClick={() => setFilter(f)}>{f}</Button>)}</div></div><div className="grid gap-4 md:grid-cols-2">{sortRisks(report.risks).filter(r => filter === "All" || r.severity === filter).map(r => findingCard(r, `risk-${report.risks.indexOf(r)}`))}</div>{!report.risks.some(r => filter === "All" || r.severity === filter) && <p className={prose}>No risks in this category.</p>}<div className="border-t pt-6"><h2 className={sectionTitle}>Diligence questions</h2><ul className="mt-4 divide-y">{report.diligenceQuestions.map((q, i) => <li key={i} className="py-3"><label className="flex cursor-pointer items-start gap-3 text-sm leading-6"><input type="checkbox" checked={saved.checked.includes(q)} onChange={e => setChecked(saved.id, q, e.target.checked)} className="mt-1 size-4 shrink-0 accent-brand-blue"/><span className="break-words">{q}</span></label></li>)}</ul>{!report.diligenceQuestions.length && <p className={prose}>No diligence questions were returned.</p>}</div></TabsContent>
      <TabsContent value="evidence" className="mt-5 space-y-6"><div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><ShieldCheck className="size-5 text-brand-blue"/><h2 className={sectionTitle}>Document evidence</h2></div><div className="flex w-full flex-wrap gap-2 sm:w-auto"><label className="relative min-w-0 flex-1 sm:w-64 sm:flex-none"><span className="sr-only">Search evidence</span><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"/><Input type="search" value={evidenceQuery} onChange={e => setEvidenceQuery(e.target.value)} placeholder="Search keywords" className="pl-9"/></label><label><span className="sr-only">Filter by type</span><select value={evidenceType} onChange={e => setEvidenceType(e.target.value)} className="h-9 rounded-md border border-input bg-background px-3 text-sm">{[ALL_TYPES, ...evidenceTypes].map(c => <option key={c}>{c}</option>)}</select></label></div></div>{(evidenceQuery || evidenceType !== ALL_TYPES) && <p className="text-xs text-muted-foreground" role="status">{visibleEvidence.length} of {evidenceRows.length} items</p>}{visibleEvidence.length === 0 ? <p className={prose}>No evidence matches your search.</p> : <div className="divide-y rounded-lg border bg-card">{visibleEvidence.map(row => <article id={`evidence-${row.key}`} key={row.key} tabIndex={selected?.key === row.key ? 0 : -1} className={cn("scroll-mt-6 px-4 py-5 transition-colors", selected?.key === row.key && "bg-accent ring-2 ring-inset ring-brand-blue")}><p className="text-xs uppercase tracking-wide text-muted-foreground">{row.category}</p><h3 className="mt-1 break-words font-semibold text-navy">{row.label}</h3><p className={cn(prose, "mt-1")}>{row.value}</p>{row.evidence.length ? row.evidence.map((e, i) => <div key={i} className={cn("mt-3 border-l-2 border-brand-blue/30 pl-3", selected?.key === row.key && selected.page === e.page && "border-brand-blue")}><blockquote className="mb-2 break-words text-sm italic leading-6 text-muted-foreground">“{fullQuote(e)}”</blockquote><Citations evidence={[e]} rowKey={row.key} onSelect={selectEvidence}/>{file && e.page !== null && <Button variant="outline" size="sm" className="ml-1.5 h-7 px-2 text-xs text-brand-blue" aria-label={`Show in PDF: ${row.label}, page ${e.page}`} onClick={event => setViewing({ page: e.page!, quote: e.quote, continues: e.continues, opener: event.currentTarget })}><BookOpen className="size-3"/>Show in PDF</Button>}{e.page === null && <span className="text-xs text-muted-foreground">Page unavailable</span>}</div>) : <p className="mt-3 text-xs text-muted-foreground">No evidence returned.</p>}</article>)}</div>}
        <section className="border-t pt-6"><h2 className={sectionTitle}>Verification</h2><div className="mt-4 flex flex-wrap gap-6"><p className="text-sm"><strong className="mr-2 text-2xl text-success">{report.validation.acceptedFields}</strong>Accepted fields</p><p className="text-sm"><strong className="mr-2 text-2xl text-destructive">{report.validation.rejectedFields}</strong>Rejected fields</p></div><h3 className="mt-5 text-sm font-medium">AI values removed because they were not found in the document</h3>{report.validation.rejected.length ? <ul className="mt-3 divide-y">{report.validation.rejected.map((r, i) => <li key={i} className="py-3 text-sm"><p className="break-words font-medium">{r.field}: <span className="font-normal text-muted-foreground">{JSON.stringify(r.value) ?? "undefined"}</span></p><p className="mt-1 break-words text-muted-foreground">Line {r.line} · {r.reason}</p></li>)}</ul> : <p className="mt-3 text-sm text-muted-foreground">No values were rejected.</p>}{report.validation.narrative && <><h3 className="mt-5 text-sm font-medium">Numbers in the written summary</h3>{report.validation.narrative.unsupported.length ? <ul className="mt-3 divide-y">{report.validation.narrative.unsupported.map((u, i) => <li key={i} className="py-3 text-sm"><span className="font-medium">{u.text}</span> <span className="text-muted-foreground">in “{u.section}” is not printed in the OM. Check it before you use it.</span></li>)}</ul> : <p className="mt-3 text-sm text-muted-foreground">{report.validation.narrative.checked ? `All ${report.validation.narrative.checked} numbers match the OM or a verified metric.` : "There were no numbers to check."}</p>}</>}{report.validation.textTruncated && <p className="mt-4 border-l-2 border-warning pl-3 text-sm text-muted-foreground">Document text was truncated. Some information may not have been reviewed.</p>}</section>
      </TabsContent>
      <TabsContent value="chat" className="mt-6"><ChatPanel saved={saved}/></TabsContent>
    </Tabs>
    {file && <PageViewer file={file} target={viewing} onClose={() => setViewing(null)}/>}
    <footer className="mt-10 border-t pt-5 text-xs leading-6 text-muted-foreground"><p className="flex items-start gap-2"><ShieldCheck className="mt-1 size-4 shrink-0"/>{REPORT_NOTE}</p><p className="mt-3 break-words">{report.meta.fileName} · {report.meta.pageCount} pages · {report.meta.model} · {report.meta.processedAt} {sample ? "" : ` · ${(report.meta.durationMs / 1000).toFixed(1)}s`}</p></footer>
  </section>;
}
