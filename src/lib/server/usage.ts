import { and, eq, sql } from "drizzle-orm";
import type { AiUsage } from "@/lib/engine/contract";
import { config } from "./config";
import { getDb } from "./db";
import { aiUsage, exportCounts } from "./db/schema";

/** Log AI token usage and cost for one engine call. */
export async function recordAiUsage(userId: string, projectId: string | null, operation: string, usage: AiUsage[]) {
  if (!usage.length) return;
  await getDb()
    .insert(aiUsage)
    .values(
      usage.map((u) => ({
        userId,
        projectId,
        operation,
        model: u.model,
        inputTokens: u.inputTokens,
        outputTokens: u.outputTokens,
        costUsd: u.costUsd ?? null,
        usedFallback: u.usedFallback,
      }))
    );
}

export function currentPeriod(d = new Date()) {
  return d.toISOString().slice(0, 7);
}

export async function exportsThisMonth(userId: string): Promise<number> {
  const [row] = await getDb()
    .select({ exports: exportCounts.exports })
    .from(exportCounts)
    .where(and(eq(exportCounts.userId, userId), eq(exportCounts.period, currentPeriod())));
  return row?.exports ?? 0;
}

export async function canExport(userId: string) {
  const used = await exportsThisMonth(userId);
  return { allowed: used < config.freeExportsPerMonth, used, limit: config.freeExportsPerMonth };
}

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/**
 * Takes one export from this month's allowance, atomically, when the export
 * starts (so parallel exports can't all pass the check). Returns the period it
 * was taken from, or null when the allowance is used up.
 */
export async function reserveExport(tx: Tx, userId: string): Promise<string | null> {
  const limit = config.freeExportsPerMonth;
  if (limit <= 0) return null;
  const period = currentPeriod();
  const rows = await tx
    .insert(exportCounts)
    .values({ userId, period, exports: 1, documents: 0 })
    .onConflictDoUpdate({
      target: [exportCounts.userId, exportCounts.period],
      set: { exports: sql`${exportCounts.exports} + 1` },
      setWhere: sql`${exportCounts.exports} < ${limit}`,
    })
    .returning({ exports: exportCounts.exports });
  return rows.length ? period : null;
}

/** Gives a reserved export back (it failed or was cancelled). Call once per job, on its status change. */
export async function refundExport(tx: Tx, userId: string, period: string) {
  await tx
    .update(exportCounts)
    .set({ exports: sql`greatest(${exportCounts.exports} - 1, 0)` })
    .where(and(eq(exportCounts.userId, userId), eq(exportCounts.period, period)));
}

/** A reserved export finished: record how many documents it had. */
export async function recordExportDocuments(tx: Tx, userId: string, period: string, documents: number) {
  await tx
    .update(exportCounts)
    .set({ documents: sql`${exportCounts.documents} + ${documents}` })
    .where(and(eq(exportCounts.userId, userId), eq(exportCounts.period, period)));
}

/** Counts an export that was started before exports were reserved up front. */
export async function countExport(tx: Tx, userId: string, documents: number) {
  await tx
    .insert(exportCounts)
    .values({ userId, period: currentPeriod(), exports: 1, documents })
    .onConflictDoUpdate({
      target: [exportCounts.userId, exportCounts.period],
      set: { exports: sql`${exportCounts.exports} + 1`, documents: sql`${exportCounts.documents} + ${documents}` },
    });
}
