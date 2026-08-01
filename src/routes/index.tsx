import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { ScanSearch } from "lucide-react";
import { DealUploader } from "@/components/DealUploader";
import { AnalysisLoader } from "@/components/AnalysisLoader";
import { ResultsDashboard } from "@/components/ResultsDashboard";
import { placeholderDeal, type DealAnalysis } from "@/lib/placeholder-deal";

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
    ],
  }),
  component: Index,
});

function Index() {
  const [file, setFile] = useState<File | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<DealAnalysis | null>(null);

  const handleAnalyze = () => {
    setResult(null);
    setIsAnalyzing(true);
    setTimeout(() => {
      setResult(placeholderDeal);
      setIsAnalyzing(false);
    }, 4200);
  };

  return (
    <main className="min-h-screen bg-[image:var(--gradient-surface)]">
      <div className="mx-auto max-w-5xl px-6 py-16">
        <header className="text-center">
          <span className="inline-flex items-center gap-2 rounded-full border bg-card px-4 py-1.5 text-xs font-medium uppercase tracking-widest text-navy shadow-[var(--shadow-card)]">
            <ScanSearch className="size-4 text-brand-blue" />
            DealScreen AI
          </span>
          <h1 className="mt-6 text-4xl font-semibold tracking-tight text-navy sm:text-5xl">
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
        {result && !isAnalyzing ? (
          <div className="mt-10">
            <ResultsDashboard deal={result} />
          </div>
        ) : null}
      </div>
    </main>
  );
}
