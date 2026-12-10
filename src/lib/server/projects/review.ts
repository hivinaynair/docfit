/**
 * Review edits on the server. The browser keeps undo/redo, but every change
 * (typed edit, style, undo, redo, AI result) is stored here, and the affected
 * documents are re-filled by a refill job.
 */
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { ChatContext, EditOp } from "@/lib/engine/contract";
import type { AskRequest, JobInfo, ReviewChange } from "@/lib/project/api-types";
import { docStyles } from "@/lib/project/derive";
import {
  FONT_FAMILIES,
  TEXT_COLORS,
  type AiReply,
  type FilledDocument,
  type FixKind,
  type FixSuggestion,
  type Issue,
  type TextStyle,
} from "@/lib/project/types";
import { getDb } from "../db";
import { chatMessages, documents, issues as issuesTable, reviewStates, templates } from "../db/schema";
import { engine } from "../engine";
import { HttpError, isObject, isUuid, type Project } from "../http";
import type { SessionUser } from "../session";
import { recordAiUsage } from "../usage";
import { config } from "../config";
import { lockProject } from "./job-state";
import { startRefill } from "./jobs";

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});

const BOOLEAN_STYLE_KEYS = new Set(["bold", "italic", "underline", "fit", "wrap"]);
const FONTS = new Set<string>(FONT_FAMILIES);
const COLORS = new Set<string>(TEXT_COLORS.map((c) => c.value.toLowerCase()));

function cleanStyles(input: unknown): Record<string, TextStyle> {
  if (!input || typeof input !== "object") return {};
  const out: Record<string, TextStyle> = {};
  for (const [place, style] of Object.entries(input as Record<string, unknown>)) {
    if (!style || typeof style !== "object") continue;
    const s: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(style as Record<string, unknown>)) {
      if (k === "sizeStep" && typeof v === "number" && Number.isFinite(v)) s[k] = Math.max(-5, Math.min(5, Math.round(v)));
      else if (k === "align" && (v === "left" || v === "center" || v === "right")) s[k] = v;
      else if (k === "font" && typeof v === "string" && FONTS.has(v)) s[k] = v;
      else if (k === "color" && typeof v === "string" && COLORS.has(v.toLowerCase())) s[k] = v.toLowerCase();
      else if (BOOLEAN_STYLE_KEYS.has(k) && typeof v === "boolean") s[k] = v;
    }
    out[place.slice(0, 100)] = s as TextStyle;
  }
  return out;
}

/** Longest value a place may hold (review edits, AI changes, chosen fixes). */
const MAX_VALUE = 2000;
/** Most places one change may name (a template has a few hundred at most). */
const MAX_KEYS = 1000;

function cleanValues(input: unknown): Record<string, string> {
  if (!input || typeof input !== "object") return {};
  const out: Record<string, string> = {};
  const entries = Object.entries(input as Record<string, unknown>);
  if (entries.length > MAX_KEYS) throw new HttpError(400, "too_many_values");
  for (const [k, v] of entries) out[k.slice(0, 100)] = String(v ?? "").slice(0, MAX_VALUE);
  return out;
}

const FIX_KINDS = new Set<string>(["wrap", "shrink", "shorten"] satisfies FixKind[]);

/** The fix the user chose in the issue popover, checked (400 otherwise). A wording applies to one issue only. */
function cleanFix(input: unknown, issueCount: number): FixSuggestion | undefined {
  if (input === undefined || input === null) return undefined;
  if (!isObject(input) || typeof input.kind !== "string" || !FIX_KINDS.has(input.kind)) throw new HttpError(400, "bad_fix");
  const kind = input.kind as FixKind;
  if (kind !== "shorten") return { kind };
  if (input.value === undefined) return { kind };
  if (typeof input.value !== "string" || issueCount !== 1) throw new HttpError(400, "bad_fix");
  const value = input.value.replace(/\s+/g, " ").trim().slice(0, MAX_VALUE);
  if (!value) throw new HttpError(400, "bad_fix");
  return { kind, value };
}

async function ensureState(projectId: string) {
  const [state] = await getDb().select().from(reviewStates).where(eq(reviewStates.projectId, projectId));
  if (!state?.preparedAt) throw new HttpError(409, "not_prepared", "Your documents aren't ready yet.");
  return state;
}

/** Persist a review change; re-fill whatever it affects. Returns the refill job, if any. */
export async function saveReview(project: Project, user: SessionUser, change: ReviewChange): Promise<{ job: JobInfo | null }> {
  const db = getDb();
  const state = await ensureState(project.id);
  let affectsAll = false;
  const statePatch: Partial<typeof reviewStates.$inferInsert> = {};
  if (change.globalStyles !== undefined) {
    const g = cleanStyles(change.globalStyles);
    if (!same(g, state.globalStyles)) {
      statePatch.globalStyles = g;
      affectsAll = true;
    }
  }
  if (change.labels !== undefined) {
    const l = cleanValues(change.labels);
    if (!same(l, state.labels)) {
      statePatch.labels = l;
      affectsAll = true;
    }
  }
  // (an issue id is "type:document:place")
  if (Array.isArray(change.dismissed)) statePatch.dismissed = change.dismissed.map((d) => String(d).slice(0, 300)).slice(0, 10000);

  const changed: string[] = [];
  if (change.documents !== undefined && !Array.isArray(change.documents)) throw new HttpError(400, "bad_documents");
  if (change.documents?.some((d) => !isObject(d) || typeof d.id !== "string" || !isUuid(d.id))) throw new HttpError(400, "bad_documents");
  if ((change.documents?.length ?? 0) > config.maxRows) throw new HttpError(400, "bad_documents");
  if (Array.isArray(change.documents) && change.documents.length) {
    const edits = change.documents.map((c) => ({ id: c.id, values: c.values ? cleanValues(c.values) : null, styles: c.styles ? cleanStyles(c.styles) : null }));
    // Read and written under the project lock: an edit made while a fix (or another edit) is being
    // saved is added to it, never written over it.
    await db.transaction(async (tx) => {
      await lockProject(tx, project.id);
      const current = await tx
        .select()
        .from(documents)
        .where(and(eq(documents.projectId, project.id), inArray(documents.id, edits.map((d) => d.id))));
      for (const c of edits) {
        const d = current.find((x) => x.id === c.id);
        if (!d) continue;
        const values = c.values ? { ...d.values, ...c.values } : d.values;
        const styles = c.styles ?? d.styles;
        if (same(values, d.values) && same(styles, d.styles)) continue;
        await tx
          .update(documents)
          .set({ values, styles, contentVersion: sql`${documents.contentVersion} + 1` })
          .where(eq(documents.id, d.id));
        changed.push(d.id);
      }
    });
  }
  if (Object.keys(statePatch).length) await db.update(reviewStates).set(statePatch).where(eq(reviewStates.projectId, project.id));
  if (affectsAll) {
    await db.update(documents).set({ contentVersion: sql`${documents.contentVersion} + 1` }).where(eq(documents.projectId, project.id));
  }
  if (!affectsAll && !changed.length) return { job: null };
  return { job: await startRefill(project, user) };
}

/** Apply engine edit ops to stored state. Returns whether anything changed. */
export async function applyEditOps(projectId: string, ops: EditOp[]): Promise<boolean> {
  if (!ops.length) return false;
  await ensureState(projectId);
  // Under the project lock, like review edits: what is read here cannot change before it is written back.
  return getDb().transaction(async (db) => {
    await lockProject(db, projectId);
    const [state] = await db.select().from(reviewStates).where(eq(reviewStates.projectId, projectId));
    if (!state) return false;
    const globalStyles = { ...state.globalStyles };
    const labels = { ...state.labels };
    const docs = await db.select().from(documents).where(eq(documents.projectId, projectId));
    const byId = new Map(docs.map((d) => [d.id, { values: { ...d.values }, styles: { ...d.styles }, dirty: false }]));
    let globalDirty = false;

    const styleDocs = (placeIds: string[], documentIds: string[] | "all", style: TextStyle) => {
      if (documentIds === "all") {
        for (const p of placeIds) globalStyles[p] = { ...globalStyles[p], ...style };
        globalDirty = true;
        return;
      }
      for (const id of documentIds) {
        const d = byId.get(id);
        if (!d) continue;
        for (const p of placeIds) d.styles[p] = { ...d.styles[p], ...style };
        d.dirty = true;
      }
    };

    for (const op of ops) {
      switch (op.op) {
        case "set_style":
          styleDocs(op.placeIds, op.documentIds, cleanStyles({ x: op.style }).x ?? {});
          break;
        case "fit_text":
          styleDocs(op.placeIds, op.documentIds, { fit: true });
          break;
        case "set_value": {
          const d = byId.get(op.documentId);
          if (d) {
            d.values[op.placeId] = String(op.value).slice(0, MAX_VALUE);
            d.dirty = true;
          }
          break;
        }
        case "set_label":
          labels[op.placeId] = String(op.label).slice(0, 200);
          globalDirty = true;
          break;
      }
    }

    for (const [id, d] of byId) {
      if (!d.dirty) continue;
      await db.update(documents).set({ values: d.values, styles: d.styles, contentVersion: sql`${documents.contentVersion} + 1` }).where(eq(documents.id, id));
    }
    if (globalDirty) {
      await db.update(reviewStates).set({ globalStyles, labels }).where(eq(reviewStates.projectId, projectId));
      await db.update(documents).set({ contentVersion: sql`${documents.contentVersion} + 1` }).where(eq(documents.projectId, projectId));
    }
    return globalDirty || [...byId.values()].some((d) => d.dirty);
  });
}

async function loadFilled(projectId: string, globalStyles: Record<string, TextStyle>, ids?: string[]): Promise<FilledDocument[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(documents)
    .where(ids ? and(eq(documents.projectId, projectId), inArray(documents.id, ids)) : eq(documents.projectId, projectId))
    .orderBy(asc(documents.rowIndex));
  return rows.map((d) => {
    const doc = { id: d.id, rowIndex: d.rowIndex, values: d.values, styles: d.styles, pageCount: d.pageCount };
    return { ...doc, styles: docStyles(globalStyles, doc) };
  });
}

async function loadTemplateRow(projectId: string) {
  const [tpl] = await getDb().select().from(templates).where(eq(templates.projectId, projectId));
  if (!tpl) throw new HttpError(409, "no_template");
  return tpl;
}

/** Most issues one "fix" may take (every document of the largest project, many places each). */
const MAX_FIX_ISSUES = 100_000;

/** "Fix with AI" for some issues. */
export async function fixIssues(
  project: Project,
  user: SessionUser,
  issueIds: unknown,
  fixInput?: unknown
): Promise<{ job: JobInfo | null }> {
  if (!Array.isArray(issueIds) || !issueIds.length) throw new HttpError(400, "no_issues");
  if (!issueIds.every((i) => typeof i === "string")) throw new HttpError(400, "bad_issues");
  const fix = cleanFix(fixInput, issueIds.length);
  const state = await ensureState(project.id);
  const db = getDb();
  // (asked for in parts: one query takes only so many values)
  const ids = [...new Set(issueIds.map(String))];
  if (ids.length > MAX_FIX_ISSUES) throw new HttpError(400, "bad_issues");
  const rows: (typeof issuesTable.$inferSelect)[] = [];
  for (let i = 0; i < ids.length; i += 5000)
    rows.push(...(await db.select().from(issuesTable).where(and(eq(issuesTable.projectId, project.id), inArray(issuesTable.id, ids.slice(i, i + 5000))))));
  const list: Issue[] = rows.map((i) => ({ id: i.id, type: i.type, documentId: i.documentId, placeId: i.placeId }));
  if (!list.length) return { job: null };
  const tpl = await loadTemplateRow(project.id);
  const docs = await loadFilled(project.id, state.globalStyles, [...new Set(list.map((i) => i.documentId))]);
  const { value: ops, usage } = await engine.fixIssues(list, docs, tpl.analysis, fix);
  await recordAiUsage(user.id, project.id, "fixIssues", usage);
  const changed = await applyEditOps(project.id, ops);
  return { job: changed ? await startRefill(project, user) : null };
}

/** Issue types the fixes (wrap, shrink, shorten) can help with; others get none without asking the engine. */
const FIXABLE = new Set<string>(["overflow", "extraPage"]);

/** Ways to fix one issue, for the issue popover. */
export async function suggestFixes(project: Project, user: SessionUser, issueId: unknown): Promise<{ suggestions: FixSuggestion[] }> {
  if (typeof issueId !== "string" || !issueId || issueId.length > 500) throw new HttpError(400, "bad_issue");
  const state = await ensureState(project.id);
  const db = getDb();
  const [row] = await db
    .select()
    .from(issuesTable)
    .where(and(eq(issuesTable.projectId, project.id), eq(issuesTable.id, issueId)));
  if (!row) throw new HttpError(404, "not_found");
  if (!FIXABLE.has(row.type)) return { suggestions: [] };
  const issue: Issue = { id: row.id, type: row.type, documentId: row.documentId, placeId: row.placeId };
  const [doc] = await loadFilled(project.id, state.globalStyles, [row.documentId]);
  if (!doc) throw new HttpError(404, "not_found");
  const tpl = await loadTemplateRow(project.id);
  try {
    const { value, usage } = await engine.suggestFixes(issue, doc, tpl.analysis);
    await recordAiUsage(user.id, project.id, "suggestFixes", usage);
    return { suggestions: Array.isArray(value) ? value : [] };
  } catch (e) {
    // The engine is meant to swallow AI failures itself; if it doesn't, answer with no suggestions rather than a 500.
    console.error("[fix] suggestFixes failed", project.id, e);
    return { suggestions: [] };
  }
}

/** One Ask AI turn: store both messages, apply the engine's ops, re-fill. */
export async function askAi(project: Project, user: SessionUser, req: Partial<AskRequest>): Promise<{ reply: AiReply; job: JobInfo | null; messageId: string }> {
  const prompt = String(req?.prompt ?? "").trim().slice(0, 2000);
  if (!prompt) throw new HttpError(400, "empty_prompt");
  const applyTo = req.applyTo === "this" || req.applyTo === "choose" ? req.applyTo : "all";
  const state = await ensureState(project.id);
  const tpl = await loadTemplateRow(project.id);
  const db = getDb();
  const all = await loadFilled(project.id, state.globalStyles);
  const wanted = new Set(Array.isArray(req.documentIds) ? req.documentIds.map(String) : []);
  const scoped = applyTo === "all" ? all : all.filter((d) => wanted.has(d.id));
  const history = (await db.select().from(chatMessages).where(eq(chatMessages.projectId, project.id)).orderBy(asc(chatMessages.createdAt)))
    .slice(-20)
    .map((m) => ({ role: m.role, text: m.text }));
  const context: ChatContext = { template: tpl.data, analysis: tpl.analysis, documents: scoped, applyTo, history };
  const { value, usage } = await engine.chat(prompt, context);
  await recordAiUsage(user.id, project.id, "chat", usage);
  // Stored only once the AI answered, so a failed turn leaves no unanswered prompt behind.
  await db.insert(chatMessages).values({ projectId: project.id, role: "user", text: prompt });
  // Never let ops reach documents outside the user's choice.
  const allowed = new Set(scoped.map((d) => d.id));
  const ops = value.ops.filter((op) => {
    if (op.op === "set_value") return allowed.has(op.documentId);
    if ((op.op === "set_style" || op.op === "fit_text") && op.documentIds !== "all") return op.documentIds.every((id) => allowed.has(id));
    if ((op.op === "set_style" || op.op === "fit_text") && op.documentIds === "all") return applyTo === "all";
    return true;
  });
  const changed = value.reply.kind === "done" ? await applyEditOps(project.id, ops) : false;
  const [msg] = await db
    .insert(chatMessages)
    .values({
      projectId: project.id,
      role: "ai",
      kind: value.reply.kind,
      text: value.reply.text,
      options: value.reply.options ?? null,
      undoable: changed,
    })
    .returning({ id: chatMessages.id });
  return { reply: value.reply, job: changed ? await startRefill(project, user) : null, messageId: msg.id };
}
