/**
 * Data for the /p/[projectId] pages, read on the server for each request.
 *
 * The layout starts this without awaiting it and streams the result to the
 * browser, so the page frame and skeleton show at once and the project fills
 * in when the database answers. Nothing here is cached across requests: every
 * visit reads the current project.
 */
import { unstable_rethrow } from "next/navigation";
import { cache } from "react";
import type { ProjectSnapshot } from "@/lib/project/api-types";
import { HttpError, requireProject } from "../http";
import { getCurrentUser } from "../session";
import { projectSnapshot } from "./state";

export type ProjectPageData =
  | { kind: "ok"; snapshot: ProjectSnapshot }
  /** Not signed in: the layout sends the browser to /sign-in. */
  | { kind: "signIn" }
  /** No such project for this user. */
  | { kind: "missing" }
  /** An old uuid link: the layout redirects to the short URL. */
  | { kind: "moved"; code: string }
  /** The database didn't answer. */
  | { kind: "error" };

/** One read per request, shared by the owner check and the page data. Never throws. */
export const getProjectPageData = cache(async (ref: string): Promise<ProjectPageData> => {
  try {
    const user = await getCurrentUser();
    if (!user) return { kind: "signIn" };
    const project = await requireProject(user, ref);
    if (ref !== project.code) return { kind: "moved", code: project.code };
    const snapshot = await projectSnapshot(project, user);
    // Same shape the API sends (plain JSON, dates as strings).
    return { kind: "ok", snapshot: JSON.parse(JSON.stringify(snapshot)) as ProjectSnapshot };
  } catch (e) {
    // Let Next's own control flow (prerender bail-outs, redirects) through.
    unstable_rethrow(e);
    if (e instanceof HttpError && e.status === 404) return { kind: "missing" };
    console.error("project page data", e);
    return { kind: "error" };
  }
});

