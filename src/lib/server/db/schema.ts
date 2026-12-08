/**
 * Docfit's own tables. Users and sessions live in Neon Auth's `neon_auth`
 * schema (managed by Neon), so every table here stores the owner as a plain
 * `user_id` text column holding the Neon Auth user id. There is deliberately no
 * foreign key into `neon_auth`: that schema does not exist in local Postgres,
 * and the retention cron cleans up our rows and storage objects instead.
 */

import { sql } from "drizzle-orm";
import { newProjectCode } from "../projects/code";
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { TemplateAnalysis } from "@/lib/engine/contract";
import type { MatchSource, SheetInfo, Spreadsheet, Template, TextStyle } from "@/lib/project/types";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Short public id used in URLs instead of the uuid. */
    code: text("code").notNull().unique().$defaultFn(newProjectCode),
    userId: text("user_id").notNull(),
    name: text("name").notNull().default("Untitled project"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    /** Bumped whenever the owner opens or changes the project; drives the 30-day retention. */
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("projects_user_idx").on(t.userId, t.lastUsedAt), index("projects_last_used_idx").on(t.lastUsedAt)]
);

export type FileKind = "spreadsheet" | "template" | "export";

export const files = pgTable(
  "files",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    kind: text("kind").$type<FileKind>().notNull(),
    storageKey: text("storage_key").notNull(),
    name: text("name").notNull(),
    size: integer("size").notNull(),
    ext: text("ext").notNull(),
    contentType: text("content_type").notNull(),
    /** False until the browser has finished the presigned upload and we checked the object. */
    uploaded: boolean("uploaded").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("files_project_idx").on(t.projectId)]
);

export const spreadsheets = pgTable("spreadsheets", {
  projectId: uuid("project_id")
    .primaryKey()
    .references(() => projects.id, { onDelete: "cascade" }),
  fileId: uuid("file_id")
    .notNull()
    .references(() => files.id, { onDelete: "cascade" }),
  /** Engine sheet id once the user picked one (or the only sheet). */
  sheetId: text("sheet_id"),
  headerRow: integer("header_row"),
  /** Sheets to choose from when the file has several (shown until the user picks one). */
  sheets: jsonb("sheets").$type<SheetInfo[]>(),
  suggestedSheetId: text("suggested_sheet_id"),
  /** Parsed spreadsheet; null while the user still has to pick a sheet. */
  data: jsonb("data").$type<Spreadsheet>(),
  updatedAt: updatedAt(),
});

export const templates = pgTable("templates", {
  projectId: uuid("project_id")
    .primaryKey()
    .references(() => projects.id, { onDelete: "cascade" }),
  fileId: uuid("file_id")
    .notNull()
    .references(() => files.id, { onDelete: "cascade" }),
  data: jsonb("data").$type<Template>().notNull(),
  /** The engine's private analysis, passed back to it unchanged. */
  analysis: jsonb("analysis").$type<TemplateAnalysis>().notNull(),
  updatedAt: updatedAt(),
});

export const matches = pgTable(
  "matches",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    placeId: text("place_id").notNull(),
    position: integer("position").notNull(),
    source: jsonb("source").$type<MatchSource>().notNull(),
    unsure: boolean("unsure").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.placeId] })]
);

/** Review-wide state: styles applied to every copy, label overrides, dismissed issues. */
export const reviewStates = pgTable("review_states", {
  projectId: uuid("project_id")
    .primaryKey()
    .references(() => projects.id, { onDelete: "cascade" }),
  globalStyles: jsonb("global_styles").$type<Record<string, TextStyle>>().notNull().default({}),
  labels: jsonb("labels").$type<Record<string, string>>().notNull().default({}),
  dismissed: jsonb("dismissed").$type<string[]>().notNull().default([]),
  /** Set when the last "prepare documents" job finished. */
  preparedAt: timestamp("prepared_at", { withTimezone: true }),
  updatedAt: updatedAt(),
});

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    rowIndex: integer("row_index").notNull(),
    values: jsonb("values").$type<Record<string, string>>().notNull(),
    styles: jsonb("styles").$type<Record<string, TextStyle>>().notNull().default({}),
    pageCount: integer("page_count").notNull().default(1),
    docxKey: text("docx_key"),
    pdfKey: text("pdf_key"),
    /** Bumped on every change to what this document should look like. */
    contentVersion: integer("content_version").notNull().default(1),
    /** The content version the stored docx/pdf were made from. */
    renderedVersion: integer("rendered_version").notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("documents_project_row_idx").on(t.projectId, t.rowIndex)]
);

export const issues = pgTable(
  "issues",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    /** Engine issue id; deterministic so "It's fine" survives re-checks. */
    id: text("id").notNull(),
    documentId: uuid("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    type: text("type").$type<"overflow" | "missing" | "duplicate" | "extraPage">().notNull(),
    placeId: text("place_id").notNull(),
    position: integer("position").notNull(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.id] })]
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    role: text("role").$type<"user" | "ai">().notNull(),
    /** For AI messages: "done" or "clarify". */
    kind: text("kind").$type<"done" | "clarify">(),
    text: text("text").notNull(),
    options: jsonb("options").$type<string[]>(),
    undoable: boolean("undoable").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("chat_project_idx").on(t.projectId, t.createdAt)]
);

export type JobType = "prepare" | "refill" | "export";
export type JobStatus = "queued" | "running" | "done" | "failed" | "cancelled";

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    type: text("type").$type<JobType>().notNull(),
    status: text("status").$type<JobStatus>().notNull().default("queued"),
    progress: integer("progress").notNull().default(0),
    total: integer("total").notNull().default(0),
    error: text("error"),
    /** Vercel Workflow run id. */
    runId: text("run_id"),
    input: jsonb("input").$type<Record<string, unknown>>(),
    result: jsonb("result").$type<Record<string, unknown>>(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("jobs_project_idx").on(t.projectId, t.createdAt),
    /** At most one prepare per project runs at a time (starts also take a per-project lock). */
    uniqueIndex("jobs_one_active_prepare_idx")
      .on(t.projectId)
      .where(sql`${t.type} = 'prepare' and ${t.status} in ('queued', 'running')`),
  ]
);

export const aiUsage = pgTable(
  "ai_usage",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    /** Kept as plain text (no FK) so cost history survives project deletion. */
    projectId: uuid("project_id"),
    operation: text("operation").notNull(),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    costUsd: doublePrecision("cost_usd"),
    usedFallback: boolean("used_fallback").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("ai_usage_user_idx").on(t.userId, t.createdAt)]
);

/** Exports per user per month, for the free limit. */
export const exportCounts = pgTable(
  "export_counts",
  {
    userId: text("user_id").notNull(),
    /** "YYYY-MM" in UTC. */
    period: text("period").notNull(),
    exports: integer("exports").notNull().default(0),
    documents: integer("documents").notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.period] })]
);


/** Browsers that asked to be told when a project's documents are ready. Used once, then removed. */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("push_subscriptions_project_endpoint_idx").on(t.projectId, t.endpoint)]
);
