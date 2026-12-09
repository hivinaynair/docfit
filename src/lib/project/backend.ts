import type { JobInfo, ProjectSnapshot, ReviewChange, ReviewPayload } from "./api-types";
import type {
  FixSuggestion,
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

/** Thrown by `exportDocuments` when the free export limit is used up. */
export class ExportLimitError extends Error {
  constructor(public limit: number) {
    super("Free export limit reached");
    this.name = "ExportLimitError";
  }
}

/**
 * Persistence for a real, server-backed project. The mock has none, so the
 * store treats every `sync` call as optional.
 */
export interface ProjectSync {
  load(): Promise<ProjectSnapshot>;
  rename(name: string): Promise<void>;
  saveMatches(matches: Match[]): Promise<void>;
  removeSpreadsheet(): Promise<void>;
  removeTemplate(): Promise<void>;
  /** Store a review change. Resolves with fresh pages once the affected documents are re-filled (null if nothing to re-fill). */
  saveReview(change: ReviewChange): Promise<ReviewPayload | null>;
  fetchReview(): Promise<ReviewPayload>;
  /** Follow a prepare job that was already running (e.g. after a reload). */
  watchPrepare(job: JobInfo, opts?: CallOptions<number>): Promise<PreparedDocuments>;
  /** The "Try a sample" files. */
  sampleFiles(): Promise<{ spreadsheet: File; template: File }>;
  /** Download a finished export again without making a new one. */
  downloadAgain(result: ExportResult): void;
}

/**
 * Everything the front-end needs from the Docfit back-end.
 * `src/lib/mock/backend.ts` implements it with timers and fixed data;
 * swap in an HTTP implementation via `setBackend()`.
 */
export interface DocfitBackend {
  createProject(): Promise<ProjectSummary>;

  /** A backend bound to one project (the HTTP backend needs the id; the mock returns itself). */
  forProject?(projectId: string): DocfitBackend;
  /** Server persistence; absent for the mock. */
  sync?: ProjectSync;
  /** Remember a picked file so a later "use it as the template instead" can upload it. */
  rememberFile?(file: File): void;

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

  /** The ways this issue can be fixed, best first. Empty when only a person can fix it. */
  suggestFixes(issue: Issue, current: PreparedDocuments, opts?: CallOptions): Promise<FixSuggestion[]>;

  /** Fix issues with the chosen suggestion (none = the engine's own choice). Returns the updated documents. */
  fixIssues(
    issues: Issue[],
    current: PreparedDocuments,
    opts?: CallOptions & { fix?: FixSuggestion }
  ): Promise<PreparedDocuments>;

  /** Free-form change request from the Ask AI panel. */
  askAi(
    prompt: string,
    context: { applyTo: ApplyTo; pageCount: number; template: Template; documentIds?: string[] },
    opts?: CallOptions
  ): Promise<AiReply>;

  exportDocuments(request: ExportRequest, opts?: CallOptions<number>): Promise<ExportResult>;
}
