/**
 * Helpers for API route handlers: session + ownership checks and JSON errors.
 * Every handler goes through `withUser` / `withProject`, so no route can skip the checks.
 */
import { and, eq, lt, sql } from "drizzle-orm";
import { connection } from "next/server";
import { getDb } from "./db";
import { projects } from "./db/schema";
import { PROJECT_CODE } from "./projects/code";
import { getCurrentUser, type SessionUser } from "./session";

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message?: string,
    public extra?: Record<string, unknown>
  ) {
    super(message ?? code);
  }
}

/** A JSON answer. It holds one person's data: no browser or proxy keeps a copy. */
export function json(data: unknown, init?: number | ResponseInit) {
  const o: ResponseInit = typeof init === "number" ? { status: init } : (init ?? {});
  const headers = new Headers(o.headers);
  if (!headers.has("Cache-Control")) headers.set("Cache-Control", "private, no-store");
  return Response.json(data, { ...o, headers });
}

function errorResponse(e: unknown) {
  if (e instanceof HttpError) return json({ error: e.code, message: e.message, ...e.extra }, e.status);
  console.error("[api]", e);
  return json({ error: "server_error", message: "Something went wrong." }, 500);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Project = typeof projects.$inferSelect;

/** Finds a project by the id in its URL: the short code (or, for old links, the uuid). */
export function projectRef(ref: string) {
  if (UUID.test(ref)) return eq(projects.id, ref);
  if (PROJECT_CODE.test(ref)) return eq(projects.code, ref);
  return null;
}

/** Loads a project only if `user` owns it (404 otherwise, so ids can't be probed) and marks it used. */
export async function requireProject(user: SessionUser, projectRefParam: string): Promise<Project> {
  const where = projectRef(projectRefParam);
  if (!where) throw new HttpError(404, "not_found");
  const db = getDb();
  const [p] = await db
    .select()
    .from(projects)
    .where(and(where, eq(projects.userId, user.id)));
  if (!p) throw new HttpError(404, "not_found");
  // Retention clock: at most one write per project per hour.
  if (Date.now() - p.lastUsedAt.getTime() > 3600_000) {
    await db
      .update(projects)
      .set({ lastUsedAt: sql`now()` })
      .where(and(eq(projects.id, p.id), lt(projects.lastUsedAt, sql`now() - interval '1 hour'`)));
  }
  return p;
}

export function isUuid(s: string) {
  return UUID.test(s);
}

type Handler<P> = (req: Request, ctx: { user: SessionUser; params: P }) => Promise<Response>;

/** Route handler that requires a signed-in user (401 otherwise). */
export function withUser<P = Record<string, never>>(fn: Handler<P>) {
  return async (req: Request, ctx: { params: Promise<P> }) => {
    // Opt out of prerendering before anything can catch the bail-out.
    await connection();
    let user: SessionUser | null;
    try {
      user = await getCurrentUser();
    } catch (e) {
      return errorResponse(e);
    }
    if (!user) return json({ error: "unauthorized", message: "Sign in to continue." }, 401);
    try {
      return await fn(req, { user, params: await ctx.params });
    } catch (e) {
      return errorResponse(e);
    }
  };
}

/** Route handler for /api/projects/[projectId]/…: signed in AND owner of the project. */
export function withProject<P extends { projectId: string }>(
  fn: (req: Request, ctx: { user: SessionUser; project: Project; params: P }) => Promise<Response>
) {
  return withUser<P>(async (req, { user, params }) => {
    const project = await requireProject(user, params.projectId);
    return fn(req, { user, project, params });
  });
}

/** The request's JSON body, which must be an object (400 otherwise). Fields still need checking. */
export async function readJson<T extends object = Record<string, unknown>>(req: Request): Promise<Partial<T>> {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new HttpError(400, "bad_request", "Expected a JSON body.");
  }
  if (!isObject(body)) throw new HttpError(400, "bad_request", "Expected a JSON object.");
  return body as Partial<T>;
}

export function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
