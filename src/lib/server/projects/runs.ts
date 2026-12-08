import { getRun } from "workflow/api";

/** Cancels workflow runs whose jobs were stopped (best effort: steps also check the job's status). */
export async function cancelRuns(runIds: string[]) {
  await Promise.all(runIds.map((id) => getRun(id).cancel().catch(() => {})));
}
