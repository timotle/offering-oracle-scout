import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Check } from "lucide-react";
import { loadPdfjs } from "@/lib/pdf-text";

const SHOWN = 12;
/** Drawing pages needs a second copy of the file in memory, so very large memos go without the pictures. */
const MAX_BYTES = 30 * 1024 * 1024;

/** The memo's own first pages, ticked off as the app reads them. `read` is the number of pages read so far. */
export function ReadingPages({ file, read, done }: { file: File; read: number; done: boolean }) {
  const [count, setCount] = useState(0);
  const [drawn, setDrawn] = useState(0);
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  useEffect(() => {
    if (file.size > MAX_BYTES) return;
    let active = true;
    let stop: (() => Promise<void>) | undefined;
    void (async () => {
      const pdfjs = await loadPdfjs();
      const data = new Uint8Array(await file.arrayBuffer());
      if (!active) return;
      const task = pdfjs.getDocument({ data });
      stop = () => task.destroy();
      const doc = await task.promise;
      if (!active) return;
      setCount(doc.numPages);
      for (let n = 1; n <= Math.min(doc.numPages, SHOWN); n++) {
        const page = await doc.getPage(n);
        // The tiles are on the page once the count is known.
        while (active && !canvases.current[n - 1]) await new Promise(requestAnimationFrame);
        const canvas = canvases.current[n - 1];
        if (!active || !canvas) return;
        const viewport = page.getViewport({ scale: 280 / page.getViewport({ scale: 1 }).width });
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        await page.render({ canvas, viewport }).promise;
        page.cleanup();
        if (!active) return;
        setDrawn(n);
      }
    })().catch(() => { /* The pictures are extra. The analysis goes on without them. */ });
    return () => { active = false; void stop?.().catch(() => {}); };
  }, [file]);
  if (!count) return null;
  const finished = done ? count : read;
  return <div className="mt-7" data-testid="reading-pages">
    <ul className="reading-pages" aria-hidden="true">{Array.from({ length: Math.min(count, SHOWN) }, (_, i) => {
      // A page is ticked once it is both read and drawn, so the ticks never run ahead of the pictures.
      const ticked = i < finished && i < drawn;
      return <li key={i} style={{ "--turn": i } as CSSProperties} className="reading-page" data-read={ticked}>
        <div className="reading-sheet"><canvas ref={el => { canvases.current[i] = el; }}/></div>
        <span className="reading-label">{i + 1}{ticked && <Check className="size-3"/>}</span>
      </li>;
    })}</ul>
    {count > SHOWN && <p className="mt-2 text-xs text-muted-foreground">And {count - SHOWN} more {count - SHOWN === 1 ? "page" : "pages"}</p>}
  </div>;
}
