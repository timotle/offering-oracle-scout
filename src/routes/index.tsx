import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Columns3, ScanSearch, Users } from "lucide-react";
import { CompareView } from "@/components/CompareView";
import { PipelineBoard } from "@/components/PipelineBoard";
import { SavedReports } from "@/components/SavedReports";
import { COMPARE_KEY, MAX_COMPARE, addToComparison, isSample, loadComparison, reportKey, saveComparison } from "@/lib/roadmap";
import { addSavedReport, deleteSavedReport, getSaved, loadSavedReports, savedCopyOf, showTemporary, useSavedReports } from "@/lib/saved-reports";
import { DealUploader } from "@/components/DealUploader";
import { AnalysisLoader } from "@/components/AnalysisLoader";
import { ResultsDashboard } from "@/components/ResultsDashboard";
import { analyzeDealWithText, parseReport, type AnalysisProgress, type Report } from "@/lib/deal-analysis";
import { Button } from "@/components/ui/button";

const title = "DealScreen AI — Instant CRE Deal Screening";
const description =
  "Upload an Offering Memorandum and receive an instant AI investment summary with cap rate, NOI, risks, and a buy/consider/pass recommendation.";

// The screen lives in the address, so refresh, back and forward work as they do on any website.
type Screen = { view?: "compare" | "pipeline"; report?: string };
const SAMPLE = "sample";
const FROM_COMPARE = "compare-";

export const Route = createFileRoute("/")({
  validateSearch: (s: Record<string, unknown>): Screen => ({
    ...(s["view"] === "compare" || s["view"] === "pipeline" ? { view: s["view"] } : {}),
    ...(typeof s["report"] === "string" && s["report"] ? { report: s["report"] } : {}),
  }),
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

async function sampleReport() {
  const [{ default: raw }, response] = await Promise.all([import("@/data/sample-report.json"), fetch("/samples/harbor-point.pdf").catch(() => null)]);
  const pdf = response?.ok ? new File([await response.blob()], "harbor-point.pdf", { type: "application/pdf" }) : null;
  showTemporary(SAMPLE, parseReport(raw), pdf);
}

function Index() {
  const { view = "home", report: openId } = Route.useSearch();
  const navigate = Route.useNavigate();
  const [file, setFile] = useState<File | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; undo?: () => void } | null>(null);
  const [progress, setProgress] = useState<AnalysisProgress | null>(null);
  // An analysis that finished while another screen was open. It waits instead of replacing that screen.
  const [waiting, setWaiting] = useState<string | null>(null);
  const running = useRef<AbortController | null>(null);
  const action = useRef(0);
  const screen = useRef<Screen>({});
  screen.current = { ...(view === "home" ? {} : { view }), ...(openId ? { report: openId } : {}) };
  const all = useSavedReports();
  const saved = all.filter(e => !e.temporary);
  const open = openId ? all.find(e => e.id === openId) : undefined;
  const ready = waiting ? all.find(e => e.id === waiting) : undefined;

  const go = useCallback((next: Screen, replace = false) => { action.current++; if (!replace) setNotice(null); void navigate({ search: next, replace }); }, [navigate]);
  const setView = (v: "home" | "compare" | "pipeline") => go({ ...(v === "home" ? {} : { view: v }), ...(openId ? { report: openId } : {}) });

  // Reads what this browser saved, and looks again when the person returns from another window.
  useEffect(() => {
    void loadSavedReports();
    const again = () => void loadSavedReports();
    window.addEventListener("focus", again);
    return () => window.removeEventListener("focus", again);
  }, []);

  // A report named in the address but not in memory: after a refresh, or from an old link.
  useEffect(() => {
    if (!openId || getSaved(openId)) return;
    let active = true;
    void (async () => {
      if (openId === SAMPLE) await sampleReport().catch(() => {});
      else if (openId.startsWith(FROM_COMPARE)) { const r = loadComparison().find(x => FROM_COMPARE + x.meta.processedAt === openId); if (r) showTemporary(openId, r); }
      else await loadSavedReports();
      if (!active || getSaved(openId)) return;
      setNotice({ text: "That report isn’t saved in this browser. Choose one below or analyze the PDF again." });
      go(screen.current.view ? { view: screen.current.view } : {}, true);
    })();
    return () => { active = false; };
  }, [openId, go]);

  // ---------- Comparison ----------
  const [compare, setCompare] = useState<Report[]>([]);
  const compareStored = useRef(true);
  useEffect(() => {
    setCompare(loadComparison());
    const sync = (e: StorageEvent) => { if (e.key === COMPARE_KEY || e.key === null) setCompare(loadComparison()); };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  /** Starts from what is stored now, because another window may have changed it. */
  const updateCompare = (edit: (list: Report[]) => Report[]) => {
    const before = compareStored.current ? loadComparison() : compare;
    const after = edit(before);
    setCompare(after);
    compareStored.current = saveComparison(after);
    return { before, after };
  };
  const undo = (before: Report[]) => () => { updateCompare(() => before); setNotice(null); };
  const addCompare = (r: Report) => {
    const { before, after } = updateCompare(list => addToComparison(list, r));
    const left = before.length === MAX_COMPARE ? before.find(x => !after.some(y => reportKey(y) === reportKey(x)) && x.property.name !== r.property.name) : undefined;
    setView("compare");
    if (!compareStored.current) setNotice({ text: "This browser couldn’t save the comparison. It will be gone when you close this page." });
    else if (left) setNotice({ text: `The comparison holds ${MAX_COMPARE} deals, so ${left.property.name} was taken out.` });
  };
  const openFromCompare = (r: Report) => {
    const own = saved.find(e => reportKey(e.report) === reportKey(r));
    if (own) return go({ report: own.id });
    if (isSample(r)) return void openSample();
    showTemporary(FROM_COMPARE + r.meta.processedAt, r);
    go({ report: FROM_COMPARE + r.meta.processedAt });
  };

  // ---------- Analysis ----------
  const reset = () => { setFile(null); setError(null); go({}); };
  const chooseFile = (next: File | null) => { setFile(next); setError(null); };
  const cancel = () => { running.current?.abort(); running.current = null; setIsAnalyzing(false); };

  const handleAnalyze = async () => {
    // A ref, because several clicks can arrive before the button is drawn as disabled.
    if (!file || running.current) return;
    const mine = running.current = new AbortController();
    action.current++;
    setWaiting(null);
    setError(null);
    setNotice(null);
    setIsAnalyzing(true);
    setProgress(null);
    try {
      const analyzed = await analyzeDealWithText(file, { onProgress: setProgress, signal: mine.signal });
      if (running.current !== mine) return;
      const id = await addSavedReport(analyzed, file);
      if (running.current !== mine) return;
      if (screen.current.report || screen.current.view) setWaiting(id);
      else go({ report: id });
    } catch (err) {
      if (running.current !== mine) return;
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while analyzing this deal. Please try again.",
      );
    } finally {
      if (running.current === mine) { running.current = null; setIsAnalyzing(false); }
    }
  };
  // Closing or refreshing now would throw away an analysis that is already being paid for.
  useEffect(() => {
    if (!isAnalyzing) return;
    const ask = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [isAnalyzing]);

  const openSample = async () => {
    setError(null);
    const started = ++action.current;
    try {
      await sampleReport();
      // Something else was opened or started while the sample was loading.
      if (started === action.current) go({ report: SAMPLE });
    } catch { setError("The sample report couldn’t be opened. Please try again."); }
  };

  const onUpload = view === "home" && !openId;
  const banner = "mb-5 flex flex-wrap items-center justify-between gap-3 rounded-md border bg-card px-4 py-3 text-sm";
  return (
    <main className="min-h-screen bg-[image:var(--gradient-surface)]">
      <header className="gallery-nav">
        <div className="gallery-nav-inner">
          <button type="button" className="gallery-brand" onClick={() => setView("home")}><span className="gallery-logo"><ScanSearch className="size-6" /></span>DealScreen AI</button>
          <nav aria-label="Main navigation" className="gallery-nav-links">
            <Button variant="ghost" aria-current={view === "home" ? "page" : undefined} onClick={() => setView("home")}><ScanSearch />Analyze</Button>
            <Button variant="ghost" aria-current={view === "compare" ? "page" : undefined} onClick={() => setView("compare")}><Columns3 />Compare deals{compare.length ? ` (${compare.length})` : ""}</Button>
            <Button variant="ghost" aria-current={view === "pipeline" ? "page" : undefined} onClick={() => setView("pipeline")}><Users />Team pipeline</Button>
          </nav>
        </div>
      </header>
      <div className={!onUpload ? "gallery-workspace" : "gallery-upload-workspace"}>
        {ready && <div role="status" className={banner}><span>{ready.report.property.name} is ready.</span><Button variant="outline" size="sm" onClick={() => { setWaiting(null); go({ report: ready.id }); }}>Open report</Button></div>}
        {error && !onUpload && <div role="alert" className={banner}><span><strong className="text-destructive">Analysis failed.</strong> {error}</span><Button variant="outline" size="sm" onClick={() => setError(null)}>Dismiss</Button></div>}
        {isAnalyzing && !onUpload && <div role="status" className={banner}><span>Still analyzing {file?.name}…</span><Button variant="outline" size="sm" onClick={() => go({})}>Show progress</Button></div>}
        {notice && <div role="status" className={banner}><span>{notice.text}</span>{notice.undo ? <Button variant="outline" size="sm" onClick={notice.undo}>Undo</Button> : <Button variant="outline" size="sm" onClick={() => setNotice(null)}>Dismiss</Button>}</div>}
        {view === "compare" ? <CompareView reports={compare} onBack={() => setView("home")} onClear={() => { const { before } = updateCompare(() => []); setNotice({ text: "The comparison was cleared.", undo: undo(before) }); }} onRemove={r => { const { before } = updateCompare(list => list.filter(x => reportKey(x) !== reportKey(r))); setNotice({ text: `${r.property.name} was removed.`, undo: undo(before) }); }} onOpen={openFromCompare} />
        : view === "pipeline" ? <PipelineBoard onBack={() => setView("home")} />
        : openId ? open ? <ResultsDashboard key={open.id} saved={open} sample={isSample(open.report)} onReset={reset} onCompare={addCompare} onOpenPipeline={isSample(open.report) ? undefined : () => setView("pipeline")} />
          : <p role="status" className="text-sm text-muted-foreground">Opening the report…</p>
        : <>
        <div className="upload-layout">
        <header>
          <h1 className="text-4xl font-semibold text-navy sm:text-5xl">AI Deal Screening</h1>
          <p className="mt-4 max-w-[38ch] text-lg leading-8 text-muted-foreground">
            Upload an Offering Memorandum and receive an instant investment summary.
          </p>
          {!isAnalyzing && <p className="mt-6 text-sm text-muted-foreground">No memorandum to hand? <button type="button" className="text-brand-blue underline underline-offset-4" onClick={() => void openSample()}>See a sample report</button></p>}
        </header>

        <div className="min-w-0">
          {isAnalyzing ? <AnalysisLoader file={file} progress={progress} onCancel={cancel} /> : null}
          <div className={isAnalyzing ? "hidden" : undefined}>
          <DealUploader
            file={file}
            onFileChange={chooseFile}
            onAnalyze={handleAnalyze}
            isAnalyzing={isAnalyzing}
            onOpenSaved={file && savedCopyOf(saved, file) ? () => go({ report: savedCopyOf(saved, file)!.id }) : undefined}
          />
          </div>

        {error && !isAnalyzing ? (
          <div
            role="alert"
            className="mt-8 flex items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-5"
          >
            <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" />
            <div>
              <p className="text-sm font-semibold text-destructive">Analysis failed</p>
              <p className="mt-1 text-sm text-muted-foreground">{error}</p>
              <Button variant="outline" className="mt-4" onClick={reset}>Try another file</Button>
            </div>
          </div>
        ) : null}
        {saved.length > 0 && !isAnalyzing ? <SavedReports reports={saved} onOpen={id => go({ report: id })} onDelete={id => void deleteSavedReport(id)} /> : null}
        </div>
        </div>
        </>}
      </div>
    </main>
  );
}
