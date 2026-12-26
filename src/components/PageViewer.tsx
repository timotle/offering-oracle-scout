import { useEffect, useRef, useState } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { ChevronLeft, ChevronRight, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fullQuote } from "@/lib/deal-analysis";
import { findQuote, loadPdfjs, type TextItemLike } from "@/lib/pdf-text";

export type PageTarget = { page: number; quote: string; continues?: string | undefined; opener?: HTMLElement };
type Box = { left: number; top: number; width: number; height: number };

/** Shows the cited PDF page with the quoted line highlighted. The PDF stays in the browser. */
export function PageViewer({ file, target, onClose }: { file: File; target: PageTarget | null; onClose: () => void }) {
  const task = useRef<PDFDocumentLoadingTask | null>(null);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error" | "missing">("loading");
  const [hasText, setHasText] = useState(true);
  const firstBox = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | undefined>(undefined);

  useEffect(() => { if (target) { setPage(target.page); opener.current = target.opener; } }, [target]);
  // One open document per file, released when the report closes.
  useEffect(() => () => { void task.current?.destroy(); task.current = null; }, [file]);

  useEffect(() => {
    if (!target || !canvas) return;
    let active = true;
    let render: RenderTask | null = null;
    setState("loading"); setBoxes([]);
    void (async () => {
      try {
        const pdfjs = await loadPdfjs();
        const data = task.current ? null : new Uint8Array(await file.arrayBuffer());
        if (!active) return;
        task.current ??= pdfjs.getDocument({ data: data! });
        const doc: PDFDocumentProxy = await task.current.promise;
        if (!active) return;
        setPageCount(doc.numPages);
        if (page > doc.numPages) { setState("missing"); return; }
        const pdfPage = await doc.getPage(page);
        const natural = pdfPage.getViewport({ scale: 1 });
        // Sharp on screen, but never a canvas so large that a phone runs out of memory.
        const viewport = pdfPage.getViewport({ scale: Math.min(2, 1800 / Math.max(natural.width, natural.height)) });
        if (!active) return;
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        render = pdfPage.render({ canvas, viewport });
        await render.promise;
        const items = (await pdfPage.getTextContent()).items as (TextItemLike & { width: number; height: number })[];
        if (!active) return;
        setHasText(items.some(i => i.str?.trim()));
        const found = page === target.page ? findQuote(items, target.quote, target.continues) : [];
        setBoxes(found.map(i => {
          const item = items[i]!;
          const [a, b, c, d, x, y] = pdfjs.Util.transform(viewport.transform, item.transform!) as number[];
          const height = Math.hypot(c!, d!), width = item.width * viewport.scale;
          // Pages turned on their side run bottom to top; swap the box to match.
          const turned = Math.abs(b!) > Math.abs(a!);
          const box = turned ? { left: b! < 0 ? x! - height : x!, top: b! < 0 ? y! - width : y!, width: height, height: width } : { left: x!, top: y! - height, width, height };
          return { left: box.left / viewport.width * 100, top: box.top / viewport.height * 100, width: box.width / viewport.width * 100, height: box.height * 1.25 / viewport.height * 100 };
        }));
        setState("ready");
      } catch { if (active) setState("error"); }
    })();
    return () => { active = false; render?.cancel(); };
  }, [file, target, page, canvas]);
  useEffect(() => { if (state === "ready") firstBox.current?.scrollIntoView({ block: "center" }); }, [state, boxes]);

  return <Dialog open={target !== null} onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent onCloseAutoFocus={e => { if (opener.current?.isConnected) { e.preventDefault(); opener.current.focus(); } }} className="grid max-h-[92dvh] max-w-4xl grid-rows-[auto_minmax(0,1fr)] rounded-lg">
      <DialogHeader className="pr-8 text-left">
        <DialogTitle className="text-navy">Page {page}{pageCount >= page ? ` of ${pageCount}` : ""}</DialogTitle>
        <DialogDescription className="break-words">{target && (page === target.page ? <>“{fullQuote(target)}”</> : <>The quote is on page {target.page}.</>)}</DialogDescription>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => Math.min(p - 1, pageCount || p))}><ChevronLeft/>Previous</Button>
          <Button variant="outline" size="sm" disabled={!pageCount || page >= pageCount} onClick={() => setPage(p => p + 1)}>Next<ChevronRight/></Button>
          {target && page !== target.page && <Button variant="outline" size="sm" onClick={() => setPage(target.page)}>Back to page {target.page}</Button>}
          {state === "loading" && <span className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin motion-reduce:animate-none"/>Loading page…</span>}
          {state === "ready" && target && page === target.page && !boxes.length && <span className="text-sm text-muted-foreground">{hasText ? "The quote couldn’t be matched to one line, so look for it on this page." : "This page has no selectable text, so the quote can’t be highlighted."}</span>}
        </div>
      </DialogHeader>
      <div className="min-h-0 overflow-auto rounded-md border bg-muted">
        {state === "error" && <p role="alert" className="p-6 text-sm text-destructive">This page couldn’t be shown. Open the PDF on your computer to check page {page}.</p>}
        {state === "missing" && <p role="alert" className="p-6 text-sm text-destructive">The report cites page {page}, but this PDF has {pageCount} pages.</p>}
        <div className={state === "error" || state === "missing" ? "hidden" : "relative"}>
          <canvas ref={setCanvas} role="img" aria-label={`Page ${page} of the offering memorandum`} className="block w-full"/>
          {state === "ready" && boxes.map((b, i) => <div key={i} ref={i === 0 ? firstBox : undefined} data-testid="quote-highlight" className="pointer-events-none absolute rounded-sm bg-[oklch(0.72_0.17_300/0.35)] ring-1 ring-[oklch(0.5_0.2_300/0.8)]" style={{ left: `${b.left}%`, top: `${b.top}%`, width: `${b.width}%`, height: `${b.height}%` }}/>)}
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
