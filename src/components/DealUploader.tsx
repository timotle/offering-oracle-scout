import { useCallback, useEffect, useRef, useState } from "react";
import { FileText, FileUp, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { validatePdf } from "@/lib/deal-analysis";

interface Props {
  file: File | null;
  onFileChange: (file: File | null) => void;
  onAnalyze: () => void;
  isAnalyzing: boolean;
  /** Set when this file already has a saved report. */
  onOpenSaved?: (() => void) | undefined;
}

export function DealUploader({ file, onFileChange, onAnalyze, isAnalyzing, onOpenSaved }: Props) {
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const accept = useCallback(
    (candidate: File | undefined) => {
      if (!candidate) return;
      if (isAnalyzing) return;
      const validationError = validatePdf(candidate);
      if (validationError) {
        // A file that was already chosen stays chosen.
        setError(validationError);
        return;
      }
      setError(null);
      onFileChange(candidate);
    },
    [onFileChange, isAnalyzing],
  );

  // On a slow connection a PDF can be chosen before the page is ready to notice it.
  const early = useRef(false);
  useEffect(() => {
    if (early.current) return;
    early.current = true;
    if (!file) accept(inputRef.current?.files?.[0]);
  }, [accept, file]);

  // A PDF dropped beside the box would make the browser leave the app and open the file.
  useEffect(() => {
    const stay = (e: DragEvent) => e.preventDefault();
    window.addEventListener("dragover", stay);
    window.addEventListener("drop", stay);
    return () => { window.removeEventListener("dragover", stay); window.removeEventListener("drop", stay); };
  }, []);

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
          if (!isAnalyzing && e.dataTransfer.files.length > 1) setError("One PDF at a time. Only the first file was used.");
        }}
        data-dragging={dragging}
        className={cn(
          "upload-drop flex cursor-pointer flex-col items-start justify-end rounded-lg border border-dashed p-6 sm:min-h-64 sm:p-8",
          dragging
            ? "border-brand-blue bg-accent"
            : "border-input bg-card hover:border-brand-blue-light",
        )}
      >
        <FileUp className="mb-auto size-8 text-brand-blue" strokeWidth={1.5} aria-hidden="true" />
        <p className="mt-8 text-lg font-semibold text-navy">
          Drag & drop your Offering Memorandum
        </p>
        <p className="mt-1 text-sm text-muted-foreground">or click to browse. PDF only, up to 100 MB. Scanned pages are read with OCR.</p>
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
        <div className="flex items-center justify-between rounded-lg border bg-card px-4 py-3 shadow-[var(--shadow-card)]">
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
            onClick={() => { setError(null); onFileChange(null); }}
          >
            <X className="size-4" />
          </Button>
        </div>
      ) : null}

      {onOpenSaved && !isAnalyzing ? (
        <p role="status" className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
          You already analyzed this file.
          <Button type="button" variant="outline" size="sm" onClick={onOpenSaved}>Open saved report</Button>
        </p>
      ) : null}

      <Button
        variant="hero"
        size="lg"
        className="h-12 w-full text-base disabled:bg-none disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100 disabled:shadow-none"
        disabled={!file || isAnalyzing}
        onClick={onAnalyze}
      >
        {isAnalyzing ? "Analyzing…" : "Analyze Deal"}
      </Button>
    </div>
  );
}