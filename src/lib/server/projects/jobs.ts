import { and, desc, eq, inArray } from "drizzle-orm";
import { getRun, start } from "workflow/api";
import type { ExportRequestBody, JobInfo } from "@/lib/project/api-types";
import { exportDocumentsWorkflow, prepareDocumentsWorkflow, refillDocumentsWorkflow } from "@/workflows/documents";
import { getDb } from "../db";
import { documents, jobs, reviewStates, type JobType } from "../db/schema";
import { safeFileName } from "../export-files";
import { HttpError, type Project } from "../http";
import type { SessionUser } from "../session";
import { canExport } from "../usage";
import { loadInputs } from "./inputs";
import { jobInfo, loadMatches } from "./state";

async function launch(
  project: Project,
  user: SessionUser,
  type: JobType,
  input: Record<string, unknown>,
  total: number
): Promise<JobInfo> {
  const db = getDb();
  const [job] = await db.insert(jobs).values({ projectId: project.id, userId: user.id, type, input, total }).returning();
  try {
    const wf = type === "prepare" ? prepareDocumentsWorkflow : type === "refill" ? refillDocumentsWorkflow : exportDocumentsWorkflow;
    const run = await start(wf, [job.id]);
    await db.update(jobs).set({ runId: run.runId }).where(eq(jobs.id, job.id));
  } catch (e) {
    await db.update(jobs).set({ status: "failed", error: "Could not start the job" }).where(eq(jobs.id, job.id));
    throw e;
  }
  return jobInfo(job);
}

async function cancelActive(projectId: string, types: JobType[]) {
  const db = getDb();
  const active = await db
    .update(jobs)
    .set({ status: "cancelled" })
    .where(and(eq(jobs.projectId, projectId), inArray(jobs.type, types), inArray(jobs.status, ["queued", "running"])))
    .returning({ runId: jobs.runId });
  for (const j of active) if (j.runId) await getRun(j.runId).cancel().catch(() => {});
}

export async function startPrepare(project: Project, user: SessionUser): Promise<JobInfo> {
  const { spreadsheet } = await loadInputs(project);
  const matches = await loadMatches(project.id);
  if (!matches) throw new HttpError(409, "no_matches", "Match your columns first.");
  await cancelActive(project.id, ["prepare", "refill"]);
  return launch(project, user, "prepare", {}, spreadsheet.rows.length);
}

export async function startRefill(project: Project, user: SessionUser): Promise<JobInfo> {
  return launch(project, user, "refill", {}, 0);
}

export async function startExport(project: Project, user: SessionUser, body: ExportRequestBody): Promise<JobInfo> {
  if (!["pdf", "word", "zip", "print"].includes(body?.format)) throw new HttpError(400, "bad_format");
  const db = getDb();
  const [state] = await db.select().from(reviewStates).where(eq(reviewStates.projectId, project.id));
  if (!state?.preparedAt) throw new HttpError(409, "not_prepared", "Your documents aren't ready yet.");
  const quota = await canExport(user.id);
  if (!quota.allowed) {
    throw new HttpError(402, "export_limit", `You've used all ${quota.limit} free exports this month.`, { limit: quota.limit });
  }
  const docs = await db.select({ id: documents.id }).from(documents).where(eq(documents.projectId, project.id));
  const nameBy = Array.isArray(body.nameBy) ? body.nameBy.filter((x) => typeof x === "string").slice(0, 5) : [];
  return launch(
    project,
    user,
    "export",
    { format: body.format, fileName: safeFileName(String(body.fileName ?? project.name), project.name), nameBy },
    docs.length
  );
}

export async function getJob(user: SessionUser, jobId: string) {
  const [job] = await getDb().select().from(jobs).where(and(eq(jobs.id, jobId), eq(jobs.userId, user.id)));
  if (!job) throw new HttpError(404, "not_found");
  return job;
}

export async function cancelJob(user: SessionUser, jobId: string) {
  const job = await getJob(user, jobId);
  if (job.status === "queued" || job.status === "running") {
    await getDb().update(jobs).set({ status: "cancelled" }).where(eq(jobs.id, job.id));
    if (job.runId) await getRun(job.runId).cancel().catch(() => {});
  }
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
