import { json, readJson, withProject } from "@/lib/server/http";
import { runMatching, saveMatches } from "@/lib/server/projects/inputs";

type P = { projectId: string };

export const maxDuration = 120;

/** Ask the engine (AI) to match columns to places. */
export const POST = withProject<P>(async (_req, { user, project }) => json({ matches: await runMatching(project, user) }));

/** Save the user's edits on the Match step. */
export const PUT = withProject<P>(async (req, { project }) => {
  const { matches } = await readJson<{ matches?: unknown }>(req);
  await saveMatches(project, matches);
  return new Response(null, { status: 204 });
});
