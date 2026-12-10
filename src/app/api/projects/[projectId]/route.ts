import { eq } from "drizzle-orm";
import { getDb } from "@/lib/server/db";
import { projects } from "@/lib/server/db/schema";
import { HttpError, json, readJson, withProject } from "@/lib/server/http";
import { deleteProject, projectSnapshot } from "@/lib/server/projects/state";

type P = { projectId: string };

export const GET = withProject<P>(async (_req, { user, project }) => json(await projectSnapshot(project, user)));

export const PATCH = withProject<P>(async (req, { project }) => {
  const body = await readJson<{ name?: string }>(req);
  if (typeof body?.name !== "string") throw new HttpError(400, "bad_name");
  const name = body.name.replace(/\s+/g, " ").trim().slice(0, 120);
  if (!name) throw new HttpError(400, "bad_name");
  await getDb().update(projects).set({ name }).where(eq(projects.id, project.id));
  return json({ id: project.code, name });
});

export const DELETE = withProject<P>(async (_req, { project }) => {
  await deleteProject(project);
  return new Response(null, { status: 204 });
});
