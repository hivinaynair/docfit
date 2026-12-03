/**
 * The ONE place the platform imports the engine from.
 *
 * Until feat/engine is merged this is a simple stub. After the merge, replace
 * the two lines below with:
 *
 *   import { engine as realEngine } from "@/lib/engine";
 *   export const engine: DocfitEngine = realEngine;
 */
import type { DocfitEngine } from "@/lib/engine/contract";
import { stubEngine } from "./engine-stub";

export const engine: DocfitEngine = stubEngine;
