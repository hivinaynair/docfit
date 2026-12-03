import type { AskRequest } from "@/lib/project/api-types";
import { json, readJson, withProject } from "@/lib/server/http";
import { askAi } from "@/lib/server/projects/review";

export const maxDuration = 120;

export const POST = withProject<{ projectId: string }>(async (req, { user, project }) =>
  json(await askAi(project, user, await readJson<AskRequest>(req)))
);
