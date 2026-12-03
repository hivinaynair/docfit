"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { mockBackend } from "@/lib/mock/backend";
import { getBackend } from "./index";
import {
  createProjectStore,
  initialProjectState,
  type ProjectActions,
  type ProjectState,
  type ProjectStore,
} from "./store";
import type { StepId } from "./types";

const StoreContext = createContext<ProjectStore | null>(null);

/** Stores live for the browser session, so moving between steps keeps the work. */
const registry = new Map<string, ProjectStore>();

export function getProjectStore(projectId: string): ProjectStore {
  let store = registry.get(projectId);
  if (!store) {
    const base = getBackend();
    const backend = base.forProject?.(projectId) ?? base;
    const initial = initialProjectState({ id: projectId, name: "Untitled project" });
    store = createProjectStore(backend.sync ? { ...initial, sync: { status: "loading", saving: 0, failed: false } } : initial, backend);
    registry.set(projectId, store);
    if (backend.sync) void store.getState().load();
  }
  return store;
}

/** Forget a project's store (after it's deleted). */
export function dropProjectStore(projectId: string) {
  registry.delete(projectId);
}

export function ProjectStoreProvider({
  store,
  children,
}: {
  store: ProjectStore;
  children: ReactNode;
}) {
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

/** A store for one-off renders (e.g. the /states gallery) seeded with `state`. */
export function useLocalProjectStore(state: () => ProjectState): ProjectStore {
  const [store] = useState(() => createProjectStore(state(), mockBackend));
  return store;
}

export function useProjectStore(): ProjectStore {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useProject must be used inside ProjectStoreProvider");
  return store;
}

/** Store actions. They never change, so this never causes a re-render. */
export function useActions(): ProjectActions {
  return useProjectStore().getState();
}

export function useProject<T>(selector: (s: ProjectState & ProjectActions) => T): T {
  return useStore(useProjectStore(), selector);
}

/* ------------------------------ Navigation ------------------------------ */

export interface ProjectNav {
  /** Go to a step of the current project. */
  goTo(step: StepId): void;
  /** Leave the project (e.g. "Projects" breadcrumb). */
  leave(href: string): void;
  /** Link for a step, or null when steps aren't URLs (gallery). */
  hrefFor(step: StepId): string | null;
}

const NavContext = createContext<ProjectNav>({
  goTo: () => {},
  leave: () => {},
  hrefFor: () => null,
});

export const ProjectNavProvider = NavContext.Provider;

export function useProjectNav(): ProjectNav {
  return useContext(NavContext);
}
