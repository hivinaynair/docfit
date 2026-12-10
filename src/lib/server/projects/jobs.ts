import { and, count, desc, eq } from "drizzle-orm";
import { start } from "workflow/api";
import type { ExportRequestBody, JobInfo } from "@/lib/project/api-types";
import { exportDocumentsWorkflow, prepareDocumentsWorkflow, refillDocumentsWorkflow } from "@/workflows/documents";
import { getDb } from "../db";
import { documents, jobs, reviewStates, spreadsheets, type JobType } from "../db/schema";
import { safeFileName } from "../export-files";
import { HttpError, type Project } from "../http";
import type { SessionUser } from "../session";
import { config } from "../config";
import { reserveExport } from "../usage";
import { ACTIVE, lockProject, stopJobs, type Tx } from "./job-state";
import { cancelRuns } from "./runs";
import { loadInputs, refreshStaleTemplate } from "./inputs";
import { jobInfo, loadMatches } from "./state";

type NewJob = { type: JobType; input: Record<string, unknown>; total: number };

/**
 * Creates the job row under the project lock (after `prepare` ran in the same
 * transaction: checks, stopping other jobs), then starts its workflow.
 */
async function launch(
  project: Project,
  user: SessionUser,
  spec: { type: JobType },
  prepare: (tx: Tx) => Promise<{ job: NewJob; stoppedRuns?: string[] }>
): Promise<JobInfo> {
  // Templates analysed with older detector rules are read again first.
  if ((await refreshStaleTemplate(project, user)) === "reset") {
    const message = "Your template was read again with improved detection, so its places changed. Match your columns again.";
    throw spec.type === "prepare" ? new HttpError(409, "no_matches", message) : new HttpError(409, "not_prepared", message);
  }
  const db = getDb();
  const { job, stoppedRuns } = await db.transaction(async (tx) => {
    await lockProject(tx, project.id);
    const { job: spec, stoppedRuns } = await prepare(tx);
    const [row] = await tx.insert(jobs).values({ projectId: project.id, userId: user.id, ...spec }).returning();
    return { job: row, stoppedRuns };
  });
  if (stoppedRuns?.length) await cancelRuns(stoppedRuns);
  try {
    const wf = job.type === "prepare" ? prepareDocumentsWorkflow : job.type === "refill" ? refillDocumentsWorkflow : exportDocumentsWorkflow;
    const run = await start(wf, [job.id]);
    const [now] = await db.update(jobs).set({ runId: run.runId }).where(eq(jobs.id, job.id)).returning({ status: jobs.status });
    // Stopped before its run id was known: stop the run too.
    if (!now || !(ACTIVE as readonly string[]).includes(now.status)) await cancelRuns([run.runId]);
  } catch (e) {
    await db.transaction((tx) => stopJobs(tx, { jobId: job.id }, "failed", "Could not start the job"));
    throw e;
  }
  return jobInfo(job);
}

async function requirePrepared(tx: Tx, projectId: string) {
  const [state] = await tx.select({ preparedAt: reviewStates.preparedAt }).from(reviewStates).where(eq(reviewStates.projectId, projectId));
  if (!state?.preparedAt) throw new HttpError(409, "not_prepared", "Your documents aren't ready yet.");
}

export async function startPrepare(project: Project, user: SessionUser): Promise<JobInfo> {
  const { spreadsheet } = await loadInputs(project);
  const matches = await loadMatches(project.id);
  if (!matches) throw new HttpError(409, "no_matches", "Match your columns first.");
  return launch(project, user, { type: "prepare" }, async (tx) => {
    // A new prepare replaces every document, so nothing else may keep running on them.
    const stoppedRuns = await stopJobs(tx, { projectId: project.id });
    // From now on edits and exports wait for this prepare. (Cancelled before it starts, the
    // documents there now are ready again: stopJobs puts this time back.)
    const [state] = await tx.select({ preparedAt: reviewStates.preparedAt }).from(reviewStates).where(eq(reviewStates.projectId, project.id));
    await tx.update(reviewStates).set({ preparedAt: null }).where(eq(reviewStates.projectId, project.id));
    const preparedBefore = state?.preparedAt?.toISOString() ?? null;
    return { job: { type: "prepare", input: { preparedBefore }, total: spreadsheet.rows.length }, stoppedRuns };
  });
}

export async function startRefill(project: Project, user: SessionUser): Promise<JobInfo> {
  return launch(project, user, { type: "refill" }, async (tx) => {
    await requirePrepared(tx, project.id);
    return { job: { type: "refill", input: {}, total: 0 } };
  });
}

export async function startExport(project: Project, user: SessionUser, body: Partial<ExportRequestBody>): Promise<JobInfo> {
  const format = body.format;
  if (!format || !["pdf", "word", "zip", "print"].includes(format)) throw new HttpError(400, "bad_format");
  // Files can only be named by columns the spreadsheet has.
  const [sheet] = await getDb().select({ data: spreadsheets.data }).from(spreadsheets).where(eq(spreadsheets.projectId, project.id));
  const columns = new Set((sheet?.data?.columns ?? []).map((c) => c.id));
  const nameBy = Array.isArray(body.nameBy) ? body.nameBy.filter((x) => typeof x === "string" && columns.has(x)).slice(0, 5) : [];
  const fileName = safeFileName(String(body.fileName ?? project.name), project.name);
  return launch(project, user, { type: "export" }, async (tx) => {
    await requirePrepared(tx, project.id);
    // Taken now, given back if the export fails or is cancelled.
    const quotaPeriod = await reserveExport(tx, user.id);
    if (!quotaPeriod) {
      const limit = config.freeExportsPerMonth;
      throw new HttpError(402, "export_limit", `You've used all ${limit} free exports this month.`, { limit });
    }
    const [{ n }] = await tx.select({ n: count() }).from(documents).where(eq(documents.projectId, project.id));
    return { job: { type: "export", input: { format, fileName, nameBy, quotaPeriod }, total: n } };
  });
}

export async function getJob(user: SessionUser, jobId: string) {
  const [job] = await getDb().select().from(jobs).where(and(eq(jobs.id, jobId), eq(jobs.userId, user.id)));
  if (!job) throw new HttpError(404, "not_found");
  return job;
}

export async function cancelJob(user: SessionUser, jobId: string) {
  const job = await getJob(user, jobId);
  const runs = await getDb().transaction((tx) => stopJobs(tx, { jobId: job.id }));
  await cancelRuns(runs);
}

export async function latestJob(projectId: string, type: JobType) {
  const [job] = await getDb()
    .select()
    .from(jobs)
    .where(and(eq(jobs.projectId, projectId), eq(jobs.type, type)))
    .orderBy(desc(jobs.createdAt))
    .limit(1);
  return job ?? null;
}
