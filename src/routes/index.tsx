import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AlertCircle, Columns3, ScanSearch, Users } from "lucide-react";
import { CompareView } from "@/components/CompareView";
import { PipelineBoard } from "@/components/PipelineBoard";
import { addToComparison, loadComparison, reportKey, saveComparison } from "@/lib/roadmap";
import { DealUploader } from "@/components/DealUploader";
import { AnalysisLoader } from "@/components/AnalysisLoader";
import { ResultsDashboard } from "@/components/ResultsDashboard";
import { analyzeDealWithText, type AnalysisProgress, type AnalysisResult, type Report } from "@/lib/deal-analysis";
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
      setResult(await analyzeDealWithText(file, { onProgress: setProgress }));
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

  return (
    <main className="min-h-screen bg-[image:var(--gradient-surface)]">
      <div className={`mx-auto px-4 py-10 sm:px-6 sm:py-16 ${result || view !== "home" ? "max-w-6xl" : "max-w-5xl"}`}>
        {view === "compare" ? <CompareView reports={compare} onBack={() => setView("home")} onClear={() => updateCompare([])} onRemove={r => updateCompare(compare.filter(x => reportKey(x) !== reportKey(r)))} onOpen={r => { setResult({ report: r, pages: null, ocrPages: [] }); setView("home"); }} />
        : view === "pipeline" ? <PipelineBoard onBack={() => setView("home")} />
        : result ? <ResultsDashboard report={result.report} pages={result.pages} ocrPages={result.ocrPages} onReset={reset} onCompare={r => { updateCompare(addToComparison(compare, r)); setView("compare"); }} onOpenPipeline={() => setView("pipeline")} /> : <>
        <header className="text-center">
          <span className="inline-flex items-center gap-2 rounded-full border bg-card px-4 py-1.5 text-xs font-medium uppercase tracking-widest text-navy shadow-[var(--shadow-card)]">
            <ScanSearch className="size-4 text-brand-blue" />
            DealScreen AI
          </span>
           <h1 className="mt-6 text-4xl font-semibold text-navy sm:text-5xl">
            AI Deal Screening
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base text-muted-foreground sm:text-lg">
            Upload an Offering Memorandum and receive an instant investment summary.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <Button variant="outline" onClick={() => setView("compare")}><Columns3 />Compare deals{compare.length ? ` (${compare.length})` : ""}</Button>
            <Button variant="outline" onClick={() => setView("pipeline")}><Users />Team pipeline</Button>
          </div>
        </header>

        <div className="mt-12 rounded-3xl border bg-card p-6 shadow-[var(--shadow-card)] sm:p-8">
          <DealUploader
            file={file}
            onFileChange={setFile}
            onAnalyze={handleAnalyze}
            isAnalyzing={isAnalyzing}
          />
        </div>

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
