// Reads an OM's text in the browser so only text (not the images that make OMs large) is uploaded.
// Pages with no text layer (scanned PDFs) are read with OCR (tesseract.js), also in the browser.

export type TextItemLike = { str: string; hasEOL?: boolean; transform?: number[] };
export type ExtractProgress = { stage: "reading" | "ocr"; page: number; pageCount: number };
export type ExtractedPdf = { pages: string[]; pageCount: number; ocrPages: number[] };

export const MIN_PAGE_CHARS = 25;      // a page with less text than this is treated as an image
export const MAX_OCR_PAGES = 40;       // OCR is slow (a few seconds per page); cap it

/** Joins pdf.js text items into lines: a new line starts at an end-of-line marker or when the baseline moves. */
export function itemsToText(items: TextItemLike[]): string {
  const lines: string[] = [];
  let current = "";
  let lastY: number | null = null;
  for (const item of items) {
    const y = item.transform?.[5] ?? null;
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && current.trim()) { lines.push(current.trim()); current = ""; }
    if (item.str) current += (current && !current.endsWith(" ") && !item.str.startsWith(" ") ? " " : "") + item.str;
    if (y !== null) lastY = y;
    if (item.hasEOL && current.trim()) { lines.push(current.trim()); current = ""; }
  }
  if (current.trim()) lines.push(current.trim());
  return lines.map(l => l.replace(/\s+/g, " ")).join("\n");
}

export function pagesNeedingOcr(pages: string[]): number[] {
  return pages.flatMap((text, i) => (text.replace(/\s/g, "").length < MIN_PAGE_CHARS ? [i] : []));
}

export async function extractPdfText(file: File, onProgress?: (p: ExtractProgress) => void): Promise<ExtractedPdf> {
  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  try {
    const pageCount = doc.numPages;
    const pages: string[] = [];
    for (let n = 1; n <= pageCount; n++) {
      onProgress?.({ stage: "reading", page: n, pageCount });
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      pages.push(itemsToText(content.items as TextItemLike[]));
      page.cleanup();
    }
    const ocrTargets = pagesNeedingOcr(pages).slice(0, MAX_OCR_PAGES);
    const ocrPages: number[] = [];
    if (ocrTargets.length) {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("eng");
      try {
        for (const [k, index] of ocrTargets.entries()) {
          onProgress?.({ stage: "ocr", page: k + 1, pageCount: ocrTargets.length });
          const page = await doc.getPage(index + 1);
          const viewport = page.getViewport({ scale: 2 });
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
          await page.render({ canvas, viewport }).promise;
          const { data } = await worker.recognize(canvas);
          const text = data.text.split("\n").map(l => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
          if (text.replace(/\s/g, "").length >= MIN_PAGE_CHARS) { pages[index] = text; ocrPages.push(index + 1); }
          canvas.width = 0; canvas.height = 0;
          page.cleanup();
        }
      } finally { await worker.terminate(); }
    }
    return { pages, pageCount, ocrPages };
  } finally { await task.destroy(); }
}
