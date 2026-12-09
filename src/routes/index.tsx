import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { AlertCircle, ScanSearch } from "lucide-react";
import { DealUploader } from "@/components/DealUploader";
import { AnalysisLoader } from "@/components/AnalysisLoader";
import { ResultsDashboard } from "@/components/ResultsDashboard";
import { analyzeDeal, type Report } from "@/lib/deal-analysis";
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
  const [result, setResult] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reset = () => { setFile(null); setResult(null); setError(null); };

  const handleAnalyze = async () => {
    if (!file) return;
    setResult(null);
    setError(null);
    setIsAnalyzing(true);
    try {
      setResult(await analyzeDeal(file));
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
      <div className={`mx-auto px-4 py-10 sm:px-6 sm:py-16 ${result ? "max-w-6xl" : "max-w-5xl"}`}>
        {result ? <ResultsDashboard report={result} onReset={reset} /> : <>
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
        </header>

        <div className="mt-12 rounded-3xl border bg-card p-6 shadow-[var(--shadow-card)] sm:p-8">
          <DealUploader
            file={file}
            onFileChange={setFile}
            onAnalyze={handleAnalyze}
            isAnalyzing={isAnalyzing}
          />
        </div>

        {isAnalyzing ? <div className="mt-8"><AnalysisLoader /></div> : null}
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
