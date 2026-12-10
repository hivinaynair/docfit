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
/** rows × columns read at most (a stray value in column XFD must not stall the reader) */
const MAX_GRID_CELLS = 5_000_000;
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
  /** 0-based rows hidden in the sheet (hidden by hand or filtered out) */
  hiddenRows: Set<number>;
  /** hidden or very hidden sheet */
  hidden: boolean;
}

/** A sheet row that holds something but is not a student: hidden, or a total / signature line below the table. */
export interface SkippedRow {
  /** 1-based sheet row */
  row: number;
  reason: "hidden" | "total";
}


const ext = (f: FileMeta) => f.ext.toLowerCase().replace(/^\./, "");

function loadWorkbook(bytes: Uint8Array, file: FileMeta): RawSheet[] {
  const e = ext(file);
  if (!SHEET_EXTS.has(e)) throw new SheetProblemError("wrongType");
  if (bytes.length > MAX_SHEET_BYTES) throw new SheetProblemError("tooLarge");
  if (bytes.length === 0) throw new SheetProblemError("empty");
  if (isEncryptedOoxml(bytes)) throw new SheetProblemError("locked");
  const asText = (delimiter?: string): RawSheet[] => [
    { id: "0", name: file.name.replace(/\.[^.]+$/, "") || "Sheet1", cells: parseCsv(bytes, delimiter), hiddenRows: new Set(), hidden: false },
  ];
  if (e === "csv" || e === "tsv" || e === "txt") {
    if (isZip(bytes) || isCfb(bytes) || isPdf(bytes)) throw new SheetProblemError("wrongType");
    return asText(e === "tsv" ? "\t" : undefined);
  }
  if (isPdf(bytes)) throw new SheetProblemError("wrongType");
  // Many portals export ".xls" files that are really a web page table, Excel 2003 XML or tab-separated text.
  const plain = !isZip(bytes) && !isCfb(bytes);
  if (plain && e !== "xls") throw new SheetProblemError("wrongType");
  const markup = plain && /^(\ufeff)?\s*</.test(new TextDecoder("utf-8").decode(bytes.subarray(0, 200)).replace(/\0/g, ""));
  if (plain && !markup) return asText();
  let wb: XLSX.WorkBook;
  try {
    // (raw for markup: a table cell's text is kept as written, so "007" stays "007")
    wb = XLSX.read(bytes, { type: "array", cellDates: false, cellNF: true, cellText: true, cellFormula: false, cellHTML: false, sheetStubs: false, WTF: false, cellStyles: true, raw: markup });
  } catch (err) {
    if (plain) throw new SheetProblemError("readFailed");
    const msg = String((err as Error)?.message ?? err).toLowerCase();
    if (msg.includes("password") || msg.includes("encrypt")) throw new SheetProblemError("locked");
    if (isZip(bytes) && !msg.includes("workbook")) throw new SheetProblemError("readFailed");
    throw new SheetProblemError(msg.includes("unsupported") ? "wrongType" : "readFailed");
  }
  if (!wb.SheetNames.length) throw new SheetProblemError("readFailed");
  const meta = wb.Workbook?.Sheets ?? [];
  return wb.SheetNames.map((name, i) => {
    const ws = wb.Sheets[name];
    const hiddenRows = new Set<number>();
    (ws?.["!rows"] ?? []).forEach((r, k) => r?.hidden && hiddenRows.add(k));
    return { id: String(i), name, cells: sheetCells(ws), hiddenRows, hidden: !!meta[i]?.Hidden };
  });
}

function sheetCells(ws: XLSX.WorkSheet | undefined): string[][] {
  if (!ws || !ws["!ref"]) return [];
  // the stored dimension can be far larger than the cells really used (A1:XFD1048576): use the cells
  const range = { e: { r: -1, c: -1 } };
  for (const k of Object.keys(ws)) {
    if (k[0] === "!") continue;
    // a formula filled far down the sheet shows nothing in the rows without data: those are not rows
    const c = ws[k] as XLSX.CellObject;
    if ((c.v === undefined || c.v === null || c.v === "") && !c.w) continue;
    const at = XLSX.utils.decode_cell(k);
    if (at.r > range.e.r) range.e.r = at.r;
    if (at.c > range.e.c) range.e.c = at.c;
  }
  if (range.e.r < 0) return [];
  if (range.e.r > MAX_DATA_ROWS + 50 || (range.e.r + 1) * (range.e.c + 1) > MAX_GRID_CELLS) throw new SheetProblemError("tooLarge");
  const out: string[][] = [];
  for (let r = 0; r <= range.e.r; r++) {
    const row: string[] = [];
    for (let c = 0; c <= range.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
      row.push(cell ? displayText(cell) : "");
    }
    out.push(row);
  }
  // a vertically merged cell (one class over many rows) holds its value in the top row only: fill it down;
  // a horizontal merge keeps the value in its first column
  for (const m of ws["!merges"] ?? []) {
    const v = out[m.s.r]?.[m.s.c];
    if (!v) continue;
    for (let r = m.s.r + 1; r <= Math.min(m.e.r, out.length - 1); r++) if (out[r][m.s.c] === "") out[r][m.s.c] = v;
  }
  return trimGrid(out);
}

/** Excel's built-in short date (numFmtId 14) shows in the computer's date order; SheetJS prints it US-style
 *  ("3/14/11"). Docfit's users write dates day first, so show it as dd/mm/yyyy. */
const SHORT_DATE = XLSX.SSF.get_table()[14];
const SHORT_DATE_TIME = XLSX.SSF.get_table()[22];
const LOCALE_DATE_FMT = "dd/mm/yyyy";

/**
 * SheetJS cannot print Indian digit grouping ("#,##,##0.00") or some currency formats and falls back to
 * the bare number: 1234567.5 for a cell Excel shows as "₹ 12,34,567.50". Print those here: grouping,
 * decimals and the text around the number, from the first section of the format.
 */
function formatNumber(v: number, z: string): string | null {
  const fmt = z
    .split(";")[0]
    .replace(/\[\$([^\]-]*)(-[0-9A-Fa-f]+)?\]/g, "$1")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/"([^"]*)"/g, "$1")
    .replace(/_.|\*.|\\/g, "");
  const m = /[#0][#0,]*(\.[0#]+)?/.exec(fmt);
  if (!m || /[%Ee?/]/.test(fmt) || /[dmyhs]/i.test(fmt.replace(m[0], "").replace(/rs\.?/i, ""))) return null;
  const decimals = (m[1] ?? "").replace(/[^0]/g, "").length;
  const [whole, frac] = Math.abs(v).toFixed(decimals).split(".");
  let grouped = whole;
  if (/#,##,##/.test(m[0])) grouped = whole.length > 3 ? whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + whole.slice(-3) : whole;
  else if (m[0].includes(",")) grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fmt.slice(0, m.index) + (v < 0 ? "-" : "") + grouped + (frac ? "." + frac : "") + fmt.slice(m.index + m[0].length);
}

function displayText(cell: XLSX.CellObject): string {
  let s: string;
  let own: string | null = null;
  // the format was not applied (no text, or the bare number): print it ourselves when we can
  if (cell.t === "n" && typeof cell.v === "number" && typeof cell.z === "string" && cell.z !== "General" && (cell.w === undefined || String(cell.w) === String(cell.v)))
    own = formatNumber(cell.v, cell.z);
  if (own !== null) s = own;
  else if (cell.t === "n" && typeof cell.v === "number" && cell.z === SHORT_DATE) s = XLSX.SSF.format(LOCALE_DATE_FMT, cell.v);
  else if (cell.t === "n" && typeof cell.v === "number" && cell.z === SHORT_DATE_TIME) s = XLSX.SSF.format(`${LOCALE_DATE_FMT} h:mm`, cell.v);
  // General shows long whole numbers (Aadhaar, phone) in E-notation and drops digits: print every digit
  else if (cell.t === "n" && typeof cell.v === "number" && Number.isSafeInteger(cell.v) && /E[+-]/i.test(String(cell.w ?? "")) && (!cell.z || cell.z === "General"))
    s = String(cell.v);
  else if (cell.w !== undefined && cell.w !== null) s = String(cell.w);
  else if (cell.v === undefined || cell.v === null) s = "";
  else if (cell.t === "b") s = cell.v ? "TRUE" : "FALSE";
  else s = String(cell.v);
  return s.replace(/[\u200b\ufeff]/g, "").replace(/\r\n?/g, "\n").replace(/[ \t ]+$/g, "").replace(/^[ \t ]+/g, "");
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

/** A label: short, has a letter, not a number or date. */
const isLabel = (v: string) => v.length <= 40 && /\p{L}/u.test(v) && !looksNumeric(v);
const INLINE_DETAIL = /^([^:：]{1,40}?)\s*[:：]\s*(\S[\s\S]*)$/;

/** A row that reads, all of it, as label and value pairs: "Pay Month | Nov 2026", or "Class: 10 B" in one cell. */
function readsAsPairs(row: string[]): boolean {
  const vals = row.filter((v) => v !== "");
  if (!vals.length || vals.length > 8) return false;
  let i = 0;
  while (i < vals.length) {
    const inline = INLINE_DETAIL.exec(vals[i]);
    if (inline && isLabel(inline[1])) i += 1;
    else if (isLabel(vals[i]) && i + 1 < vals.length) i += 2;
    else return false;
  }
  return true;
}

/**
 * Columns where `row` holds text over numbers (or a number over text) in the rows under it: what sets
 * column names apart from the records below them.
 */
function contrast(cells: string[][], at: number): number {
  const row = cells[at];
  const below = cells.slice(at + 1).filter((r) => nonEmpty(r) > 0).slice(0, 6);
  if (below.length < 2) return 0;
  let n = 0;
  row.forEach((v, c) => {
    if (v === "") return;
    const under = below.map((r) => r[c] ?? "").filter((x) => x !== "");
    if (under.length < 2) return;
    const numeric = under.filter(looksNumeric).length / under.length;
    if (looksNumeric(v) ? numeric <= 0.2 : numeric >= 0.8) n++;
  });
  return n;
}

/** 1-based header row: the first row that looks like column names of the table below it. */
export function detectHeaderRow(cells: string[][]): number {
  const scan = cells.slice(0, HEADER_SCAN_ROWS);
  if (!scan.length) return 1;
  const widest = Math.max(...scan.map(nonEmpty));
  const wide = (row: string[]) => nonEmpty(row) >= Math.max(2, Math.ceil(widest * 0.6));
  /** Wide enough, mostly short text, mostly different values: the shape of a row of column names. */
  const shaped = (row: string[]) => {
    if (!wide(row)) return false;
    const vals = row.filter((v) => v !== "");
    if (vals.filter((v) => !looksNumeric(v) && v.length <= 60).length / vals.length < 0.8) return false;
    // a header can repeat a name ("Name" … "Name"); mostly repeated values are not column names
    return new Set(vals.map((v) => v.toLowerCase())).size >= vals.length / 2;
  };
  // column names that are years, day numbers or codes ("Name | 2024 | 2025"): numbers over text below
  let numbered = -1;
  for (let i = 0; i < scan.length; i++) {
    const row = scan[i];
    if (!shaped(row)) {
      const vals = row.filter((v) => v !== "");
      if (
        numbered < 0 &&
        wide(row) &&
        vals.some((v) => !looksNumeric(v)) &&
        vals.every((v) => !looksNumeric(v) || /^\d{1,4}$/.test(v)) &&
        new Set(vals).size === vals.length &&
        !readsAsPairs(row) &&
        contrast(cells, i) > 0
      )
        numbered = i;
      continue;
    }
    const n = nonEmpty(row);
    // the next non-empty row should be data in (roughly) the same columns
    const nextAt = cells.findIndex((r, k) => k > i && nonEmpty(r) > 0);
    const next = nextAt < 0 ? undefined : cells[nextAt];
    if (next && nonEmpty(next) < Math.max(1, Math.floor(n * 0.4))) continue;
    // details written above the table ("Pay Month | Nov 2026") have this shape too: when a row after
    // them is the one that stands over records as column names do, this row is not the header
    if (readsAsPairs(row)) {
      // (a details row counts the real names among its records, so it can score too: the later row
      // wins when it scores as well)
      const own = contrast(cells, i);
      const names = (r: string[], at: number) => shaped(r) && contrast(cells, at) >= Math.max(1, own);
      let j = i + 1;
      while (j < scan.length && (nonEmpty(scan[j]) === 0 || (readsAsPairs(scan[j]) && !names(scan[j], j)))) j++;
      if (j < scan.length && names(scan[j], j)) continue;
    }
    return numbered >= 0 ? numbered + 1 : i + 1;
  }
  if (numbered >= 0) return numbered + 1;
  return Math.max(0, scan.findIndex((r) => nonEmpty(r) > 0)) + 1;
}

const colLetter = (i: number) => XLSX.utils.encode_col(i);

const MAX_DETAILS = 20;

/**
 * Details written once above the table: "Pay Month | Nov 2026" in two cells, or "Class: 10 B" in one.
 * A row counts only when all of it reads as such pairs, so a title line or a stray cell is left alone.
 * `cell` is the value's address (B1): it is the detail's id, and can never clash with a column letter.
 */
function detailsAbove(cells: string[][], headerRow: number, hidden: Set<number>): { cell: string; name: string; value: string }[] {
  const out: { cell: string; name: string; value: string }[] = [];
  const headerStart = (cells[headerRow - 1] ?? []).findIndex((v) => v !== "");
  for (let r = 0; r < headerRow - 1 && out.length < MAX_DETAILS; r++) {
    if (hidden.has(r)) continue;
    const row = cells[r] ?? [];
    const at = row.map((v, c) => (v !== "" ? c : -1)).filter((c) => c >= 0);
    if (!at.length || at.length > 8) continue;
    // right on top of the column names and starting further right: a group heading over some columns
    if (r === headerRow - 2 && at[0] > Math.max(0, headerStart)) continue;
    const found: typeof out = [];
    let i = 0;
    while (i < at.length) {
      const v = row[at[i]];
      const inline = INLINE_DETAIL.exec(v);
      if (inline && isLabel(inline[1])) {
        found.push({ cell: XLSX.utils.encode_cell({ r, c: at[i] }), name: inline[1], value: inline[2] });
        i += 1;
      } else if (isLabel(v) && i + 1 < at.length) {
        // the value is the next filled cell (a merged label leaves a gap)
        found.push({ cell: XLSX.utils.encode_cell({ r, c: at[i + 1] }), name: v.replace(/\s*[:：-]\s*$/, ""), value: row[at[i + 1]] });
        i += 2;
      } else break;
    }
    if (i === at.length) out.push(...found);
  }
  return out.slice(0, MAX_DETAILS);
}

function buildSpreadsheet(raw: RawSheet, file: FileMeta, sheetCount: number, headerRow: number, suggested: number): Spreadsheet {
  const cells = raw.cells;
  const header = cells[headerRow - 1] ?? [];
  const width = cells.reduce((w, r) => Math.max(w, r.length), 0);
  const dataRows = cells.slice(headerRow);
  const columns: Column[] = [];
  // names as written in the sheet are taken first, so "Name (2)" made up for a second "Name" never
  // collides with a column that is really called that
  const written = new Set(header.map((v) => (v ?? "").replace(/\s+/g, " ").trim().toLowerCase()).filter(Boolean));
  const used = new Set<string>();
  const unique = (name: string) => {
    let out = name;
    for (let n = 2; used.has(out.toLowerCase()); n++) {
      out = `${name} (${n})`;
      while (written.has(out.toLowerCase()) && !used.has(out.toLowerCase())) out = `${name} (${++n})`;
    }
    used.add(out.toLowerCase());
    return out;
  };
  for (let c = 0; c < width; c++) {
    let name = (header[c] ?? "").replace(/\s+/g, " ").trim();
    const hasData = dataRows.some((r) => (r[c] ?? "") !== "");
    if (!name && !hasData) continue;
    if (!name) name = `Column ${colLetter(c)}`;
    columns.push({ id: colLetter(c), name: unique(name) });
  }
  const idx = columns.map((col) => XLSX.utils.decode_col(col.id));
  const rows: Record<string, string>[] = [];
  const emptyRowNumbers: number[] = [];
  const skippedRows: SkippedRow[] = [];
  const footer = footerRows(dataRows, idx, (i) => raw.hiddenRows.has(headerRow + i));
  dataRows.forEach((r, i) => {
    const sheetRow = headerRow + 1 + i;
    if (idx.every((c) => (r[c] ?? "") === "")) {
      emptyRowNumbers.push(sheetRow);
      return;
    }
    if (raw.hiddenRows.has(sheetRow - 1)) {
      skippedRows.push({ row: sheetRow, reason: "hidden" });
      return;
    }
    if (footer.has(i)) {
      skippedRows.push({ row: sheetRow, reason: "total" });
      return;
    }
    const rec: Record<string, string> = {};
    columns.forEach((col, j) => (rec[col.id] = r[idx[j]] ?? ""));
    rows.push(rec);
  });
  if (rows.length > MAX_DATA_ROWS) throw new SheetProblemError("tooLarge");
  // details above the table become columns of their own, with the same value on every record
  for (const d of detailsAbove(cells, headerRow, raw.hiddenRows)) {
    columns.push({ id: d.cell, name: unique(d.name.replace(/\s+/g, " ").trim()), fixed: true });
    for (const rec of rows) rec[d.cell] = d.value;
  }
  const sheet: Spreadsheet = {
    file,
    sheetName: raw.name,
    sheetId: raw.id,
    sheetCount,
    headerRow,
    suggestedHeaderRow: suggested,
    previewRows: cells.slice(0, Math.max(PREVIEW_ROWS, headerRow + 3)).map((r) => r.slice(0, width)),
    columns,
    rows,
    emptyRowNumbers,
    skippedRows,
  };
  return sheet;
}

/** Words that start a total / signature line under a class list (never a student's first cell). */
const FOOTER_RE =
  /^(grand\s*total|sub\s*-?\s*total|total\b|signature|sign\b|sign\.|prepared\s+by|checked\s+by|verified\s+by|approved\s+by|class\s*teacher|principal|head\s*(master|mistress)|note\b|एकूण|स्वाक्षरी|कुल\b|हस्ताक्षर)/i;

/**
 * Indexes (into `rows`) of the total / signature lines at the bottom of the table. Conservative: only rows
 * after the last student, and only (a) rows whose first filled cell starts with a total/signature word and
 * that are not filled in like a record (a staff list has "Principal" in its first column), or (b) rows with
 * one or two filled cells that come after such a line or after an empty row, when students normally fill
 * four cells or more; after an empty row alone, a row filled in the way records are (its first column, and
 * numbers where the records have numbers) is a record with details missing, and stays.
 */
function footerRows(rows: string[][], idx: number[], hidden: (i: number) => boolean): Set<number> {
  const filled = (r: string[]) => idx.filter((c) => (r[c] ?? "") !== "").length;
  const counts = rows.map(filled).filter((n) => n > 0).sort((a, b) => a - b);
  // upper quartile: the footer lines themselves must not pull the "normal" row down
  const typical = counts.length ? counts[Math.floor(counts.length * 0.75)] : 0;
  const full = rows.filter((r) => filled(r) >= Math.max(1, typical));
  /** Whether full rows mostly hold a number in this column. */
  const numericCol = new Map(idx.map((c) => [c, full.filter((r) => looksNumeric(r[c] ?? "")).length > full.length / 2]));
  const recordLike = (r: string[]) => (r[idx[0]] ?? "") !== "" && idx.every((c) => (r[c] ?? "") === "" || looksNumeric(r[c]) === numericCol.get(c));
  // walk down; a real student row clears what was taken for a footer above it, so only trailing lines stay
  let out = new Set<number>();
  let footer = false;
  let gap = false;
  for (let i = 0; i < rows.length; i++) {
    const n = filled(rows[i]);
    if (n === 0 || hidden(i)) {
      gap = true;
      continue;
    }
    const vals = idx.map((c) => rows[i][c] ?? "").filter((v) => v !== "");
    const worded = FOOTER_RE.test(vals[0] ?? "") && (n < typical || vals.slice(1).every(looksNumeric));
    if (worded || ((footer || gap) && n <= 2 && typical >= 4 && (footer || !recordLike(rows[i])))) {
      out.add(i);
      footer = true;
    } else {
      out = new Set();
      footer = gap = false;
    }
  }
  return out;
}

/** Lots of prose and no table: probably a document pasted into a workbook. */
function looksLikeTemplate(cells: string[][]): boolean {
  const vals = cells.flat().filter((v) => v !== "");
  if (!vals.length) return false;
  const prose = vals.filter((v) => v.split(/\s+/).length >= 6 || v.length >= 50).length;
  // a table: some row with 2+ cells followed by 2+ rows that fill at least 2 of the same columns
  // (a list of names and addresses is two columns of long text, and still a table)
  let table = false;
  for (let i = 0; i < Math.min(cells.length, HEADER_SCAN_ROWS) && !table; i++) {
    const cols = cells[i].map((v, c) => (v !== "" ? c : -1)).filter((c) => c >= 0);
    if (cols.length < 2) continue;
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
  // hidden sheets (lookup lists, old copies) are never offered, unless every sheet is hidden
  const visible = sheets.some((s) => !s.hidden) ? sheets.filter((s) => !s.hidden) : sheets;
  const withData = visible.filter((s) => s.cells.some((r) => nonEmpty(r) > 0));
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
  const detected = detectHeaderRow(raw.cells);
  const r = Number.isFinite(row) ? Math.min(Math.max(1, Math.floor(row)), max) : detected;
  return buildSpreadsheet(raw, file, count, r, detected);
}
