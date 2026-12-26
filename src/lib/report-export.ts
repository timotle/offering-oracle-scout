import type { Report } from "./deal-analysis";
import { fullQuote, getEvidenceRows, sortRisks } from "./deal-analysis";

export const SOURCE_LEGEND = "Explicit = printed in OM, Calculated = derived from verified OM values, Missing = not in OM";
export const REPORT_NOTE = "Figures are extracted from the uploaded OM and verified against the cited page text. Always confirm against source documents.";

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
export async function deliverFile(blob: Blob, filename: string) {
  const file = new File([blob], filename, { type: blob.type });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return; }
    catch (e) { if (e instanceof DOMException && e.name === "AbortError") return; }
  }
  downloadBlob(blob, filename);
}
export function reportFilename(report: Report, extension: string) {
  const stem = report.meta.fileName.replace(/\.pdf$/i, "").replace(/[^a-zA-Z0-9_.-]/g, "-") || "deal";
  return `${stem}-report.${extension}`;
}

export async function buildPdfReport(report: Report): Promise<Blob> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF();
  const margin = 16;
  const width = 178;
  let y = 24;
  const text = (value: string, size = 10) => {
    doc.setFontSize(size);
    const lines = doc.splitTextToSize(value, width) as string[];
    for (const line of lines) {
      if (y > 251) { doc.addPage(); y = 22; }
      doc.text(line, margin, y); y += size * 0.48;
    }
    y += 4;
  };
  const heading = (value: string) => { if (y > 232) { doc.addPage(); y = 22; } doc.setFont("helvetica", "bold"); text(value, 15); doc.setFont("helvetica", "normal"); };
  const table = (head: string[], body: string[][]) => {
    autoTable(doc, { startY: y, head: [head], body, margin: { left: margin, right: margin, top: 22, bottom: 45 }, styles: { fontSize: 8, overflow: "linebreak", cellPadding: 3 }, theme: "grid", rowPageBreak: "avoid" });
    y = (doc as typeof doc & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y;
    y += 10;
  };
  text("DealScreen AI | Investment report", 22);
  heading(report.property.name);
  text(report.property.location);
  text(`${report.property.assetType} | Units: ${report.property.units} | Year built: ${report.property.yearBuilt}`);
  text(`Asking price: ${report.property.askingPrice}`, 13);
  heading(`Recommendation: ${report.recommendation}`);
  text(report.recommendationRationale);
  table(["Core metric", "Value", "Source", "Period", "Page"], report.coreMetrics.map(m => [m.label, m.value, m.sourceType, m.period ?? "—", m.evidence.map(e => e.page === null ? "—" : String(e.page)).join(", ") || "—"]));
  report.coreMetrics.filter(m => m.note).forEach(m => text(`${m.label}: ${m.note}`));
  if (report.checks?.length) { heading("Cross-checks"); report.checks.forEach(c => text(`${c.status}: ${c.label}. ${c.detail}`)); }
  doc.addPage(); y = 22;
  heading("Executive summary"); text(report.executiveSummary);
  heading("Investment thesis"); text(report.investmentThesis);
  const findings = (title: string, items: Report["risks"]) => {
    heading(title);
    if (!items.length) text("None returned.");
    items.forEach(r => { text(`${r.severity}: ${r.title}`, 12); text(r.explanation); r.evidence.forEach(e => text(`${e.page === null ? "Page unavailable" : `p. ${e.page}`} — ${fullQuote(e)}`)); });
  };
  findings("Risks", sortRisks(report.risks)); findings("Opportunities", report.opportunities);
  heading("Diligence questions"); report.diligenceQuestions.forEach((q, i) => text(`${i + 1}. ${q}`));
  heading("Missing information");
  if (!report.missingInformation.length) text("None returned.");
  report.missingInformation.forEach(m => text(`${m.metric} — ${m.status}${m.reason ? `: ${m.reason}` : ""}`));
  heading("Evidence");
  table(["Metric / finding", "Value", "Page", "Evidence quote"], getEvidenceRows(report).flatMap(r => (r.evidence.length ? r.evidence : [{ page: null, quote: "No evidence returned" }]).map(e => [r.label, r.value, e.page === null ? "—" : String(e.page), fullQuote(e)])));
  heading("Verification"); text(`Accepted fields: ${report.validation.acceptedFields} | Rejected fields: ${report.validation.rejectedFields}`);
  if (report.validation.textTruncated) text("Document text was truncated during analysis.");
  report.validation.narrative?.unsupported.forEach(u => text(`Number in the text not found in the OM | ${u.section}: ${u.text}`));
  report.validation.rejected.forEach(r => text(`${r.field} | ${JSON.stringify(r.value)} | Line ${r.line}: ${r.reason}`));
  text(REPORT_NOTE);
  const count = doc.getNumberOfPages();
  for (let p = 1; p <= count; p++) {
    doc.setPage(p); doc.setFontSize(7);
    const footer = doc.splitTextToSize(`${report.meta.fileName} | ${report.meta.model} | ${report.meta.processedAt}`, width) as string[];
    doc.text(footer, margin, 263);
    doc.text(doc.splitTextToSize(SOURCE_LEGEND, width) as string[], margin, 274);
    doc.text(`${p} / ${count}`, 194, 288, { align: "right" });
  }
  return doc.output("blob");
}
