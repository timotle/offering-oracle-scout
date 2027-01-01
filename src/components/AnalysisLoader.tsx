import { useEffect, useState } from "react";
import { Check, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReadingPages } from "@/components/ReadingPages";
import type { AnalysisProgress } from "@/lib/deal-analysis";

const STEPS = ["Reading pages in your browser", "Reading scanned pages (OCR)", "Extracting metrics with AI", "Verifying evidence", "Building report"];
export function AnalysisLoader({ file, progress, onCancel }: { file?: File | null; progress?: AnalysisProgress | null; onCancel?: () => void }) {
  const [elapsed, setElapsed] = useState(0);
  const [aiStart, setAiStart] = useState<number | null>(null);
  useEffect(() => { const start = Date.now(); const id = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000); return () => clearInterval(id); }, []);
  useEffect(() => { if (progress?.stage === "analyzing" && aiStart === null) setAiStart(elapsed); }, [progress, aiStart, elapsed]);
  const step = progress?.stage === "reading" ? 0 : progress?.stage === "ocr" ? 1 : progress?.stage === "analyzing" ? Math.min(2 + Math.floor((elapsed - (aiStart ?? elapsed)) / 5), STEPS.length - 1) : 0;
  const detail = progress && progress.stage !== "analyzing" ? ` (${progress.page} of ${progress.pageCount})` : "";
  return <section className="rounded-lg bg-card p-6 sm:p-8" aria-label="Analysis progress" aria-busy="true">
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3"><h2 className="text-lg font-semibold text-navy">Analyzing your deal</h2><div className="flex shrink-0 items-center gap-4"><span className="text-sm tabular-nums text-muted-foreground">{elapsed}s elapsed</span>{onCancel && <Button variant="outline" size="sm" onClick={onCancel}>Cancel analysis</Button>}</div></div>
    <ol className="mt-6 grid gap-3">{STEPS.map((label, i) => <li key={label} className={`flex items-center gap-3 text-sm ${i > step ? "text-muted-foreground" : "text-navy"}`} aria-current={i === step ? "step" : undefined}>
      <span className={`flex size-7 shrink-0 items-center justify-center rounded-full ${i < step ? "bg-success/10 text-success" : i === step ? "bg-accent text-brand-blue" : "bg-muted"}`}>{i < step ? <Check className="size-4"/> : i === step ? <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none"/> : i + 1}</span>{label}{i === step ? detail : ""}
    </li>)}</ol>
    {file && <ReadingPages file={file} read={progress?.stage === "reading" ? progress.page - 1 : 0} done={!!progress && progress.stage !== "reading"}/>}
  </section>;
}
