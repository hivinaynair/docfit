/**
 * Shapes exchanged between the HTTP backend (browser) and the API routes.
 */
import type {
  FixSuggestion,
  AiMessage,
  ApplyTo,
  ExportFormat,
  FileMeta,
  FilledDocument,
  Issue,
  Match,
  SheetInfo,
  Spreadsheet,
  Template,
  TextStyle,
} from "./types";

export interface Me {
  id: string;
  name: string;
  email: string;
  initials: string;
  image?: string | null;
}

export interface JobInfo {
  id: string;
  type: "prepare" | "refill" | "export";
  status: "queued" | "running" | "done" | "failed" | "cancelled";
  progress: number;
  total: number;
  error?: string | null;
  /** Export jobs: where to download the result. */
  downloadUrl?: string;
  fileName?: string;
}

export interface ReviewPayload {
  documents: FilledDocument[];
  issues: Issue[];
  globalStyles: Record<string, TextStyle>;
  labels: Record<string, string>;
  dismissed: string[];
  /** Rendered PDF of each document (same-origin URL that checks ownership). */
  pdfUrls: Record<string, string>;
}

export type SpreadsheetSnapshot =
  | { status: "empty" }
  | { status: "pickSheet"; file: FileMeta; sheets: SheetInfo[]; selectedId: string }
  | { status: "ready"; data: Spreadsheet };

export type TemplateSnapshot = { status: "empty" } | { status: "ready"; data: Template };

export interface ProjectSnapshot {
  project: { id: string; name: string };
  user: Me;
  spreadsheet: SpreadsheetSnapshot;
  template: TemplateSnapshot;
  matches: Match[] | null;
  review: ReviewPayload | null;
  /** A prepare job still running (the page was reloaded while preparing), or the last one that failed. */
  prepareJob: JobInfo | null;
  chat: AiMessage[];
  /** True until this user has got a file going anywhere: the sample offer shows only then. */
  firstFile?: boolean;
}

export interface ProjectListItem {
  id: string;
  name: string;
  updatedAt: string;
  lastUsedAt: string;
  documentCount: number;
  hasSpreadsheet: boolean;
  hasTemplate: boolean;
  /** True once any export of it has finished; documents without one are a draft. */
  exported?: boolean;
  /** Date (ISO) after which the project is deleted if not used. */
  deleteAfter: string;
}

export interface UploadTicket {
  fileId: string;
  uploadUrl: string;
  headers: Record<string, string>;
}

export interface ReviewChange {
  documents?: { id: string; values: Record<string, string>; styles: Record<string, TextStyle> }[];
  globalStyles?: Record<string, TextStyle>;
  labels?: Record<string, string>;
  dismissed?: string[];
}

/** POST /fix: fix these issues, with one chosen suggestion (none = the engine's own choice). */
export interface FixRequestBody {
  issueIds: string[];
  fix?: FixSuggestion;
}

/** POST /fix/suggestions { issueId } */
export interface FixSuggestionsResponse {
  suggestions: FixSuggestion[];
}

export interface AskRequest {
  prompt: string;
  applyTo: ApplyTo;
  documentIds: string[];
}

export interface ExportRequestBody {
  format: ExportFormat;
  fileName: string;
  nameBy: string[];
}

export interface ApiError {
  error: string;
  message?: string;
  limit?: number;
}
