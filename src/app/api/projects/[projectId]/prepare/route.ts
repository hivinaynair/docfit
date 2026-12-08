import { json, withProject } from "@/lib/server/http";
import { startPrepare } from "@/lib/server/projects/jobs";

/** Starting a job may first read an old template again (one AI call plus one render). */
export const maxDuration = 120;

export const POST = withProject<{ projectId: string }>(async (_req, { user, project }) =>
  json({ job: await startPrepare(project, user) }, 202)
);
