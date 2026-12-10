/**
 * Workflow steps. Each step loads what it needs from the database and object
 * storage by id/key and writes its results back; only ids, keys and small
 * numbers travel between steps, never file bytes.
 */
import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, lt, sql } from "drizzle-orm";
import { FatalError } from "workflow";
import { docStyles } from "@/lib/project/derive";
import type { ExportFormat, FilledDocument } from "@/lib/project/types";
import { config } from "@/lib/server/config";
import { getDb } from "@/lib/server/db";
import { chatMessages, documents, files, issues, jobs, matches, reviewStates, spreadsheets, templates } from "@/lib/server/db/schema";
import { engine } from "@/lib/server/engine";
import { keys } from "@/lib/server/projects/keys";
import { renderDocxBatch } from "@/lib/server/render";
import { notifyReady } from "@/lib/server/push";
import { getStorage } from "@/lib/server/storage";
import { lockProject, markDone, markRunning, stopJobs } from "@/lib/server/projects/job-state";
import { buildExportFile } from "@/lib/server/export-files";

async function loadJob(jobId: string) {
  const [job] = await getDb().select().from(jobs).where(eq(jobs.id, jobId));
  if (!job) throw new FatalError(`Job ${jobId} not found`);
  return job;
}

const stopped = (status: string) => status === "cancelled" || status === "failed";

async function loadTemplate(projectId: string) {
  const db = getDb();
  const [tpl] = await db.select().from(templates).where(eq(templates.projectId, projectId));
  if (!tpl) throw new FatalError("Template is gone");
  const [file] = await db.select().from(files).where(eq(files.id, tpl.fileId));
  return { tpl, bytes: await getStorage().get(file.storageKey) };
}

/** Prepare: create one document row per spreadsheet row with its values. */
export async function planPrepare(jobId: string): Promise<{ ids: string[]; batchSize: number }> {
  "use step";
  const db = getDb();
  const job = await loadJob(jobId);
  if (stopped(job.status)) return { ids: [], batchSize: 1 };
  // Under the project lock, so a reset or a newer prepare either stopped this
  // job already (nothing is written) or runs after it (and removes what it wrote).
  const plan = await db.transaction(async (tx) => {
    await lockProject(tx, job.projectId);
    const [sheet] = await tx.select().from(spreadsheets).where(eq(spreadsheets.projectId, job.projectId));
    if (!sheet?.data) throw new FatalError("Spreadsheet is gone");
    const data = sheet.data;
    if (!(await markRunning(tx, jobId, { total: data.rows.length }))) return null;
    const list = await tx.select().from(matches).where(eq(matches.projectId, job.projectId)).orderBy(asc(matches.position));
    const m = list.map((r) => ({ placeId: r.placeId, source: r.source, unsure: r.unsure }));
    const old = await tx.select({ docx: documents.docxKey, pdf: documents.pdfKey }).from(documents).where(eq(documents.projectId, job.projectId));
    await tx.delete(documents).where(eq(documents.projectId, job.projectId));
    await tx.delete(chatMessages).where(eq(chatMessages.projectId, job.projectId));
    const state = { globalStyles: {}, labels: {}, dismissed: [], preparedAt: null };
    await tx.insert(reviewStates).values({ projectId: job.projectId, ...state }).onConflictDoUpdate({ target: reviewStates.projectId, set: state });
    if (!data.rows.length) return { ids: [], old };
    const rows = await tx
      .insert(documents)
      .values(data.rows.map((row, rowIndex) => ({ projectId: job.projectId, rowIndex, values: engine.valuesForRow(row, m, data), styles: {} })))
      .returning({ id: documents.id, rowIndex: documents.rowIndex });
    return { ids: rows.sort((a, b) => a.rowIndex - b.rowIndex).map((r) => r.id), old };
  });
  if (!plan) return { ids: [], batchSize: 1 };
  const stale = plan.old.flatMap((d) => [d.docx, d.pdf]).filter((k): k is string => !!k);
  if (stale.length) await getStorage().delete(stale).catch(() => {});
  return { ids: plan.ids, batchSize: Math.max(1, config.renderBatchSize) };
}

/** Fill and render a batch of documents (one renderer call for the batch). */
export async function fillBatch(jobId: string, docIds: string[]): Promise<number> {
  "use step";
  const db = getDb();
  const job = await loadJob(jobId);
  if (stopped(job.status) || !docIds.length) return 0;
  const { tpl, bytes } = await loadTemplate(job.projectId);
  const [state] = await db.select().from(reviewStates).where(eq(reviewStates.projectId, job.projectId));
  const globalStyles = state?.globalStyles ?? {};
  const labels = state?.labels ?? {};
  const docs = await db.select().from(documents).where(and(eq(documents.projectId, job.projectId), inArray(documents.id, docIds)));
  const filled = await Promise.all(
    docs.map((d) =>
      engine.fillDocument({
        templateDocx: bytes,
        analysis: tpl.analysis,
        values: d.values,
        styles: docStyles(globalStyles, { id: d.id, rowIndex: d.rowIndex, values: d.values, styles: d.styles, pageCount: d.pageCount }),
        labels,
      }).catch((e: unknown) => {
        // A stored analysis the filler no longer trusts won't get better by retrying.
        const message = e instanceof Error ? e.message : String(e);
        if (/analysis is out of date|does not match its analysis/.test(message)) {
          throw new FatalError("The template's saved reading is out of date. Try again; if it keeps failing, add the template again.");
        }
        throw e;
      })
    )
  );
  const pdfs = await renderDocxBatch(filled);
  const storage = getStorage();
  await Promise.all(
    docs.map(async (d, i) => {
      const v = d.contentVersion;
      // Keys unique to this render: jobs rendering the same document at once never share files.
      const render = `${v}-${randomUUID().slice(0, 8)}`;
      const docxKey = keys.docx(job.userId, job.projectId, d.id, render);
      const pdfKey = keys.pdf(job.userId, job.projectId, d.id, render);
      await storage.put(docxKey, filled[i], "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
      await storage.put(pdfKey, pdfs[i].pdf, "application/pdf");
      // Record this render only if nobody changed the document meanwhile and the job
      // is still active; the files it replaces are read under the row lock.
      const res = await db.execute<{ docx: string | null; pdf: string | null }>(sql`
        update ${documents} as d
        set docx_key = ${docxKey}, pdf_key = ${pdfKey}, page_count = ${pdfs[i].pageCount}, rendered_version = ${v}, updated_at = now()
        from (select id, docx_key, pdf_key from ${documents} where id = ${d.id} for update) as o
        where d.id = o.id and d.content_version = ${v}
          and exists (select 1 from ${jobs} where id = ${jobId} and status in ('queued', 'running'))
        returning o.docx_key as docx, o.pdf_key as pdf`);
      const prev = res.rows[0];
      const old = prev ? [prev.docx, prev.pdf].filter((k): k is string => !!k && k !== docxKey && k !== pdfKey) : [docxKey, pdfKey];
      if (old.length) await storage.delete(old).catch(() => {});
    })
  );
  await db.update(jobs).set({ progress: sql`least(${jobs.total}, ${jobs.progress} + ${docs.length})` }).where(eq(jobs.id, jobId));
  return docs.length;
}

/** Re-check every document and store the issues. */
async function refreshIssues(projectId: string) {
  const db = getDb();
  const [sheet] = await db.select().from(spreadsheets).where(eq(spreadsheets.projectId, projectId));
  const [tpl] = await db.select().from(templates).where(eq(templates.projectId, projectId));
  if (!sheet?.data || !tpl) return;
  const list = await db.select().from(matches).where(eq(matches.projectId, projectId)).orderBy(asc(matches.position));
  const docs = await db.select().from(documents).where(eq(documents.projectId, projectId)).orderBy(asc(documents.rowIndex));
  const [state] = await db.select().from(reviewStates).where(eq(reviewStates.projectId, projectId));
  const filled: FilledDocument[] = docs.map((d) => ({
    id: d.id,
    rowIndex: d.rowIndex,
    values: d.values,
    styles: docStyles(state?.globalStyles ?? {}, { id: d.id, rowIndex: d.rowIndex, values: d.values, styles: d.styles, pageCount: d.pageCount }),
    pageCount: d.pageCount,
  }));
  const found = engine.findIssues({
    template: tpl.data,
    analysis: tpl.analysis,
    spreadsheet: sheet.data,
    matches: list.map((r) => ({ placeId: r.placeId, source: r.source, unsure: r.unsure })),
    documents: filled,
    pageCounts: docs.map((d) => d.pageCount),
  });
  await db.transaction(async (tx) => {
    await tx.delete(issues).where(eq(issues.projectId, projectId));
    if (found.length)
      await tx
        .insert(issues)
        .values(found.map((i, position) => ({ projectId, id: i.id, documentId: i.documentId, type: i.type, placeId: i.placeId, position })))
        .onConflictDoNothing();
  });
}

export async function finishPrepare(jobId: string): Promise<void> {
  "use step";
  const job = await loadJob(jobId);
  if (stopped(job.status)) return;
  await refreshIssues(job.projectId);
  const done = await getDb().transaction(async (tx) => {
    await lockProject(tx, job.projectId);
    const done = await markDone(tx, jobId, { progress: job.total });
    if (done) await tx.update(reviewStates).set({ preparedAt: new Date() }).where(eq(reviewStates.projectId, job.projectId));
    return done;
  });
  if (done) await notifyReady(job.projectId, job.total);
}

/** Refill: documents whose stored render is older than their content. */
export async function planRefill(jobId: string): Promise<{ ids: string[]; batchSize: number }> {
  "use step";
  const db = getDb();
  const job = await loadJob(jobId);
  if (stopped(job.status)) return { ids: [], batchSize: 1 };
  const wanted = ((job.input ?? {}) as { documentIds?: string[] }).documentIds;
  const stale = await db
    .select({ id: documents.id })
    .from(documents)
    .where(and(eq(documents.projectId, job.projectId), lt(documents.renderedVersion, documents.contentVersion)))
    .orderBy(asc(documents.rowIndex));
  const ids = stale.map((d) => d.id).filter((id) => !wanted || wanted.includes(id) || job.type === "export");
  const running = await db.transaction((tx) => markRunning(tx, jobId, { total: job.type === "export" ? job.total : ids.length }));
  if (!running) return { ids: [], batchSize: 1 };
  return { ids, batchSize: Math.max(1, config.renderBatchSize) };
}

export async function finishRefill(jobId: string): Promise<void> {
  "use step";
  const job = await loadJob(jobId);
  if (stopped(job.status)) return;
  await refreshIssues(job.projectId);
  await getDb().transaction((tx) => markDone(tx, jobId, { progress: job.total }));
}

/** Export: merge / combine / zip the stored documents, store the file. */
export async function buildExport(jobId: string): Promise<void> {
  "use step";
  const db = getDb();
  const job = await loadJob(jobId);
  if (stopped(job.status)) return;
  const input = job.input as { format: ExportFormat; fileName: string; nameBy: string[] };
  const docs = await db.select().from(documents).where(eq(documents.projectId, job.projectId)).orderBy(asc(documents.rowIndex));
  const [sheet] = await db.select().from(spreadsheets).where(eq(spreadsheets.projectId, job.projectId));
  const missing = docs.filter((d) => !d.pdfKey || !d.docxKey);
  if (missing.length) throw new FatalError("Some documents are not ready yet");
  // Files are named by what the documents say: a name corrected in Review, not the spreadsheet's old one.
  const placeOf = new Map<string, string>();
  if (input.format === "zip" && input.nameBy?.length) {
    const list = await db.select().from(matches).where(eq(matches.projectId, job.projectId)).orderBy(asc(matches.position));
    for (const m of list) if (m.source.kind === "column" && !placeOf.has(m.source.columnId)) placeOf.set(m.source.columnId, m.placeId);
  }
  const nameRow = (d: (typeof docs)[number]) => {
    const row = sheet?.data?.rows[d.rowIndex] ?? {};
    if (!placeOf.size) return row;
    const out: Record<string, string> = { ...row };
    for (const [columnId, placeId] of placeOf) if (typeof d.values[placeId] === "string") out[columnId] = d.values[placeId];
    return out;
  };
  const out = await buildExportFile({
    format: input.format,
    fileName: input.fileName,
    nameBy: input.nameBy,
    docs: docs.map((d) => ({ docxKey: d.docxKey!, pdfKey: d.pdfKey!, row: nameRow(d) })),
    onProgress: async (done) => {
      await db.update(jobs).set({ progress: done }).where(eq(jobs.id, jobId));
    },
  });
  const key = keys.export(job.userId, job.projectId, jobId, out.fileName);
  const storage = getStorage();
  await storage.put(key, out.bytes, out.contentType);
  const done = await db.transaction((tx) =>
    markDone(tx, jobId, {
      progress: job.total,
      result: { key, fileName: out.fileName, contentType: out.contentType, format: input.format },
      documents: docs.length,
    })
  );
  // Cancelled, or its project deleted, while it was being built: keep nothing.
  if (!done) await storage.delete([key]).catch(() => {});
}

export async function markFailed(jobId: string, message: string): Promise<void> {
  "use step";
  // Only an active job; a failed export gets its allowance back.
  await getDb().transaction((tx) => stopJobs(tx, { jobId }, "failed", message));
}
