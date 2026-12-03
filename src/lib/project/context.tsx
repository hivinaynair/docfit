"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { useStore } from "zustand";
import { mockBackend } from "@/lib/mock/backend";
import {
  createProjectStore,
  type ProjectActions,
  type ProjectState,
  type ProjectStore,
} from "./store";
import type { StepId } from "./types";

const StoreContext = createContext<ProjectStore | null>(null);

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
