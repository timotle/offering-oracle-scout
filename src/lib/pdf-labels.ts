// Works out which label belongs to which number from where they sit on the page.
// OMs print a headline as "$4,300,000" with "List Price" under it, and the PDF often stores the two far apart,
// so the order of the text alone does not say what a number is.
import type { TextItemLike, TextLine } from "./pdf-text";

/** A number, its label, and for a table cell the column it is in. */
export type NumberTag = { text: string; label?: string; column?: string };
/** Tags for the lines of one page that have any, by line index. */
export type PageTags = Record<number, NumberTag[]>;

type Segment = { text: string; x0: number; x1: number; y: number; h: number; line: number; number: boolean };

const squash = (s: string) => s.replace(/\s+/g, " ").trim();
/** "9 1 . 2 0 %" -> "91.20%" */
const unspace = (s: string) => { const t = squash(s).split(" "); return t.length >= 4 && t.filter(x => x.length === 1).length / t.length >= 0.8 ? t.join("") : squash(s); };
const isNumber = (s: string) => /\d/.test(s) && !/^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(s) && s.replace(/\b(sf|ac|acres?|psf|units?|x|mm?|k|million|na|n\/a)\b/gi, "").replace(/[^a-z]/gi, "").length === 0;
const isLabel = (s: string) => /[a-z]{2}/i.test(s) && s.length <= 48 && s.split(" ").length <= 7 && !/[.!?]$/.test(s) && !/[$%]\s?\d|\d\s?%|\d,\d{3}/.test(s);
/** Words of a headline figure. A tile with one of these under it is not a table cell. */
const HEADLINE = /price|\brate\b|\bnoi\b|units?\b|occupan|built|leased|dscr|\birr\b|multiple|debt|income|\bgla\b|area/i;
const COLUMN = /\bt-?\s?\d{1,2}\b|\bttm\b|trailing|\by(?:ea)?r\.?\s?\d|\b20\d\d\b|pro[- ]?forma|current|actual|historical|in-?place|stabili[sz]ed|adjusted|budget|forecast|projected|\bper (?:unit|sf|bed|key|door|site)\b|\$?\s?\/\s?(?:unit|sf)|\bpsf\b|\$ psf|^market$|% of|^total$/i;
const PERIOD = /\bt-?\s?\d{1,2}\b|\bttm\b|trailing|\by(?:ea)?r\.?\s?\d|\b20\d\d\b|pro[- ]?forma|current|actual|historical|in-?place|stabili[sz]ed|adjusted|budget|forecast|projected/i;

function segmentsOf(items: TextItemLike[], lines: TextLine[]): Segment[] {
  const out: Segment[] = [];
  lines.forEach((line, index) => {
    let current: (Segment & { raw: string }) | null = null;
    const flush = () => { if (current) { const text = unspace(current.raw); if (text) out.push({ text, x0: current.x0, x1: current.x1, y: current.y, h: current.h, line: index, number: isNumber(text) }); } current = null; };
    for (const i of line.items) {
      const it = items[i]; const t = it?.transform;
      if (!it || !t || Math.abs(t[1] ?? 0) > 0.01) continue; // rotated text
      const h = Math.abs(t[3] ?? 0) || it.height || 10, x0 = t[4] ?? 0, x1 = x0 + (it.width ?? 0), y = t[5] ?? 0;
      const gap = current ? x0 - current.x1 : 0;
      if (current && gap > -h && gap < 0.6 * h) { current.raw += (gap > 0.15 * h && !current.raw.endsWith(" ") ? " " : "") + it.str; current.x1 = Math.max(current.x1, x1); current.h = Math.max(current.h, h); }
      else { flush(); current = { raw: it.str, text: "", x0, x1, y, h, line: index, number: false }; }
    }
    flush();
  });
  // One item can hold several cells: "$120,000 $15,000". Those stay one line of text and get no tag.
  return out;
}

const overlap = (a: Segment, b: Segment) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
/** One is above the other: their middles line up or most of the narrower one is covered. */
const sameColumn = (a: Segment, b: Segment) => overlap(a, b) >= 0.5 * Math.min(a.x1 - a.x0, b.x1 - b.x0);

/** The full label: headings in tables and tiles often wrap onto a second line. */
function wrapped(first: Segment, step: 1 | -1, texts: Segment[]): string {
  const parts = [first.text];
  let last = first;
  for (let n = 0; n < 2; n++) {
    const next = texts.find(t => t !== last && Math.abs(t.h - first.h) < 0.15 * first.h && sameColumn(t, first) && (last.y - t.y) * step > 0.5 * first.h && (last.y - t.y) * step < 1.35 * first.h);
    if (!next) break;
    if (step > 0) parts.push(next.text); else parts.unshift(next.text);
    last = next;
  }
  const text = parts.join(" ");
  return text.length <= 60 ? text : first.text;
}

/** Tags every number on a page with the label and column printed next to it. */
export function tagNumbers(items: TextItemLike[], lines: TextLine[]): PageTags {
  const all = segmentsOf(items, lines);
  const texts = all.filter(s => !s.number && isLabel(s.text)), numbers = all.filter(s => s.number);
  const columns = all.filter(s => !s.number && s.text.length <= 40 && COLUMN.test(s.text));
  // A header row names several columns. "Market Rent" beside a figure is only a note.
  const inHeader = new Set(columns.filter(c => columns.some(o => o !== c && Math.abs(o.y - c.y) < 0.8 * c.h && !sameColumn(o, c))));
  const near = numbers.map(n => {
    const onRow = all.filter(t => t !== n && Math.abs(t.y - n.y) < 0.45 * n.h && t.x0 < n.x0);
    const side = (step: 1 | -1) => texts
      .filter(t => sameColumn(t, n) && (n.y - t.y) * step > 0.3 * t.h)
      .map(t => ({ t, gap: step > 0 ? n.y - t.y - 0.8 * t.h : t.y - n.y - 0.8 * n.h }))
      .filter(x => x.gap < 2.8 * Math.max(n.h, x.t.h) && !numbers.some(o => o !== n && sameColumn(o, n) && (n.y - o.y) * step > 0 && (o.y - x.t.y) * step > 0))
      .sort((a, b) => a.gap - b.gap)[0];
    const below = side(1), above = side(-1);
    const row = below && HEADLINE.test(below.t.text) ? undefined : onRow.filter(t => !t.number && isLabel(t.text)).sort((a, b) => b.x0 - a.x0)[0];
    return { n, row, below, above };
  });
  // Two or more numbers after one label make a table row, and only those have column headings.
  const cells = new Map<Segment, number>();
  for (const { row } of near) if (row) cells.set(row, (cells.get(row) ?? 0) + 1);
  // Tiles on one page nearly always put the label on the same side.
  let below = 0, above = 0;
  for (const { row, below: b, above: a } of near) if (!row) { if (b && (!a || b.gap < a.gap)) below++; else if (a) above++; }
  const tags: PageTags = {};
  for (const { n, row, below: b, above: a } of near) {
    const tag: NumberTag = { text: n.text };
    // The heading of a table column can be far above the cell, with only other cells in between.
    const over = columns.filter(t => t.y > n.y + 0.5 * n.h && sameColumn(t, n)).sort((x, y) => x.y - y.y);
    const column = over.find(t => inHeader.has(t)) ?? over[0];
    if (row) {
      tag.label = row.text;
      if (column && (cells.get(row) ?? 0) > 1) {
        tag.column = wrapped(column, -1, texts);
        // "T-12" centered over "Total | $ PSF": the closest period heading in the row above names both.
        if (!PERIOD.test(tag.column)) {
          const top = columns.filter(t => PERIOD.test(t.text) && t.y > column.y + 0.5 * column.h && t.y < column.y + 4 * column.h);
          const middle = (t: Segment) => Math.abs(t.x0 + t.x1 - column.x0 - column.x1) / 2;
          const span = top.sort((x, y) => middle(x) - middle(y))[0];
          if (span && middle(span) < 8 * column.h) tag.column = `${span.text} ${tag.column}`;
        }
      }
    }
    else {
      const close = b && a && Math.abs(b.gap - a.gap) < 0.6 * n.h;
      const pick = !b ? a : !a ? b : close ? (below >= above ? b : a) : b.gap < a.gap ? b : a;
      if (!pick) continue;
      tag.label = wrapped(pick.t, pick === b ? 1 : -1, texts);
    }
    if (!tag.label || tag.label === n.text) continue;
    (tags[n.line] ??= []).push(tag);
  }
  return tags;
}
