import type { ExportRequestBody } from "@/lib/project/api-types";
import { json, readJson, withProject } from "@/lib/server/http";
import { startExport } from "@/lib/server/projects/jobs";

/** Starting a job may first read an old template again (one AI call plus one render). */
export const maxDuration = 120;

export const POST = withProject<{ projectId: string }>(async (req, { user, project }) =>
  json({ job: await startExport(project, user, await readJson<ExportRequestBody>(req)) }, 202)
);
