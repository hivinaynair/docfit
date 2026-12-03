import { getDb } from "@/lib/server/db";
import { projects } from "@/lib/server/db/schema";
import { json, withUser } from "@/lib/server/http";
import { listProjects } from "@/lib/server/projects/state";

export const GET = withUser(async (_req, { user }) => json(await listProjects(user.id)));

export const POST = withUser(async (_req, { user }) => {
  const [p] = await getDb().insert(projects).values({ userId: user.id }).returning({ id: projects.code, name: projects.name });
  return json(p, 201);
});
