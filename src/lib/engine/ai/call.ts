/**
 * Structured AI calls through the Vercel AI Gateway with strict validation and one fallback retry.
 *
 * Primary model:  DOCFIT_AI_MODEL           (default alibaba/qwen3.8-flash)
 * Fallback model: DOCFIT_AI_FALLBACK_MODEL  (default google/gemini-4-hydrogen)
 *
 * Vision model:   DOCFIT_AI_VISION_MODEL    (default: the fallback model; calls with pictures use only this one)
 *
 * Every call uses low reasoning effort (the portable AI SDK `reasoning: "low"`, which the gateway maps
 * per provider; the model spike ran this way). A response that fails the schema or the task's own
 * validation, or an error, is retried once with the fallback model.
 */
import { gateway } from "@ai-sdk/gateway";
import { generateText, Output } from "ai";
import type { z } from "zod";
import type { AiUsage } from "../contract";

export const DEFAULT_MODEL = "alibaba/qwen3.8-flash";
export const DEFAULT_FALLBACK_MODEL = "google/gemini-4-hydrogen";

export function aiModels(): { primary: string; fallback: string; vision: string } {
  const fallback = process.env.DOCFIT_AI_FALLBACK_MODEL?.trim() || DEFAULT_FALLBACK_MODEL;
  return {
    primary: process.env.DOCFIT_AI_MODEL?.trim() || DEFAULT_MODEL,
    fallback,
    vision: process.env.DOCFIT_AI_VISION_MODEL?.trim() || fallback,
  };
}

/** A picture sent with the prompt; `caption` is the line of text put right before it. */
export interface AiImage {
  data: Uint8Array;
  mediaType: string;
  caption?: string;
}

/** Thrown when both the primary and the fallback model failed. Carries the usage of both attempts. */
export class AiCallError extends Error {
  constructor(
    message: string,
    readonly usage: AiUsage[],
  ) {
    super(message);
    this.name = "AiCallError";
  }
}

export interface AiCallOptions<S extends z.ZodType, T> {
  /** short name for error messages, e.g. "label" */
  task: string;
  instructions: string;
  prompt: string;
  schema: S;
  /** Task-specific checks on top of the schema. Return the cleaned value, or a string describing the problem. */
  validate: (out: z.infer<S>) => T | string;
  maxOutputTokens?: number;
  timeoutMs?: number;
  /** Pictures after the prompt (the model must be able to see). */
  images?: AiImage[];
  /** The models to try, in order, instead of the primary and the fallback. */
  models?: string[];
}

/** Test seam: replace the model call (used by unit tests, never in production). */
export type ModelCaller = (o: {
  model: string;
  instructions: string;
  prompt: string;
  schema: z.ZodType;
  maxOutputTokens: number;
  timeoutMs: number;
  images?: AiImage[];
}) => Promise<{ output: unknown; inputTokens: number; outputTokens: number; costUsd?: number }>;

let caller: ModelCaller = gatewayCaller;

export function setModelCaller(c: ModelCaller | null): void {
  caller = c ?? gatewayCaller;
}

async function gatewayCaller(o: Parameters<ModelCaller>[0]) {
  const pictures = (o.images ?? []).flatMap((i) => [
    ...(i.caption ? [{ type: "text" as const, text: i.caption }] : []),
    { type: "file" as const, mediaType: i.mediaType, data: i.data },
  ]);
  const result = await generateText({
    model: gateway(o.model),
    instructions: o.instructions,
    ...(pictures.length
      ? { messages: [{ role: "user" as const, content: [{ type: "text" as const, text: o.prompt }, ...pictures] }] }
      : { prompt: o.prompt }),
    output: Output.object({ schema: o.schema }),
    maxOutputTokens: o.maxOutputTokens,
    reasoning: "low",
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(o.timeoutMs),
  });
  const u = result.totalUsage ?? result.usage;
  return {
    output: result.output,
    inputTokens: u?.inputTokens ?? 0,
    outputTokens: u?.outputTokens ?? 0,
    costUsd: gatewayCost(result.providerMetadata),
  };
}

/** Cost reported by the gateway in providerMetadata.gateway.cost (USD, a decimal string). */
export function gatewayCost(meta: unknown): number | undefined {
  const g = (meta as { gateway?: Record<string, unknown> } | undefined)?.gateway;
  if (!g) return undefined;
  for (const k of ["cost", "marketCost"]) {
    const v = g[k];
    if (v !== undefined && v !== null && v !== "" && !Number.isNaN(Number(v))) return Number(v);
  }
  return undefined;
}

function errorUsage(model: string, usedFallback: boolean, err: unknown): AiUsage {
  // AI SDK errors such as NoObjectGeneratedError carry the usage of the failed attempt
  const u = (err as { usage?: { inputTokens?: number; outputTokens?: number } } | undefined)?.usage;
  return { model, inputTokens: u?.inputTokens ?? 0, outputTokens: u?.outputTokens ?? 0, usedFallback };
}

export async function callAi<S extends z.ZodType, T>(o: AiCallOptions<S, T>): Promise<{ value: T; usage: AiUsage[] }> {
  const { primary, fallback } = aiModels();
  const models = o.models?.length ? o.models : primary === fallback ? [primary] : [primary, fallback];
  const usage: AiUsage[] = [];
  const problems: string[] = [];
  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const usedFallback = i > 0;
    try {
      const r = await caller({
        model,
        instructions: o.instructions,
        prompt: o.prompt,
        schema: o.schema,
        maxOutputTokens: o.maxOutputTokens ?? 2000,
        timeoutMs: o.timeoutMs ?? (usedFallback ? 150_000 : 90_000),
        images: o.images,
      });
      usage.push({ model, inputTokens: r.inputTokens, outputTokens: r.outputTokens, costUsd: r.costUsd, usedFallback });
      const parsed = o.schema.safeParse(r.output);
      if (!parsed.success) {
        problems.push(`${model}: schema: ${parsed.error.message.slice(0, 300)}`);
        continue;
      }
      const v = o.validate(parsed.data);
      if (typeof v === "string") {
        problems.push(`${model}: ${v}`);
        continue;
      }
      return { value: v, usage };
    } catch (err) {
      usage.push(errorUsage(model, usedFallback, err));
      problems.push(`${model}: ${String((err as Error)?.message ?? err).slice(0, 300)}`);
    }
    if (process.env.DOCFIT_AI_DEBUG) console.warn(`[docfit ai] ${o.task}: ${problems[problems.length - 1]}`);
  }
  throw new AiCallError(`AI ${o.task} failed: ${problems.join(" | ")}`, usage);
}

/** Check that a list covers every id exactly once and nothing else. */
export function checkIds(got: string[], want: string[]): string | null {
  const wantSet = new Set(want);
  const seen = new Map<string, number>();
  for (const id of got) seen.set(id, (seen.get(id) ?? 0) + 1);
  const missing = want.filter((id) => !seen.has(id));
  const dup = [...seen].filter(([, n]) => n > 1).map(([id]) => id);
  const unknown = [...seen.keys()].filter((id) => !wantSet.has(id));
  if (!missing.length && !dup.length && !unknown.length) return null;
  const part = (name: string, xs: string[]) => (xs.length ? `${name}: ${xs.slice(0, 8).join(", ")}` : "");
  return ["ids not returned exactly once", part("missing", missing), part("duplicate", dup), part("unknown", unknown)].filter(Boolean).join("; ");
}
