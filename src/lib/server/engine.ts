/** The ONE place the platform imports the engine from. */
import type { DocfitEngine } from "@/lib/engine/contract";
import { engine as realEngine } from "@/lib/engine";

export const engine: DocfitEngine = realEngine;

/** Candidate rules version current analyses are made with (older stored analyses lack it or have a lower one). */
export { DETECTOR_VERSION } from "@/lib/engine/template/detect";
