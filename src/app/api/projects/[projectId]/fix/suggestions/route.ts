import type { FixSuggestionsResponse } from "@/lib/project/api-types";
import { json, readJson, withProject } from "@/lib/server/http";
import { suggestFixes } from "@/lib/server/projects/review";

export const maxDuration = 120;

/** Ways to fix one issue (wrap, shrink, a shorter wording), for the issue popover. */
export const POST = withProject<{ projectId: string }>(async (req, { user, project }) => {
  const { issueId } = await readJson<{ issueId: string }>(req);
  const body: FixSuggestionsResponse = await suggestFixes(project, user, issueId);
  return json(body);
});
