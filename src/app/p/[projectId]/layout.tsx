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

export default function ProjectLayout({ children, params }: { children: ReactNode; params: Params }) {
  return (
    <Suspense fallback={<FrameFallback />}>
      <ProjectGate params={params}>{children}</ProjectGate>
    </Suspense>
  );
}

/** Server-side check: signed in, and this project is yours. */
async function ProjectGate({ children, params }: { children: ReactNode; params: Params }) {
  const { projectId } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (!isUuid(projectId)) notFound();
  const [row] = await getDb()
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, user.id)));
  if (!row) notFound();
  return <ProjectRoot>{children}</ProjectRoot>;
}
