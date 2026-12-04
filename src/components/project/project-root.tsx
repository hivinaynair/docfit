"use client";

import { createContext, Suspense, use, useContext, useEffect, useMemo, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useStore } from "zustand";
import { ProblemScreen } from "@/components/shell/problem-screen";
import { StepSkeleton } from "@/components/shell/step-skeleton";
import { getBackend } from "@/lib/project";
import { ProjectNavProvider, ProjectStoreProvider, type ProjectNav } from "@/lib/project/context";
import { createProjectStore, initialProjectState, type ProjectState, type ProjectStore } from "@/lib/project/store";
import type { StepId } from "@/lib/project/types";
import type { ProjectPageData } from "@/lib/server/projects/page-data";

const ORDER: StepId[] = ["spreadsheet", "template", "match", "review"];

/** The furthest step this project can show, given what's been done. */
export function furthestStep(s: ProjectState): StepId {
  if (s.spreadsheet.status !== "ready") return "spreadsheet";
  if (s.template.status !== "ready" || s.template.data.places.length === 0) return "template";
  if (s.match.status !== "review" && s.review.status === "idle") return "match";
  return "review";
}

type Loaded = Extract<ProjectPageData, { kind: "ok" }>;

/**
 * One store per server read. Moving between steps keeps the layout (and so the
 * same read and the same store, with any work in progress); opening the
 * project again reads it again, so the store never shows old data.
 */
const stores = new WeakMap<Loaded, ProjectStore>();
function storeFor(res: Loaded): ProjectStore {
  let store = stores.get(res);
  if (!store) {
    const snap = res.snapshot;
    const base = getBackend();
    const backend = base.forProject?.(snap.project.id) ?? base;
    store = createProjectStore(initialProjectState(snap.project), backend);
    // Nothing is subscribed yet, so this only sets state; side effects start in `ResumeWork`.
    store.getState().hydrate(snap);
    // Server render and hydration read `getInitialState`: make it the loaded project, not the empty
    // one the store was created with, or the step guard sees an empty project and redirects to step 1.
    const loaded = store.getState();
    store.getInitialState = () => loaded;
    stores.set(res, store);
  }
  return store;
}

const DataContext = createContext<Promise<ProjectPageData> | null>(null);

/** Holds the streamed project read for the pages under /p/[projectId]. No URL hooks, so it's part of the static shell. */
export function ProjectSession({ data, children }: { data: Promise<ProjectPageData>; children: ReactNode }) {
  return (
    <DataContext.Provider value={data}>
      {children}
      <Suspense fallback={null}>
        <ResumeWork data={data} />
      </Suspense>
    </DataContext.Provider>
  );
}

/** Lives in the layout, so a prepare job keeps being followed while moving between steps. */
function ResumeWork({ data }: { data: Promise<ProjectPageData> }) {
  const res = use(data);
  const store = res.kind === "ok" ? storeFor(res) : null;
  useEffect(() => store?.getState().resume(), [store]);
  return null;
}

/**
 * A project step page. Shows the step's skeleton (inside the real frame) until
 * the project streams in, then the step itself.
 * `step` is omitted on /p/[projectId], which forwards to the step to continue from.
 */
export function ProjectStep({ step, children }: { step?: StepId; children?: ReactNode }) {
  return (
    <Suspense fallback={<StepSkeleton step={step ?? "spreadsheet"} />}>
      <StepGate step={step}>{children}</StepGate>
    </Suspense>
  );
}

function StepGate({ step, children }: { step?: StepId; children?: ReactNode }) {
  const data = useContext(DataContext);
  if (!data) throw new Error("ProjectStep must be inside ProjectSession");
  const res = use(data);
  const router = useRouter();

  if (res.kind === "ok") return <LoadedStep res={res} step={step}>{children}</LoadedStep>;
  if (res.kind === "missing") {
    return <ProblemScreen title="We can't find this project" body="It may have been deleted, or it belongs to another account." />;
  }
  if (res.kind === "error") {
    return (
      <ProblemScreen
        title="We couldn't open this project"
        body="Check your connection and try again."
        action={{ label: "Try again", onClick: () => router.refresh() }}
      />
    );
  }
  // Sign-in and old links: the layout is redirecting.
  return <StepSkeleton step={step ?? "spreadsheet"} />;
}

function LoadedStep({ res, step, children }: { res: Loaded; step?: StepId; children?: ReactNode }) {
  const router = useRouter();
  const store = storeFor(res);
  const code = res.snapshot.project.id;
  const furthest = useStore(store, furthestStep);

  const nav = useMemo<ProjectNav>(
    () => ({
      hrefFor: (s) => (s === "export" ? null : `/p/${code}/${s}`),
      goTo: (s) => {
        if (s === "export") {
          store.getState().openExport();
          if (step !== "review") router.push(`/p/${code}/review`);
          return;
        }
        router.push(`/p/${code}/${s}`);
      },
      leave: (href) => router.push(href),
    }),
    [code, step, router, store]
  );

  // Steps can't be skipped: send the user to the first unfinished one.
  // On /p/[projectId] (no step), go to the step to continue from.
  const target = !step ? furthest : ORDER.indexOf(step) > ORDER.indexOf(furthest) ? furthest : null;
  useEffect(() => {
    if (target) router.replace(`/p/${code}/${target}`);
  }, [target, code, router]);

  return (
    <ProjectStoreProvider store={store}>
      <ProjectNavProvider value={nav}>{target ? <StepSkeleton step={target} /> : children}</ProjectNavProvider>
    </ProjectStoreProvider>
  );
}
