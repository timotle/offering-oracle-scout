export type Cell = string | number | null | undefined;
/** Text that starts with = + - @ would run as a formula in Excel, and OM text is not trusted. Numbers are left alone. */
function escapeCell(cell: Cell): string {
  if (cell === null || cell === undefined) return "";
  if (typeof cell === "number") return Number.isFinite(cell) ? String(cell) : "";
  const safe = /^[=+\-@\t\r]/.test(cell) ? `'${cell}` : cell;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
export const toCsv = (rows: Cell[][]): string => rows.map(row => row.map(escapeCell).join(",")).join("\r\n");
/** The byte order mark makes Excel read the file as UTF-8. */
export const csvBlob = (rows: Cell[][]) => new Blob(["\ufeff", toCsv(rows)], { type: "text/csv;charset=utf-8" });
