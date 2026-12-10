/**
 * Job status changes, shared by the API and the workflow steps. Every change is
 * conditional on the job still being active, so a cancelled or failed job is
 * never brought back, a finished one is never cancelled, and the side effects
 * tied to a change (export allowance refunds and counts) happen exactly once.
 */
import { and, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { getDb } from "../db";
import { jobs, reviewStates, type JobType } from "../db/schema";
import { countExport, recordExportDocuments, refundExport } from "../usage";

export type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
export type JobRow = typeof jobs.$inferSelect;

export const ACTIVE = ["queued", "running"] as const;

/** Serialises job starts, resets and deletes of one project (released at commit). */
export async function lockProject(tx: Tx, projectId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"docfit-project:" + projectId}))`);
}

type Period = { quotaPeriod?: string };
/** A prepare remembers when the documents it will replace were made ready (see startPrepare). */
type Before = { preparedBefore?: string | null };

/**
 * Moves active jobs to "cancelled" or "failed". Refunds the export allowance a
 * stopped export had reserved. A prepare stopped while still queued has replaced
 * nothing: the documents of the prepare before it are ready as they were, and are
 * marked so again. Returns the workflow run ids to cancel (after commit).
 */
export async function stopJobs(
  tx: Tx,
  where: { projectId?: string; jobId?: string; types?: JobType[] },
  status: "cancelled" | "failed" = "cancelled",
  error?: string
): Promise<string[]> {
  const conds: SQL[] = [inArray(jobs.status, [...ACTIVE])];
  if (where.projectId) conds.push(eq(jobs.projectId, where.projectId));
  if (where.jobId) conds.push(eq(jobs.id, where.jobId));
  if (where.types) conds.push(inArray(jobs.type, where.types));
  // (row locks: a prepare cannot start replacing documents between this read and the update)
  const active = await tx.select({ id: jobs.id, status: jobs.status }).from(jobs).where(and(...conds)).for("update");
  const queued = new Set(active.filter((j) => j.status === "queued").map((j) => j.id));
  const stopped = await tx
    .update(jobs)
    .set(status === "failed" ? { status, error: (error ?? "Failed").slice(0, 500) } : { status })
    .where(and(...conds))
    .returning();
  for (const j of stopped) {
    const period = (j.input as Period | null)?.quotaPeriod;
    if (j.type === "export" && period) await refundExport(tx, j.userId, period);
    const before = (j.input as Before | null)?.preparedBefore;
    if (j.type === "prepare" && queued.has(j.id) && before)
      await tx
        .update(reviewStates)
        .set({ preparedAt: new Date(before) })
        .where(and(eq(reviewStates.projectId, j.projectId), isNull(reviewStates.preparedAt)));
  }
  return stopped.map((j) => j.runId).filter((r): r is string => !!r);
}

/** Moves an active job to "running". False if it was stopped meanwhile. */
export async function markRunning(tx: Tx, jobId: string, set: { total: number; progress?: number }) {
  const rows = await tx
    .update(jobs)
    .set({ status: "running", total: set.total, progress: set.progress ?? 0 })
    .where(and(eq(jobs.id, jobId), inArray(jobs.status, [...ACTIVE])))
    .returning({ id: jobs.id });
  return rows.length > 0;
}

/** Moves an active job to "done" (counting a finished export). Null if it was stopped meanwhile. */
export async function markDone(tx: Tx, jobId: string, set: { progress: number; result?: Record<string, unknown>; documents?: number }) {
  const [job] = await tx
    .update(jobs)
    .set({ status: "done", progress: set.progress, ...(set.result ? { result: set.result } : {}) })
    .where(and(eq(jobs.id, jobId), inArray(jobs.status, [...ACTIVE])))
    .returning();
  if (!job) return null;
  if (job.type === "export") {
    const period = (job.input as Period | null)?.quotaPeriod;
    if (period) await recordExportDocuments(tx, job.userId, period, set.documents ?? 0);
    else await countExport(tx, job.userId, set.documents ?? 0);
  }
  return job;
}
