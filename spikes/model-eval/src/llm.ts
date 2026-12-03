/**
 * Thin wrapper around AI SDK v7 generateText + Output.object through the Vercel AI Gateway.
 * Captures usage, latency and cost (gateway-reported if present, else computed from data/models.json).
 */
import { generateText, Output, NoObjectGeneratedError } from "ai";
import type { z } from "zod";
import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const MODELS_JSON = join(ROOT, "data", "models.json");

// ---------------------------------------------------------------- pricing
export interface Price {
  input: number; // USD per token
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
  reasoningOptions?: unknown;
}
let catalogue: Map<string, Price> | null = null;

export async function loadPricing(refresh = false): Promise<Map<string, Price>> {
  if (catalogue && !refresh) return catalogue;
  if (refresh || !existsSync(MODELS_JSON)) {
    const res = await fetch("https://ai-gateway.vercel.sh/v1/models");
    if (!res.ok) throw new Error(`model catalogue fetch failed: ${res.status}`);
    mkdirSync(dirname(MODELS_JSON), { recursive: true });
    writeFileSync(MODELS_JSON, await res.text());
  }
  const raw = JSON.parse(readFileSync(MODELS_JSON, "utf8"));
  const list: any[] = raw.data ?? raw;
  catalogue = new Map();
  for (const m of list) {
    if (!m.pricing?.input) continue;
    catalogue.set(m.id, {
      input: Number(m.pricing.input),
      output: Number(m.pricing.output),
      cacheRead: m.pricing.input_cache_read ? Number(m.pricing.input_cache_read) : undefined,
      cacheWrite: m.pricing.input_cache_write ? Number(m.pricing.input_cache_write) : undefined,
      reasoningOptions: m.reasoning_options,
    });
  }
  return catalogue;
}

export function priceOf(model: string): Price | undefined {
  return catalogue?.get(model);
}

/** rough token estimate (no tokenizer for every provider): ~3.5 chars/token for English, conservative */
export const estTokens = (s: string) => Math.ceil(s.length / 3.2);

export function computeCost(model: string, u: Usage): number | undefined {
  const p = priceOf(model);
  if (!p) return undefined;
  const cacheRead = u.cacheReadTokens ?? 0;
  const cacheWrite = u.cacheWriteTokens ?? 0;
  const plainIn = Math.max(0, (u.inputTokens ?? 0) - cacheRead - cacheWrite);
  return (
    plainIn * p.input +
    cacheRead * (p.cacheRead ?? p.input) +
    cacheWrite * (p.cacheWrite ?? p.input) +
    (u.outputTokens ?? 0) * p.output // outputTokens already includes reasoning tokens in AI SDK usage
  );
}

// ---------------------------------------------------------------- reasoning settings
export type ReasoningMode = "portable" | "provider" | "default";

/**
 * Low-reasoning settings.
 *  - portable: AI SDK v7 top-level `reasoning: 'low'` — the gateway maps it per provider (recommended).
 *  - provider: explicit providerOptions per provider (keys documented in the AI SDK provider docs).
 *  - default:  send nothing; provider default.
 */
export function reasoningSettings(model: string, mode: ReasoningMode, level = "low"): { reasoning?: any; providerOptions?: any } {
  if (mode === "default") return {};
  if (mode === "portable") return { reasoning: level };
  const provider = model.split("/")[0];
  switch (provider) {
    case "anthropic": // adaptive thinking is on by default for Haiku/Sonnet/Opus 5.x; effort controls depth
      return { providerOptions: { anthropic: { effort: level } } };
    case "openai":
      return { providerOptions: { openai: { reasoningEffort: level } } };
    case "google":
      return { providerOptions: { google: { thinkingConfig: { thinkingLevel: level } } } };
    default: // alibaba, xai, deepseek, ... -> use the portable option
      return { reasoning: level };
  }
}

// ---------------------------------------------------------------- call
export interface Usage {
  inputTokens?: number;
  outputTokens?: number;
  reasoningTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
}

export interface CallResult<T> {
  ok: boolean;
  output?: T;
  error?: string;
  schemaValid: boolean;
  rawText?: string;
  usage: Usage;
  latencyMs: number;
  costUsd?: number;
  costSource: "gateway" | "computed" | "none";
  gatewayMetadata?: unknown;
  warnings?: unknown;
  finishReason?: string;
}

export interface CallOpts<S extends z.ZodTypeAny> {
  model: string;
  instructions: string;
  prompt: string;
  schema: S;
  maxOutputTokens?: number;
  reasoningMode?: ReasoningMode;
  reasoningLevel?: string;
  timeoutMs?: number;
  maxRetries?: number;
}

/** Extract the gateway-reported cost from providerMetadata.gateway (field name verified against live responses). */
export function gatewayCost(meta: any): number | undefined {
  const g = meta?.gateway;
  if (!g) return undefined;
  for (const k of ["cost", "marketCost", "totalCost", "gatewayCost"]) {
    const v = g[k];
    if (v !== undefined && v !== null && v !== "" && !Number.isNaN(Number(v))) return Number(v);
  }
  return undefined;
}

export async function callStructured<S extends z.ZodTypeAny>(o: CallOpts<S>): Promise<CallResult<z.infer<S>>> {
  const t0 = Date.now();
  const rs = reasoningSettings(o.model, o.reasoningMode ?? "portable", o.reasoningLevel ?? "low");
  try {
    const result = await generateText({
      model: o.model,
      instructions: o.instructions,
      prompt: o.prompt,
      output: Output.object({ schema: o.schema }),
      maxOutputTokens: o.maxOutputTokens ?? 4000,
      maxRetries: o.maxRetries ?? 1,
      abortSignal: AbortSignal.timeout(o.timeoutMs ?? 180_000),
      ...rs,
    } as any);
    const usage = toUsage(result.totalUsage ?? result.usage);
    const meta = result.providerMetadata;
    const gc = gatewayCost(meta);
    const cc = gc === undefined ? computeCost(o.model, usage) : undefined;
    return {
      ok: true,
      output: result.output as z.infer<S>,
      schemaValid: true,
      rawText: result.text,
      usage,
      latencyMs: Date.now() - t0,
      costUsd: gc ?? cc,
      costSource: gc !== undefined ? "gateway" : cc !== undefined ? "computed" : "none",
      gatewayMetadata: meta?.gateway,
      warnings: result.warnings?.length ? result.warnings : undefined,
      finishReason: result.finishReason,
    };
  } catch (err: any) {
    const latencyMs = Date.now() - t0;
    if (NoObjectGeneratedError.isInstance(err)) {
      const usage = toUsage(err.usage);
      const cc = computeCost(o.model, usage);
      return {
        ok: false,
        error: `NoObjectGenerated: ${String(err.cause ?? err.message).slice(0, 500)}`,
        schemaValid: false,
        rawText: err.text,
        usage,
        latencyMs,
        costUsd: cc,
        costSource: cc !== undefined ? "computed" : "none",
        finishReason: err.finishReason,
      };
    }
    return {
      ok: false,
      error: String(err?.message ?? err).slice(0, 800),
      schemaValid: false,
      usage: {},
      latencyMs,
      costSource: "none",
    };
  }
}

function toUsage(u: any): Usage {
  if (!u) return {};
  return {
    inputTokens: u.inputTokens,
    outputTokens: u.outputTokens,
    reasoningTokens: u.outputTokenDetails?.reasoningTokens ?? u.reasoningTokens,
    cacheReadTokens: u.inputTokenDetails?.cacheReadTokens ?? u.cachedInputTokens,
    cacheWriteTokens: u.inputTokenDetails?.cacheWriteTokens,
  };
}
