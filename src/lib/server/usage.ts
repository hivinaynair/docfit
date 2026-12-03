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

export async function countExport(userId: string, documents: number) {
  await getDb()
    .insert(exportCounts)
    .values({ userId, period: currentPeriod(), exports: 1, documents })
    .onConflictDoUpdate({
      target: [exportCounts.userId, exportCounts.period],
      set: { exports: sql`${exportCounts.exports} + 1`, documents: sql`${exportCounts.documents} + ${documents}` },
    });
}
