/**
 * Daily retention job (Vercel Cron, see vercel.json): deletes projects not used
 * for DOCFIT_RETENTION_DAYS days — storage objects first, then database rows.
 * Vercel sends `Authorization: Bearer $CRON_SECRET`.
 */
import { timingSafeEqual } from "node:crypto";
import { and, eq, lt, sql } from "drizzle-orm";
import { connection } from "next/server";
import { config } from "@/lib/server/config";
import { getDb } from "@/lib/server/db";
import { files, jobs, projects } from "@/lib/server/db/schema";
import { keys } from "@/lib/server/projects/keys";
import { deleteProject } from "@/lib/server/projects/state";
import { getStorage } from "@/lib/server/storage";

export const maxDuration = 300;

function authorized(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function GET(req: Request) {
  await connection();
  if (!authorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const db = getDb();
  const cutoff = sql`now() - make_interval(days => ${config.retentionDays})`;
  const stale = await db.select({ id: projects.id, userId: projects.userId }).from(projects).where(lt(projects.lastUsedAt, cutoff)).limit(500);
  let deleted = 0;
  const failed: string[] = [];
  for (const p of stale) {
    try {
      await deleteProject(p);
      deleted++;
    } catch (e) {
      console.error("[retention] could not delete project", p.id, e);
      failed.push(p.id);
    }
  }
  const storage = getStorage();
  // Old finished jobs of live projects are not needed either, nor their export files.
  const oldJobs = await db
    .delete(jobs)
    .where(and(lt(jobs.updatedAt, cutoff), sql`${jobs.status} in ('done','failed','cancelled')`))
    .returning({ result: jobs.result });
  const exportKeys = oldJobs.map((j) => (j.result as { key?: unknown } | null)?.key).filter((k): k is string => typeof k === "string");
  await storage.delete(exportKeys).catch((e) => console.error("[retention] could not delete old exports", e));
  // Uploads that were signed but never finished or read (the browser gave up).
  const abandoned = await db
    .delete(files)
    .where(and(eq(files.uploaded, false), lt(files.createdAt, sql`now() - interval '1 day'`)))
    .returning();
  const uploadKeys = abandoned.flatMap((f) => [f.storageKey, keys.upload(f.userId, f.projectId, f.id, f.ext)]);
  await storage.delete([...new Set(uploadKeys)]).catch((e) => console.error("[retention] could not delete abandoned uploads", e));
  return Response.json({
    deleted,
    failed: failed.length,
    more: stale.length === 500,
    oldExports: exportKeys.length,
    abandonedUploads: abandoned.length,
  });
}
