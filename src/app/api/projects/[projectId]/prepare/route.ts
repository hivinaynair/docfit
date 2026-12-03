import { json, withProject } from "@/lib/server/http";
import { startPrepare } from "@/lib/server/projects/jobs";

export const POST = withProject<{ projectId: string }>(async (_req, { user, project }) =>
  json({ job: await startPrepare(project, user) }, 202)
);
