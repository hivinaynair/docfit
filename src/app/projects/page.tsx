import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AccountMenu } from "@/components/shell/account-menu";
import { AccountSkeleton, ProjectsFrame, ProjectsSkeleton } from "@/components/projects/projects-frame";
import { ProjectList } from "@/components/projects/projects-screen";
import { listProjects, me } from "@/lib/server/projects/state";
import { getCurrentUser } from "@/lib/server/session";

export const metadata = { title: "Projects · Docfit" };

/** The frame and title render at once; the account and the list stream in, read fresh for each request. */
export default function ProjectsPage() {
  return (
    <ProjectsFrame
      account={
        <Suspense fallback={<AccountSkeleton />}>
          <Account />
        </Suspense>
      }
    >
      <Suspense fallback={<ProjectsSkeleton />}>
        <Projects />
      </Suspense>
    </ProjectsFrame>
  );
}

async function Account() {
  const user = await getCurrentUser();
  return user ? <AccountMenu user={me(user)} size="sm" /> : <AccountSkeleton />;
}

async function Projects() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  return <ProjectList projects={await listProjects(user.id)} />;
}
