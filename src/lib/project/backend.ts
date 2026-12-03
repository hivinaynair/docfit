import type {
  AiReply,
  ApplyTo,
  ExportRequest,
  ExportResult,
  FileMeta,
  Issue,
  Match,
  PreparedDocuments,
  ProjectSummary,
  SheetInfo,
  Spreadsheet,
  SpreadsheetReadResult,
  Template,
  TemplateReadResult,
} from "./types";

/** Options for long-running calls: progress reporting and cancellation. */
export interface CallOptions<P = number> {
  onProgress?: (progress: P) => void;
  signal?: AbortSignal;
}

/** Progress of reading a file: which checklist stage is running (0-based) and overall 0..1. */
export interface ReadProgress {
  stage: number;
  fraction: number;
}

/** Matching progress: places matched so far and a sample page filled with the first row. */
export interface MatchProgress {
  done: number;
  preview: Record<string, string>;
}

/**
 * Everything the front-end needs from the Docfit back-end.
 * `src/lib/mock/backend.ts` implements it with timers and fixed data;
 * swap in an HTTP implementation via `setBackend()`.
 */
export interface DocfitBackend {
  createProject(): Promise<ProjectSummary>;

  /** Read an uploaded spreadsheet. May ask the user to pick a sheet. */
  readSpreadsheet(
    file: File | FileMeta,
    opts?: CallOptions<ReadProgress>
  ): Promise<SpreadsheetReadResult>;
  /** Read a specific sheet after `readSpreadsheet` returned `pickSheet`. */
  readSheet(file: FileMeta, sheet: SheetInfo, opts?: CallOptions<ReadProgress>): Promise<Spreadsheet>;
  /** Re-read the sheet using another row as the column names. */
  setHeaderRow(spreadsheet: Spreadsheet, row: number): Promise<Spreadsheet>;

  /** Read an uploaded Word (.docx) template and find the places to fill. */
  readTemplate(file: File | FileMeta, opts?: CallOptions<ReadProgress>): Promise<TemplateReadResult>;

  /** Match spreadsheet columns to template places. */
  matchFields(
    spreadsheet: Spreadsheet,
    template: Template,
    opts?: CallOptions<MatchProgress>
  ): Promise<Match[]>;

  /** Fill one document per row and check each page. Progress = documents ready so far. */
  prepareDocuments(
    input: { spreadsheet: Spreadsheet; template: Template; matches: Match[] },
    opts?: CallOptions<number>
  ): Promise<PreparedDocuments>;

  /** Ask the AI to fix issues (e.g. shrink text to fit). Returns the updated documents. */
  fixIssues(
    issues: Issue[],
    current: PreparedDocuments,
    opts?: CallOptions
  ): Promise<PreparedDocuments>;

  /** Free-form change request from the Ask AI panel. */
  askAi(
    prompt: string,
    context: { applyTo: ApplyTo; pageCount: number; template: Template },
    opts?: CallOptions
  ): Promise<AiReply>;

  exportDocuments(request: ExportRequest, opts?: CallOptions<number>): Promise<ExportResult>;
}
