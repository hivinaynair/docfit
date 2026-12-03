import { HttpError, isUuid, json, withUser } from "@/lib/server/http";
import { getJob } from "@/lib/server/projects/jobs";
import { jobInfo } from "@/lib/server/projects/state";

/** Job progress for the UI to poll. Only the job's owner can see it. */
export const GET = withUser<{ jobId: string }>(async (_req, { user, params }) => {
  if (!isUuid(params.jobId)) throw new HttpError(404, "not_found");
  return json(jobInfo(await getJob(user, params.jobId)));
});
