// Reads an OM's text in the browser so only text (not the images that make OMs large) is uploaded.
// Pages with no text layer (scanned PDFs) are read with OCR (tesseract.js), also in the browser.

import { tagNumbers, type PageTags } from "./pdf-labels";

export type TextItemLike = { str: string; hasEOL?: boolean; transform?: number[]; width?: number; height?: number };
export type ExtractProgress = { stage: "reading" | "ocr"; page: number; pageCount: number };
export type ExtractedPdf = { pages: string[]; pageCount: number; ocrPages: number[]; /** Per page, the label and column printed next to each number, by line. OCR pages have none. */ tags?: PageTags[]; /** Pages with no text layer that OCR did not get to. */ unreadPages?: number[] };

export const MIN_PAGE_CHARS = 25;      // a page with less text than this is treated as an image
export const MAX_OCR_PAGES = 40;       // OCR is slow (a few seconds per page); cap it

export type TextLine = { text: string; items: number[] };
/** Joins pdf.js text items into lines: a new line starts at an end-of-line marker or when the baseline moves. */
export function itemsToLines(items: TextItemLike[]): TextLine[] {
  const lines: TextLine[] = [];
  let current = "";
  let used: number[] = [];
  let lastY: number | null = null;
  const flush = () => { if (current.trim()) lines.push({ text: current.trim().replace(/\s+/g, " "), items: used }); current = ""; used = []; };
  items.forEach((item, index) => {
    const y = item.transform?.[5] ?? null;
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 2 && current.trim()) flush();
    if (item.str) { current += (current && !current.endsWith(" ") && !item.str.startsWith(" ") ? " " : "") + item.str; if (item.str.trim()) used.push(index); }
    if (y !== null) lastY = y;
    if (item.hasEOL && current.trim()) flush();
  });
  flush();
  return lines;
}
export const itemsToText = (items: TextItemLike[]): string => itemsToLines(items).map(l => l.text).join("\n");

/** The text items that print a quote, and the lines it continues on. Quotes are whole lines of the same text, so this is a lookup, not a guess. */
export function findQuote(items: TextItemLike[], quote: string, continues = ""): number[] {
  const plain = (s: string) => s.replace(/\s+/g, " ").trim();
  const wanted = plain(quote);
  if (!wanted) return [];
  const lines = itemsToLines(items);
  // Very long lines are cut at 500 characters by the workflow, and n8n may join a table row differently.
  const squeezed = (s: string) => s.replace(/\s/g, "");
  const hit = lines.find(l => l.text === wanted) ?? lines.find(l => l.text.startsWith(wanted)) ?? lines.find(l => squeezed(l.text) === squeezed(wanted)) ?? (wanted.length >= 12 ? lines.find(l => l.text.includes(wanted)) : undefined);
  if (!hit) return [];
  const found = [...hit.items];
  // Follow the wrapped sentence line by line, and stop as soon as a line does not carry it on.
  let rest = squeezed(continues);
  for (const line of lines.slice(lines.indexOf(hit) + 1)) {
    const text = squeezed(line.text);
    if (!rest || !text || !(rest.startsWith(text) || text.startsWith(rest))) break;
    found.push(...line.items);
    rest = rest.slice(text.length);
  }
  return found;
}

/** pdf.js with its worker set up. */
export async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  return pdfjs;
}

export function pagesNeedingOcr(pages: string[]): number[] {
  return pages.flatMap((text, i) => (text.replace(/\s/g, "").length < MIN_PAGE_CHARS ? [i] : []));
}

export async function extractPdfText(file: File, onProgress?: (p: ExtractProgress) => void): Promise<ExtractedPdf> {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  try {
    const pageCount = doc.numPages;
    const pages: string[] = [];
    const tags: PageTags[] = [];
    for (let n = 1; n <= pageCount; n++) {
      onProgress?.({ stage: "reading", page: n, pageCount });
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const items = content.items as TextItemLike[];
      const lines = itemsToLines(items);
      pages.push(lines.map(l => l.text).join("\n"));
      tags.push(tagNumbers(items, lines));
      page.cleanup();
    }
    const scanned = pagesNeedingOcr(pages);
    const ocrTargets = scanned.slice(0, MAX_OCR_PAGES);
    const ocrPages: number[] = [];
    let read = 0;
    if (ocrTargets.length) try {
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
          if (text.replace(/\s/g, "").length >= MIN_PAGE_CHARS) { pages[index] = text; tags[index] = {}; ocrPages.push(index + 1); }
          canvas.width = 0; canvas.height = 0;
          page.cleanup();
          read = k + 1;
        }
      } finally { await worker.terminate(); }
    } catch (e) {
      // Without OCR the pages that do have text are still worth reading. A cancelled analysis stops here.
      if (e instanceof DOMException && e.name === "AbortError") throw e;
    }
    return { pages, pageCount, ocrPages, tags, unreadPages: scanned.slice(read).map(i => i + 1) };
  } finally { await task.destroy(); }
}
