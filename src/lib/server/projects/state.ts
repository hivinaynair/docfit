import { and, asc, count, desc, eq, inArray, ne } from "drizzle-orm";
import { lockProject, stopJobs } from "./job-state";
import { cancelRuns } from "./runs";
import type { JobInfo, ProjectListItem, ProjectSnapshot, ReviewPayload } from "@/lib/project/api-types";
import type { AiMessage, Match } from "@/lib/project/types";
import { config } from "../config";
import { getDb } from "../db";
import {
  aiUsage,
  chatMessages,
  documents,
  files,
  issues,
  jobs,
  matches,
  projects,
  reviewStates,
  spreadsheets,
  templates,
} from "../db/schema";
import type { Project } from "../http";
import { initialsOf, type SessionUser } from "../session";
import { getStorage, legacyProjectPrefix, projectPrefix } from "../storage";
import { pdfUrl, withPreview } from "./keys";

export function jobInfo(j: typeof jobs.$inferSelect): JobInfo {
  const result = (j.result ?? {}) as { fileName?: string };
  return {
    id: j.id,
    type: j.type,
    status: j.status,
    progress: j.progress,
    total: j.total,
    error: j.error,
    ...(j.type === "export" && j.status === "done"
      ? { downloadUrl: `/api/projects/${j.projectId}/exports/${j.id}`, fileName: result.fileName }
      : {}),
  };
}

export async function loadMatches(projectId: string): Promise<Match[] | null> {
  const rows = await getDb().select().from(matches).where(eq(matches.projectId, projectId)).orderBy(asc(matches.position));
  return rows.length ? rows.map((r) => ({ placeId: r.placeId, source: r.source, unsure: r.unsure })) : null;
}

export async function loadReview({ id: projectId, code }: Pick<Project, "id" | "code">): Promise<ReviewPayload | null> {
  const db = getDb();
  const [state] = await db.select().from(reviewStates).where(eq(reviewStates.projectId, projectId));
  if (!state?.preparedAt) return null;
  const docs = await db.select().from(documents).where(eq(documents.projectId, projectId)).orderBy(asc(documents.rowIndex));
  const list = await db.select().from(issues).where(eq(issues.projectId, projectId)).orderBy(asc(issues.position));
  const pdfUrls: Record<string, string> = {};
  for (const d of docs) if (d.pdfKey) pdfUrls[d.id] = pdfUrl(code, d.id, d.renderedVersion);
  return {
    documents: docs.map((d) => ({ id: d.id, rowIndex: d.rowIndex, values: d.values, styles: d.styles, pageCount: d.pageCount })),
    issues: list.map((i) => ({ id: i.id, type: i.type, documentId: i.documentId, placeId: i.placeId })),
    globalStyles: state.globalStyles,
    labels: state.labels,
    dismissed: state.dismissed,
    pdfUrls,
  };
}

export function me(user: SessionUser) {
  return { id: user.id, name: user.name, email: user.email, initials: initialsOf(user.name), image: user.image ?? null };
}

export async function projectSnapshot(project: Project, user: SessionUser): Promise<ProjectSnapshot> {
  const db = getDb();
  const [sheet] = await db.select().from(spreadsheets).where(eq(spreadsheets.projectId, project.id));
  let sheetFile: typeof files.$inferSelect | undefined;
  if (sheet && !sheet.data) [sheetFile] = await db.select().from(files).where(eq(files.id, sheet.fileId));
  const [tpl] = await db.select({ data: templates.data, fileId: templates.fileId, analysis: templates.analysis }).from(templates).where(eq(templates.projectId, project.id));
  const [lastPrepare] = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.projectId, project.id), eq(jobs.type, "prepare")))
    .orderBy(desc(jobs.createdAt))
    .limit(1);
  const chat = await db.select().from(chatMessages).where(eq(chatMessages.projectId, project.id)).orderBy(asc(chatMessages.createdAt));
  const review = await loadReview(project);
  // First file: no spreadsheet in any other project, and no AI run on record (that outlives deleted projects).
  const [otherSheet] = await db
    .select({ id: projects.id })
    .from(spreadsheets)
    .innerJoin(projects, eq(projects.id, spreadsheets.projectId))
    .where(and(eq(projects.userId, user.id), ne(projects.id, project.id)))
    .limit(1);
  const [usedAi] = otherSheet ? [true] : await db.select({ id: aiUsage.id }).from(aiUsage).where(eq(aiUsage.userId, user.id)).limit(1);
  const activePrepare = lastPrepare && (lastPrepare.status === "queued" || lastPrepare.status === "running" || (lastPrepare.status === "failed" && !review));

  return {
    project: { id: project.code, name: project.name },
    user: me(user),
    firstFile: !otherSheet && !usedAi,
    spreadsheet: sheet?.data
      ? { status: "ready", data: sheet.data }
      : sheet && sheetFile && sheet.sheets
        ? {
            status: "pickSheet",
            file: { name: sheetFile.name, size: sheetFile.size, ext: sheetFile.ext },
            sheets: sheet.sheets,
            selectedId: sheet.suggestedSheetId ?? sheet.sheets[0]?.id ?? "",
          }
        : { status: "empty" },
    template: tpl ? { status: "ready", data: withPreview(project, tpl.fileId, tpl.data, tpl.analysis) } : { status: "empty" },
    matches: await loadMatches(project.id),
    review: activePrepare ? null : review,
    prepareJob: activePrepare ? jobInfo(lastPrepare) : null,
    chat: chat.map(
      (m): AiMessage =>
        m.role === "user"
          ? { id: m.id, role: "user", text: m.text }
          : m.kind === "clarify"
            ? { id: m.id, role: "ai", kind: "clarify", text: m.text, options: m.options ?? [] }
            : { id: m.id, role: "ai", kind: "done", text: m.text, undoable: m.undoable }
    ),
  };
}

/**
 * Everything after `from` is no longer valid once an earlier step changes:
 * - "files": matches, documents, issues, review state and chat
 * - "matches": documents, issues, review state and chat
 */
export async function resetDownstream(project: Project, from: "files" | "matches") {
  const db = getDb();
  const { docs, runs } = await db.transaction(async (tx) => {
    await lockProject(tx, project.id);
    // Every job works on the documents removed here: stop them (an export gets its allowance back).
    const runs = await stopJobs(tx, { projectId: project.id });
    const docs = await tx.select({ docx: documents.docxKey, pdf: documents.pdfKey }).from(documents).where(eq(documents.projectId, project.id));
    if (from === "files") await tx.delete(matches).where(eq(matches.projectId, project.id));
    await tx.delete(documents).where(eq(documents.projectId, project.id));
    await tx.delete(reviewStates).where(eq(reviewStates.projectId, project.id));
    await tx.delete(chatMessages).where(eq(chatMessages.projectId, project.id));
    return { docs, runs };
  });
  await cancelRuns(runs);
  const stale = docs.flatMap((d) => [d.docx, d.pdf]).filter((k): k is string => !!k);
  if (stale.length) await getStorage().delete(stale).catch(() => {});
}

export async function listProjects(userId: string): Promise<ProjectListItem[]> {
  const db = getDb();
  const rows = await db.select().from(projects).where(eq(projects.userId, userId)).orderBy(desc(projects.lastUsedAt));
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const docCounts = await db
    .select({ projectId: documents.projectId, n: count() })
    .from(documents)
    .where(inArray(documents.projectId, ids))
    .groupBy(documents.projectId);
  const sheetIds = new Set((await db.select({ id: spreadsheets.projectId }).from(spreadsheets).where(inArray(spreadsheets.projectId, ids))).map((r) => r.id));
  const tplIds = new Set((await db.select({ id: templates.projectId }).from(templates).where(inArray(templates.projectId, ids))).map((r) => r.id));
  const exportedIds = new Set(
    (
      await db
        .selectDistinct({ id: jobs.projectId })
        .from(jobs)
        .where(and(inArray(jobs.projectId, ids), eq(jobs.type, "export"), eq(jobs.status, "done")))
    ).map((r) => r.id)
  );
  return rows.map((p) => ({
    id: p.code,
    name: p.name,
    updatedAt: p.updatedAt.toISOString(),
    lastUsedAt: p.lastUsedAt.toISOString(),
    documentCount: docCounts.find((c) => c.projectId === p.id)?.n ?? 0,
    hasSpreadsheet: sheetIds.has(p.id),
    hasTemplate: tplIds.has(p.id),
    exported: exportedIds.has(p.id),
    deleteAfter: new Date(p.lastUsedAt.getTime() + config.retentionDays * 86400_000).toISOString(),
  }));
}

/** Delete a project's stored files and every row (cascades). */
export async function deleteProject(project: Pick<Project, "id" | "userId">) {
  // Stop its jobs first: a step that is still running then sees its job stopped
  // and removes anything it writes instead of keeping it.
  const runs = await getDb().transaction(async (tx) => {
    await lockProject(tx, project.id);
    return stopJobs(tx, { projectId: project.id });
  });
  await cancelRuns(runs);
  const storage = getStorage();
  await storage.deletePrefix(projectPrefix(project.id));
  await storage.deletePrefix(legacyProjectPrefix(project.userId, project.id));
  await getDb().delete(projects).where(eq(projects.id, project.id));
}
