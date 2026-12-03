/**
 * Durable jobs (Vercel Workflow). Progress lives in the `jobs` table; the UI
 * polls GET /api/jobs/[jobId].
 */
import { buildExport, fillBatch, finishPrepare, finishRefill, markFailed, planPrepare, planRefill } from "./steps";

/** Parallel steps per round; each step fills and renders `batchSize` documents. */
const PARALLEL = 4;

async function fillAll(jobId: string, ids: string[], batchSize: number) {
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += batchSize) batches.push(ids.slice(i, i + batchSize));
  for (let i = 0; i < batches.length; i += PARALLEL) {
    await Promise.all(batches.slice(i, i + PARALLEL).map((b) => fillBatch(jobId, b)));
  }
}

function message(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

/** Fill and render every student's document, then find issues. */
export async function prepareDocumentsWorkflow(jobId: string) {
  "use workflow";
  try {
    const { ids, batchSize } = await planPrepare(jobId);
    await fillAll(jobId, ids, batchSize);
    await finishPrepare(jobId);
  } catch (e) {
    await markFailed(jobId, message(e));
  }
}

/** Re-fill only the documents changed by edits, then re-check issues. */
export async function refillDocumentsWorkflow(jobId: string) {
  "use workflow";
  try {
    const { ids, batchSize } = await planRefill(jobId);
    await fillAll(jobId, ids, batchSize);
    await finishRefill(jobId);
  } catch (e) {
    await markFailed(jobId, message(e));
  }
}

/** Bring every document up to date, then build the PDF / Word / ZIP export. */
export async function exportDocumentsWorkflow(jobId: string) {
  "use workflow";
  try {
    const { ids, batchSize } = await planRefill(jobId);
    await fillAll(jobId, ids, batchSize);
    await buildExport(jobId);
  } catch (e) {
    await markFailed(jobId, message(e));
  }
}
