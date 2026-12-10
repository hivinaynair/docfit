/**
 * Docfit domain types. These describe what the UI needs from a backend; the
 * mock in `src/lib/mock` implements them today, a real service can later.
 */

export type StepId = "spreadsheet" | "template" | "match" | "review" | "export";

/** A file the user picked. `size` is in bytes. */
export interface FileMeta {
  name: string;
  size: number;
  /** Lower-case extension without the dot, e.g. "xlsx". */
  ext: string;
}

export interface User {
  name: string;
  initials: string;
  email?: string;
  image?: string | null;
}

export interface ProjectSummary {
  id: string;
  name: string;
}

/* ------------------------------------------------------------------ */
/* Spreadsheet                                                         */
/* ------------------------------------------------------------------ */

export interface Column {
  id: string;
  name: string;
  /** Written once above the table ("Pay Month | Nov 2026"): the same value on every record. */
  fixed?: boolean;
}

export interface SheetInfo {
  id: string;
  name: string;
  rowCount: number;
  /** The sheet's column names (from its header row), so people can tell sheets apart. */
  columns?: string[];
}

export interface Spreadsheet {
  file: FileMeta;
  sheetName: string;
  /** Which sheet of the file this is (the reader's id for it). */
  sheetId?: string;
  sheetCount: number;
  /** 1-based sheet row that holds the column names. */
  headerRow: number;
  /** Suggested header row (what we detected). */
  suggestedHeaderRow: number;
  /** First rows of the sheet as raw cells, for the header-row picker. */
  previewRows: string[][];
  columns: Column[];
  /** Data rows (empty rows already skipped), keyed by column id. */
  rows: Record<string, string>[];
  /** Sheet row numbers that were empty and are skipped. */
  emptyRowNumbers: number[];
  /** Rows with content that are not students: hidden (or filtered out) rows, and total/signature lines under the table. */
  skippedRows?: { row: number; reason: "hidden" | "total" }[];
}

export type SpreadsheetProblem =
  | "tooLarge"
  | "locked"
  /** The file never reached us (connection). */
  | "readFailed"
  /** The file reached us, but reading it failed on our side. */
  | "serverFailed"
  | "empty"
  | "looksLikeTemplate"
  | "wrongType";

export type SpreadsheetReadResult =
  | { kind: "ok"; spreadsheet: Spreadsheet }
  | { kind: "pickSheet"; sheets: SheetInfo[]; suggestedSheetId: string }
  | { kind: "problem"; problem: SpreadsheetProblem };

/* ------------------------------------------------------------------ */
/* Template                                                            */
/* ------------------------------------------------------------------ */

/** A place in the template that gets filled from the spreadsheet. */
export interface Place {
  id: string;
  label: string;
  /** Rough capacity in characters before the text stops fitting. */
  capacity?: number;
  /** How the template itself prints this value (added when sent to the browser; not stored). */
  look?: PlaceLook;
}

/** A place's own formatting in the template, where it is known: what the edit toolbar starts from. */
export interface PlaceLook {
  font?: string;
  /** Font size in pt at each size step: index 0 is step −3, index 3 is no step, index 6 is step +3. */
  sizes?: number[];
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  align?: "left" | "center" | "right";
}

export interface Template {
  file: FileMeta;
  pageCount: number;
  pageSize: string;
  places: Place[];
  /** The template as a PDF, to show it (added when sent to the browser; not stored). */
  previewUrl?: string;
  /** What a second look at the places found (AI, on upload) could not settle. Absent: nothing to say. */
  check?: TemplateCheck;
}

export interface TemplateCheck {
  /** Printed labels of blanks that may have been missed. */
  missed: string[];
  /** Labels of places whose value may not land where it should. */
  unsure: string[];
}

export type TemplateProblem =
  | "tooLarge"
  | "locked"
  /** The file never reached us (connection). */
  | "readFailed"
  /** The file reached us, but reading or converting it failed on our side. */
  | "serverFailed"
  | "looksLikeSpreadsheet"
  | "scan"
  | "wrongType";

export type TemplateReadResult =
  | { kind: "ok"; template: Template }
  | { kind: "problem"; problem: TemplateProblem };

/* ------------------------------------------------------------------ */
/* Matching                                                            */
/* ------------------------------------------------------------------ */

export type JoinSeparator = "space" | "comma" | "none";

export type MatchSource =
  | { kind: "column"; columnId: string }
  | { kind: "join"; columnIds: string[]; separator: JoinSeparator }
  | { kind: "text"; text: string }
  /** Left blank on purpose: counts as matched, and an empty value is never reported as missing. */
  | { kind: "blank" }
  /** Nothing chosen yet. */
  | { kind: "none" };

export interface Match {
  placeId: string;
  source: MatchSource;
  /** True when the AI isn't sure and the user hasn't confirmed it yet. */
  unsure: boolean;
}

export type MatchStatus = "matched" | "unsure" | "empty";

/* ------------------------------------------------------------------ */
/* Review                                                              */
/* ------------------------------------------------------------------ */

export type IssueType = "overflow" | "missing" | "duplicate" | "extraPage";

export interface Issue {
  id: string;
  type: IssueType;
  documentId: string;
  placeId: string;
}

/**
 * A way to fix an issue, offered in the issue popover:
 * wrap = let the text run onto a second line; shrink = smaller text so it fits on one line;
 * shorten = a shorter wording of the same text.
 */
export type FixKind = "wrap" | "shrink" | "shorten";

export interface FixSuggestion {
  kind: FixKind;
  /** shorten: the shorter text this fix would put in. */
  value?: string;
}

/**
 * Fonts a value can be set in. Each one is installed in the render service
 * (render-service/app.py), or has a same-width stand-in there.
 */
export const FONT_FAMILIES = ["Arial", "Times New Roman", "Calibri", "Cambria", "Courier New", "Noto Sans", "Noto Serif"] as const;
export type FontFamily = (typeof FONT_FAMILIES)[number];

/** Text colours a value can be set in (#rrggbb, lower case). */
export const TEXT_COLORS = [
  { value: "#000000", label: "Black" },
  { value: "#4b5563", label: "Grey" },
  { value: "#14213d", label: "Navy" },
  { value: "#2457e8", label: "Blue" },
  { value: "#c93b3b", label: "Red" },
  { value: "#2e7d32", label: "Green" },
] as const;
export type TextColor = (typeof TEXT_COLORS)[number]["value"];

/** Per-place text styling a user (or the AI) applied. */
export interface TextStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** Absent: the template's own font. */
  font?: FontFamily;
  /** Absent: the template's own colour. */
  color?: TextColor;
  /** Font size step relative to the template, e.g. -1, +1. */
  sizeStep?: number;
  align?: "left" | "center" | "right";
  /** Shrink to fit the available space. */
  fit?: boolean;
  /** The value may run onto a second line (a chosen fix, so it is no longer an issue). */
  wrap?: boolean;
}

export interface FilledDocument {
  id: string;
  /** Index into spreadsheet rows. */
  rowIndex: number;
  values: Record<string, string>;
  /** Pages this document takes (1 for a one-page template unless it overflows). */
  pageCount: number;
  /** Style overrides for this document only, keyed by place id. */
  styles: Record<string, TextStyle>;
}

export interface PreparedDocuments {
  documents: FilledDocument[];
  issues: Issue[];
  /** Real rendered pages: PDF URL per document id (absent with the mock). */
  pdfUrls?: Record<string, string>;
}

export type AiMessage =
  | { id: string; role: "user"; text: string }
  | { id: string; role: "ai"; kind: "done"; text: string; undoable: boolean }
  | { id: string; role: "ai"; kind: "clarify"; text: string; options: string[] }
  | { id: string; role: "ai"; kind: "thinking" };

export type ApplyTo = "this" | "choose" | "all";

export interface AiReply {
  kind: "done" | "clarify";
  text: string;
  options?: string[];
  /** Style changes to apply, keyed by place id. */
  styles?: Record<string, TextStyle>;
  /** Template label changes, keyed by place id (e.g. "Std" → "Class"). */
  labels?: Record<string, string>;
}

/* ------------------------------------------------------------------ */
/* Export                                                              */
/* ------------------------------------------------------------------ */

export type ExportFormat = "pdf" | "word" | "zip" | "print";

export interface ExportRequest {
  format: ExportFormat;
  fileName: string;
  /** ZIP only: columns that make up each file name, e.g. roll no. + name. */
  nameBy: string[];
}

export interface ExportResult {
  fileName: string;
  /** Where the finished file can be downloaded again (real backend). */
  downloadUrl?: string;
  /** Print was handled by the backend (the combined PDF opened in a new tab). */
  printed?: boolean;
}
