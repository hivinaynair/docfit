/**
 * Contract between the two halves of the Docfit server:
 *
 * - the **platform** (auth, database, file storage, jobs, rendering, API routes)
 * - the **engine** (reading spreadsheets and templates, AI labelling/matching/chat,
 *   filling .docx files, finding issues)
 *
 * The engine is pure: it takes bytes and JSON, returns bytes and JSON, and never
 * touches the database, R2 or the network except for AI calls through the
 * Vercel AI Gateway. The platform stores whatever the engine returns (the
 * `TemplateAnalysis` goes into a jsonb column) and passes it back later.
 *
 * `src/lib/engine/index.ts` must export an object satisfying `DocfitEngine`.
 * Server-only: never import this from client components.
 */
import type {
  AiReply,
  ApplyTo,
  FileMeta,
  FilledDocument,
  FixSuggestion,
  Issue,
  Match,
  Place,
  PlaceLook,
  Spreadsheet,
  SpreadsheetReadResult,
  Template,
  TemplateCheck,
  TemplateReadResult,
  TextStyle,
} from "@/lib/project/types";
import type { AiImage } from "./ai/call";

/** Engine-private description of a template: candidate places, their XML locations,
 *  AI labels and anything else needed to fill it later. Stored as JSON by the platform. */
export interface TemplateAnalysis {
  version: 1;
  /** Opaque to the platform. */
  [key: string]: unknown;
}

/** Converts a .docx to PDF. Provided by the platform (Gotenberg in production,
 *  local LibreOffice in development). */
export type RenderDocx = (docx: Uint8Array) => Promise<{ pdf: Uint8Array; pageCount: number }>;

/** Token usage and cost of AI calls, for logging and per-user limits. */
export interface AiUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** USD, from the gateway's provider metadata when available. */
  costUsd?: number;
  /** True when the primary model failed validation and the fallback model answered. */
  usedFallback: boolean;
}

export interface WithUsage<T> {
  value: T;
  usage: AiUsage[];
}

/** One change the Ask AI panel or "Fix with AI" wants applied. The platform applies
 *  these to its stored per-document state and re-fills affected documents. */
export type EditOp =
  | { op: "set_style"; placeIds: string[]; documentIds: string[] | "all"; style: TextStyle }
  | { op: "set_value"; placeId: string; documentId: string; value: string }
  | { op: "set_label"; placeId: string; label: string }
  | { op: "fit_text"; placeIds: string[]; documentIds: string[] | "all" };

export interface ChatContext {
  template: Template;
  analysis: TemplateAnalysis;
  /** Documents the request applies to (already narrowed by the "apply to" choice). */
  documents: FilledDocument[];
  applyTo: ApplyTo;
  /** Earlier turns in this chat, oldest first, for follow-ups like "the first one". */
  history: { role: "user" | "ai"; text: string }[];
}

export interface ChatResult {
  reply: AiReply;
  ops: EditOp[];
}

export interface DocfitEngine {
  /* ---------------- Spreadsheet (no AI) ---------------- */

  /** Read .xlsx/.xls/.csv bytes. Cell values are the text Excel displays.
   *  Returns `pickSheet` when several sheets have data. */
  readSpreadsheet(bytes: Uint8Array, file: FileMeta): Promise<SpreadsheetReadResult>;
  readSheet(bytes: Uint8Array, file: FileMeta, sheetId: string): Promise<Spreadsheet>;
  /** Re-read with another 1-based row as the column names. */
  setHeaderRow(bytes: Uint8Array, file: FileMeta, sheetId: string, row: number): Promise<Spreadsheet>;

  /* ---------------- Template (code finds blanks, AI labels them) ---------------- */

  /** Validate a .docx, find candidate blanks and label them with AI.
   *  `analysis` is present only when `result.kind === "ok"`. */
  readTemplate(
    bytes: Uint8Array,
    file: FileMeta,
    render: RenderDocx
  ): Promise<WithUsage<{ result: TemplateReadResult; analysis?: TemplateAnalysis }>>;

  /** The value to write into each place for the check's "with markers" picture ("[1]", "[2]", ...). */
  checkMarkers(analysis: TemplateAnalysis): Record<string, string>;

  /** A second look by a vision model: `original` and `marked` are pictures of the first pages of the
   *  template as uploaded and with `checkMarkers` filled in. Returns the analysis with better names taken
   *  and places that are no blanks dropped, its places, and what is left for the person to look at.
   *  Throws when the model fails: the caller keeps the analysis it had. */
  checkTemplate(input: {
    analysis: TemplateAnalysis;
    original: AiImage[];
    marked: AiImage[];
  }): Promise<WithUsage<{ analysis: TemplateAnalysis; places: Place[]; check: TemplateCheck | null }>>;

  /* ---------------- Matching (AI sees headers + 3–5 sample rows) ---------------- */

  matchFields(
    template: Template,
    analysis: TemplateAnalysis,
    spreadsheet: Spreadsheet
  ): Promise<WithUsage<Match[]>>;

  /* ---------------- Filling (no AI) ---------------- */

  /** Values for each place for one spreadsheet row, from the matches. */
  valuesForRow(row: Record<string, string>, matches: Match[], spreadsheet: Spreadsheet): Record<string, string>;

  /** Fill one document. `labels` holds template label changes (Ask AI "rename Std to Class"). */
  fillDocument(input: {
    templateDocx: Uint8Array;
    analysis: TemplateAnalysis;
    values: Record<string, string>;
    styles: Record<string, TextStyle>;
    labels: Record<string, string>;
  }): Promise<Uint8Array>;

  /** Join filled documents into one .docx with a page break between students. */
  combineDocx(docs: Uint8Array[]): Promise<Uint8Array>;

  /** Find review issues. `pageCounts[i]` is the rendered page count of documents[i]. */
  findIssues(input: {
    template: Template;
    analysis: TemplateAnalysis;
    spreadsheet: Spreadsheet;
    matches: Match[];
    documents: FilledDocument[];
    pageCounts: number[];
  }): Issue[];

  /** How the template itself prints each place's value with no style applied (font when known, pt sizes at
   *  steps −3..+3, bold/italic/underline, alignment), keyed by place id. For the edit toolbar. */
  placeLooks(analysis: TemplateAnalysis): Record<string, PlaceLook>;

  /* ---------------- AI edits ---------------- */

  /** The fixes that would really work for one issue, least destructive first (shrink, wrap, shorten with
   *  the AI's shorter text in `value`). Empty for missing/duplicate. A failed AI call only leaves shorten out. */
  suggestFixes(issue: Issue, document: FilledDocument, analysis: TemplateAnalysis): Promise<WithUsage<FixSuggestion[]>>;

  /** "Fix with AI". No `fix`: overflow → shrink first, then shorten with AI if still too long; extraPage →
   *  shrink; missing/duplicate → no op (user decides). With `fix`, only that kind: shrink → fit_text;
   *  wrap → set_style { wrap: true }; shorten → set_value (`fix.value` as is when there is one issue, else AI).
   *  Issues the kind cannot apply to are skipped. */
  fixIssues(issues: Issue[], documents: FilledDocument[], analysis: TemplateAnalysis, fix?: FixSuggestion): Promise<WithUsage<EditOp[]>>;

  /** Ask AI chat turn: instruction → reply + edit ops (or a clarifying question). */
  chat(instruction: string, context: ChatContext): Promise<WithUsage<ChatResult>>;
}
