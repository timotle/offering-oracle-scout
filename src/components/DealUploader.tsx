import { useCallback, useRef, useState } from "react";
import { FileText, UploadCloud, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { validatePdf } from "@/lib/deal-analysis";

interface Props {
  file: File | null;
  onFileChange: (file: File | null) => void;
  onAnalyze: () => void;
  isAnalyzing: boolean;
}

export function DealUploader({ file, onFileChange, onAnalyze, isAnalyzing }: Props) {
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const accept = useCallback(
    (candidate: File | undefined) => {
      if (!candidate) return;
      if (isAnalyzing) return;
      const validationError = validatePdf(candidate);
      if (validationError) {
        setError(validationError);
        onFileChange(null);
        return;
      }
      setError(null);
      onFileChange(candidate);
    },
    [onFileChange, isAnalyzing],
  );

  return (
    <div className="space-y-5">
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload an Offering Memorandum PDF"
        aria-disabled={isAnalyzing}
        onClick={() => { if (!isAnalyzing) inputRef.current?.click(); }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (!isAnalyzing) inputRef.current?.click(); }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          accept(e.dataTransfer.files?.[0]);
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-14 text-center transition-colors",
          dragging
            ? "border-brand-blue bg-accent"
            : "border-border bg-[image:var(--gradient-surface)] hover:border-brand-blue-light",
        )}
      >
        <span className="flex size-14 items-center justify-center rounded-full bg-accent text-navy">
          <UploadCloud className="size-6" />
        </span>
        <p className="mt-4 text-base font-semibold text-navy">
          Drag & drop your Offering Memorandum
        </p>
        <p className="mt-1 text-sm text-muted-foreground">or click to browse — PDF only, up to 100 MB. Scanned pages are read with OCR.</p>
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          disabled={isAnalyzing}
          onChange={(e) => { accept(e.target.files?.[0]); e.target.value = ""; }}
        />
      </div>

      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}

      {file ? (
        <div className="flex items-center justify-between rounded-xl border bg-card px-4 py-3 shadow-[var(--shadow-card)]">
          <div className="flex min-w-0 items-center gap-3">
            <FileText className="size-5 shrink-0 text-brand-blue" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-navy">{file.name}</p>
              <p className="text-xs text-muted-foreground">
                {(file.size / 1024 / 1024).toFixed(2)} MB
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={isAnalyzing}
            aria-label="Remove file"
            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-navy"
            onClick={() => onFileChange(null)}
          >
            <X className="size-4" />
          </Button>
        </div>
      ) : null}

      <Button
        variant="hero"
        size="lg"
        className="h-14 w-full text-base"
        disabled={!file || isAnalyzing}
        onClick={onAnalyze}
      >
        {isAnalyzing ? "Analyzing…" : "Analyze Deal"}
      </Button>
    </div>
  );
}