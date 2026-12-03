import { Suspense, type ReactNode } from "react";
import { and, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { ProjectRoot } from "@/components/project/project-root";
import { FrameFallback } from "@/components/shell/frame-fallback";
import { getDb } from "@/lib/server/db";
import { projects } from "@/lib/server/db/schema";
import { isUuid } from "@/lib/server/http";
import { getCurrentUser } from "@/lib/server/session";

type Params = Promise<{ projectId: string }>;

// Project pages load their data in the browser from the API, so navigating
// into them shows the app frame first and can't be validated as instant.
export const instant = false;

export default function ProjectLayout({ children, params }: { children: ReactNode; params: Params }) {
  return (
    <>
      {/* The page itself loads through the API, which checks the same thing. */}
      <Suspense fallback={null}>
        <OwnerCheck params={params} />
      </Suspense>
      <Suspense fallback={<FrameFallback />}>
        <ProjectRoot>{children}</ProjectRoot>
      </Suspense>
    </>
  );
}

/** Server-side check: signed in, and this project is yours. Otherwise sign-in or 404. */
async function OwnerCheck({ params }: { params: Params }) {
  const { projectId } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (!isUuid(projectId)) notFound();
  const [row] = await getDb()
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, user.id)));
  if (!row) notFound();
  return null;
}
