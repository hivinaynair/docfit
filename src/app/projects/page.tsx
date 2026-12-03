import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ProjectsScreen } from "@/components/projects/projects-screen";
import { FrameFallback } from "@/components/shell/frame-fallback";
import { listProjects, me } from "@/lib/server/projects/state";
import { getCurrentUser } from "@/lib/server/session";

export const metadata = { title: "Projects · Docfit" };

export default function ProjectsPage() {
  return (
    <Suspense fallback={<FrameFallback />}>
      <ProjectsList />
    </Suspense>
  );
}

async function ProjectsList() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  return <ProjectsScreen user={me(user)} projects={await listProjects(user.id)} />;
}
