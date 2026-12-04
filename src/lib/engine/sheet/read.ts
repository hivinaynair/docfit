/**
 * Spreadsheet reading (no AI). .xlsx/.xlsm/.xls/.ods through SheetJS (pure JS), .csv/.tsv with a small
 * RFC 4180 parser. Cell values are the text Excel displays (dates and numbers as formatted).
 */
import * as XLSX from "xlsx";
import type { Column, FileMeta, SheetInfo, Spreadsheet, SpreadsheetProblem, SpreadsheetReadResult } from "@/lib/project/types";
import { isCfb, isEncryptedOoxml, isPdf, isZip } from "../sniff";
import { parseCsv } from "./csv";

export const MAX_SHEET_BYTES = 20 * 1024 * 1024;
export const MAX_DATA_ROWS = 10_000;
const PREVIEW_ROWS = 10;
const HEADER_SCAN_ROWS = 20;

const SHEET_EXTS = new Set(["xlsx", "xlsm", "xls", "ods", "csv", "tsv", "txt"]);

export class SheetProblemError extends Error {
  constructor(readonly problem: SpreadsheetProblem) {
    super(`spreadsheet problem: ${problem}`);
    this.name = "SheetProblemError";
  }
}

/** A raw sheet: rows of displayed cell text, trimmed, 0-based. */
interface RawSheet {
  id: string;
  name: string;
  cells: string[][];
}

const ext = (f: FileMeta) => f.ext.toLowerCase().replace(/^\./, "");

function loadWorkbook(bytes: Uint8Array, file: FileMeta): RawSheet[] {
  const e = ext(file);
  if (!SHEET_EXTS.has(e)) throw new SheetProblemError("wrongType");
  if (bytes.length > MAX_SHEET_BYTES) throw new SheetProblemError("tooLarge");
  if (bytes.length === 0) throw new SheetProblemError("empty");
  if (isEncryptedOoxml(bytes)) throw new SheetProblemError("locked");
  if (e === "csv" || e === "tsv" || e === "txt") {
    if (isZip(bytes) || isCfb(bytes) || isPdf(bytes)) throw new SheetProblemError("wrongType");
    return [{ id: "0", name: file.name.replace(/\.[^.]+$/, "") || "Sheet1", cells: parseCsv(bytes) }];
  }
  if (isPdf(bytes)) throw new SheetProblemError("wrongType");
  if (!isZip(bytes) && !isCfb(bytes)) throw new SheetProblemError(e === "xls" ? "readFailed" : "wrongType");
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(bytes, { type: "array", cellDates: false, cellNF: true, cellText: true, cellFormula: false, cellHTML: false, sheetStubs: false, WTF: false });
  } catch (err) {
    const msg = String((err as Error)?.message ?? err).toLowerCase();
    if (msg.includes("password") || msg.includes("encrypt")) throw new SheetProblemError("locked");
    if (isZip(bytes) && !msg.includes("workbook")) throw new SheetProblemError("readFailed");
    throw new SheetProblemError(msg.includes("unsupported") ? "wrongType" : "readFailed");
  }
  if (!wb.SheetNames.length) throw new SheetProblemError("readFailed");
  return wb.SheetNames.map((name, i) => ({ id: String(i), name, cells: sheetCells(wb.Sheets[name]) }));
}

function sheetCells(ws: XLSX.WorkSheet | undefined): string[][] {
  if (!ws || !ws["!ref"]) return [];
  const range = XLSX.utils.decode_range(ws["!ref"]);
  if (range.e.r - range.s.r > MAX_DATA_ROWS + 50) throw new SheetProblemError("tooLarge");
  const out: string[][] = [];
  for (let r = 0; r <= range.e.r; r++) {
    const row: string[] = [];
    for (let c = 0; c <= range.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
      row.push(cell ? displayText(cell) : "");
    }
    out.push(row);
  }
  return trimGrid(out);
}

function displayText(cell: XLSX.CellObject): string {
  let s: string;
  if (cell.w !== undefined && cell.w !== null) s = String(cell.w);
  else if (cell.v === undefined || cell.v === null) s = "";
  else if (cell.t === "b") s = cell.v ? "TRUE" : "FALSE";
  else s = String(cell.v);
  return s.replace(/\r\n?/g, "\n").replace(/[ \t ]+$/g, "").replace(/^[ \t ]+/g, "");
}

/** Drop trailing empty rows and columns. */
function trimGrid(rows: string[][]): string[][] {
  let lastRow = rows.length - 1;
  while (lastRow >= 0 && rows[lastRow].every((v) => v === "")) lastRow--;
  const kept = rows.slice(0, lastRow + 1);
  let lastCol = -1;
  for (const r of kept) for (let c = r.length - 1; c > lastCol; c--) if (r[c] !== "") lastCol = c;
  return kept.map((r) => {
    const x = r.slice(0, lastCol + 1);
    while (x.length < lastCol + 1) x.push("");
    return x;
  });
}

/* ---------------------------------------------------------------- analysis */

const nonEmpty = (r: string[]) => r.filter((v) => v !== "").length;
const looksNumeric = (v: string) => /^[\s₹$€£+-]*[\d,.\s/:-]+%?$/.test(v);

/** 1-based header row: the first row that looks like column names of the table below it. */
export function detectHeaderRow(cells: string[][]): number {
  const scan = cells.slice(0, HEADER_SCAN_ROWS);
  if (!scan.length) return 1;
  const widest = Math.max(...scan.map(nonEmpty));
  for (let i = 0; i < scan.length; i++) {
    const row = scan[i];
    const n = nonEmpty(row);
    if (n < Math.max(2, Math.ceil(widest * 0.6))) continue;
    const vals = row.filter((v) => v !== "");
    const textual = vals.filter((v) => !looksNumeric(v) && v.length <= 60).length;
    if (textual / vals.length < 0.8) continue;
    if (new Set(vals.map((v) => v.toLowerCase())).size < vals.length) continue;
    // the next non-empty row should be data in (roughly) the same columns
    const next = cells.slice(i + 1).find((r) => nonEmpty(r) > 0);
    if (next && nonEmpty(next) < Math.max(1, Math.floor(n * 0.4))) continue;
    return i + 1;
  }
  return Math.max(0, scan.findIndex((r) => nonEmpty(r) > 0)) + 1;
}

const colLetter = (i: number) => XLSX.utils.encode_col(i);

function buildSpreadsheet(raw: RawSheet, file: FileMeta, sheetCount: number, headerRow: number, suggested: number): Spreadsheet {
  const cells = raw.cells;
  const header = cells[headerRow - 1] ?? [];
  const width = Math.max(0, ...cells.map((r) => r.length));
  const dataRows = cells.slice(headerRow);
  const columns: Column[] = [];
  const seen = new Map<string, number>();
  for (let c = 0; c < width; c++) {
    let name = (header[c] ?? "").replace(/\s+/g, " ").trim();
    const hasData = dataRows.some((r) => (r[c] ?? "") !== "");
    if (!name && !hasData) continue;
    if (!name) name = `Column ${colLetter(c)}`;
    const k = name.toLowerCase();
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    if (n > 1) name = `${name} (${n})`;
    columns.push({ id: colLetter(c), name });
  }
  const idx = columns.map((col) => XLSX.utils.decode_col(col.id));
  const rows: Record<string, string>[] = [];
  const emptyRowNumbers: number[] = [];
  dataRows.forEach((r, i) => {
    const sheetRow = headerRow + 1 + i;
    if (idx.every((c) => (r[c] ?? "") === "")) {
      emptyRowNumbers.push(sheetRow);
      return;
    }
    const rec: Record<string, string> = {};
    columns.forEach((col, j) => (rec[col.id] = r[idx[j]] ?? ""));
    rows.push(rec);
  });
  if (rows.length > MAX_DATA_ROWS) throw new SheetProblemError("tooLarge");
  return {
    file,
    sheetName: raw.name,
    sheetCount,
    headerRow,
    suggestedHeaderRow: suggested,
    previewRows: cells.slice(0, Math.max(PREVIEW_ROWS, headerRow + 3)).map((r) => r.slice(0, width)),
    columns,
    rows,
    emptyRowNumbers,
  };
}

/** Lots of prose and no table: probably a document pasted into a workbook. */
function looksLikeTemplate(cells: string[][]): boolean {
  const vals = cells.flat().filter((v) => v !== "");
  if (!vals.length) return false;
  const prose = vals.filter((v) => v.split(/\s+/).length >= 6 || v.length >= 50).length;
  // a table: some row with 3+ cells followed by 2+ rows that fill at least 2 of the same columns
  let table = false;
  for (let i = 0; i < Math.min(cells.length, HEADER_SCAN_ROWS) && !table; i++) {
    const cols = cells[i].map((v, c) => (v !== "" ? c : -1)).filter((c) => c >= 0);
    if (cols.length < 3) continue;
    const below = cells.slice(i + 1).filter((r) => cols.filter((c) => (r[c] ?? "") !== "").length >= 2);
    table = below.length >= 2;
  }
  return !table && prose >= 3 && prose / vals.length >= 0.3;
}

/** Column names in the sheet's header row (first 12). */
const headerNames = (cells: string[][]) =>
  (cells[detectHeaderRow(cells) - 1] ?? []).map((v) => v.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 12);

const dataRowCount = (cells: string[][]) => cells.slice(detectHeaderRow(cells)).filter((r) => nonEmpty(r) > 0).length;

function sheetProblem(raw: RawSheet): SpreadsheetProblem | null {
  if (!raw.cells.some((r) => nonEmpty(r) > 0)) return "empty";
  if (looksLikeTemplate(raw.cells)) return "looksLikeTemplate";
  if (dataRowCount(raw.cells) === 0) return "empty";
  return null;
}

/* ---------------------------------------------------------------- public API */

export async function readSpreadsheet(bytes: Uint8Array, file: FileMeta): Promise<SpreadsheetReadResult> {
  let sheets: RawSheet[];
  try {
    sheets = loadWorkbook(bytes, file);
  } catch (e) {
    if (e instanceof SheetProblemError) return { kind: "problem", problem: e.problem };
    return { kind: "problem", problem: "readFailed" };
  }
  const withData = sheets.filter((s) => s.cells.some((r) => nonEmpty(r) > 0));
  if (!withData.length) return { kind: "problem", problem: "empty" };
  if (withData.length > 1) {
    const infos: SheetInfo[] = withData.map((s) => ({
      id: s.id,
      name: s.name,
      rowCount: dataRowCount(s.cells),
      columns: headerNames(s.cells),
    }));
    const best = [...infos].sort((a, b) => b.rowCount - a.rowCount)[0];
    return { kind: "pickSheet", sheets: infos, suggestedSheetId: best.id };
  }
  const raw = withData[0];
  const problem = sheetProblem(raw);
  if (problem) return { kind: "problem", problem };
  try {
    const h = detectHeaderRow(raw.cells);
    return { kind: "ok", spreadsheet: buildSpreadsheet(raw, file, sheets.length, h, h) };
  } catch (e) {
    if (e instanceof SheetProblemError) return { kind: "problem", problem: e.problem };
    throw e;
  }
}

function pickRaw(bytes: Uint8Array, file: FileMeta, sheetId: string): { raw: RawSheet; count: number } {
  const sheets = loadWorkbook(bytes, file);
  const raw = sheets.find((s) => s.id === sheetId) ?? sheets.find((s) => s.name === sheetId);
  if (!raw) throw new SheetProblemError("readFailed");
  return { raw, count: sheets.length };
}

export async function readSheet(bytes: Uint8Array, file: FileMeta, sheetId: string): Promise<Spreadsheet> {
  const { raw, count } = pickRaw(bytes, file, sheetId);
  const h = detectHeaderRow(raw.cells);
  return buildSpreadsheet(raw, file, count, h, h);
}

export async function setHeaderRow(bytes: Uint8Array, file: FileMeta, sheetId: string, row: number): Promise<Spreadsheet> {
  const { raw, count } = pickRaw(bytes, file, sheetId);
  const max = Math.max(1, raw.cells.length);
  const r = Math.min(Math.max(1, Math.floor(row)), max);
  return buildSpreadsheet(raw, file, count, r, detectHeaderRow(raw.cells));
}
