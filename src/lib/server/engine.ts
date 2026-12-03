/** The ONE place the platform imports the engine from. */
import type { DocfitEngine } from "@/lib/engine/contract";
import { engine as realEngine } from "@/lib/engine";

export const engine: DocfitEngine = realEngine;
