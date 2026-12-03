import { json, readJson, withProject } from "@/lib/server/http";
import { fixIssues } from "@/lib/server/projects/review";

export const maxDuration = 120;

export const POST = withProject<{ projectId: string }>(async (req, { user, project }) => {
  const { issueIds } = await readJson<{ issueIds?: string[] }>(req);
  return json(await fixIssues(project, user, issueIds ?? []));
});
