import type { FixRequestBody } from "@/lib/project/api-types";
import { json, readJson, withProject } from "@/lib/server/http";
import { fixIssues } from "@/lib/server/projects/review";

export const maxDuration = 120;

export const POST = withProject<{ projectId: string }>(async (req, { user, project }) => {
  const { issueIds, fix } = await readJson<FixRequestBody>(req);
  return json(await fixIssues(project, user, issueIds, fix));
});
