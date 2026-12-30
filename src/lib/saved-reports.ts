// Reports this browser has made, with their page text, PDF, chat and checked questions.
// They live in memory first and are copied to IndexedDB, so a refresh or a closed tab loses nothing.
import { useSyncExternalStore } from "react";
import { isReport, type AnalysisResult, type Report } from "./deal-analysis";
import { askOm, isSample, type ChatAnswer, type ChatTurn } from "./roadmap";
import { underwritingKey } from "./underwriting";

export type ChatEntry = { question: string; answer?: ChatAnswer; error?: string };
export type SavedReport = {
  id: string; savedAt: string; fileSize: number; report: Report;
  pages: string[] | null; ocrPages: number[]; unreadPages: number[];
  chat: ChatEntry[]; checked: string[];
  /** The PDF itself, kept so that a quote can still be shown on its page. */
  file: File | null;
  /** False when this browser refused to store it, or when it is a sample or a copy from the comparison. */
  kept: boolean; temporary?: boolean;
};
export const MAX_SAVED = 20;
export const INTERRUPTED = "The page closed before this answer arrived.";

// ---------- IndexedDB ----------
let opening: Promise<IDBDatabase> | null = null;
function database(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("dealscreen", 1);
    request.onupgradeneeded = () => { request.result.createObjectStore("reports", { keyPath: "id" }); request.result.createObjectStore("files"); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB is unavailable"));
  }).catch((e: unknown) => { opening = null; throw e; });
  return opening;
}
async function transact<T>(stores: string[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const request = work(tx);
    tx.oncomplete = () => resolve(request ? request.result : undefined);
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("The browser refused to save"));
  });
}
async function write(entry: SavedReport): Promise<boolean> {
  const { file: _file, kept: _kept, ...row } = entry;
  try { await transact(["reports"], "readwrite", tx => { tx.objectStore("reports").put(row); }); return true; } catch { return false; }
}

// ---------- What is on screen ----------
let list: SavedReport[] = [];
let loaded = false;
const listeners = new Set<() => void>();
const none: SavedReport[] = [];
const changed = (next: SavedReport[]) => { list = next; listeners.forEach(f => f()); };
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const newest = (a: SavedReport, b: SavedReport) => b.savedAt.localeCompare(a.savedAt);
export const getSaved = (id: string) => list.find(e => e.id === id);
export function useSavedReports(): SavedReport[] { return useSyncExternalStore(subscribe, () => list, () => none); }

/** Reads reports this window does not know yet, such as after a refresh or from another window. */
export async function loadSavedReports(): Promise<void> {
  try {
    const rows = (await transact<SavedReport[]>(["reports"], "readonly", tx => tx.objectStore("reports").getAll() as IDBRequest<SavedReport[]>)) ?? [];
    const fresh: SavedReport[] = [];
    for (const row of rows) {
      if (getSaved(row.id) || !isReport(row.report)) continue;
      const file = await transact<File>(["files"], "readonly", tx => tx.objectStore("files").get(row.id) as IDBRequest<File>).catch(() => undefined);
      const chat = (row.chat ?? []).map(e => (e.answer || e.error ? e : { ...e, error: INTERRUPTED }));
      fresh.push({ ...row, chat, checked: row.checked ?? [], unreadPages: row.unreadPages ?? [], file: file ?? null, kept: true });
    }
    const unseen = fresh.filter(e => !getSaved(e.id));
    if (unseen.length || !loaded) { loaded = true; changed([...list, ...unseen].sort(newest)); }
  } catch { loaded = true; }
}

const blank = { chat: [], checked: [], unreadPages: [], ocrPages: [], pages: null, fileSize: 0 };
/** Shows a report that is not one of this browser's own analyses: the sample, or a comparison column. */
export function showTemporary(id: string, report: Report, file: File | null = null) {
  if (!getSaved(id)) changed([...list, { ...blank, id, savedAt: "", report, file, kept: false, temporary: true }]);
}

export async function addSavedReport(result: AnalysisResult, file: File): Promise<string> {
  const id = crypto.randomUUID();
  const entry: SavedReport = { ...blank, id, savedAt: new Date().toISOString(), fileSize: file.size, report: result.report, pages: result.pages, ocrPages: result.ocrPages, unreadPages: result.unreadPages ?? [], file, kept: true };
  changed([entry, ...list]);
  // The report matters more than the PDF, so a full disk only costs the PDF.
  const kept = await write(entry);
  if (kept) await transact(["files"], "readwrite", tx => { tx.objectStore("files").put(file, id); }).catch(() => {});
  else change(id, e => ({ ...e, kept: false }), false);
  for (const old of list.filter(e => !e.temporary).slice(MAX_SAVED)) await deleteSavedReport(old.id);
  return id;
}

export async function deleteSavedReport(id: string): Promise<void> {
  const entry = getSaved(id);
  changed(list.filter(e => e.id !== id));
  if (entry && !list.some(e => underwritingKey(e.report) === underwritingKey(entry.report))) { try { localStorage.removeItem(underwritingKey(entry.report)); } catch { /* nothing was stored */ } }
  await transact(["reports", "files"], "readwrite", tx => { tx.objectStore("reports").delete(id); tx.objectStore("files").delete(id); }).catch(() => {});
}

function change(id: string, edit: (e: SavedReport) => SavedReport, store = true) {
  const entry = getSaved(id);
  if (!entry) return;
  const next = edit(entry);
  changed(list.map(e => (e.id === id ? next : e)));
  if (store && next.kept) void write(next);
}

export const setChecked = (id: string, question: string, on: boolean) => change(id, e => ({ ...e, checked: on ? [...new Set([...e.checked, question])] : e.checked.filter(q => q !== question) }));

export const isAnswering = (e: SavedReport) => e.chat.some(c => !c.answer && !c.error);
/** Asks one question at a time. The answer is stored even if the person has moved to another screen. */
export async function askSaved(id: string, question: string): Promise<void> {
  const entry = getSaved(id), q = question.trim();
  if (!entry?.pages || !q || isAnswering(entry)) return;
  const history: ChatTurn[] = entry.chat.flatMap(e => (e.answer ? [{ role: "user" as const, content: e.question }, { role: "assistant" as const, content: e.answer.answer }] : []));
  // Trying a failed question again replaces the failure.
  change(id, e => ({ ...e, chat: [...e.chat.filter(c => !(c.error && c.question === q)), { question: q }] }));
  const settle = (done: Partial<ChatEntry>) => change(id, e => ({ ...e, chat: e.chat.map(c => (!c.answer && !c.error ? { ...c, ...done } : c)) }));
  try { settle({ answer: await askOm(q, entry.pages, entry.report.meta.fileName, history) }); }
  catch (err) { settle({ error: err instanceof Error ? err.message : "Something went wrong. Please try again." }); }
}

export const savedCopyOf = (reports: SavedReport[], file: File) => reports.find(e => !e.temporary && !isSample(e.report) && e.report.meta.fileName === file.name && e.fileSize === file.size);
