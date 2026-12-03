"use client";

import { useEffect, useMemo, type ReactNode } from "react";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useStore } from "zustand";
import { FrameFallback } from "@/components/shell/frame-fallback";
import {
  ProjectNavProvider,
  ProjectStoreProvider,
  getProjectStore,
  type ProjectNav,
} from "@/lib/project/context";
import type { ProjectState } from "@/lib/project/store";
import type { StepId } from "@/lib/project/types";

const ORDER: StepId[] = ["spreadsheet", "template", "match", "review"];

/** The furthest step this project can show, given what's been done. */
export function furthestStep(s: ProjectState): StepId {
  if (s.spreadsheet.status !== "ready") return "spreadsheet";
  if (s.template.status !== "ready" || s.template.data.places.length === 0) return "template";
  if (s.match.status !== "review" && s.review.status === "idle") return "match";
  return "review";
}

/** Store + URL navigation for /p/[projectId]/… routes. */
export function ProjectRoot({ children }: { children: ReactNode }) {
  const { projectId } = useParams<{ projectId: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const store = useMemo(() => getProjectStore(projectId), [projectId]);
  const furthest = useStore(store, furthestStep);

  const nav = useMemo<ProjectNav>(
    () => ({
      hrefFor: (step) => (step === "export" ? null : `/p/${projectId}/${step}`),
      goTo: (step) => {
        if (step === "export") {
          store.getState().openExport();
          if (!pathname.endsWith("/review")) router.push(`/p/${projectId}/review`);
          return;
        }
        router.push(`/p/${projectId}/${step}`);
      },
      leave: (href) => router.push(href),
    }),
    [projectId, pathname, router, store]
  );

  // Steps can't be skipped: send the user back to the first unfinished one.
  const current = ORDER.find((s) => pathname.endsWith(`/${s}`));
  const blocked = !!current && ORDER.indexOf(current) > ORDER.indexOf(furthest);
  useEffect(() => {
    if (blocked) router.replace(`/p/${projectId}/${furthest}`);
  }, [blocked, furthest, projectId, router]);

  return (
    <ProjectStoreProvider store={store}>
      <ProjectNavProvider value={nav}>{blocked ? <FrameFallback /> : children}</ProjectNavProvider>
    </ProjectStoreProvider>
  );
}

/** /p/[projectId] → the step to continue from. */
export function ProjectIndex() {
  const { projectId } = useParams<{ projectId: string }>();
  const router = useRouter();
  useEffect(() => {
    const s = getProjectStore(projectId).getState();
    router.replace(`/p/${projectId}/${furthestStep(s)}`);
  }, [projectId, router]);
  return <FrameFallback />;
}
