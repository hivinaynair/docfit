import { json, readJson, withProject } from "@/lib/server/http";
import { createUpload } from "@/lib/server/projects/inputs";

export const POST = withProject<{ projectId: string }>(async (req, { user, project }) =>
  json(await createUpload(project, user, await readJson(req)), 201)
);
