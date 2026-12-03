import { mockBackend } from "@/lib/mock/backend";
import type { DocfitBackend } from "./backend";

let backend: DocfitBackend = mockBackend;

/** The back-end the app talks to. Mock by default. */
export function getBackend(): DocfitBackend {
  return backend;
}

/** Swap the back-end (e.g. for an HTTP implementation or tests). */
export function setBackend(next: DocfitBackend) {
  backend = next;
}

export type { DocfitBackend } from "./backend";
export * from "./types";
