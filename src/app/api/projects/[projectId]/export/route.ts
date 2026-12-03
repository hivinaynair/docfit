import type { ExportRequestBody } from "@/lib/project/api-types";
import { json, readJson, withProject } from "@/lib/server/http";
import { startExport } from "@/lib/server/projects/jobs";

export const POST = withProject<{ projectId: string }>(async (req, { user, project }) =>
  json({ job: await startExport(project, user, await readJson<ExportRequestBody>(req)) }, 202)
);
