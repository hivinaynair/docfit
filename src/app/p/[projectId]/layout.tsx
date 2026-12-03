import { Suspense, type ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { ProjectSession } from "@/components/project/project-root";
import { getProjectPageData, type ProjectPageData } from "@/lib/server/projects/page-data";

type Params = Promise<{ projectId: string }>;

/**
 * Project pages: the frame and a skeleton of the step render at once (static
 * shell); the project is read on the server for this request and streams in.
 */
export default function ProjectLayout({ children, params }: { children: ReactNode; params: Params }) {
  // Started here, awaited inside Suspense boundaries (the owner check and the page).
  const data = params.then(({ projectId }) => getProjectPageData(projectId));
  return (
    <>
      <Suspense fallback={null}>
        <OwnerCheck data={data} />
      </Suspense>
      <ProjectSession data={data}>{children}</ProjectSession>
    </>
  );
}

/** Signed in, and this project is yours. Otherwise sign-in or 404; old uuid links go to the short URL. */
async function OwnerCheck({ data }: { data: Promise<ProjectPageData> }) {
  const res = await data;
  if (res.kind === "signIn") redirect("/sign-in");
  if (res.kind === "missing") notFound();
  if (res.kind === "moved") redirect(`/p/${res.code}`);
  return null;
}
