import type { ReviewChange } from "@/lib/project/api-types";
import { HttpError, json, readJson, withProject } from "@/lib/server/http";
import { saveReview } from "@/lib/server/projects/review";
import { loadReview } from "@/lib/server/projects/state";

type P = { projectId: string };

export const GET = withProject<P>(async (_req, { project }) => {
  const review = await loadReview(project.id);
  if (!review) throw new HttpError(404, "not_prepared");
  return json(review);
});

/** Persist edits, styles, undo/redo and dismissals; re-fills affected documents. */
export const PATCH = withProject<P>(async (req, { user, project }) =>
  json(await saveReview(project, user, await readJson<ReviewChange>(req)))
);
