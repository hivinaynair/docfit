import { HttpError, isUuid, withUser } from "@/lib/server/http";
import { cancelJob } from "@/lib/server/projects/jobs";

export const POST = withUser<{ jobId: string }>(async (_req, { user, params }) => {
  if (!isUuid(params.jobId)) throw new HttpError(404, "not_found");
  await cancelJob(user, params.jobId);
  return new Response(null, { status: 204 });
});
