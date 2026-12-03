import type { DocfitBackend } from "./backend";
import { httpBackend } from "./http-backend";

let backend: DocfitBackend = httpBackend;

/** The back-end the app talks to: the server API. The /states gallery uses the mock directly. */
export function getBackend(): DocfitBackend {
  return backend;
}

/** Swap the back-end (e.g. for an HTTP implementation or tests). */
export function setBackend(next: DocfitBackend) {
  backend = next;
}

export type { DocfitBackend } from "./backend";
export * from "./types";
