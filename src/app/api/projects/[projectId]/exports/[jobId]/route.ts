import { HttpError, isUuid, withProject } from "@/lib/server/http";
import { getJob } from "@/lib/server/projects/jobs";
import { getStorage } from "@/lib/server/storage";

/** Download a finished export (?inline=1 opens it in the browser, for print). */
export const GET = withProject<{ projectId: string; jobId: string }>(async (req, { user, project, params }) => {
  if (!isUuid(params.jobId)) throw new HttpError(404, "not_found");
  const job = await getJob(user, params.jobId);
  const result = job.result as { key?: string; fileName?: string; contentType?: string } | null;
  if (job.projectId !== project.id || job.type !== "export" || job.status !== "done" || !result?.key) throw new HttpError(404, "not_found");
  const inline = new URL(req.url).searchParams.get("inline") === "1";
  const url = await getStorage().presignGet(result.key, {
    [inline ? "inline" : "download"]: result.fileName ?? "export",
    contentType: result.contentType,
  });
  return Response.redirect(new URL(url, req.url), 302);
});
