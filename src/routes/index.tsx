import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AlertCircle, Columns3, ScanSearch, Users } from "lucide-react";
import { CompareView } from "@/components/CompareView";
import { PipelineBoard } from "@/components/PipelineBoard";
import { addToComparison, loadComparison, reportKey, saveComparison } from "@/lib/roadmap";
import { DealUploader } from "@/components/DealUploader";
import { AnalysisLoader } from "@/components/AnalysisLoader";
import { ResultsDashboard } from "@/components/ResultsDashboard";
import { analyzeDealWithText, parseReport, type AnalysisProgress, type AnalysisResult, type Report } from "@/lib/deal-analysis";
import { Button } from "@/components/ui/button";

const title = "DealScreen AI — Instant CRE Deal Screening";
const description =
  "Upload an Offering Memorandum and receive an instant AI investment summary with cap rate, NOI, risks, and a buy/consider/pass recommendation.";

export const Route = createFileRoute("/")({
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

function Index() {
  const [file, setFile] = useState<File | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<AnalysisProgress | null>(null);
  // The PDF behind the report on screen, and whether that report is the built-in sample.
  const [source, setSource] = useState<{ file: File | null; sample: boolean }>({ file: null, sample: false });
  const [view, setView] = useState<"home" | "compare" | "pipeline">("home");
  const [compare, setCompare] = useState<Report[]>([]);
  useEffect(() => setCompare(loadComparison()), []);
  const updateCompare = (list: Report[]) => { setCompare(list); saveComparison(list); };
  const reset = () => { setFile(null); setResult(null); setError(null); setView("home"); };

  const handleAnalyze = async () => {
    if (!file) return;
    setResult(null);
    setError(null);
    setIsAnalyzing(true);
    setProgress(null);
    try {
      const analyzed = await analyzeDealWithText(file, { onProgress: setProgress });
      setSource({ file, sample: false });
      setResult(analyzed);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while analyzing this deal. Please try again.",
      );
    } finally {
      setIsAnalyzing(false);
    }
  };

  const openSample = async () => {
    setError(null);
    try {
      const [{ default: raw }, response] = await Promise.all([import("@/data/sample-report.json"), fetch("/samples/harbor-point.pdf").catch(() => null)]);
      const pdf = response?.ok ? new File([await response.blob()], "harbor-point.pdf", { type: "application/pdf" }) : null;
      setSource({ file: pdf, sample: true });
      setResult({ report: parseReport(raw), pages: null, ocrPages: [] });
      setView("home");
    } catch { setError("The sample report couldn’t be opened. Please try again."); }
  };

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
      <div className={result || view !== "home" ? "gallery-workspace" : "gallery-upload-workspace"}>
        {view === "compare" ? <CompareView reports={compare} onBack={() => setView("home")} onClear={() => updateCompare([])} onRemove={r => updateCompare(compare.filter(x => reportKey(x) !== reportKey(r)))} onOpen={r => { setSource({ file: null, sample: false }); setResult({ report: r, pages: null, ocrPages: [] }); setView("home"); }} />
        : view === "pipeline" ? <PipelineBoard onBack={() => setView("home")} />
        : result ? <ResultsDashboard report={result.report} file={source.file} sample={source.sample} pages={result.pages} ocrPages={result.ocrPages} onReset={reset} onCompare={r => { updateCompare(addToComparison(compare, r)); setView("compare"); }} onOpenPipeline={source.sample ? undefined : () => setView("pipeline")} /> : <>
        <header className="text-center">
          <h1 className="text-4xl font-semibold tracking-tight text-navy sm:text-5xl">AI Deal Screening</h1>
          <p className="mx-auto mt-4 max-w-2xl text-base text-muted-foreground">
            Upload an Offering Memorandum and receive an instant investment summary.
          </p>
        </header>

        <div className="mt-8 rounded-2xl border bg-card p-5 shadow-[var(--shadow-card)] sm:p-6">
          <DealUploader
            file={file}
            onFileChange={setFile}
            onAnalyze={handleAnalyze}
            isAnalyzing={isAnalyzing}
          />
        </div>

        {!isAnalyzing && <p className="mt-5 text-center text-sm text-muted-foreground">No memorandum to hand? <button type="button" className="text-brand-blue underline underline-offset-4" onClick={() => void openSample()}>See a sample report</button></p>}

        {isAnalyzing ? <div className="mt-8"><AnalysisLoader progress={progress} /></div> : null}
        {error && !isAnalyzing ? (
          <div
            role="alert"
            className="mt-8 flex items-start gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-5"
          >
            <AlertCircle className="mt-0.5 size-5 shrink-0 text-destructive" />
            <div>
              <p className="text-sm font-semibold text-destructive">Analysis failed</p>
              <p className="mt-1 text-sm text-muted-foreground">{error}</p>
              <Button variant="outline" className="mt-4" onClick={reset}>Try another file</Button>
            </div>
          </div>
        ) : null}
        </>}
      </div>
    </main>
  );
}
